import type { Channels } from '../channels/service.js';
import { createHash, randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type {
  AnswerBatchInput,
  AnswerIntentInput,
  BatchAnswerChoice,
  CreateEscalationInput,
  EscalationOption,
  IntentAnswerResult,
  IntentBatchAnswerResult,
  IntentCard,
  IntentPriority,
  IntentStatus,
  QuestionBatch,
  QuestionKind,
  WorkflowId,
  Plan,
  FindingInput,
  PostIntentMessageInput,
  SpecBundle,
  SpecSubmission,
  SubmitFindingsInput,
  SubmitSpecInput,
  SubmitVerdictInput,
} from '@intentra/contracts';
import { JobPayloadSchema, PlanSchema } from '@intentra/contracts';
import type { Database, DatabaseTransaction, QueryExecutor } from '../db/client.js';
import type { EventBus } from '../events/bus.js';
import type { MemoryApi } from '../memory/index.js';
import { notifyEscalationCreated, notifyEscalationResolved } from '../notifications/service.js';
import {
  artifacts,
  decisions,
  dodRows,
  escalations,
  findings,
  intentMessages,
  intentProjects,
  intents,
  jobs,
  projects,
  requirements,
  specs,
  stages,
  verdicts,
  type DecisionRow,
  type EscalationRow,
  type FindingRow,
  type IntentMessageRow,
  type IntentRow,
  type JobRow,
  type SpecRow,
  type VerdictRow,
} from '../db/schema.js';
import { HttpError, isPgUniqueViolation } from '../errors.js';
import { intentProjectKeys, intentScopeProjects } from './scope.js';
import { workflowForIntentKind } from '../workflows/catalog.js';
import { hasStage, intentWorkflowFor } from '../workflows/navigation.js';
import {
  ESCALATION_TTL_MS,
  escalationCardProblems,
  sameQuestion,
} from '../escalation/policy.js';
import { recordAudit } from '../services/audit.js';
import { captureScopeGroups, reconcileScopeGroups } from './runner-groups.js';
import { critiqueSpec } from '../spec/critic.js';
import { validatePlan } from '../spec/plan.js';
import { formatOnlyTestRefChecker, type TestRefChecker } from '../spec/test-refs.js';
import {
  toDecisionDto,
  toDodRowDto,
  toEscalationDto,
  toFindingDto,
  toRequirementDto,
  toSpecDto,
} from '../dto.js';
import { readArtifactMeta, writeArtifact } from './artifacts.js';
import { requirementProjectFields, requirementProjectFieldsOf } from './project-fields.js';
import { resolveDecision } from './decisions.js';
import { assertCanTransition, isTerminalStatus } from './state.js';

export const SPEC_CRITIC_ROLE = 'spec-critic';
export const PLAN_CRITIC_ROLE = 'planner';
export const INTENT_CARD_ARTIFACT = 'intent_card';
export const PLAN_ARTIFACT = 'plan';

export interface IntentDeps {
  readonly db: Database;
  readonly events: EventBus;
  readonly memory: MemoryApi;
  readonly now: () => Date;
  readonly testRefs?: TestRefChecker;
  readonly channels?: Channels;
  readonly logger?: Pick<FastifyBaseLogger, 'warn'>;
}

export interface Actor {
  readonly kind: 'user' | 'agent' | 'system';
  readonly id: string;
}

const hash = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');

const decisionWorkspaceScope = (intent: IntentRow) =>
  intent.workspaceId !== null
    ? eq(decisions.workspaceId, intent.workspaceId)
    : intent.projectId !== null
      ? eq(decisions.projectId, intent.projectId)
      : sql`false`;

const auditActorKind = (actor: Actor): 'user' | 'runner' | 'system' =>
  actor.kind === 'user' ? 'user' : actor.kind === 'agent' ? 'runner' : 'system';

export const publishIntent = (
  deps: IntentDeps,
  intent: IntentRow,
  status: IntentStatus = intent.status,
): void => {
  deps.events.publish({
    type: 'intent.updated',
    projectId: intent.projectId,
    workspaceId: intent.workspaceId,
    data: { id: intent.id, status },
  });
};

export async function transitionIntent(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  to: IntentStatus,
  executor: QueryExecutor = deps.db,
  patch: { readonly workflowId?: WorkflowId } = {},
): Promise<IntentRow> {
  assertCanTransition(intent.status, to);
  const [updated] = await executor
    .update(intents)
    .set({
      status: to,
      ...(to === 'accepted' ? { acceptedAt: deps.now() } : {}),
      // A terminal intent cannot be paused: the dispatcher has nothing left to brake, and the
      // shell must not show «На паузе» next to a finished state.
      ...(isTerminalStatus(to) ? { pausedAt: null } : {}),
      ...(patch.workflowId === undefined ? {} : { workflowId: patch.workflowId }),
    })
    .where(eq(intents.id, intent.id))
    .returning();
  if (!updated) throw new HttpError('NOT_FOUND', 'Intent not found');
  await recordAudit(executor, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.transition',
    target: intent.id,
    meta: { from: intent.status, to },
  });
  publishIntent(deps, updated);
  return updated;
}

export async function createIntent(
  deps: IntentDeps,
  actor: Actor,
  input: {
    readonly workspaceId?: string;
    readonly projectId?: string;
    readonly projectKeys?: readonly string[];
    readonly title: string;
    readonly statement: string;
    readonly priority: IntentPriority;
  },
): Promise<IntentRow> {
  const legacyProject =
    input.workspaceId === undefined && input.projectId !== undefined
      ? (
          await deps.db
            .select({ id: projects.id, key: projects.key, workspaceId: projects.workspaceId })
            .from(projects)
            .where(eq(projects.id, input.projectId))
            .limit(1)
        )[0]
      : undefined;
  if (legacyProject === undefined && input.workspaceId === undefined) {
    throw new HttpError('VALIDATION', 'A workspace is required');
  }
  const workspaceId = input.workspaceId ?? legacyProject?.workspaceId ?? '';
  const keys =
    input.projectKeys !== undefined && input.projectKeys.length > 0
      ? input.projectKeys
      : legacyProject === undefined
        ? []
        : [legacyProject.key];
  let projectIds: readonly string[] = [];
  if (keys.length > 0) {
    if (new Set(keys).size !== keys.length) {
      throw new HttpError('VALIDATION', 'A project appears twice in the scope');
    }
    const rows = await deps.db
      .select({ id: projects.id, key: projects.key, workspaceId: projects.workspaceId })
      .from(projects)
      .where(and(inArray(projects.key, [...keys]), isNull(projects.archivedAt)));
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const ordered = keys.map((key) => byKey.get(key));
    if (ordered.some((project) => project === undefined)) {
      throw new HttpError('FORBIDDEN', 'Forbidden');
    }
    if (ordered.some((project) => project?.workspaceId !== workspaceId)) {
      throw new HttpError('FORBIDDEN', 'Forbidden');
    }
    projectIds = ordered.flatMap((project) => (project === undefined ? [] : [project.id]));
  }
  const created = await deps.db.transaction(async (tx) => {
    const [intent] = await tx
      .insert(intents)
      .values({
        workspaceId,
        projectId: projectIds[0] ?? null,
        title: input.title,
        statement: input.statement,
        priority: input.priority,
        createdBy: actor.id,
        status: 'draft',
      })
      .returning();
    if (!intent) throw new HttpError('INTERNAL', 'Intent insert returned no row');
    if (projectIds.length > 0) {
      await tx.insert(intentProjects).values(
        projectIds.map((projectId, position) => ({ intentId: intent.id, projectId, position })),
      );
    }
    return intent;
  });
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.create',
    target: created.id,
    meta: { workspaceId, projectKeys: keys, priority: input.priority },
  });
  publishIntent(deps, created);
  return created;
}

export async function setIntentPriority(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  priority: IntentPriority,
): Promise<IntentRow> {
  const [updated] = await deps.db
    .update(intents)
    .set({ priority })
    .where(eq(intents.id, intent.id))
    .returning();
  if (!updated) throw new HttpError('NOT_FOUND', 'Intent not found');
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.priority',
    target: intent.id,
    meta: { previous: intent.priority, priority },
  });
  publishIntent(deps, updated);
  return updated;
}

export async function postMessage(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: PostIntentMessageInput & { readonly role?: 'user' | 'assistant' },
): Promise<{ readonly message: IntentMessageRow; readonly intent: IntentRow }> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  const role = input.role ?? 'user';
  const [message] = await deps.db
    .insert(intentMessages)
    .values({
      intentId: intent.id,
      role,
      body: input.body,
      authorUserId: role === 'user' && actor.kind === 'user' ? actor.id : null,
    })
    .returning();
  if (!message) throw new Error('intent message insert returned no row');
  publishIntent(deps, intent);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.message.create',
    target: intent.id,
    meta: { role: message.role },
  });
  return { message, intent };
}

export async function submitIntentCard(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  card: IntentCard,
): Promise<IntentRow> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  const workflow = workflowForIntentKind(card.kind);
  await writeArtifact(deps.db, {
    intentId: intent.id,
    kind: INTENT_CARD_ARTIFACT,
    meta: { ...card },
  });
  const updated =
    intent.status === 'draft'
      ? await transitionIntent(deps, actor, intent, 'clarifying', deps.db, { workflowId: workflow.id })
      : await writeIntentWorkflow(deps, intent, workflow.id);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.card.submit',
    target: intent.id,
  });
  return updated;
}

async function writeIntentWorkflow(
  deps: IntentDeps,
  intent: IntentRow,
  workflowId: WorkflowId,
): Promise<IntentRow> {
  const [updated] = await deps.db
    .update(intents)
    .set({ workflowId })
    .where(eq(intents.id, intent.id))
    .returning();
  if (!updated) throw new HttpError('NOT_FOUND', 'Intent not found');
  publishIntent(deps, updated);
  return updated;
}

async function nextRound(db: QueryExecutor, intentId: string, role: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`coalesce(max(${findings.round}), 0)` })
    .from(findings)
    .where(and(eq(findings.intentId, intentId), eq(findings.role, role)));
  return Number(row?.value ?? 0) + 1;
}

const findingDedupeKey = (
  acId: string | null | undefined,
  findingClass: string,
): string | null => {
  if (acId === null || acId === undefined) return null;
  const normalized = acId.trim().toUpperCase();
  return normalized === '' ? null : `${normalized}\u0000${findingClass}`;
};

export async function latestSpecRow(db: Database, intentId: string): Promise<SpecRow | null> {
  const [spec] = await db
    .select()
    .from(specs)
    .where(eq(specs.intentId, intentId))
    .orderBy(desc(specs.version))
    .limit(1);
  return spec ?? null;
}

export async function loadSpecBundle(db: Database, intentId: string): Promise<SpecBundle | null> {
  const spec = await latestSpecRow(db, intentId);
  if (!spec) return null;
  const requirementRows = await db.select().from(requirements).where(eq(requirements.specId, spec.id));
  const requirementIds = requirementRows.map((row) => row.id);
  const [dodRowRows, projectFields] = await Promise.all([
    requirementIds.length === 0
      ? []
      : db.select().from(dodRows).where(inArray(dodRows.requirementId, requirementIds)),
    requirementProjectFields(db, intentId),
  ]);
  const requirementById = new Map(requirementRows.map((row) => [row.id, row]));
  return {
    spec: toSpecDto(spec),
    requirements: requirementRows.map((row) =>
      toRequirementDto(row, requirementProjectFieldsOf(row.acId, projectFields)),
    ),
    dodRows: dodRowRows.map((row) =>
      toDodRowDto(
        row,
        requirementProjectFieldsOf(requirementById.get(row.requirementId)?.acId ?? '', projectFields),
      ),
    ),
  };
}

export async function readPlan(db: Database, intentId: string): Promise<Plan | null> {
  const meta = await readArtifactMeta(db, intentId, PLAN_ARTIFACT);
  if (!meta) return null;
  const parsed = PlanSchema.safeParse(meta);
  return parsed.success ? parsed.data : null;
}

// The critic reviews a diff, so a revision may change only the criteria the open findings name.
// Without this guard the writer rewrote the whole spec every round and the critic reviewed a
// moving target: the live intent grew from 19 to 25 criteria across four revisions. Drift is a
// mechanical finding of the same round, so the writer sees it in the retry prompt.
const revisionDrift = (
  previous: SpecBundle,
  next: readonly { readonly acId: string; readonly text: string }[],
  open: readonly { readonly acId: string | null }[],
): FindingInput[] => {
  const named = new Set(
    open.flatMap((row) => (row.acId !== null && /^AC-\d+$/.test(row.acId) ? [row.acId] : [])),
  );
  if (named.size === 0 || next.length === 0) return [];
  const before = new Map(previous.requirements.map((row) => [row.acId, row.text]));
  if (before.size === 0) return [];
  const after = new Map(next.map((row) => [row.acId, row.text]));
  const limit = 600;
  const quote = (value: string): string =>
    value.length <= limit ? value : `${value.slice(0, limit)}…`;
  const drift: FindingInput[] = [];
  for (const [acId, text] of before) {
    if (named.has(acId)) continue;
    const now = after.get(acId);
    if (now === undefined) {
      drift.push({
        acId,
        class: 'scope',
        severity: 'blocking',
        requirement: `AC ${acId} was removed although no finding names it; a revision may change only the clauses the findings name`,
        evidence: `previous: ${quote(text)}`,
        requiredChange: `Restore AC ${acId} exactly as it was`,
      });
    } else if (now !== text) {
      drift.push({
        acId,
        class: 'scope',
        severity: 'blocking',
        requirement: `AC ${acId} changed although no finding names it; a revision may change only the clauses the findings name`,
        evidence: `previous: ${quote(text)}; now: ${quote(now)}`,
        requiredChange: `Restore AC ${acId} to its previous text or leave the change for a finding`,
      });
    }
  }
  for (const acId of after.keys()) {
    if (before.has(acId)) continue;
    drift.push({
      acId,
      class: 'scope',
      severity: 'blocking',
      requirement: `AC ${acId} was added although no finding calls for a new criterion`,
      evidence: `the previous spec had ${String(before.size)} criteria and no finding asks for ${acId}`,
      requiredChange: 'Fold the new requirement into a criterion a finding names, or drop it',
    });
  }
  return drift;
};

export async function submitSpec(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: SubmitSpecInput,
  jobId?: string,
): Promise<SpecSubmission> {
  if (!['clarifying', 'specified', 'critiqued'].includes(intent.status)) {
    throw new HttpError('CONFLICT', `A spec cannot be submitted while the intent is ${intent.status}`);
  }
  const acceptedDecisions = await deps.db
    .select({ question: decisions.question, answer: decisions.answer })
    .from(decisions)
    .where(
      and(
        decisionWorkspaceScope(intent),
        eq(decisions.status, 'accepted'),
      ),
    );
  const supersededDecisions = await deps.db
    .select({ question: decisions.question, answer: decisions.answer })
    .from(decisions)
    .where(
      and(
        decisionWorkspaceScope(intent),
        eq(decisions.status, 'superseded'),
      ),
    );
  const plan = await readPlan(deps.db, intent.id);
  const scope = await intentScopeProjects(deps.db, intent.id);
  const critic = critiqueSpec({
    bodyMd: input.bodyMd,
    testRefs: deps.testRefs ?? formatOnlyTestRefChecker,
    acceptedDecisions,
    supersededDecisions,
    plan,
    scope,
  });
  const openFindings = await deps.db
    .select({ acId: findings.acId })
    .from(findings)
    .where(
      and(
        eq(findings.intentId, intent.id),
        eq(findings.role, SPEC_CRITIC_ROLE),
        eq(findings.status, 'open'),
      ),
    );
  const previous = await loadSpecBundle(deps.db, intent.id);
  const drift = previous === null ? [] : revisionDrift(previous, critic.parsed.acRows, openFindings);
  const allFindings = [...critic.findings, ...drift];
  const verdict = drift.length > 0 ? 'changes' : critic.verdict;
  const specStatus =
    verdict !== 'approve'
      ? 'draft'
      : hasStage(intentWorkflowFor(intent), 'spec_critic')
        ? 'in_review'
        : 'approved';
  const sha256 = hash(input.bodyMd);
  const round = await nextRound(deps.db, intent.id, SPEC_CRITIC_ROLE);

  const result = await deps.db.transaction(async (tx) => {
    const [versionRow] = await tx
      .select({ value: sql<number>`coalesce(max(${specs.version}), 0)` })
      .from(specs)
      .where(eq(specs.intentId, intent.id));
    await tx
      .update(specs)
      .set({ status: 'superseded' })
      .where(and(eq(specs.intentId, intent.id), ne(specs.status, 'superseded')));
    const [spec] = await tx
      .insert(specs)
      .values({
        intentId: intent.id,
        version: Number(versionRow?.value ?? 0) + 1,
        bodyMd: input.bodyMd,
        status: specStatus,
        sha256,
        jobId: jobId ?? null,
      })
      .returning();
    if (!spec) throw new Error('spec insert returned no row');
    const requirementRows =
      critic.parsed.acRows.length === 0
        ? []
        : await tx
            .insert(requirements)
            .values(
              critic.parsed.acRows.map((row) => ({
                specId: spec.id,
                acId: row.acId,
                text: row.text,
                kind: row.kind,
              })),
            )
            .returning();
    const requirementByAc = new Map(requirementRows.map((row) => [row.acId, row.id]));
    const dodInput = critic.parsed.dodRows.flatMap((row) => {
      const requirementId = requirementByAc.get(row.acId);
      return requirementId === undefined
        ? []
        : [{ requirementId, testRef: row.testRef, probe: row.probe }];
    });
    const dodRowRows =
      dodInput.length === 0 ? [] : await tx.insert(dodRows).values(dodInput).returning();
    await tx
      .update(findings)
      .set({ status: 'closed' })
      .where(
        and(
          eq(findings.intentId, intent.id),
          eq(findings.role, SPEC_CRITIC_ROLE),
          eq(findings.status, 'open'),
        ),
      );
    const findingRows =
      allFindings.length === 0
        ? []
        : await tx
            .insert(findings)
            .values(
              allFindings.map((item) => ({
                intentId: intent.id,
                role: SPEC_CRITIC_ROLE,
                acId: item.acId ?? null,
                class: item.class,
                severity: item.severity,
                requirement: item.requirement,
                evidence: item.evidence ?? null,
                requiredChange: item.requiredChange ?? null,
                round,
                status: 'open' as const,
              })),
            )
            .returning();
    return { spec, requirementRows, dodRowRows, findingRows };
  });

  for (const finding of result.findingRows) {
    deps.events.publish({
      type: 'finding.created',
      projectId: intent.projectId,
      data: {
        id: finding.id,
        intentId: intent.id,
        class: finding.class,
        severity: finding.severity,
        acId: finding.acId,
      },
    });
  }
  if (intent.status === 'clarifying') {
    await transitionIntent(deps, actor, intent, 'specified');
  } else if (intent.status === 'critiqued') {
    await transitionIntent(deps, actor, intent, 'specified');
  } else {
    publishIntent(deps, intent);
  }
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.spec.submit',
    target: intent.id,
    meta: { version: result.spec.version, verdict, findings: result.findingRows.length },
  });
  const projectFields = await requirementProjectFields(deps.db, intent.id);
  const requirementById = new Map(result.requirementRows.map((row) => [row.id, row]));
  return {
    spec: toSpecDto(result.spec),
    requirements: result.requirementRows.map((row) =>
      toRequirementDto(row, requirementProjectFieldsOf(row.acId, projectFields)),
    ),
    dodRows: result.dodRowRows.map((row) =>
      toDodRowDto(
        row,
        requirementProjectFieldsOf(requirementById.get(row.requirementId)?.acId ?? '', projectFields),
      ),
    ),
    findings: result.findingRows.map(toFindingDto),
    verdict,
  };
}

export async function submitPlan(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  plan: Plan,
): Promise<{ readonly plan: Plan; readonly findings: readonly FindingRow[] }> {
  if (!['critiqued', 'specified', 'planned'].includes(intent.status)) {
    throw new HttpError('CONFLICT', `A plan cannot be submitted while the intent is ${intent.status}`);
  }
  const spec = await latestSpecRow(deps.db, intent.id);
  if (!spec) throw new HttpError('CONFLICT', 'A spec is required before a plan');
  const requirementRows = await deps.db.select().from(requirements).where(eq(requirements.specId, spec.id));
  const acIds = new Set(requirementRows.map((row) => row.acId));
  const dodContext = await deps.db
    .select({ acId: requirements.acId, testRef: dodRows.testRef })
    .from(dodRows)
    .innerJoin(requirements, eq(dodRows.requirementId, requirements.id))
    .where(eq(requirements.specId, spec.id));
  const scope = await intentScopeProjects(deps.db, intent.id);
  const draft = validatePlan(plan, acIds, scope, intent.workflowId ?? undefined, {
    dodRows: dodContext,
  });

  await writeArtifact(deps.db, { intentId: intent.id, kind: PLAN_ARTIFACT, meta: { ...plan } });
  const round = await nextRound(deps.db, intent.id, PLAN_CRITIC_ROLE);
  await deps.db
    .update(findings)
    .set({ status: 'closed' })
    .where(
      and(
        eq(findings.intentId, intent.id),
        eq(findings.role, PLAN_CRITIC_ROLE),
        eq(findings.status, 'open'),
      ),
    );
  const findingRows =
    draft.length === 0
      ? []
      : await deps.db
          .insert(findings)
          .values(
            draft.map((item) => ({
              intentId: intent.id,
              role: PLAN_CRITIC_ROLE,
              acId: item.acId ?? null,
              class: item.class,
              severity: item.severity,
              requirement: item.requirement,
              evidence: item.evidence ?? null,
              requiredChange: item.requiredChange ?? null,
              round,
              status: 'open' as const,
            })),
          )
          .returning();
  for (const finding of findingRows) {
    deps.events.publish({
      type: 'finding.created',
      projectId: intent.projectId,
      data: { id: finding.id, intentId: intent.id, class: finding.class, severity: finding.severity },
    });
  }
  if (draft.length === 0 && (intent.status === 'critiqued' || intent.status === 'specified')) {
    await transitionIntent(deps, actor, intent, 'planned');
  } else {
    publishIntent(deps, intent);
  }
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.plan.submit',
    target: intent.id,
    meta: { tasks: plan.tasks.length, findings: findingRows.length },
  });
  return { plan, findings: findingRows };
}

const lockIntentStatus = async (
  tx: DatabaseTransaction,
  intentId: string,
): Promise<IntentStatus> => {
  const locked = await tx.execute<{ id: string; status: string }>(
    sql`select id, status from intents where id = ${intentId} for update`,
  );
  const row = locked.rows[0];
  if (row === undefined) throw new HttpError('NOT_FOUND', 'Intent not found');
  return row.status as IntentStatus;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const batchFilter = (batchId: string) =>
  UUID_PATTERN.test(batchId)
    ? or(eq(escalations.batchId, batchId), and(isNull(escalations.batchId), eq(escalations.id, batchId)))
    : eq(escalations.batchId, batchId);

const isQuestionBatch = (input: CreateEscalationInput | QuestionBatch): input is QuestionBatch =>
  'batchId' in input;

const questionValues = (
  intentId: string,
  question: CreateEscalationInput,
  batch: { readonly batchId: string; readonly kind: QuestionKind; readonly position: number },
): typeof escalations.$inferInsert => ({
  intentId,
  batchId: batch.batchId,
  kind: batch.kind,
  position: batch.position,
  stage: question.stage,
  question: question.question,
  context: question.context,
  options: question.options,
  recommendation: question.recommendation ?? null,
  defaultOption: question.defaultOption,
});

const publishBatchEvent = (
  deps: IntentDeps,
  intent: IntentRow,
  status: 'created' | 'answered' | 'expired',
  batchId: string,
  questionIds: readonly string[],
): void => {
  deps.events.publish({
    type: status === 'created' ? 'question.batch_created' : 'question.batch_answered',
    projectId: intent.projectId,
    workspaceId: intent.workspaceId,
    data: {
      batchId,
      questionIds: [...questionIds],
      intentId: intent.id,
      ...(status === 'created' ? {} : { status }),
    },
  });
};

const notifyCreatedQuestions = async (
  deps: IntentDeps,
  intent: IntentRow,
  actor: Actor,
  rows: readonly EscalationRow[],
): Promise<void> => {
  if (intent.projectId === null) return;
  for (const row of rows) {
    await notifyEscalationCreated(deps, {
      escalationId: row.id,
      intentId: intent.id,
      projectId: intent.projectId,
      title: intent.title,
      actorUserId: actor.id,
    });
  }
};

const projectIdsForKeys = async (
  tx: DatabaseTransaction,
  workspaceId: string | null,
  keys: readonly string[],
): Promise<readonly string[]> => {
  if (workspaceId === null) {
    throw new HttpError('VALIDATION', 'The intent has no workspace to scope');
  }
  if (keys.length === 0) return [];
  const rows = await tx
    .select({ id: projects.id, key: projects.key })
    .from(projects)
    .where(
      and(
        inArray(projects.key, [...keys]),
        eq(projects.workspaceId, workspaceId),
        isNull(projects.archivedAt),
      ),
    );
  const byKey = new Map(rows.map((row) => [row.key, row.id]));
  const unknown = keys.filter((key) => !byKey.has(key));
  if (unknown.length > 0) {
    throw new HttpError('VALIDATION', 'Every project key must name a project of the intent workspace', {
      unknown,
    });
  }
  return keys.flatMap((key) => {
    const id = byKey.get(key);
    return id === undefined ? [] : [id];
  });
};

const replaceIntentScope = async (
  tx: DatabaseTransaction,
  intentId: string,
  projectIds: readonly string[],
): Promise<void> => {
  const partition = await captureScopeGroups(tx, intentId);
  await tx.delete(intentProjects).where(eq(intentProjects.intentId, intentId));
  if (projectIds.length > 0) {
    await tx.insert(intentProjects).values(
      projectIds.map((projectId, position) => ({
        intentId,
        projectId,
        position,
      })),
    );
  }
  await tx
    .update(intents)
    .set({ projectId: projectIds[0] ?? null })
    .where(eq(intents.id, intentId));
  await reconcileScopeGroups(tx, intentId, projectIds, partition);
};

interface AnswerPlan {
  readonly row: EscalationRow;
  readonly answer: string;
  readonly answerOption: string | null;
  readonly answerCustom: string | null;
  readonly note: string | null;
  readonly status: 'accepted' | 'provisional';
  readonly rationale: string | null;
  readonly evidence: string;
  readonly alternatives: readonly string[];
  readonly projectIds: readonly string[] | null;
}

const alternativeLabels = (row: EscalationRow, excluded?: string): readonly string[] =>
  row.options.filter((item) => item.id !== excluded).map((item) => item.label);

const planAnswer = async (
  tx: DatabaseTransaction,
  intent: IntentRow,
  row: EscalationRow,
  choice: BatchAnswerChoice,
  batchId: string,
): Promise<AnswerPlan> => {
  const kind = row.kind ?? 'decision';
  const optionOf = (id: string | null | undefined): EscalationOption | undefined =>
    id === null || id === undefined ? undefined : row.options.find((item) => item.id === id);
  if (kind === 'scope') {
    if (choice.customAnswer !== undefined || choice.unsure !== undefined) {
      throw new HttpError('VALIDATION', 'A scope question takes projectKeys or a scope option');
    }
    let projectKeys: readonly string[];
    let answerOption: string | null = null;
    if (choice.optionId !== undefined) {
      const option = optionOf(choice.optionId);
      if (option === undefined) {
        throw new HttpError('VALIDATION', 'Unknown escalation option', {
          options: row.options.map((item) => item.id),
        });
      }
      if (option.projectKeys === undefined) {
        throw new HttpError('VALIDATION', 'The scope option carries no projectKeys', {
          options: row.options.map((item) => item.id),
        });
      }
      projectKeys = option.projectKeys;
      answerOption = option.id;
    } else if (choice.projectKeys !== undefined) {
      projectKeys = choice.projectKeys;
    } else {
      throw new HttpError('VALIDATION', 'A scope question takes projectKeys or a scope option');
    }
    if (new Set(projectKeys).size !== projectKeys.length) {
      throw new HttpError('VALIDATION', 'A project appears twice in the scope', {
        duplicates: projectKeys,
      });
    }
    const projectIds = await projectIdsForKeys(tx, intent.workspaceId, projectKeys);
    const answer = projectKeys.length === 0 ? 'no projects' : projectKeys.join(', ');
    return {
      row,
      answer,
      answerOption,
      answerCustom: null,
      note: choice.note ?? null,
      status: 'accepted',
      rationale: choice.note ?? null,
      evidence: `escalation:${row.id}`,
      alternatives: alternativeLabels(row),
      projectIds,
    };
  }
  if (choice.projectKeys !== undefined) {
    throw new HttpError('VALIDATION', 'A decision question takes optionId, customAnswer or unsure');
  }
  if (choice.optionId !== undefined) {
    const option = optionOf(choice.optionId);
    if (option === undefined) {
      throw new HttpError('VALIDATION', 'Unknown escalation option', {
        options: row.options.map((item) => item.id),
      });
    }
    return {
      row,
      answer: option.label,
      answerOption: option.id,
      answerCustom: null,
      note: choice.note ?? null,
      status: 'accepted',
      rationale: choice.note ?? null,
      evidence: `escalation:${row.id}`,
      alternatives: alternativeLabels(row, option.id),
      projectIds: null,
    };
  }
  if (choice.customAnswer !== undefined) {
    const answer = choice.customAnswer.trim();
    if (answer.length === 0) throw new HttpError('VALIDATION', 'A custom answer is required');
    return {
      row,
      answer,
      answerOption: 'custom',
      answerCustom: answer,
      note: choice.note ?? null,
      status: 'accepted',
      rationale: choice.note ?? null,
      evidence: `escalation:${row.id}`,
      alternatives: alternativeLabels(row),
      projectIds: null,
    };
  }
  const recommended = row.recommendation === null ? undefined : optionOf(row.recommendation);
  const chosen = recommended ?? optionOf(row.defaultOption);
  const answerOption = chosen?.id ?? row.defaultOption;
  return {
    row,
    answer: chosen?.label ?? row.defaultOption,
    answerOption,
    answerCustom: null,
    note: choice.note ?? null,
    status: 'provisional',
    rationale: 'unsure',
    evidence: `unsure:${batchId}`,
    alternatives: alternativeLabels(row, answerOption),
    projectIds: null,
  };
};

class SkipExpiryBatch extends Error {}

export async function expireDueEscalations(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<readonly EscalationRow[]> {
  const now = deps.now();
  const cutoff = new Date(now.getTime() - ESCALATION_TTL_MS);
  const expiredBatches = await deps.db.transaction(async (tx) => {
    const status = await lockIntentStatus(tx, intent.id);
    if (isTerminalStatus(status)) return [];
    const due = await tx
      .select()
      .from(escalations)
      .where(
        and(
          eq(escalations.intentId, intent.id),
          eq(escalations.status, 'open'),
          lt(escalations.createdAt, cutoff),
        ),
      );
    const groups = new Map<string, EscalationRow[]>();
    for (const row of due) {
      const batchId = row.batchId ?? row.id;
      const group = groups.get(batchId);
      if (group === undefined) groups.set(batchId, [row]);
      else group.push(row);
    }
    const batches: { readonly batchId: string; readonly rows: EscalationRow[] }[] = [];
    for (const [batchId, rows] of groups) {
      try {
        const updatedRows = await tx.transaction(async (batchTx) => {
          const updated: EscalationRow[] = [];
          for (const row of rows) {
            const option = row.options.find((item) => item.id === row.defaultOption);
            const decision = await resolveDecision(
              { db: batchTx, now: deps.now },
              {
                workspaceId: intent.workspaceId,
                projectId: intent.projectId,
                intentId: intent.id,
                question: row.question,
                answer: option?.label ?? row.defaultOption,
                status: 'provisional',
                authorKind: 'system',
                authorId: 'system:escalation-expiry',
                rationale: 'Escalation timed out; the default option was applied',
                evidence: `timeout:${batchId}`,
              },
            );
            const [rowUpdated] = await batchTx
              .update(escalations)
              .set({
                status: 'expired',
                answerOption: row.defaultOption,
                answerNote: 'Expired: the default option was applied as a provisional decision',
                answeredAt: now,
                decisionId: decision.id,
              })
              .where(and(eq(escalations.id, row.id), eq(escalations.status, 'open')))
              .returning();
            if (rowUpdated === undefined) throw new SkipExpiryBatch(batchId);
            updated.push(rowUpdated);
          }
          return updated;
        });
        batches.push({ batchId, rows: updatedRows });
      } catch (error: unknown) {
        if (!(error instanceof SkipExpiryBatch)) throw error;
      }
    }
    return batches;
  });
  const expired = expiredBatches.flatMap((batch) => batch.rows);
  if (expired.length === 0) return expired;
  for (const batch of expiredBatches) {
    publishBatchEvent(deps, intent, 'expired', batch.batchId, batch.rows.map((row) => row.id));
    await recordAudit(deps.db, {
      actorKind: auditActorKind(actor),
      actorId: actor.id,
      action: 'intent.escalation.expire',
      target: intent.id,
      meta: { batchId: batch.batchId },
    });
    for (const row of batch.rows) await notifyEscalationResolved(deps, row.id);
  }
  publishIntent(deps, intent);
  return expired;
}

export async function storeQuestionBatch(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: CreateEscalationInput | QuestionBatch,
): Promise<readonly EscalationRow[]> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  if (!isQuestionBatch(input)) return [await escalate(deps, actor, intent, input)];
  const batch = input;
  const questions = batch.questions;
  for (const question of questions) {
    const problems = escalationCardProblems(question);
    if (problems.length > 0) throw new HttpError('VALIDATION', 'Invalid escalation card', { problems });
  }
  const created = await deps.db.transaction(async (tx) => {
    const status = await lockIntentStatus(tx, intent.id);
    if (isTerminalStatus(status)) throw new HttpError('CONFLICT', `Intent is ${status}`);
    const [existing] = await tx
      .select({ id: escalations.id })
      .from(escalations)
      .where(and(eq(escalations.intentId, intent.id), eq(escalations.batchId, batch.batchId)))
      .limit(1);
    if (existing !== undefined) return [];
    return tx
      .insert(escalations)
      .values(
        questions.map((question, position) =>
          questionValues(intent.id, question, {
            batchId: batch.batchId,
            kind: question.kind,
            position,
          }),
        ),
      )
      .returning();
  });
  const first = created[0];
  if (first === undefined) return created;
  publishBatchEvent(
    deps,
    intent,
    'created',
    first.batchId ?? first.id,
    created.map((row) => row.id),
  );
  await notifyCreatedQuestions(deps, intent, actor, created);
  return created;
}

export async function escalate(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: CreateEscalationInput,
): Promise<EscalationRow> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  const problems = escalationCardProblems(input);
  if (problems.length > 0) throw new HttpError('VALIDATION', 'Invalid escalation card', { problems });
  const created = await deps.db.transaction(async (tx) => {
    const status = await lockIntentStatus(tx, intent.id);
    if (isTerminalStatus(status)) throw new HttpError('CONFLICT', `Intent is ${status}`);
    const existing = await tx
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intent.id));
    const repeated = existing.find((row) => sameQuestion(row.question, input.question));
    if (repeated !== undefined) {
      throw new HttpError('CONFLICT', `The question was already asked (${repeated.status})`, {
        escalationId: repeated.id,
      });
    }
    const id = randomUUID();
    const [row] = await tx
      .insert(escalations)
      .values({
        id,
        ...questionValues(intent.id, input, {
          batchId: id,
          kind: input.kind ?? 'decision',
          position: 0,
        }),
      })
      .returning();
    if (row === undefined) throw new Error('escalation insert returned no row');
    return row;
  });
  publishBatchEvent(deps, intent, 'created', created.id, [created.id]);
  publishIntent(deps, intent);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.escalate',
    target: intent.id,
    meta: { trigger: input.trigger, escalationId: created.id },
  });
  await notifyCreatedQuestions(deps, intent, actor, [created]);
  return created;
}

export async function answerQuestionBatch(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: AnswerBatchInput,
): Promise<IntentBatchAnswerResult> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  const outcome = await (async () => {
    try {
      return await deps.db.transaction(async (tx) => {
        const status = await lockIntentStatus(tx, intent.id);
        if (isTerminalStatus(status)) throw new HttpError('CONFLICT', `Intent is ${status}`);
        const rows = await tx
          .select()
          .from(escalations)
          .where(and(eq(escalations.intentId, intent.id), batchFilter(input.batchId)))
          .orderBy(asc(escalations.position), asc(escalations.id));
        if (rows.length === 0) throw new HttpError('NOT_FOUND', 'Question batch not found');
        const expired = rows.filter((row) => row.status === 'expired');
        const resolved = rows.filter((row) => row.status !== 'open');
        if (resolved.length > 0) {
          if (expired.length === rows.length) {
            throw new HttpError(
              'ESCALATION_EXPIRED',
              'The question batch expired; its defaults were applied',
              { decisionIds: expired.map((row) => row.decisionId) },
            );
          }
          throw new HttpError('CONFLICT', 'The question batch is already resolved', {
            answered: resolved.map((row) => row.id),
          });
        }
        const choices = new Map<string, BatchAnswerChoice>();
        const duplicate: string[] = [];
        for (const choice of input.answers) {
          if (choices.has(choice.escalationId)) duplicate.push(choice.escalationId);
          else choices.set(choice.escalationId, choice);
        }
        const openIds = rows.map((row) => row.id);
        const openIdSet = new Set(openIds);
        const missing = openIds.filter((id) => !choices.has(id));
        const unknown = input.answers
          .map((choice) => choice.escalationId)
          .filter((id) => !openIdSet.has(id));
        if (missing.length > 0 || unknown.length > 0 || duplicate.length > 0) {
          throw new HttpError('VALIDATION', 'Answer every open question of the batch once', {
            missing,
            unknown,
            duplicate,
          });
        }
        const plans: AnswerPlan[] = [];
        let scopeProjectIds: readonly string[] | null = null;
        for (const row of rows) {
          const choice = choices.get(row.id);
          if (choice === undefined) throw new HttpError('VALIDATION', 'An answer is missing');
          const plan = await planAnswer(tx, intent, row, choice, input.batchId);
          plans.push(plan);
          if (plan.projectIds !== null) scopeProjectIds = plan.projectIds;
        }
        if (scopeProjectIds !== null) {
          await replaceIntentScope(tx, intent.id, scopeProjectIds);
        }
        const answers: { readonly row: EscalationRow; readonly decision: DecisionRow }[] = [];
        for (const plan of plans) {
          const decision = await resolveDecision(
            { db: tx, now: deps.now },
            {
              workspaceId: intent.workspaceId,
              projectId: intent.projectId,
              intentId: intent.id,
              question: plan.row.question,
              answer: plan.answer,
              status: plan.status,
              authorKind: 'user',
              authorId: actor.id,
              rationale: plan.rationale,
              alternatives: plan.alternatives,
              evidence: plan.evidence,
            },
          );
          const [updated] = await tx
            .update(escalations)
            .set({
              status: 'answered',
              answerOption: plan.answerOption,
              answerCustom: plan.answerCustom,
              answerNote: plan.note,
              answeredBy: actor.id,
              answeredAt: deps.now(),
              decisionId: decision.id,
            })
            .where(and(eq(escalations.id, plan.row.id), eq(escalations.status, 'open')))
            .returning();
          if (updated === undefined) {
            throw new HttpError('CONFLICT', 'A question of the batch was resolved concurrently', {
              answered: [plan.row.id],
            });
          }
          answers.push({ row: updated, decision });
        }
        return answers;
      });
    } catch (error: unknown) {
      if (isPgUniqueViolation(error)) {
        throw new HttpError('CONFLICT', 'The intent scope was written concurrently');
      }
      throw error;
    }
  })();
  const currentIntent =
    (await deps.db.select().from(intents).where(eq(intents.id, intent.id)).limit(1))[0] ?? intent;
  for (const answer of outcome) {
    if (currentIntent.projectId === null) continue;
    try {
      await deps.memory.recordDecision({
        projectId: currentIntent.projectId,
        intentId: currentIntent.id,
        decisionId: answer.decision.id,
        question: answer.decision.question,
        answer: answer.decision.answer,
        rationale: answer.decision.rationale,
        status: answer.decision.status,
      });
    } catch (error: unknown) {
      deps.logger?.warn({ err: error }, 'memory decision write failed');
    }
  }
  publishBatchEvent(
    deps,
    currentIntent,
    'answered',
    input.batchId,
    outcome.map((answer) => answer.row.id),
  );
  publishIntent(deps, currentIntent);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.questions.answer',
    target: intent.id,
    meta: { batchId: input.batchId, count: outcome.length },
  });
  for (const answer of outcome) await notifyEscalationResolved(deps, answer.row.id);
  const scopeKeys = await intentProjectKeys(deps.db, [intent.id]);
  return {
    batchId: input.batchId,
    answers: outcome.map((answer) => ({
      escalation: toEscalationDto(answer.row),
      decision: toDecisionDto(answer.decision, scopeKeys.get(intent.id) ?? []),
    })),
  };
}

export async function answerEscalation(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: AnswerIntentInput,
): Promise<IntentAnswerResult> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  const answered = await deps.db.transaction(async (tx) => {
    const status = await lockIntentStatus(tx, intent.id);
    if (isTerminalStatus(status)) throw new HttpError('CONFLICT', `Intent is ${status}`);
    const [escalation] = await tx
      .select()
      .from(escalations)
      .where(and(eq(escalations.id, input.escalationId), eq(escalations.intentId, intent.id)))
      .limit(1);
    if (escalation === undefined) throw new HttpError('NOT_FOUND', 'Escalation not found');
    if (escalation.status === 'expired') {
      throw new HttpError('ESCALATION_EXPIRED', 'Escalation expired; its default was applied', {
        decisionId: escalation.decisionId,
      });
    }
    if (escalation.status !== 'open') {
      throw new HttpError('CONFLICT', `Escalation is ${escalation.status}`, {
        answered: [escalation.id],
      });
    }
    const choice: BatchAnswerChoice =
      input.customAnswer !== undefined
        ? {
            escalationId: escalation.id,
            customAnswer: input.customAnswer,
            ...(input.note === undefined ? {} : { note: input.note }),
          }
        : {
            escalationId: escalation.id,
            optionId: input.optionId ?? '',
            ...(input.note === undefined ? {} : { note: input.note }),
          };
    const plan = await planAnswer(
      tx,
      intent,
      escalation,
      choice,
      escalation.batchId ?? escalation.id,
    );
    if (plan.projectIds !== null) await replaceIntentScope(tx, intent.id, plan.projectIds);
    const decision = await resolveDecision(
      { db: tx, now: deps.now },
      {
        workspaceId: intent.workspaceId,
        projectId: intent.projectId,
        intentId: intent.id,
        question: escalation.question,
        answer: plan.answer,
        status: plan.status,
        authorKind: 'user',
        authorId: actor.id,
        rationale: plan.rationale,
        alternatives: plan.alternatives,
        evidence: plan.evidence,
      },
    );
    const [updated] = await tx
      .update(escalations)
      .set({
        status: 'answered',
        answerOption: plan.answerOption,
        answerCustom: plan.answerCustom,
        answerNote: plan.note,
        answeredBy: actor.id,
        answeredAt: deps.now(),
        decisionId: decision.id,
        ...(escalation.batchId === null ? { batchId: escalation.id } : {}),
        ...(escalation.kind === null ? { kind: 'decision' as const } : {}),
        position: escalation.position,
      })
      .where(and(eq(escalations.id, escalation.id), eq(escalations.status, 'open')))
      .returning();
    if (updated === undefined) throw new HttpError('CONFLICT', 'Escalation was resolved concurrently');
    return { escalation: updated, decision };
  }).catch((error: unknown) => {
    if (isPgUniqueViolation(error)) {
      throw new HttpError('CONFLICT', 'The intent scope was written concurrently');
    }
    throw error;
  });
  const currentIntent =
    (await deps.db.select().from(intents).where(eq(intents.id, intent.id)).limit(1))[0] ?? intent;
  if (currentIntent.projectId !== null) {
    try {
      await deps.memory.recordDecision({
        projectId: currentIntent.projectId,
        intentId: currentIntent.id,
        decisionId: answered.decision.id,
        question: answered.decision.question,
        answer: answered.decision.answer,
        rationale: answered.decision.rationale,
        status: answered.decision.status,
      });
    } catch (error: unknown) {
      deps.logger?.warn({ err: error }, 'memory decision write failed');
    }
  }
  publishBatchEvent(deps, currentIntent, 'answered', answered.escalation.batchId ?? answered.escalation.id, [
    answered.escalation.id,
  ]);
  publishIntent(deps, currentIntent);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.escalation.answer',
    target: intent.id,
    meta: { escalationId: answered.escalation.id, decisionId: answered.decision.id },
  });
  await notifyEscalationResolved(deps, answered.escalation.id);
  const scopeKeys = await intentProjectKeys(deps.db, [intent.id]);
  return {
    escalation: toEscalationDto(answered.escalation),
    decision: toDecisionDto(answered.decision, scopeKeys.get(intent.id) ?? []),
  };
}

export async function submitFindings(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: SubmitFindingsInput,
): Promise<readonly FindingRow[]> {
  const unsupported = input.findings.filter(
    (item) => item.severity === 'blocking' && item.evidence === undefined,
  );
  if (unsupported.length > 0) {
    throw new HttpError('VALIDATION', 'A blocking finding needs evidence', {
      requirements: unsupported.map((item) => item.requirement),
    });
  }
  const job = input.jobId === undefined ? null : await requireJob(deps.db, input.jobId, intent.id);
  const stageId = job?.stageId ?? null;
  const result = await deps.db.transaction(async (tx) => {
    // Two lenses in one review pass report findings concurrently. Serialize on the stage, merge
    // the same AC and class, and keep one record per finding for the whole pass.
    if (stageId !== null) {
      await tx.select({ id: stages.id }).from(stages).where(eq(stages.id, stageId)).for('update');
    }
    const existingRows =
      stageId === null
        ? []
        : await tx
            .select({ finding: findings })
            .from(findings)
            .innerJoin(jobs, eq(jobs.id, findings.jobId))
            .where(
              and(
                eq(findings.intentId, intent.id),
                eq(findings.role, input.role),
                eq(jobs.stageId, stageId),
                inArray(findings.status, ['open', 'carried']),
              ),
            );
    const byKey = new Map<string, FindingRow>();
    for (const row of existingRows) {
      const key = findingDedupeKey(row.finding.acId, row.finding.class);
      if (key !== null) byKey.set(key, row.finding);
    }
    const rowsById = new Map<string, FindingRow>();
    const created: FindingRow[] = [];
    const round = await nextRound(tx, intent.id, input.role);
    for (const item of input.findings) {
      const key = findingDedupeKey(item.acId, item.class);
      const existing = key === null ? undefined : byKey.get(key);
      if (existing !== undefined) {
        let row = existing;
        if (existing.severity === 'nit' && item.severity === 'blocking') {
          const [updated] = await tx
            .update(findings)
            .set({
              severity: 'blocking',
              evidence: item.evidence ?? existing.evidence,
              requiredChange: item.requiredChange ?? existing.requiredChange,
            })
            .where(eq(findings.id, existing.id))
            .returning();
          if (updated !== undefined) {
            row = updated;
            if (key !== null) byKey.set(key, updated);
          }
        }
        rowsById.set(row.id, row);
        continue;
      }
      const [row] = await tx
        .insert(findings)
        .values({
          intentId: intent.id,
          jobId: input.jobId ?? null,
          role: input.role,
          acId: item.acId ?? null,
          class: item.class,
          severity: item.severity,
          requirement: item.requirement,
          evidence: item.evidence ?? null,
          requiredChange: item.requiredChange ?? null,
          round,
          status: 'open' as const,
        })
        .returning();
      if (row === undefined) throw new Error('finding insert returned no row');
      created.push(row);
      rowsById.set(row.id, row);
      if (key !== null) byKey.set(key, row);
    }
    return { rows: [...rowsById.values()], created };
  });
  for (const finding of result.created) {
    deps.events.publish({
      type: 'finding.created',
      projectId: intent.projectId,
      data: {
        id: finding.id,
        intentId: intent.id,
        class: finding.class,
        severity: finding.severity,
        acId: finding.acId,
      },
    });
  }
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.findings.submit',
    target: intent.id,
    meta: {
      role: input.role,
      count: result.created.length,
      merged: input.findings.length - result.created.length,
    },
  });
  return result.rows;
}

async function requireJob(db: Database, jobId: string, intentId: string): Promise<JobRow> {
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.intentId, intentId)))
    .limit(1);
  if (!job) throw new HttpError('NOT_FOUND', 'Job not found');
  return job;
}

async function reviewedArtifactSha(
  db: Database,
  job: JobRow,
  intentId: string,
): Promise<string | null> {
  const payload = JobPayloadSchema.safeParse(job.payload);
  const taskId = payload.success ? payload.data.taskId : undefined;
  if (taskId === undefined) return null;
  const [row] = await db
    .select({ sha256: artifacts.sha256 })
    .from(artifacts)
    .where(and(eq(artifacts.intentId, intentId), eq(artifacts.kind, `diff_summary:${taskId}`)))
    .limit(1);
  return row?.sha256 ?? null;
}

async function researchArtifactSha(db: Database, intentId: string): Promise<string | null> {
  const [row] = await db
    .select({ sha256: artifacts.sha256 })
    .from(artifacts)
    .where(and(eq(artifacts.intentId, intentId), eq(artifacts.kind, 'research')))
    .limit(1);
  return row?.sha256 ?? null;
}

export async function submitVerdict(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: SubmitVerdictInput,
): Promise<VerdictRow> {
  const job = await requireJob(deps.db, input.jobId, intent.id);
  const spec = await latestSpecRow(deps.db, intent.id);
  let expected: string | null;
  if (input.role === SPEC_CRITIC_ROLE) {
    if (!spec) throw new HttpError('CONFLICT', 'A spec is required before a verdict');
    expected = spec.sha256;
  } else {
    const payload = JobPayloadSchema.safeParse(job.payload);
    const taskId = payload.success ? payload.data.taskId : undefined;
    expected =
      taskId === undefined
        ? await researchArtifactSha(deps.db, intent.id)
        : await reviewedArtifactSha(deps.db, job, intent.id);
    if (expected === null) {
      throw new HttpError(
        'CONFLICT',
        taskId === undefined
          ? 'A review verdict needs the reviewed research report'
          : 'A review verdict needs the reviewed diff summary artifact',
        { jobId: job.id },
      );
    }
  }
  if (input.artifactSha256 !== undefined && input.artifactSha256 !== expected) {
    throw new HttpError('CONFLICT', 'Verdict is bound to a different artifact', { expected });
  }
  const sha256 = input.artifactSha256 ?? expected;
  // The spec critic is a single lens: its approve must not paper over its own open findings.
  // A review stage has several lenses; one lens approving while another still files a blocking
  // finding is normal, and the orchestrator refuses to pass that stage when the last lens votes.
  if (input.decision === 'approve' && input.role === SPEC_CRITIC_ROLE) {
    const open = await deps.db
      .select({ id: findings.id })
      .from(findings)
      .where(
        and(
          eq(findings.intentId, intent.id),
          eq(findings.status, 'open'),
          eq(findings.severity, 'blocking'),
        ),
      );
    if (open.length > 0) {
      throw new HttpError('CONFLICT', 'A spec cannot be approved with open blocking findings', {
        findingIds: open.map((row) => row.id),
      });
    }
  }
  const [countRow] = await deps.db
    .select({ value: sql<number>`count(*)` })
    .from(verdicts)
    .innerJoin(jobs, eq(verdicts.jobId, jobs.id))
    .where(and(eq(jobs.intentId, intent.id), eq(verdicts.role, input.role)));
  const [verdict] = await deps.db
    .insert(verdicts)
    .values({
      jobId: input.jobId,
      role: input.role,
      decision: input.decision,
      artifactSha256: sha256,
      round: Number(countRow?.value ?? 0) + 1,
    })
    .returning();
  if (!verdict) throw new Error('verdict insert returned no row');
  if (input.decision === 'approve') {
    if (spec !== null) {
      await deps.db.update(specs).set({ status: 'approved' }).where(eq(specs.id, spec.id));
      if (intent.status === 'specified') {
        await transitionIntent(deps, actor, intent, 'critiqued');
      } else {
        publishIntent(deps, intent);
      }
    } else {
      publishIntent(deps, intent);
    }
  } else {
    publishIntent(deps, intent);
  }
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.verdict.submit',
    target: intent.id,
    meta: { role: input.role, decision: input.decision, round: verdict.round },
  });
  return verdict;
}

export async function acceptIntent(deps: IntentDeps, actor: Actor, intent: IntentRow): Promise<IntentRow> {
  if (intent.status !== 'awaiting_acceptance') {
    throw new HttpError('CONFLICT', `Intent cannot be accepted while ${intent.status}`);
  }
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.accept',
    target: intent.id,
  });
  return transitionIntent(deps, actor, intent, 'accepted');
}

export async function reworkIntent(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  reason: string,
): Promise<IntentRow> {
  if (intent.status !== 'awaiting_acceptance') {
    throw new HttpError('CONFLICT', `Intent cannot be reworked while ${intent.status}`);
  }
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.rework',
    target: intent.id,
    meta: { reason },
  });
  return transitionIntent(deps, actor, intent, 'building');
}

export async function cancelIntent(deps: IntentDeps, actor: Actor, intent: IntentRow): Promise<IntentRow> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.cancel',
    target: intent.id,
  });
  return transitionIntent(deps, actor, intent, 'cancelled');
}

