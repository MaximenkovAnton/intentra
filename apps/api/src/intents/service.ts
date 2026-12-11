import type { Channels } from '../channels/service.js';
import { createHash } from 'node:crypto';
import { and, desc, eq, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import type {
  AnswerIntentInput,
  CreateEscalationInput,
  IntentAnswerResult,
  IntentCard,
  IntentPriority,
  IntentStatus,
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
import type { Database, QueryExecutor } from '../db/client.js';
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
  verdicts,
  type EscalationRow,
  type FindingRow,
  type IntentMessageRow,
  type IntentRow,
  type JobRow,
  type SpecRow,
  type VerdictRow,
} from '../db/schema.js';
import { HttpError } from '../errors.js';
import { anchorProjectId, intentProjectKeys } from './scope.js';
import { workflowForIntentKind } from '../workflows/catalog.js';
import { hasStage, intentWorkflowFor } from '../workflows/navigation.js';
import {
  ESCALATION_TTL_MS,
  escalationCardProblems,
  sameQuestion,
} from '../escalation/policy.js';
import { recordAudit } from '../services/audit.js';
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

async function nextRound(db: Database, intentId: string, role: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`coalesce(max(${findings.round}), 0)` })
    .from(findings)
    .where(and(eq(findings.intentId, intentId), eq(findings.role, role)));
  return Number(row?.value ?? 0) + 1;
}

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
  const dodRowRows =
    requirementIds.length === 0
      ? []
      : await db.select().from(dodRows).where(inArray(dodRows.requirementId, requirementIds));
  return {
    spec: toSpecDto(spec),
    requirements: requirementRows.map(toRequirementDto),
    dodRows: dodRowRows.map(toDodRowDto),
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
  const critic = critiqueSpec({
    bodyMd: input.bodyMd,
    testRefs: deps.testRefs ?? formatOnlyTestRefChecker,
    acceptedDecisions,
    supersededDecisions,
    plan,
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
  return {
    spec: toSpecDto(result.spec),
    requirements: result.requirementRows.map(toRequirementDto),
    dodRows: result.dodRowRows.map(toDodRowDto),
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
  const draft = validatePlan(plan, acIds);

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

export async function expireDueEscalations(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<readonly EscalationRow[]> {
  const now = deps.now();
  const cutoff = new Date(now.getTime() - ESCALATION_TTL_MS);
  const due = await deps.db
    .select()
    .from(escalations)
    .where(
      and(
        eq(escalations.intentId, intent.id),
        eq(escalations.status, 'open'),
        lt(escalations.createdAt, cutoff),
      ),
    );
  const expired: EscalationRow[] = [];
  for (const escalation of due) {
    const option = escalation.options.find((item) => item.id === escalation.defaultOption);
    const decision = await resolveDecision(
      { db: deps.db, now: deps.now },
      {
        workspaceId: intent.workspaceId,
        projectId: intent.projectId,
        intentId: intent.id,
        question: escalation.question,
        answer: option?.label ?? escalation.defaultOption,
        status: 'provisional',
        authorKind: 'system',
        authorId: 'system:escalation-expiry',
        rationale: 'Escalation timed out; the default option was applied',
        evidence: `timeout:${escalation.id}`,
      },
    );
    const [updated] = await deps.db
      .update(escalations)
      .set({
        status: 'expired',
        answerOption: escalation.defaultOption,
        answerNote: 'Expired: the default option was applied as a provisional decision',
        answeredAt: now,
        decisionId: decision.id,
      })
      .where(and(eq(escalations.id, escalation.id), eq(escalations.status, 'open')))
      .returning();
    if (!updated) continue;
    expired.push(updated);
    deps.events.publish({
      type: 'escalation.answered',
      projectId: intent.projectId,
      data: { id: updated.id, intentId: intent.id, status: 'expired', decisionId: decision.id },
    });
    await notifyEscalationResolved(deps, updated.id);
  }
  if (expired.length > 0) {
    publishIntent(deps, intent);
    await recordAudit(deps.db, {
      actorKind: auditActorKind(actor),
      actorId: actor.id,
      action: 'intent.escalation.expire',
      target: intent.id,
      meta: { count: expired.length },
    });
  }
  return expired;
}

export async function escalate(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: CreateEscalationInput,
): Promise<EscalationRow> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  await expireDueEscalations(deps, actor, intent);
  const problems = escalationCardProblems(input);
  if (problems.length > 0) throw new HttpError('VALIDATION', 'Invalid escalation card', { problems });
  const existing = await deps.db.select().from(escalations).where(eq(escalations.intentId, intent.id));
  const repeated = existing.find((row) => sameQuestion(row.question, input.question));
  if (repeated) {
    throw new HttpError('CONFLICT', `The question was already asked (${repeated.status})`, {
      escalationId: repeated.id,
    });
  }
  const [created] = await deps.db
    .insert(escalations)
    .values({
      intentId: intent.id,
      stage: input.stage,
      question: input.question,
      context: input.context,
      options: input.options,
      recommendation: input.recommendation ?? null,
      defaultOption: input.defaultOption,
    })
    .returning();
  if (!created) throw new Error('escalation insert returned no row');
  deps.events.publish({
    type: 'escalation.created',
    projectId: intent.projectId,
    data: { id: created.id, intentId: intent.id, stage: created.stage, question: created.question },
  });
  publishIntent(deps, intent);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.escalate',
    target: intent.id,
    meta: { trigger: input.trigger, escalationId: created.id },
  });
  await notifyEscalationCreated(deps, {
    escalationId: created.id,
    intentId: intent.id,
    projectId: anchorProjectId(intent),
    title: intent.title,
    actorUserId: actor.id,
  });
  return created;
}

export async function answerEscalation(
  deps: IntentDeps,
  actor: Actor,
  intent: IntentRow,
  input: AnswerIntentInput,
): Promise<IntentAnswerResult> {
  if (isTerminalStatus(intent.status)) throw new HttpError('CONFLICT', `Intent is ${intent.status}`);
  await expireDueEscalations(deps, actor, intent);
  const [escalation] = await deps.db
    .select()
    .from(escalations)
    .where(and(eq(escalations.id, input.escalationId), eq(escalations.intentId, intent.id)))
    .limit(1);
  if (!escalation) throw new HttpError('NOT_FOUND', 'Escalation not found');
  if (escalation.status === 'expired') {
    throw new HttpError('ESCALATION_EXPIRED', 'Escalation expired; its default was applied', {
      decisionId: escalation.decisionId,
    });
  }
  if (escalation.status !== 'open') throw new HttpError('CONFLICT', `Escalation is ${escalation.status}`);
  const custom = input.customAnswer;
  const optionId = input.optionId;
  if ((custom === undefined) === (optionId === undefined)) {
    throw new HttpError('VALIDATION', 'Exactly one of optionId or customAnswer is required');
  }
  let answer: string;
  let answerOption: string;
  let answerCustom: string | null;
  let alternatives: readonly string[];
  if (custom !== undefined) {
    answer = custom.trim();
    if (answer.length === 0) throw new HttpError('VALIDATION', 'A custom answer is required');
    answerOption = 'custom';
    answerCustom = answer;
    alternatives = escalation.options.map((item) => item.label);
  } else {
    const option = escalation.options.find((item) => item.id === optionId);
    if (!option) {
      throw new HttpError('VALIDATION', 'Unknown escalation option', {
        options: escalation.options.map((item) => item.id),
      });
    }
    answer = option.label;
    answerOption = option.id;
    answerCustom = null;
    alternatives = escalation.options
      .filter((item) => item.id !== optionId)
      .map((item) => item.label);
  }
  const decision = await resolveDecision(
    { db: deps.db, now: deps.now },
    {
      workspaceId: intent.workspaceId,
      projectId: intent.projectId,
      intentId: intent.id,
      question: escalation.question,
      answer,
      status: 'accepted',
      authorKind: 'user',
      authorId: actor.id,
      rationale: input.note ?? null,
      alternatives,
      evidence: `escalation:${escalation.id}`,
    },
  );
  const [updated] = await deps.db
    .update(escalations)
    .set({
      status: 'answered',
      answerOption,
      answerCustom,
      answerNote: input.note ?? null,
      answeredBy: actor.id,
      answeredAt: deps.now(),
      decisionId: decision.id,
    })
    .where(and(eq(escalations.id, escalation.id), eq(escalations.status, 'open')))
    .returning();
  if (!updated) throw new HttpError('CONFLICT', 'Escalation was resolved concurrently');
  if (intent.projectId !== null) {
    await deps.memory.recordDecision({
      projectId: intent.projectId,
      intentId: intent.id,
      decisionId: decision.id,
      question: decision.question,
      answer: decision.answer,
      rationale: decision.rationale,
      status: decision.status,
    });
  }
  deps.events.publish({
    type: 'escalation.answered',
    projectId: intent.projectId,
    data: { id: updated.id, intentId: intent.id, status: 'answered', decisionId: decision.id },
  });
  publishIntent(deps, intent);
  await recordAudit(deps.db, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: 'intent.escalation.answer',
    target: intent.id,
    meta: { escalationId: updated.id, decisionId: decision.id },
  });
  await notifyEscalationResolved(deps, updated.id);
  const scopeKeys = await intentProjectKeys(deps.db, [intent.id]);
  return {
    escalation: toEscalationDto(updated),
    decision: toDecisionDto(decision, scopeKeys.get(intent.id) ?? []),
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
  if (input.jobId !== undefined) await requireJob(deps.db, input.jobId, intent.id);
  const round = await nextRound(deps.db, intent.id, input.role);
  const rows = await deps.db
    .insert(findings)
    .values(
      input.findings.map((item) => ({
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
      })),
    )
    .returning();
  for (const finding of rows) {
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
    meta: { role: input.role, count: rows.length },
  });
  return rows;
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

