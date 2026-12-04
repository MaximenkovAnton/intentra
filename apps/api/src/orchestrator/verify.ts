import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  VerifyReportSchema,
  type DropIntentInput,
  type ReworkIntentInput,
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
import { resolveDecision } from '../intents/decisions.js';
import { resetAcceptance } from '../intents/acceptance.js';
import { transitionIntent, type Actor } from '../intents/service.js';
import { isTerminalStatus } from '../intents/state.js';
import { notifyAcceptanceResolved } from '../notifications/service.js';
import { recordAudit } from '../services/audit.js';
import { intentWorkflowFor, reworkTarget } from '../workflows/navigation.js';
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
  const verify = await latestVerifyJob(db, intent.id);
  if (!verify) return { job: null };
  const failed = (verify.report?.gates ?? []).filter((gate) => gate.status === 'fail');
  const contradicted = (verify.report?.claims ?? []).filter((claim) => claim.status === 'contradicted');
  if (failed.length > 0 || contradicted.length > 0) {
    throw new HttpError('CONFLICT', 'Accept is blocked by a failed gate or a contradicted claim', {
      gates: failed.map((gate) => gate.criterion),
      claims: contradicted.map((claim) => claim.statement),
    });
  }
  if (verify.job.status !== 'succeeded') {
    throw new HttpError('CONFLICT', 'Accept is blocked: the verify stage did not succeed', {
      jobId: verify.job.id,
      status: verify.job.status,
    });
  }
  return { job: verify.job };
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
        eq(decisions.projectId, intent.projectId),
        eq(decisions.intentId, intent.id),
        eq(decisions.status, 'accepted'),
      ),
    )
    .orderBy(desc(decisions.createdAt));
  await deps.memory.recordEpisode({
    projectId: intent.projectId,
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
