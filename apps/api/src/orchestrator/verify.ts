import { z } from 'zod';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  VerifyReportSchema,
  type DropIntentInput,
  type Plan,
  type PlanTask,
  type ReworkIntentInput,
  type SpecBundle,
  type VerifyReport,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import {
  decisions,
  escalations,
  findings,
  intents,
  jobs,
  stages,
  type IntentRow,
  type JobRow,
} from '../db/schema.js';
import { HttpError } from '../errors.js';
import { decisionScope, resolveDecision } from '../intents/decisions.js';
import {
  latestTaskVerifyReports,
  projectChecksOf,
  resetAcceptance,
} from '../intents/acceptance.js';
import { readPlan, transitionIntent, type Actor } from '../intents/service.js';
import { isTerminalStatus } from '../intents/state.js';
import { notifyAcceptanceResolved } from '../notifications/service.js';
import { recordAudit } from '../services/audit.js';
import { intentWorkflowFor, reworkTarget } from '../workflows/navigation.js';
import { taskWorkflowStages } from '../workflows/catalog.js';
import {
  cancelActiveWork,
  carryOpenFindings,
  publishCancelledWork,
  type OrchestratorDeps,
} from './jobs.js';

export interface VerifyJob {
  readonly job: JobRow;
  readonly report: VerifyReport | null;
}

export async function latestVerifyJob(db: Database, intentId: string): Promise<VerifyJob | null> {
  const [row] = await db
    .select({ job: jobs })
    .from(jobs)
    .innerJoin(stages, eq(jobs.stageId, stages.id))
    .where(and(eq(jobs.intentId, intentId), eq(stages.kind, 'verify')))
    .orderBy(desc(jobs.createdAt), desc(jobs.id))
    .limit(1);
  if (!row) return null;
  const candidate = row.job.result === null ? undefined : (row.job.result.report ?? row.job.result);
  const parsed = VerifyReportSchema.safeParse(candidate);
  return { job: row.job, report: parsed.success ? parsed.data : null };
}

export async function openBlockingFindings(db: Database, intentId: string): Promise<readonly string[]> {
  const rows = await db
    .select({ id: findings.id })
    .from(findings)
    .where(
      and(
        eq(findings.intentId, intentId),
        eq(findings.severity, 'blocking'),
        inArray(findings.status, ['open', 'carried']),
      ),
    );
  return rows.map((row) => row.id);
}

const VerifyRejectionSchema = z.object({
  rejectedPaths: z.array(z.string()),
  reason: z.string().optional(),
});

const VerifyRejectionEnvelopeSchema = z.object({
  rejection: VerifyRejectionSchema.optional(),
  rejectedPaths: z.array(z.string()).optional(),
  summary: z.string().optional(),
});

export interface VerifyRejection {
  readonly rejectedPaths: readonly string[];
  readonly reason: string;
}

export interface RejectedPathOwner {
  readonly path: string;
  readonly taskId: string | null;
}

export interface RejectionRouting {
  readonly paths: readonly RejectedPathOwner[];
  readonly taskIds: readonly string[];
}

const normalizePath = (value: string): string =>
  value.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').replace(/\/+$/, '');

const normalizeAcId = (value: string): string => value.trim().toUpperCase();

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const pathCoveredBy = (file: string, scope: string): boolean => {
  const target = normalizePath(file);
  const owner = normalizePath(scope);
  if (target === '' || owner === '') return false;
  if (target === owner || owner.endsWith(`/${target}`)) return true;
  if (!owner.includes('*') && !owner.includes('?')) return target.startsWith(`${owner}/`);
  const pattern = owner
    .split('**')
    .map((part) =>
      part
        .split('*')
        .map((segment) =>
          segment
            .split('?')
            .map(escapeRegExp)
            .join('[^/]'),
        )
        .join('[^/]*'),
    )
    .join('.*');
  return new RegExp(`^${pattern}(?:/.*)?$`).test(target);
};

const extractMatches = (pattern: RegExp, text: string, into: Set<string>): void => {
  const global = new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
  );
  for (const match of text.matchAll(global)) {
    const value = match[1];
    if (value === undefined) continue;
    const normalized = normalizePath(value);
    if (normalized !== '') into.add(normalized);
  }
};

const TEST_REF_PATTERN = /(?:^|[^A-Za-z0-9_./-])([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)::/g;
const TEST_FILE_PATTERN =
  /(?:^|[^A-Za-z0-9_./-])((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:test|spec)\.[A-Za-z0-9]+)/g;
const FILE_PATTERN =
  /(?:^|[^A-Za-z0-9_./-])((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.[A-Za-z0-9]+)/g;
const DOD_LINE = /\b(?:definition of done|\bdod\b|proof(?:\s+command)?|test\s*refs?)\b/i;

const extractTaskDodFiles = (task: PlanTask): readonly string[] => {
  const files = new Set<string>();
  extractMatches(TEST_REF_PATTERN, task.spec, files);
  extractMatches(TEST_FILE_PATTERN, task.spec, files);
  let inDod = false;
  for (const line of task.spec.split('\n')) {
    const heading = /^\s*#{1,6}\s+(.+)$/.exec(line);
    if (heading) {
      const title = (heading[1] ?? '').toLowerCase();
      inDod = title.includes('definition of done') || /\bdod\b/.test(title);
      if (inDod) extractMatches(FILE_PATTERN, line, files);
      continue;
    }
    if (inDod || DOD_LINE.test(line)) {
      extractMatches(FILE_PATTERN, line, files);
      extractMatches(TEST_FILE_PATTERN, line, files);
    }
  }
  return [...files];
};

export function verifyRejectionOf(result: Record<string, unknown> | undefined): VerifyRejection | null {
  if (result === undefined) return null;
  const parsed = VerifyRejectionEnvelopeSchema.safeParse(result);
  if (!parsed.success) return null;
  const rejected = parsed.data.rejection?.rejectedPaths ?? parsed.data.rejectedPaths ?? [];
  const rejectedPaths = [...new Set(rejected.map((path) => path.trim()).filter((path) => path !== ''))];
  if (rejectedPaths.length === 0) return null;
  const candidateReason = parsed.data.rejection?.reason ?? parsed.data.summary;
  const reason =
    typeof candidateReason === 'string' && candidateReason.trim() !== ''
      ? candidateReason.trim()
      : 'intent verify changed files outside the mechanical whitelist';
  return { rejectedPaths, reason };
}

export function resolveRejectionRouting(
  plan: Plan | null,
  bundle: SpecBundle | null,
  rejectedPaths: readonly string[],
): RejectionRouting {
  const paths = rejectedPaths
    .map((path) => path.trim())
    .filter((path) => path !== '');
  if (plan === null || paths.length === 0) {
    return { paths: paths.map((path) => ({ path, taskId: null })), taskIds: [] };
  }
  const tasksById = new Map(plan.tasks.map((task) => [task.id, task]));
  const tasksByAc = new Map<string, Set<string>>();
  for (const task of plan.tasks) {
    for (const acId of task.acceptance) {
      const normalized = normalizeAcId(acId);
      const existing = tasksByAc.get(normalized) ?? new Set<string>();
      existing.add(task.id);
      tasksByAc.set(normalized, existing);
    }
  }
  const dodOwnersByFile = new Map<string, Set<string>>();
  const addDodOwner = (file: string, taskId: string): void => {
    const normalized = normalizePath(file);
    if (normalized === '' || !tasksById.has(taskId)) return;
    const existing = dodOwnersByFile.get(normalized) ?? new Set<string>();
    existing.add(taskId);
    dodOwnersByFile.set(normalized, existing);
  };
  for (const task of plan.tasks) {
    for (const file of extractTaskDodFiles(task)) addDodOwner(file, task.id);
  }
  const acByRequirement = new Map(
    (bundle?.requirements ?? []).map((requirement) => [requirement.id, requirement.acId]),
  );
  for (const row of bundle?.dodRows ?? []) {
    if (row.testRef === null) continue;
    const file = row.testRef.split('::')[0] ?? '';
    const acId = acByRequirement.get(row.requirementId);
    if (acId === undefined) continue;
    for (const taskId of tasksByAc.get(normalizeAcId(acId)) ?? []) addDodOwner(file, taskId);
  }
  const ownerOf = (path: string): string | null => {
    const normalized = normalizePath(path);
    if (normalized === '') return null;
    const pathOwners = new Set(
      plan.tasks
        .filter((task) => task.paths.some((scope) => pathCoveredBy(normalized, scope)))
        .map((task) => task.id),
    );
    const dodOwners = [...(dodOwnersByFile.get(normalized) ?? new Set<string>())];
    if (dodOwners.length === 1) return dodOwners[0] ?? null;
    if (dodOwners.length > 1) {
      const narrowed = dodOwners.filter((taskId) => pathOwners.has(taskId));
      if (narrowed.length === 1) return narrowed[0] ?? null;
      return null;
    }
    const pathIds = [...pathOwners];
    return pathIds.length === 1 ? (pathIds[0] ?? null) : null;
  };
  const owners = paths.map((path) => ({ path, taskId: ownerOf(path) }));
  const allOwned = owners.every((entry) => entry.taskId !== null);
  if (!allOwned) return { paths: owners, taskIds: [] };
  const taskIds = plan.tasks
    .map((task) => task.id)
    .filter((taskId) => owners.some((entry) => entry.taskId === taskId));
  return { paths: owners, taskIds };
}

const verifyReportProblems = (report: VerifyReport): string[] => [
  ...report.gates.filter((gate) => gate.status === 'fail').map((gate) => `gate ${gate.criterion} failed`),
  ...report.claims
    .filter((claim) => claim.status === 'contradicted')
    .map((claim) => `claim contradicted: ${claim.statement}`),
  ...report.dodRows.filter((row) => row.status === 'fail').map((row) => `DoD row ${row.dodRowId} failed`),
];

// An intent whose plan tasks have a verify stage is acceptable only when every one of those tasks
// has a passing verify report. An intent built before the per-task verify has no such jobs, so the
// single intent-level verify stays the fallback for it.
export async function assertAcceptable(
  db: Database,
  intent: IntentRow,
): Promise<{ readonly job: JobRow | null }> {
  if (intent.status !== 'awaiting_acceptance') {
    throw new HttpError('CONFLICT', `Intent cannot be accepted while ${intent.status}`);
  }
  const blocking = await openBlockingFindings(db, intent.id);
  if (blocking.length > 0) {
    throw new HttpError('CONFLICT', 'Accept is blocked by open blocking findings', { findingIds: blocking });
  }
  const plan = await readPlan(db, intent.id);
  const required = (plan?.tasks ?? []).filter((task) =>
    taskWorkflowStages(task.workflow).includes('verify'),
  );
  const taskVerifies = await latestTaskVerifyReports(db, intent.id);
  let taskJob: JobRow | null = null;
  if (required.length > 0 && taskVerifies.size > 0) {
    const checks = await projectChecksOf(db, intent.id);
    const blocked = checks.filter((check) => check.state !== 'passed');
    if (blocked.length > 0) {
      throw new HttpError('CONFLICT', 'Accept is blocked by a project check', {
        projects: blocked.map((check) => ({
          projectKey: check.projectKey,
          state: check.state,
          reason: check.reason,
        })),
      });
    }
    const failures: { readonly taskId: string; readonly problems: readonly string[] }[] = [];
    for (const task of required) {
      const entry = taskVerifies.get(task.id);
      if (entry === undefined) {
        failures.push({ taskId: task.id, problems: ['no verify report'] });
        continue;
      }
      if (entry.report === null) {
        failures.push({ taskId: task.id, problems: ['the verify returned no report'] });
        continue;
      }
      const problems = verifyReportProblems(entry.report);
      if (problems.length > 0) {
        failures.push({ taskId: task.id, problems });
      } else if (entry.job.status !== 'succeeded') {
        failures.push({ taskId: task.id, problems: [`the verify job is ${entry.job.status}`] });
      }
    }
    if (failures.length > 0) {
      throw new HttpError('CONFLICT', 'Accept is blocked by a failed task verify', {
        tasks: failures.map((failure) => failure.taskId),
        problems: failures.map((failure) => ({ taskId: failure.taskId, problems: failure.problems })),
      });
    }
    const entries = [...taskVerifies.values()];
    const latest = entries.reduce((left, right) => (left.job.createdAt > right.job.createdAt ? left : right));
    taskJob = latest.job;
  }
  // The intent verify is the full gate on the merged branch. An intent awaiting acceptance from
  // before this split has no intent verify job and keeps the task report fallback; an older
  // intent that has a single intent-level verify report keeps that check.
  const verify = await latestVerifyJob(db, intent.id);
  if (verify !== null) {
    if (verify.report === null) {
      throw new HttpError('CONFLICT', 'Accept is blocked: the intent verify returned no report', {
        jobId: verify.job.id,
      });
    }
    const problems = verifyReportProblems(verify.report);
    if (problems.length > 0) {
      throw new HttpError('CONFLICT', 'Accept is blocked by the intent verify', {
        jobId: verify.job.id,
        problems,
        gates: verify.report.gates
          .filter((gate) => gate.status === 'fail')
          .map((gate) => gate.criterion),
        claims: verify.report.claims
          .filter((claim) => claim.status === 'contradicted')
          .map((claim) => claim.statement),
        dodRows: verify.report.dodRows
          .filter((row) => row.status === 'fail')
          .map((row) => row.dodRowId),
      });
    }
    if (verify.job.status !== 'succeeded') {
      throw new HttpError('CONFLICT', 'Accept is blocked: the intent verify stage did not succeed', {
        jobId: verify.job.id,
        status: verify.job.status,
      });
    }
    return { job: verify.job };
  }
  return { job: taskJob };
}

export interface AcceptResult {
  readonly intent: IntentRow;
  readonly humanWaitMs: number;
}

export async function humanWaitMs(db: Database, intentId: string): Promise<number> {
  const rows = await db
    .select({ createdAt: escalations.createdAt, answeredAt: escalations.answeredAt })
    .from(escalations)
    .where(eq(escalations.intentId, intentId));
  return rows.reduce((total, row) => {
    if (row.answeredAt === null) return total;
    return total + Math.max(0, row.answeredAt.getTime() - row.createdAt.getTime());
  }, 0);
}

export async function acceptIntent(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<AcceptResult> {
  const verified = await assertAcceptable(deps.db, intent);
  const accepted = await transitionIntent(deps, actor, intent, 'accepted');
  await notifyAcceptanceResolved(deps, accepted.id);
  const wake = await humanWaitMs(deps.db, intent.id);
  const decisionRows = await deps.db
    .select({
      id: decisions.id,
      question: decisions.question,
      answer: decisions.answer,
      rationale: decisions.rationale,
      status: decisions.status,
    })
    .from(decisions)
    .where(
      and(
        decisionScope({ workspaceId: intent.workspaceId, projectId: intent.projectId }),
        eq(decisions.intentId, intent.id),
        eq(decisions.status, 'accepted'),
      ),
    )
    .orderBy(desc(decisions.createdAt));
  await deps.memory.recordEpisode({
    projectId: intent.projectId ?? '',
    intentId: intent.id,
    title: intent.title,
    statement: intent.statement,
    summary: `${intent.title}: ${intent.statement}`,
    decisions: decisionRows.map((row) => ({
      decisionId: row.id,
      question: row.question,
      answer: row.answer,
      rationale: row.rationale,
      status: row.status,
    })),
  });
  await recordAudit(deps.db, {
    actorKind: 'user',
    actorId: actor.id,
    action: 'intent.accept',
    target: intent.id,
    meta: { verifyJobId: verified.job?.id ?? null, humanWaitMs: wake },
  });
  return { intent: accepted, humanWaitMs: wake };
}

export async function reworkIntent(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
  input: ReworkIntentInput,
): Promise<IntentRow> {
  if (intent.status !== 'awaiting_acceptance') {
    throw new HttpError('CONFLICT', `Intent cannot be reworked while ${intent.status}`);
  }
  const carried = await carryOpenFindings(deps, intent.id);
  const target = reworkTarget(intentWorkflowFor(intent), input.target);
  if (target === null) {
    throw new HttpError('CONFLICT', `The ${intent.workflowId ?? 'delivery'} workflow has no ${input.target} stage`);
  }
  const updated = await deps.db.transaction(async (tx) => {
    await resetAcceptance(tx, intent.id);
    return transitionIntent(deps, actor, intent, target.status, tx);
  });
  await notifyAcceptanceResolved(deps, updated.id);
  await recordAudit(deps.db, {
    actorKind: 'user',
    actorId: actor.id,
    action: 'intent.rework',
    target: intent.id,
    meta: { reason: input.reason, target: input.target, carriedFindings: carried.length },
  });
  return updated;
}

export async function cancelIntent(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<{ readonly intent: IntentRow; readonly cancelledJobs: readonly JobRow[] }> {
  if (isTerminalStatus(intent.status)) {
    throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  }
  const cancelled = await cancelActiveWork(deps.db, intent.id, deps.now());
  publishCancelledWork(deps, intent, cancelled, 'intent cancelled');
  const updated = await transitionIntent(deps, actor, intent, 'cancelled');
  return { intent: updated, cancelledJobs: cancelled.jobs };
}

export async function dropIntent(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
  input: DropIntentInput,
): Promise<IntentRow> {
  if (isTerminalStatus(intent.status)) {
    throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  }
  const now = deps.now();
  const dropped = await deps.db.transaction(async (tx) => {
    const [current] = await tx.select().from(intents).where(eq(intents.id, intent.id)).for('update');
    if (!current) throw new HttpError('NOT_FOUND', 'Intent not found');
    if (isTerminalStatus(current.status)) {
      throw new HttpError('CONFLICT', `Intent is ${current.status}`);
    }
    const cancelled = await cancelActiveWork(tx, current.id, now);
    await resolveDecision(
      { db: tx, now: deps.now },
      {
        workspaceId: current.workspaceId,
        projectId: current.projectId,
        intentId: current.id,
        question: `Why was intent "${current.title}" dropped?`,
        answer: input.reason,
        status: 'accepted',
        authorKind: 'user',
        authorId: actor.id,
      },
    );
    await recordAudit(tx, {
      actorKind: 'user',
      actorId: actor.id,
      action: 'intent.drop',
      target: current.id,
      meta: { reason: input.reason },
    });
    const updated = await transitionIntent(deps, actor, current, 'dropped', tx);
    return { intent: updated, cancelled };
  });
  publishCancelledWork(deps, dropped.intent, dropped.cancelled, 'intent dropped');
  return dropped.intent;
}
