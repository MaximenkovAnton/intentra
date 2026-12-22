import { and, asc, desc, eq, inArray, isNotNull, isNull, like, or, sql } from 'drizzle-orm';
import {
  IntentCardSchema,
  PlanSchema,
  ResearchReportPathSchema,
  VerifyReportSchema,
  type IntentStatus,
  type JobPayload,
  type JobResultStatus,
  type Plan,
  type PlanTask,
  type StageKind,
  type VerifyReport,
  type WorkflowId,
} from '@intentra/contracts';
import { HttpError } from '../errors.js';
import { intentPromptAnchor, intentScopeProjects } from '../intents/scope.js';
import { notifyVerifyOutcome } from '../notifications/service.js';
import {
  artifacts,
  auditLog,
  decisions,
  findings,
  intentMessages,
  intents,
  projects,
  jobs,
  requirements,
  specs,
  stages,
  taskRuns,
  verdicts,
  type IntentRow,
  type JobRow,
  type FindingRow,
  type StageRow,
  type TaskRunRow,
} from '../db/schema.js';
import { applyVerifyReport } from '../intents/acceptance.js';
import { readArtifactMeta, writeArtifact } from '../intents/artifacts.js';
import {
  PLAN_CRITIC_ROLE,
  SPEC_CRITIC_ROLE,
  latestSpecRow,
  loadSpecBundle,
  publishIntent,
  readPlan,
  submitIntentCard,
  submitPlan,
  submitSpec,
  transitionIntent,
  type Actor,
} from '../intents/service.js';
import { recordAudit } from '../services/audit.js';
import { isTerminalStatus } from '../intents/state.js';
import { planChoices } from '../agents/choices.js';
import {
  assembleFrontOfficePrompt,
  assembleSpecCriticPrompt,
  assembleSpecWriterPrompt,
} from '../prompts/templates.js';
import {
  EMPTY_AGENT_CONTEXT,
  resolveJobAgent,
  withJobAgent,
  type JobAgentContext,
} from './agent-context.js';
import {
  buildPrompt,
  docsPrompt,
  documentReviewPrompt,
  planPrompt,
  reproducePrompt,
  researchPrompt,
  reviewPrompt,
  taskReproducePrompt,
  taskResearchPrompt,
  taskReviewers,
  testAuthoringPrompt,
  verifyPrompt,
  type BuildLinkView,
  type BuildWorkView,
  type ChangedFileView,
  type FindingView,
  type ResearchReportView,
  type ReviewVerdictView,
  type VerifyContextView,
} from './prompts.js';
import {
  latestVerifyJob,
  resolveRejectionRouting,
  verifyRejectionOf,
  type RejectionRouting,
  type VerifyJob,
  type VerifyRejection,
} from './verify.js';
import {
  hasStage,
  intentWorkflowFor,
  nextStageOf,
  stageBefore,
} from '../workflows/navigation.js';
import { taskReviewVariant, taskWorkflowStages, workflowForTaskId } from '../workflows/catalog.js';
import {
  DEFAULT_GATE_CRITERIA,
  INTENT_VERIFY_GATE_CRITERIA,
  REVIEW_ROLE,
  STAGE_LIMITS,
  VERIFY_ROLE,
} from './stages.js';
import {
  activeBuildStage,
  cancelStageJobs,
  carryOpenFindings,
  closeFindings,
  nextBuildAttempt,
  enqueueJob,
  failStageForJob,
  finishJob,
  finishStageRow,
  finishTaskRun,
  insertJob,
  insertStageRow,
  insertTaskRun,
  jobPayloadOf,
  latestTaskRuns,
  loadIntent,
  loadStage,
  MAX_JOB_ATTEMPTS,
  MAX_VERIFY_ROUNDS,
  publishJob,
  publishStage,
  retryOrBlock,
  startStageRow,
  taskRunOfJob,
  taskRunsOfStage,
  updateJobPayload,
  verifyRoundsInStage,
  type OrchestratorDeps,
} from './jobs.js';
import { escalationAnswers, loadCard, onDiscussResult } from './discussion.js';
import {
  executeStudy,
  StudyExecutionError,
  verifyStudyExecution,
  type StudyExecutionHandle,
} from '../study/execution.js';

const ORCHESTRATOR: Actor = { kind: 'system', id: 'orchestrator' };

// The anchor column can be null on an older intent whose scope lives in intent_projects; every
// prompt and notification resolves the first scope project instead of reading the anchor alone.
const promptAnchorOf = async (deps: OrchestratorDeps, intent: IntentRow): Promise<string> => {
  const anchor = await intentPromptAnchor(deps.db, intent);
  if (anchor === null) throw new HttpError('CONFLICT', 'Intent has no project scope');
  return anchor;
};

// A card with open questions sends the intake job back to the user instead of the spec stage.
// Each retry can ask every remaining question in one round, so three attempts are enough; after
// that the stage blocks and a human resume reopens the grill with the same questions.
const INTAKE_QUESTION_ATTEMPTS = 3;

// Every stage job gets its own worktree and branch off the intent branch, and the runner merges a
// successful job back; two tasks of one build then run at the same time without sharing a branch.
const payloadOf = (kind: StageKind, prompt: string, extra: Partial<JobPayload> = {}): JobPayload => ({
  kind,
  prompt,
  context: '',
  limits: { timeoutSeconds: 3600 },
  isolation: 'task',
  dependsOn: [],
  gateCriteria: [],
  ...extra,
});

const reload = async (deps: OrchestratorDeps, intentId: string): Promise<IntentRow> => {
  const intent = await loadIntent(deps.db, intentId);
  if (!intent) throw new HttpError('NOT_FOUND', 'Intent not found');
  return intent;
};

const advance = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  to: IntentStatus,
): Promise<IntentRow> => {
  if (intent.status === to) return intent;
  return transitionIntent(deps, ORCHESTRATOR, intent, to);
};

// Accepted decisions are project-wide; a provisional decision is only the default that replaced a
// timed-out question, so it stays scoped to the intent that asked it. Omitting provisional rows
// here left the timeout default recorded and never applied: the writer and the critic kept solving
// the same question the escalation had already answered.
const acceptedDecisions = async (
  deps: OrchestratorDeps,
  projectId: string,
  intentId: string,
): Promise<readonly { question: string; answer: string; status: 'accepted' | 'provisional' }[]> => {
  const rows = await deps.db
    .select({ question: decisions.question, answer: decisions.answer, status: decisions.status })
    .from(decisions)
    .where(
      and(
        eq(decisions.projectId, projectId),
        or(
          eq(decisions.status, 'accepted'),
          and(eq(decisions.status, 'provisional'), eq(decisions.intentId, intentId)),
        ),
      ),
    )
    .orderBy(desc(decisions.createdAt))
    .limit(5);
  return rows.flatMap((row) =>
    row.status === 'accepted' || row.status === 'provisional'
      ? [{ question: row.question, answer: row.answer, status: row.status }]
      : [],
  );
};

const acIdsOf = async (deps: OrchestratorDeps, intentId: string): Promise<readonly string[]> => {
  const spec = await latestSpecRow(deps.db, intentId);
  if (!spec) return [];
  const rows = await deps.db
    .select({ acId: requirements.acId })
    .from(requirements)
    .where(eq(requirements.specId, spec.id));
  return rows.map((row) => row.acId);
};

const latestSpecMd = async (deps: OrchestratorDeps, intentId: string): Promise<string | null> => {
  const bundle = await loadSpecBundle(deps.db, intentId);
  return bundle?.spec.bodyMd ?? null;
};

const latestInvestigation = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<string | null> => {
  const reproduce = await readArtifactMeta(deps.db, intentId, 'reproduce');
  const meta = reproduce ?? (await readArtifactMeta(deps.db, intentId, 'research'));
  const summary = meta?.summary;
  return typeof summary === 'string' && summary.trim() !== '' ? summary.trim() : null;
};

interface IntakePromptOptions {
  readonly openQuestions?: readonly string[];
}

const intakePrompt = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  agentSection: string,
  options: IntakePromptOptions = {},
): Promise<string> => {
  const projectId = await promptAnchorOf(deps, intent);
  const [messages, resolved, card, scoped] = await Promise.all([
    deps.db
      .select({ role: intentMessages.role, body: intentMessages.body })
      .from(intentMessages)
      .where(eq(intentMessages.intentId, intent.id))
      .orderBy(desc(intentMessages.createdAt))
      .limit(20),
    escalationAnswers(deps, intent.id),
    loadCard(deps, intent.id),
    intentScopeProjects(deps.db, intent.id),
  ]);
  const open = options.openQuestions ?? [];
  const scopeRows =
    scoped.length > 0
      ? scoped.map((project) => ({ key: project.key, name: project.name }))
      : await deps.db
          .select({ key: projects.key, name: projects.name })
          .from(projects)
          .where(eq(projects.id, projectId))
          .limit(1);
  const workspaceProjects =
    intent.workspaceId === null
      ? undefined
      : await deps.db
          .select({ key: projects.key, name: projects.name })
          .from(projects)
          .where(and(eq(projects.workspaceId, intent.workspaceId), isNull(projects.archivedAt)))
          .orderBy(asc(projects.key));
  return assembleFrontOfficePrompt(deps.memory, {
    projectId,
    intentId: intent.id,
    title: intent.title,
    statement: intent.statement,
    ...(workspaceProjects === undefined ? {} : { workspaceProjects }),
    currentScope: scopeRows,
    messages: messages.toReversed(),
    resolvedQuestions: resolved,
    ...(card === null ? {} : { previousCard: card }),
    ...(open.length === 0 ? {} : { openQuestions: open }),
    agentSection,
  });
};

const intakePayload = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: IntakePromptOptions = {},
): Promise<JobPayload> => {
  const agent = await resolveJobAgent(deps, { stage: 'intake' });
  return payloadOf('intake', await intakePrompt(deps, intent, agent.agentSection, options), agent.payload);
};

export async function startIntake(
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: IntakePromptOptions = {},
): Promise<void> {
  const payload = await intakePayload(deps, intent, options);
  const stage = await startStageRow(deps, intent, 'intake');
  await enqueueJob(deps, intent, stage, payload);
}

const ACTIVE_STAGE_STATUSES = ['pending', 'running'] as const;
const ACTIVE_JOB_STATUSES = ['queued', 'offered', 'running'] as const;

// A soft pause: the running job finishes, the dispatcher offers nothing new for this intent, and
// no job is cancelled. Continue clears the pause and the queue offers the waiting job again.
export async function pauseIntent(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<IntentRow> {
  const current = await reload(deps, intent.id);
  if (isTerminalStatus(current.status)) throw new HttpError('CONFLICT', `Intent is ${current.status}`);
  if (current.pausedAt !== null) throw new HttpError('CONFLICT', 'Intent is already paused');
  const [updated] = await deps.db
    .update(intents)
    .set({ pausedAt: deps.now() })
    .where(and(eq(intents.id, current.id), isNull(intents.pausedAt)))
    .returning();
  // A concurrent pause won the update: report the same conflict instead of a second audit.
  if (!updated) throw new HttpError('CONFLICT', 'Intent is already paused');
  publishIntent(deps, updated);
  await recordAudit(deps.db, {
    actorKind: 'user',
    actorId: actor.id,
    action: 'intent.pause',
    target: current.id,
    meta: {},
  });
  return updated;
}

export async function resumeIntent(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<IntentRow> {
  const current = await reload(deps, intent.id);
  if (isTerminalStatus(current.status)) throw new HttpError('CONFLICT', `Intent is ${current.status}`);
  if (current.pausedAt === null) throw new HttpError('CONFLICT', 'Intent is not paused');
  const [updated] = await deps.db
    .update(intents)
    .set({ pausedAt: null })
    .where(and(eq(intents.id, current.id), isNotNull(intents.pausedAt)))
    .returning();
  if (!updated) throw new HttpError('CONFLICT', 'Intent is not paused');
  publishIntent(deps, updated);
  await recordAudit(deps.db, {
    actorKind: 'user',
    actorId: actor.id,
    action: 'intent.resume',
    target: current.id,
    meta: { pausedAt: current.pausedAt.toISOString() },
  });
  return updated;
}

type RetryableKind = Exclude<StageKind, 'build' | 'accept' | 'discuss' | 'tests' | 'docs'>;

const retryableKind = (kind: StageKind): RetryableKind => {
  switch (kind) {
    case 'intake':
    case 'spec':
    case 'spec_critic':
    case 'plan':
    case 'review':
    case 'verify':
    case 'research':
    case 'reproduce':
      return kind;
    case 'build':
      // A build pass restarts as a new pass: its jobs also carry the task runs.
      throw new HttpError('CONFLICT', 'The build stage restarts as a new build pass');
    case 'accept':
    case 'discuss':
    case 'tests':
    case 'docs':
      throw new HttpError('CONFLICT', `Stage ${kind} cannot be retried`);
  }
};

// The payloads one stage kind enqueues, shared by its kickoff helper and by the human retry, so a
// retried stage gets exactly the jobs a fresh stage gets. A build stage is not here: its jobs also
// carry the task runs of a new pass.
const stagePayloads = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  kind: RetryableKind,
): Promise<readonly JobPayload[]> => {
  switch (kind) {
    case 'intake':
      return [await intakePayload(deps, intent)];
    case 'spec':
      return [await specPayload(deps, intent)];
    case 'spec_critic':
      return [await specCriticPayload(deps, intent)];
    case 'plan':
      return [await planPayload(deps, intent)];
    case 'review':
      return reviewPayloads(deps, intent);
    case 'verify':
      return [await verifyPayload(deps, intent)];
    case 'research':
      return [await researchPayload(deps, intent)];
    case 'reproduce':
      return [await reproducePayload(deps, intent)];
  }
};

// Retry restarts the latest failed stage of the same kind: a failed stage has no automated exit,
// and the two human exits differ. A `blocked` stage is resumed (it kept its context), a `failed`
// stage is retried: a failed build pass continues each task where its latest task run stopped
// instead of starting every task from its first stage. The intent row lock keeps a double click
// from creating two stages.
export async function retryLatestStage(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<IntentRow> {
  const current = await reload(deps, intent.id);
  if (isTerminalStatus(current.status)) throw new HttpError('CONFLICT', `Intent is ${current.status}`);
  const latest = await latestStageRow(deps, current.id);
  if (latest?.status === 'blocked') {
    throw new HttpError('CONFLICT', 'The latest stage is blocked; resume it instead of retrying it', {
      stageId: latest.id,
    });
  }
  if (latest !== null && latest.status !== 'failed') {
    throw new HttpError('CONFLICT', 'The latest stage has not failed', {
      stageId: latest.id,
      status: latest.status,
    });
  }
  // A draft intent that never ran has no stage to retry: the retry is its start, exactly like the
  // intake retry that followed a failed card. Every other status needs a failed latest stage.
  if (latest === null && current.status !== 'draft') {
    throw new HttpError('CONFLICT', `The ${current.status} intent has no failed stage to retry`);
  }
  await assertNoActiveJob(deps, current.id);
  if (latest?.kind === 'build') {
    // A build pass creates its stage, task runs and jobs in one transaction and adopts a pass that
    // already runs, so it is already serialized by the intent row lock. The audit comes after the
    // pass exists: a failed restart must not leave a retry entry that resets the round budget.
    await startBuild(deps, current, { resumeFailed: true });
    const retried = await reload(deps, current.id);
    await recordAudit(deps.db, {
      actorKind: 'user',
      actorId: actor.id,
      action: 'intent.retry',
      target: current.id,
      meta: { stageId: latest.id, kind: latest.kind },
    });
    return retried;
  }
  const kind = retryableKind(latest?.kind ?? 'intake');
  // A review pass carries the open findings before its payload, exactly like `startReview`, so the
  // retried reviewers see the same carried round a fresh pass would show them.
  if (kind === 'review') await carryOpenFindings(deps, current.id, REVIEW_ROLE);
  // The payloads read only committed rows, so they are built before the transaction.
  const payloads = await stagePayloads(deps, current, kind);
  const verifying = kind === 'verify' ? await advance(deps, current, 'verifying') : current;
  const now = deps.now();
  const created = await deps.db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(intents)
      .where(eq(intents.id, verifying.id))
      .for('update');
    if (!locked) throw new HttpError('NOT_FOUND', 'Intent not found');
    if (isTerminalStatus(locked.status)) throw new HttpError('CONFLICT', `Intent is ${locked.status}`);
    const [activeStage] = await tx
      .select({ id: stages.id, status: stages.status })
      .from(stages)
      .where(and(eq(stages.intentId, locked.id), inArray(stages.status, [...ACTIVE_STAGE_STATUSES])))
      .limit(1);
    if (activeStage !== undefined) {
      throw new HttpError('CONFLICT', 'Intent cannot be retried while a stage is active', {
        stageId: activeStage.id,
        status: activeStage.status,
      });
    }
    const [activeJob] = await tx
      .select({ id: jobs.id, status: jobs.status })
      .from(jobs)
      .where(and(eq(jobs.intentId, locked.id), inArray(jobs.status, [...ACTIVE_JOB_STATUSES])))
      .limit(1);
    if (activeJob !== undefined) {
      throw new HttpError('CONFLICT', 'Intent cannot be retried while a job is active', {
        jobId: activeJob.id,
        status: activeJob.status,
      });
    }
    const stage = await insertStageRow(tx, locked, kind, now);
    const jobRows: JobRow[] = [];
    for (const payload of payloads) jobRows.push(await insertJob(tx, locked, stage, payload, now));
    return { intent: locked, stage, jobs: jobRows };
  });
  publishStage(deps, created.intent, created.stage);
  for (const job of created.jobs) publishJob(deps, created.intent, job);
  await recordAudit(deps.db, {
    actorKind: 'user',
    actorId: actor.id,
    action: 'intent.retry',
    target: current.id,
    meta: latest === null ? { kind } : { stageId: latest.id, kind },
  });
  return created.intent;
}

export async function startIntent(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<IntentRow> {
  const now = deps.now();
  const promptAnchor = await intentPromptAnchor(deps.db, intent);
  if (promptAnchor === null) {
    throw new HttpError('VALIDATION', 'Intent has no project scope to start with');
  }
  const agent = await resolveJobAgent(deps, { stage: 'intake' });
  const payload = payloadOf(
    'intake',
    await intakePrompt(deps, { ...intent, projectId: promptAnchor }, agent.agentSection),
    agent.payload,
  );
  const created = await deps.db.transaction(async (tx) => {
    const [current] = await tx.select().from(intents).where(eq(intents.id, intent.id)).for('update');
    if (!current) throw new HttpError('NOT_FOUND', 'Intent not found');
    if (current.status !== 'draft' && current.status !== 'clarifying') {
      throw new HttpError('CONFLICT', `Intent cannot be started while ${current.status}`);
    }
    const [existingStage] = await tx
      .select({ id: stages.id })
      .from(stages)
      .where(eq(stages.intentId, current.id))
      .limit(1);
    if (existingStage !== undefined) {
      throw new HttpError('CONFLICT', 'Intent has already been started', {
        stageId: existingStage.id,
      });
    }
    const cancelledJobs = await tx
      .update(jobs)
      .set({ status: 'cancelled', finishedAt: now, leaseUntil: null })
      .where(
        and(
          eq(jobs.intentId, current.id),
          isNull(jobs.stageId),
          sql`${jobs.payload}->>'kind' = 'discuss'`,
          inArray(jobs.status, ['queued', 'offered']),
        ),
      )
      .returning();
    const stage = await insertStageRow(tx, current, 'intake', now);
    const job = await insertJob(tx, current, stage, payload, now);
    await recordAudit(tx, {
      actorKind: 'user',
      actorId: actor.id,
      action: 'intent.start',
      target: current.id,
      meta: { stageId: stage.id },
    });
    return { intent: current, stage, job, cancelledJobs };
  });
  for (const cancelled of created.cancelledJobs) {
    publishJob(deps, created.intent, cancelled);
    if (cancelled.runnerId !== null) {
      deps.cancelJob?.(cancelled.runnerId, cancelled.id, 'intent started');
    }
  }
  publishStage(deps, created.intent, created.stage);
  publishJob(deps, created.intent, created.job);
  return created.intent;
}

const specPayload = async (deps: OrchestratorDeps, intent: IntentRow): Promise<JobPayload> => {
  const card = await loadCard(deps, intent.id);
  if (card === null) throw new HttpError('CONFLICT', 'Intent card is required before the spec stage');
  const previous = await deps.db
    .select({
      acId: findings.acId,
      class: findings.class,
      severity: findings.severity,
      requirement: findings.requirement,
      evidence: findings.evidence,
      requiredChange: findings.requiredChange,
    })
    .from(findings)
    .where(
      and(eq(findings.intentId, intent.id), eq(findings.role, SPEC_CRITIC_ROLE), eq(findings.status, 'open')),
    );
  const agent = await resolveJobAgent(deps, { stage: 'spec' });
  const previousSpec = await latestSpecRow(deps.db, intent.id);
  const investigation = await latestInvestigation(deps, intent.id);
  const projectId = await promptAnchorOf(deps, intent);
  const prompt = await assembleSpecWriterPrompt(deps.memory, {
    projectId,
    intentId: intent.id,
    card,
    acceptedDecisions: await acceptedDecisions(deps, projectId, intent.id),
    agentSection: agent.agentSection,
    previousSpec: previousSpec?.bodyMd ?? '',
    ...(investigation === null ? {} : { previousResearch: investigation }),
    findings: previous.map((row) => ({
      ...(row.acId === null ? {} : { acId: row.acId }),
      class: row.class,
      severity: row.severity,
      requirement: row.requirement,
      ...(row.evidence === null ? {} : { evidence: row.evidence }),
      ...(row.requiredChange === null ? {} : { requiredChange: row.requiredChange }),
    })),
  });
  return payloadOf('spec', prompt, agent.payload);
};

export async function startSpec(deps: OrchestratorDeps, intent: IntentRow): Promise<void> {
  const payload = await specPayload(deps, intent);
  const stage = await startStageRow(deps, intent, 'spec');
  await enqueueJob(deps, intent, stage, payload);
}

const researchPayload = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: StageKickoffOptions = {},
): Promise<JobPayload> => {
  const card = await loadCard(deps, intent.id);
  if (card === null) throw new HttpError('CONFLICT', 'Intent card is required before the research stage');
  const followUp = nextStageOf(intentWorkflowFor(intent), 'research')?.kind === 'spec' ? 'spec' : 'review';
  const [findings, agent] = await Promise.all([
    openFindings(deps, intent.id, REVIEW_ROLE),
    resolveJobAgent(deps, { stage: 'research' }),
  ]);
  return payloadOf(
    'research',
    researchPrompt(card, {
      followUp,
      findings,
      ...(options.reworkReason === undefined ? {} : { reworkReason: options.reworkReason }),
      agentSection: agent.agentSection,
    }),
    agent.payload,
  );
};

export async function startResearch(
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: StageKickoffOptions = {},
): Promise<void> {
  const payload = await researchPayload(deps, intent, options);
  const stage = await startStageRow(deps, intent, 'research');
  await enqueueJob(deps, intent, stage, payload);
}

const reproducePayload = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: StageKickoffOptions = {},
): Promise<JobPayload> => {
  const card = await loadCard(deps, intent.id);
  if (card === null) throw new HttpError('CONFLICT', 'Intent card is required before the reproduce stage');
  const [findings, agent] = await Promise.all([
    openFindings(deps, intent.id, REVIEW_ROLE),
    resolveJobAgent(deps, { stage: 'reproduce' }),
  ]);
  return payloadOf(
    'reproduce',
    reproducePrompt(card, {
      findings,
      ...(options.reworkReason === undefined ? {} : { reworkReason: options.reworkReason }),
      agentSection: agent.agentSection,
    }),
    agent.payload,
  );
};

export async function startReproduce(
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: StageKickoffOptions = {},
): Promise<void> {
  const payload = await reproducePayload(deps, intent, options);
  const stage = await startStageRow(deps, intent, 'reproduce');
  await enqueueJob(deps, intent, stage, payload);
}

export async function startStage(
  deps: OrchestratorDeps,
  intent: IntentRow,
  kind: StageKind,
  options: BuildKickoffOptions = {},
): Promise<void> {
  switch (kind) {
    case 'intake':
      await startIntake(deps, intent);
      return;
    case 'spec':
      await startSpec(deps, intent);
      return;
    case 'spec_critic':
      await startSpecCritic(deps, intent);
      return;
    case 'plan':
      await startPlan(deps, intent, options);
      return;
    case 'build':
      await startBuild(deps, intent, options);
      return;
    case 'review':
      await startReview(deps, intent, options);
      return;
    case 'verify':
      await startVerify(deps, intent);
      return;
    case 'research':
      await startResearch(deps, intent, options);
      return;
    case 'reproduce':
      await startReproduce(deps, intent, options);
      return;
    case 'accept':
    case 'discuss':
    case 'tests':
    case 'docs':
      throw new HttpError('CONFLICT', `Stage ${kind} cannot be started as an intent stage`);
  }
}

export async function startNext(
  deps: OrchestratorDeps,
  intentId: string,
  after: StageKind,
  jobId?: string,
  options: BuildKickoffOptions = {},
): Promise<void> {
  const intent = await reload(deps, intentId);
  const workflow = intentWorkflowFor(intent);
  if (!hasStage(workflow, after)) {
    // A workflow that does not carry the stage that just finished has nothing left before
    // acceptance (the research workflow has no build or verify).
    const awaiting = await advance(deps, intent, 'awaiting_acceptance');
    await notifyVerifyOutcome(deps, {
      intentId: awaiting.id,
      projectId: await promptAnchorOf(deps, awaiting),
      title: awaiting.title,
      outcome: 'awaiting_acceptance',
      ...(jobId === undefined ? {} : { jobId }),
    });
    return;
  }
  const next = nextStageOf(workflow, after);
  if (next === null) return;
  if (next.kind === 'accept') {
    const awaiting = await advance(deps, intent, 'awaiting_acceptance');
    await notifyVerifyOutcome(deps, {
      intentId: awaiting.id,
      projectId: await promptAnchorOf(deps, awaiting),
      title: awaiting.title,
      outcome: 'awaiting_acceptance',
      ...(jobId === undefined ? {} : { jobId }),
    });
    return;
  }
  await startStage(deps, intent, next.kind, options);
}

const specCriticPayload = async (deps: OrchestratorDeps, intent: IntentRow): Promise<JobPayload> => {
  const spec = await latestSpecRow(deps.db, intent.id);
  if (!spec) throw new HttpError('CONFLICT', 'A spec is required before spec_critic');
  const [agent, previous] = await Promise.all([
    resolveJobAgent(deps, { stage: 'spec_critic' }),
    latestRoundFindings(deps, intent.id, SPEC_CRITIC_ROLE),
  ]);
  const projectId = await promptAnchorOf(deps, intent);
  const prompt = await assembleSpecCriticPrompt(deps.memory, {
    projectId,
    intentId: intent.id,
    specMd: spec.bodyMd,
    specSha256: spec.sha256,
    acceptedDecisions: await acceptedDecisions(deps, projectId, intent.id),
    previousFindings: previous.map((row) => ({
      ...(row.acId === null ? {} : { acId: row.acId }),
      class: row.class,
      severity: row.severity,
      requirement: row.requirement,
      ...(row.evidence === null ? {} : { evidence: row.evidence }),
      ...(row.requiredChange === null ? {} : { requiredChange: row.requiredChange }),
    })),
    agentSection: agent.agentSection,
  });
  return payloadOf('spec_critic', prompt, agent.payload);
};

export async function startSpecCritic(deps: OrchestratorDeps, intent: IntentRow): Promise<void> {
  const payload = await specCriticPayload(deps, intent);
  const stage = await startStageRow(deps, intent, 'spec_critic');
  await enqueueJob(deps, intent, stage, payload);
}

export interface StageKickoffOptions {
  readonly reworkReason?: string;
}

const planPayload = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: StageKickoffOptions = {},
): Promise<JobPayload> => {
  const specMd = await latestSpecMd(deps, intent.id);
  if (specMd === null) throw new HttpError('CONFLICT', 'A spec is required before the plan');
  const [choices, agent, previousPlan, previousFindings, scope] = await Promise.all([
    planChoices(deps),
    resolveJobAgent(deps, { stage: 'plan' }),
    readPlan(deps.db, intent.id),
    openFindings(deps, intent.id, PLAN_CRITIC_ROLE),
    intentScopeProjects(deps.db, intent.id),
  ]);
  return payloadOf(
    'plan',
    planPrompt(specMd, await acIdsOf(deps, intent.id), {
      stacks: choices.stacks,
      lenses: choices.lenses,
      scope,
      agentSection: agent.agentSection,
      previousPlan,
      findings: previousFindings,
      quickFix: intent.workflowId === 'quick-fix',
      ...(options.reworkReason === undefined ? {} : { reworkReason: options.reworkReason }),
    }),
    agent.payload,
  );
};

export async function startPlan(
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: StageKickoffOptions = {},
): Promise<void> {
  const payload = await planPayload(deps, intent, options);
  const stage = await startStageRow(deps, intent, 'plan');
  await enqueueJob(deps, intent, stage, payload);
}

const parseChangedFiles = (meta: Record<string, unknown> | null): ChangedFileView[] => {
  const files = meta?.files;
  if (!Array.isArray(files)) return [];
  return files.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const record = entry as Record<string, unknown>;
    if (typeof record.path !== 'string') return [];
    return [
      {
        path: record.path,
        additions: typeof record.additions === 'number' ? record.additions : 0,
        deletions: typeof record.deletions === 'number' ? record.deletions : 0,
      },
    ];
  });
};

// The runner reports one worktree diff per build task, so the same file can appear in several
// summaries. A stage that needs the change as a whole reads the union, not the duplicate blocks.
const changedFiles = async (deps: OrchestratorDeps, intentId: string): Promise<ChangedFileView[]> => {
  const rows = await deps.db
    .select({ meta: artifacts.meta })
    .from(artifacts)
    .where(and(eq(artifacts.intentId, intentId), like(artifacts.kind, 'diff_summary:%')));
  const byPath = new Map<string, ChangedFileView>();
  for (const row of rows) {
    for (const file of parseChangedFiles(row.meta)) {
      const previous = byPath.get(file.path);
      if (
        previous === undefined ||
        previous.additions + previous.deletions < file.additions + file.deletions
      ) {
        byPath.set(file.path, file);
      }
    }
  }
  return [...byPath.values()].sort((left, right) => left.path.localeCompare(right.path));
};

const buildWork = async (deps: OrchestratorDeps, intentId: string): Promise<Map<string, BuildWorkView>> => {
  const rows = await deps.db
    .select({ kind: artifacts.kind, meta: artifacts.meta })
    .from(artifacts)
    .where(eq(artifacts.intentId, intentId));
  const byTask = new Map<string, BuildWorkView>();
  for (const row of rows) {
    if (row.kind.startsWith('diff_summary:')) {
      const taskId = row.kind.slice('diff_summary:'.length);
      byTask.set(taskId, { ...(byTask.get(taskId) ?? { files: [] }), files: parseChangedFiles(row.meta) });
      continue;
    }
    if (row.kind.startsWith('link:')) {
      const taskId = row.kind.slice('link:'.length);
      const meta = row.meta ?? {};
      const link: BuildLinkView = {
        taskId,
        ...(typeof meta.branch === 'string' ? { branch: meta.branch } : {}),
        ...(typeof meta.commit === 'string' ? { commit: meta.commit } : {}),
        ...(typeof meta.prUrl === 'string' ? { prUrl: meta.prUrl } : {}),
      };
      byTask.set(taskId, { ...(byTask.get(taskId) ?? { files: [] }), link });
    }
  }
  return byTask;
};

const buildLinks = async (deps: OrchestratorDeps, intentId: string): Promise<BuildLinkView[]> => {
  const work = await buildWork(deps, intentId);
  return [...work.values()]
    .flatMap((entry) => (entry.link === undefined ? [] : [entry.link]))
    .sort((left, right) => left.taskId.localeCompare(right.taskId));
};

const findingView = (row: FindingRow): FindingView => ({
  ...(row.acId === null ? {} : { acId: row.acId }),
  class: row.class,
  severity: row.severity,
  requirement: row.requirement,
  ...(row.evidence === null ? {} : { evidence: row.evidence }),
  ...(row.requiredChange === null ? {} : { requiredChange: row.requiredChange }),
  status: row.status,
});

const openFindings = async (
  deps: OrchestratorDeps,
  intentId: string,
  role: string,
): Promise<FindingView[]> => {
  const rows = await deps.db
    .select()
    .from(findings)
    .where(
      and(
        eq(findings.intentId, intentId),
        eq(findings.role, role),
        inArray(findings.status, ['open', 'carried']),
      ),
    )
    .orderBy(findings.round, findings.id);
  return rows.map(findingView);
};

// A review finding belongs to the pass that filed it, not to every finding the intent ever
// carried. A pass that ends in changes moves its own findings to carried; older findings were
// already answered by an earlier pass and must not reopen completed tasks.
const findingsOfReviewStage = async (
  deps: OrchestratorDeps,
  intentId: string,
  stageId: string,
): Promise<FindingView[]> => {
  const rows = await deps.db
    .select({ finding: findings })
    .from(findings)
    .innerJoin(jobs, eq(jobs.id, findings.jobId))
    .where(
      and(
        eq(findings.intentId, intentId),
        eq(findings.role, REVIEW_ROLE),
        eq(jobs.stageId, stageId),
        inArray(findings.status, ['open', 'carried']),
      ),
    )
    .orderBy(findings.round, findings.id);
  return rows.map((row) => findingView(row.finding));
};

const latestReviewStage = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<StageRow | null> => {
  const [stage] = await deps.db
    .select()
    .from(stages)
    .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')))
    .orderBy(desc(stages.startedAt), desc(stages.finishedAt), desc(stages.id))
    .limit(1);
  return stage ?? null;
};

const latestReviewFindings = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<FindingView[]> => {
  const stage = await latestReviewStage(deps, intentId);
  return stage === null ? [] : findingsOfReviewStage(deps, intentId, stage.id);
};

const normalizedAcId = (acId: string): string => acId.trim().toUpperCase();

const acceptedAcIdsOfPlan = (plan: Plan): Set<string> =>
  new Set(plan.tasks.flatMap((task) => task.acceptance.map(normalizedAcId)));

// A finding names its AC. Give it only to the tasks that accept that AC; a finding with no AC, or
// with an AC the plan does not map, cannot be scoped and stays visible to every reworked task.
const findingsForTask = (
  task: PlanTask,
  findings: readonly FindingView[],
  planAcIds: ReadonlySet<string>,
): readonly FindingView[] => {
  const accepted = new Set(task.acceptance.map(normalizedAcId));
  return findings.filter((finding) => {
    if (finding.acId === undefined || finding.acId === null || finding.acId.trim() === '') return true;
    const acId = normalizedAcId(finding.acId);
    return accepted.has(acId) || !planAcIds.has(acId);
  });
};

const findingsOfRole = async (
  deps: OrchestratorDeps,
  intentId: string,
  role: string,
): Promise<FindingView[]> => {
  const rows = await deps.db
    .select()
    .from(findings)
    .where(and(eq(findings.intentId, intentId), eq(findings.role, role)))
    .orderBy(findings.round, findings.id);
  return rows.map(findingView);
};

// The round a stage rejected is the useful context for its next look; older closed rounds only
// repeat what an earlier revision already answered. `submitSpec` closes the open findings when the
// writer resubmits, so the round is selected explicitly rather than by status.
const latestRoundFindings = async (
  deps: OrchestratorDeps,
  intentId: string,
  role: string,
): Promise<FindingRow[]> => {
  const [latest] = await deps.db
    .select({ round: findings.round })
    .from(findings)
    .where(and(eq(findings.intentId, intentId), eq(findings.role, role)))
    .orderBy(desc(findings.round))
    .limit(1);
  if (latest === undefined) return [];
  return deps.db
    .select()
    .from(findings)
    .where(
      and(eq(findings.intentId, intentId), eq(findings.role, role), eq(findings.round, latest.round)),
    )
    .orderBy(findings.id);
};

// Every task stage after build must know what the last verify found: the build continues from its
// failures and the next stage re-checks them. A task's verify runs on its own branch, so the
// task's report is its own; an intent built before the per-task verify has only the intent-level
// report, which stays the fallback.
const taskVerifyContext = async (
  deps: OrchestratorDeps,
  intentId: string,
  taskId: string,
): Promise<VerifyContextView | null> =>
  (await previousTaskVerify(deps, intentId, taskId)) ?? (await previousVerify(deps, intentId));

// A review job needs its own branch label: two lenses of one task run at the same time, and the
// runner keeps one worktree per label.
const reviewTaskLabel = (taskId: string, lens: string): string =>
  `${taskId}--${lens}`.slice(0, 64);

// The verify context a build or review reads: the gates, claims and DoD rows of the last report
// and whether it passed. The first verify runs with no previous report.
const verifyContextOf = async (
  deps: OrchestratorDeps,
  intentId: string,
  report: VerifyReport | null,
): Promise<VerifyContextView> => {
  if (report === null) {
    return {
      gates: [],
      claims: [],
      dodRows: [],
      passed: false,
      note: 'the previous verify returned no report',
    };
  }
  const failed =
    report.gates.some((gate) => gate.status === 'fail') ||
    report.claims.some((claim) => claim.status === 'contradicted') ||
    report.dodRows.some((row) => row.status === 'fail');
  const bundle = await loadSpecBundle(deps.db, intentId);
  const acByRequirement = new Map(
    (bundle?.requirements ?? []).map((requirement) => [requirement.id, requirement.acId]),
  );
  const acByDodRow = new Map(
    (bundle?.dodRows ?? []).map((row) => [row.id, acByRequirement.get(row.requirementId) ?? '']),
  );
  return {
    gates: report.gates.map(({ criterion, status }) => ({ criterion, status })),
    claims: report.claims.map(({ statement, status }) => ({ statement, status })),
    dodRows: report.dodRows.map(({ dodRowId, status }) => ({
      dodRowId,
      status,
      ...(acByDodRow.get(dodRowId) === undefined || acByDodRow.get(dodRowId) === ''
        ? {}
        : { acId: acByDodRow.get(dodRowId) }),
    })),
    passed: !failed,
  };
};

const previousVerify = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<VerifyContextView | null> => {
  const latest = await latestVerifyJob(deps.db, intentId);
  return latest === null ? null : verifyContextOf(deps, intentId, latest.report);
};

// A task pipeline keeps its verify on the task's own branch, so its report lives on the verify job
// of that task, not on an intent-level verify stage.
const latestTaskVerifyJob = async (
  deps: OrchestratorDeps,
  intentId: string,
  taskId: string,
): Promise<VerifyJob | null> => {
  const [row] = await deps.db
    .select({ job: jobs })
    .from(jobs)
    .where(
      and(
        eq(jobs.intentId, intentId),
        sql`${jobs.payload}->>'kind' = 'verify'`,
        sql`${jobs.payload}->>'taskId' = ${taskId}`,
      ),
    )
    .orderBy(desc(jobs.createdAt), desc(jobs.id))
    .limit(1);
  if (row === undefined) return null;
  const candidate = row.job.result === null ? undefined : (row.job.result.report ?? row.job.result);
  const parsed = VerifyReportSchema.safeParse(candidate);
  return { job: row.job, report: parsed.success ? parsed.data : null };
};

const previousTaskVerify = async (
  deps: OrchestratorDeps,
  intentId: string,
  taskId: string,
): Promise<VerifyContextView | null> => {
  const latest = await latestTaskVerifyJob(deps, intentId, taskId);
  return latest === null ? null : verifyContextOf(deps, intentId, latest.report);
};

// One verdict per build task: the latest round, so a later pass replaces an earlier rejection.
const reviewVerdicts = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<ReviewVerdictView[]> => {
  const rows = await deps.db
    .select({ decision: verdicts.decision, round: verdicts.round, payload: jobs.payload })
    .from(verdicts)
    .innerJoin(jobs, eq(jobs.id, verdicts.jobId))
    .where(and(eq(jobs.intentId, intentId), eq(verdicts.role, REVIEW_ROLE)))
    .orderBy(desc(verdicts.round));
  const byTask = new Map<string, ReviewVerdictView>();
  for (const row of rows) {
    const taskId = typeof row.payload.taskId === 'string' ? row.payload.taskId : '(unknown)';
    if (byTask.has(taskId)) continue;
    byTask.set(taskId, { taskId, decision: row.decision, round: row.round });
  }
  return [...byTask.values()].sort((left, right) => left.taskId.localeCompare(right.taskId));
};

export interface BuildKickoffOptions extends StageKickoffOptions {
  /**
   * Re-run only these build tasks. A review rework names the tasks whose acceptance covers its
   * blocking findings: every other task already landed on the branch, so re-running it would
   * spend the runner's time without changing the bytes the finding is about.
   */
  readonly taskIds?: readonly string[];
  /**
   * Continue the latest failed build pass instead of starting every task at its first stage: a
   * task resumes where its latest task run stopped, and a task whose verify already succeeded is
   * skipped. Only a human retry sets this.
   */
  readonly resumeFailed?: boolean;
  /**
   * A failed intent verify that sends tasks back to build: the report is the context of every
   * reworked task instead of that task's last (light) verify report.
   */
  readonly verify?: VerifyContextView | null;
}

// A finding names the acceptance criterion it fails; the plan already maps every criterion to at
// least one build task. A finding without an AC (or an AC no task accepts) cannot be scoped, so
// the rework falls back to the whole plan rather than skipping the fix.
const reworkTaskIds = (
  plan: Plan,
  findings: readonly FindingView[],
): readonly string[] | undefined => {
  const blocking = findings.filter((finding) => finding.severity === 'blocking');
  if (blocking.length === 0) return undefined;
  if (blocking.some((finding) => finding.acId === undefined || finding.acId === null)) return undefined;
  const acIds = new Set(
    blocking.flatMap((finding) => (finding.acId === undefined || finding.acId === null ? [] : [finding.acId])),
  );
  const selected = plan.tasks.filter((task) => task.acceptance.some((acId) => acIds.has(acId)));
  return selected.length === 0 ? undefined : selected.map((task) => task.id);
};

interface TaskStageContext {
  readonly findings: readonly FindingView[];
  readonly verify: VerifyContextView | null;
  readonly previousWork: BuildWorkView | null;
  readonly reworkReason?: string;
}

const resolveTaskStageAgent = async (
  deps: OrchestratorDeps,
  task: PlanTask,
  kind: StageKind,
): Promise<JobAgentContext> => {
  if (kind === 'build' && task.stack === undefined) return EMPTY_AGENT_CONTEXT;
  return resolveJobAgent(deps, {
    stage: kind,
    ...(task.stack === undefined ? {} : { stack: task.stack }),
  });
};

const taskStagePrompt = (
  task: PlanTask,
  kind: StageKind,
  specMd: string,
  workflowId: string,
  options: TaskStageContext & { readonly agentSection: string },
): string => {
  const promptOptions = {
    agentSection: options.agentSection,
    findings: options.findings,
    verify: options.verify,
    ...(options.reworkReason === undefined ? {} : { reworkReason: options.reworkReason }),
  };
  switch (kind) {
    case 'build':
      return buildPrompt(task, specMd, {
        ...promptOptions,
        verify: options.verify,
        previousWork: options.previousWork,
        variant: workflowId === 'quick-fix' ? 'quick-fix' : 'full',
      });
    case 'reproduce':
      return taskReproducePrompt(task, specMd, promptOptions);
    case 'tests':
      return testAuthoringPrompt(task, specMd, promptOptions);
    case 'research':
      return taskResearchPrompt(task, specMd, promptOptions);
    case 'docs':
      return docsPrompt(task, specMd, promptOptions);
    default:
      throw new Error(`task workflow stage ${kind} has no prompt`);
  }
};

// A task pipeline keeps its work off the intent branch until its last stage succeeds: an earlier
// stage hands its branch to the next one (`resume`), and the final stage, which is verify for a
// code task, is the one that lands the task on the intent branch.
const stagePosition = (
  workflowId: string,
  kind: StageKind,
): { readonly index: number; readonly last: boolean } => {
  const stages = taskWorkflowStages(workflowId);
  const index = stages.indexOf(kind);
  if (index < 0) throw new Error(`task workflow ${workflowId} has no ${kind} stage`);
  return { index, last: index === stages.length - 1 };
};

const taskStagePayload = async (
  deps: OrchestratorDeps,
  intentId: string,
  task: PlanTask,
  kind: StageKind,
  specMd: string,
  dependsOn: readonly string[],
  context: TaskStageContext,
): Promise<JobPayload> => {
  const workflow = workflowForTaskId(task.workflow);
  const position = stagePosition(workflow.id, kind);
  const agent = await resolveTaskStageAgent(deps, task, kind);
  const placement = {
    mergeOnSuccess: position.last,
    worktreeMode: position.index === 0 ? ('fresh' as const) : ('resume' as const),
  };
  const base = {
    taskId: task.id,
    taskLabel: task.id,
    dependsOn: [...dependsOn],
    ...(task.projectId === undefined ? {} : { projectId: task.projectId }),
    ...placement,
  };
  if (kind === 'verify') {
    // The verify stage of a task reports only the DoD rows its acceptance covers, so a failed row
    // names the task that reworks instead of the whole plan.
    const bundle = await loadSpecBundle(deps.db, intentId);
    const acByRequirement = new Map(
      (bundle?.requirements ?? []).map((requirement) => [requirement.id, requirement.acId]),
    );
    const accepted = new Set(task.acceptance.map((acId) => acId.toUpperCase()));
    const dodRows = (bundle?.dodRows ?? [])
      .filter((row) => accepted.has((acByRequirement.get(row.requirementId) ?? '').toUpperCase()))
      .map((row) => ({
        dodRowId: row.id,
        acId: acByRequirement.get(row.requirementId) ?? '',
        testRef: row.testRef,
        probe: row.probe,
      }));
    return payloadOf(
      'verify',
      verifyPrompt(DEFAULT_GATE_CRITERIA, dodRows, {
        agentSection: agent.agentSection,
        task: { id: task.id, title: task.title },
        changedFiles: context.previousWork?.files ?? [],
        links: context.previousWork?.link === undefined ? [] : [context.previousWork.link],
        findings: context.findings,
        previous: context.verify,
      }),
      { ...base, gateCriteria: [...DEFAULT_GATE_CRITERIA], ...agent.payload },
    );
  }
  return payloadOf(
    kind,
    taskStagePrompt(task, kind, specMd, workflow.id, {
      ...context,
      agentSection: agent.agentSection,
    }),
    { ...base, ...agent.payload },
  );
};

interface PreparedTaskStage {
  readonly task: PlanTask;
  readonly workflowId: WorkflowId;
  readonly stageKind: StageKind;
  readonly ordinal: number;
  readonly payload: JobPayload;
}

interface BuildTarget {
  readonly task: PlanTask;
  readonly workflowId: WorkflowId;
  readonly stageKind: StageKind;
  readonly ordinal: number;
  // A continued task keeps the branch of its previous run, so it resumes on the work already
  // done instead of starting again from the intent branch.
  readonly resumeBranch: boolean;
  // A failed verify's report is the context of the build rework that follows it.
  readonly verify?: VerifyContextView | null;
}

const firstBuildTarget = (task: PlanTask): BuildTarget => {
  const workflow = workflowForTaskId(task.workflow);
  const first = taskWorkflowStages(workflow.id)[0];
  if (first === undefined) throw new Error(`task workflow ${workflow.id} has no stages`);
  return {
    task,
    workflowId: workflow.id,
    stageKind: first,
    ordinal: 0,
    resumeBranch: false,
  };
};

// The latest task run of every task and its job, so a retry can tell a task that already landed
// from one that stopped in the middle of its pipeline.
const latestTaskRunJobs = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<Map<string, { run: TaskRunRow; job: JobRow | null }>> => {
  const runs = await deps.db.select().from(taskRuns).where(eq(taskRuns.intentId, intentId));
  const latest = latestTaskRuns(runs);
  const jobIds = [...latest.values()].flatMap((run) => (run.jobId === null ? [] : [run.jobId]));
  const jobRows =
    jobIds.length === 0 ? [] : await deps.db.select().from(jobs).where(inArray(jobs.id, jobIds));
  const byId = new Map(jobRows.map((job) => [job.id, job]));
  return new Map(
    [...latest].map(([taskId, run]) => [
      taskId,
      { run, job: run.jobId === null ? null : (byId.get(run.jobId) ?? null) },
    ]),
  );
};

// The verify context a failed verify leaves for its rework build: the report when the verify
// judged the branch, and the error as the note when the job failed without one.
const failedVerifyContext = async (
  deps: OrchestratorDeps,
  intentId: string,
  run: TaskRunRow,
  job: JobRow | null,
  failedStage: StageRow,
): Promise<VerifyContextView> => {
  const note =
    failedStage.error === null || failedStage.error === ''
      ? `the verify job ${run.status}`
      : failedStage.error;
  const report = reportOf(job?.result ?? undefined);
  if (report === null) {
    return { gates: [], claims: [], dodRows: [], passed: false, note };
  }
  const context = await verifyContextOf(deps, intentId, report);
  return verifyReportProblems(report).length === 0 ? { ...context, note } : context;
};

// A failed build pass is continued, not restarted: every task resumes at the point its latest
// task run reached. A task whose last stage succeeded and was the last stage of its workflow is
// already on the intent branch and is skipped; a task whose next stage never ran resumes that
// stage; a failed verify sends the task back to build with the failed verify in context, exactly
// as it would inside a running pass. Only a task with no journal starts from its first stage.
const continuedBuildTargets = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  plan: Plan,
  failedStage: StageRow,
): Promise<BuildTarget[]> => {
  const latest = await latestTaskRunJobs(deps, intent.id);
  const targets: BuildTarget[] = [];
  for (const task of plan.tasks) {
    const workflow = workflowForTaskId(task.workflow);
    const stages = taskWorkflowStages(workflow.id);
    const entry = latest.get(task.id);
    if (entry === undefined) {
      targets.push(firstBuildTarget(task));
      continue;
    }
    const { run, job } = entry;
    const index = stages.indexOf(run.stageKind);
    if (index < 0) {
      targets.push(firstBuildTarget(task));
      continue;
    }
    if (run.status === 'succeeded') {
      const next = stages[index + 1];
      // The last stage of a task workflow is verify: a task that succeeded there has merged.
      if (next === undefined) continue;
      targets.push({
        task,
        workflowId: workflow.id,
        stageKind: next,
        ordinal: index + 1,
        resumeBranch: true,
      });
      continue;
    }
    if (run.status === 'failed' && run.stageKind === 'verify') {
      targets.push({
        task,
        workflowId: workflow.id,
        stageKind: 'build',
        ordinal: stages.indexOf('build'),
        resumeBranch: true,
        verify: await failedVerifyContext(deps, intent.id, run, job, failedStage),
      });
      continue;
    }
    // A cancelled stage never judged the bytes, and a failed work stage stopped before its next
    // stage was created: both resume the same stage on the task branch.
    targets.push({
      task,
      workflowId: workflow.id,
      stageKind: run.stageKind,
      ordinal: index,
      resumeBranch: true,
    });
  }
  return targets;
};

const createBuildPass = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  targets: readonly BuildTarget[],
  options: BuildKickoffOptions = {},
): Promise<StageRow> => {
  const current = await advance(deps, intent, 'building');
  const specMd = (await latestSpecMd(deps, current.id)) ?? '';
  const runTaskIds = new Set(targets.map((target) => target.task.id));
  const [reviewFindings, verifyFindings, work, plan] = await Promise.all([
    latestReviewFindings(deps, current.id),
    openFindings(deps, current.id, VERIFY_ROLE),
    buildWork(deps, current.id),
    readPlan(deps.db, current.id),
  ]);
  const reworkFindings = [...reviewFindings, ...verifyFindings];
  const planAcIds = plan === null ? new Set<string>() : acceptedAcIdsOfPlan(plan);
  const prepared: PreparedTaskStage[] = [];
  for (const target of targets) {
    const verify =
      options.verify !== undefined
        ? options.verify
        : target.verify !== undefined
          ? target.verify
          : await taskVerifyContext(deps, current.id, target.task.id);
    const payload = await taskStagePayload(
      deps,
      current.id,
      target.task,
      target.stageKind,
      specMd,
      target.task.dependsOn.filter((dependsOn) => runTaskIds.has(dependsOn)),
      {
        findings: findingsForTask(target.task, reworkFindings, planAcIds),
        verify,
        previousWork: work.get(target.task.id) ?? null,
        ...(options.reworkReason === undefined ? {} : { reworkReason: options.reworkReason }),
      },
    );
    prepared.push({
      task: target.task,
      workflowId: target.workflowId,
      stageKind: target.stageKind,
      ordinal: target.ordinal,
      payload: target.resumeBranch ? { ...payload, worktreeMode: 'resume' } : payload,
    });
  }
  const now = deps.now();
  // One transaction for the whole pass: a dispatch never sees a dependent task whose dependency
  // has no rows yet, and two concurrent starts lock the intent and adopt the pass that won.
  const pass = await deps.db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: intents.id })
      .from(intents)
      .where(eq(intents.id, current.id))
      .for('update');
    if (locked === undefined) throw new HttpError('NOT_FOUND', 'Intent not found');
    const existing = await activeBuildStage(tx, current.id);
    if (existing !== null) return { stage: existing, jobs: [] as JobRow[] };
    const attempt = await nextBuildAttempt(tx, current.id);
    const stage = await insertStageRow(tx, current, 'build', now);
    const jobs: JobRow[] = [];
    for (const item of prepared) {
      const job = await insertJob(tx, current, stage, item.payload, now);
      await insertTaskRun(
        tx,
        current.id,
        {
          taskId: item.task.id,
          workflowId: item.workflowId,
          stageKind: item.stageKind,
          ordinal: item.ordinal,
          attempt,
          jobId: job.id,
        },
        now,
      );
      jobs.push(job);
    }
    return { stage, jobs };
  });
  if (pass.jobs.length > 0) {
    publishStage(deps, current, pass.stage);
    for (const job of pass.jobs) publishJob(deps, current, job);
  }
  return pass.stage;
};

export async function startBuild(
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: BuildKickoffOptions = {},
): Promise<StageRow> {
  const plan = await readPlan(deps.db, intent.id);
  if (!plan || plan.tasks.length === 0) throw new HttpError('CONFLICT', 'A plan is required before build');
  if (options.resumeFailed === true) {
    const failed = await latestStageRow(deps, intent.id);
    if (failed === null || failed.kind !== 'build' || failed.status !== 'failed') {
      throw new HttpError('CONFLICT', 'The latest stage is not a failed build stage');
    }
    const targets = await continuedBuildTargets(deps, intent, plan, failed);
    if (targets.length === 0) {
      // Every task already landed on the intent branch: the pass has nothing left to build, so the
      // retry moves straight to the review it owed.
      const current = await advance(deps, intent, 'building');
      return startReview(deps, current, { taskIds: plan.tasks.map((task) => task.id) });
    }
    return createBuildPass(deps, intent, targets, options);
  }
  const scoped = options.taskIds === undefined ? null : new Set(options.taskIds);
  // A scoped rework runs the named tasks alone: the branch already carries the other tasks' work,
  // so their dependencies are satisfied by the commits, not by a sibling job in this stage.
  const tasks = scoped === null ? plan.tasks : plan.tasks.filter((task) => scoped.has(task.id));
  const runTasks = tasks.length === 0 ? plan.tasks : tasks;
  return createBuildPass(deps, intent, runTasks.map(firstBuildTarget), options);
}

const reviewPayloads = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: BuildKickoffOptions = {},
): Promise<readonly JobPayload[]> => {
  const workflow = intentWorkflowFor(intent);
  const previousFindings = await latestReviewFindings(deps, intent.id);
  if (!hasStage(workflow, 'build')) {
    const files = await changedFiles(deps, intent.id);
    const card = await loadCard(deps, intent.id);
    if (card === null) throw new HttpError('CONFLICT', 'The intent card is required before the document review');
    const meta = await readArtifactMeta(deps.db, intent.id, 'research');
    const summary = meta?.summary;
    const reportPath = meta?.reportPath;
    if (typeof summary !== 'string' || summary === '' || typeof reportPath !== 'string') {
      throw new HttpError('CONFLICT', 'A research report is required before the document review');
    }
    const research: ResearchReportView = { reportPath, summary };
    const agent = await resolveJobAgent(deps, { stage: 'review' });
    return [
      payloadOf(
        'review',
        documentReviewPrompt(card, research, files, {
          agentSection: agent.agentSection,
          findings: previousFindings,
        }),
        agent.payload,
      ),
    ];
  }
  const [plan, specMd, work] = await Promise.all([
    readPlan(deps.db, intent.id),
    latestSpecMd(deps, intent.id),
    buildWork(deps, intent.id),
  ]);
  if (!plan) throw new HttpError('CONFLICT', 'A plan is required before review');
  const planAcIds = acceptedAcIdsOfPlan(plan);
  const scoped = options.taskIds === undefined ? null : new Set(options.taskIds);
  const reviewTasks =
    scoped === null ? plan.tasks : plan.tasks.filter((task) => scoped.has(task.id));
  return (
    await Promise.all(
      reviewTasks.map(async (task) => {
        const verify = await taskVerifyContext(deps, intent.id, task.id);
        const taskWork = work.get(task.id);
        // Each task's review owns the bytes its branch produced. A reviewer for one task must not
        // re-read another task's diff: those bytes have their own lenses.
        const files = taskWork?.files ?? [];
        const links = taskWork?.link === undefined ? [] : [taskWork.link];
        const findings = findingsForTask(task, previousFindings, planAcIds);
        return Promise.all(
          taskReviewers(task).map(async (lens) => {
            const agent = await resolveJobAgent(deps, { stage: 'review', lens });
            return payloadOf(
              'review',
              reviewPrompt(task, specMd ?? '', files, {
                agentSection: agent.agentSection,
                lens,
                findings,
                verify,
                links,
                variant: taskReviewVariant(task.workflow),
              }),
              {
                taskId: task.id,
                taskLabel: reviewTaskLabel(task.id, lens),
                ...agent.payload,
              },
            );
          }),
        );
      }),
    )
  ).flat();
};

export async function startReview(
  deps: OrchestratorDeps,
  intent: IntentRow,
  options: BuildKickoffOptions = {},
): Promise<StageRow> {
  if (intent.workflowId === 'study') {
    throw new HttpError('CONFLICT', 'The study review stage is deterministic and starts no job');
  }
  // Findings open when a pass starts are context for its reviewers, not approvals: carry them so
  // the pass decision counts only the findings this pass files against the current bytes.
  await carryOpenFindings(deps, intent.id, REVIEW_ROLE);
  const payloads = await reviewPayloads(deps, intent, options);
  const stage = await startStageRow(deps, intent, 'review');
  for (const payload of payloads) await enqueueJob(deps, intent, stage, payload);
  return stage;
}

export async function startVerify(deps: OrchestratorDeps, intent: IntentRow): Promise<void> {
  const current = await advance(deps, intent, 'verifying');
  const payload = await verifyPayload(deps, current);
  const stage = await startStageRow(deps, current, 'verify');
  await enqueueJob(deps, current, stage, payload);
}

const verifyPayload = async (deps: OrchestratorDeps, intent: IntentRow): Promise<JobPayload> => {
  const bundle = await loadSpecBundle(deps.db, intent.id);
  const acIdByRequirement = new Map(
    (bundle?.requirements ?? []).map((requirement) => [requirement.id, requirement.acId]),
  );
  const dodRows = (bundle?.dodRows ?? []).map((row) => ({
    dodRowId: row.id,
    acId: acIdByRequirement.get(row.requirementId) ?? '',
    testRef: row.testRef,
    probe: row.probe,
  }));
  const agent = await resolveJobAgent(deps, { stage: 'verify' });
  const [files, links, verdicts, reviewFindings, previous, plan] = await Promise.all([
    changedFiles(deps, intent.id),
    buildLinks(deps, intent.id),
    reviewVerdicts(deps, intent.id),
    findingsOfRole(deps, intent.id, REVIEW_ROLE),
    previousVerify(deps, intent.id),
    readPlan(deps.db, intent.id),
  ]);
  const tasks = (plan?.tasks ?? []).map((task) => ({
    id: task.id,
    title: task.title,
    acceptance: task.acceptance,
  }));
  const planTasks = (plan?.tasks ?? []).map((task) => ({
    id: task.id,
    paths: [...task.paths],
  }));
  return payloadOf(
    'verify',
    verifyPrompt(INTENT_VERIFY_GATE_CRITERIA, dodRows, {
      agentSection: agent.agentSection,
      tasks,
      changedFiles: files,
      links,
      verdicts,
      findings: reviewFindings,
      previous,
    }),
    {
      limits: { timeoutSeconds: 7200 },
      syncBase: true,
      gateCriteria: [...INTENT_VERIFY_GATE_CRITERIA],
      planTasks,
      ...agent.payload,
    },
  );
};

const latestStageRow = async (deps: OrchestratorDeps, intentId: string): Promise<StageRow | null> => {
  const [row] = await deps.db
    .select()
    .from(stages)
    .where(eq(stages.intentId, intentId))
    .orderBy(
      sql`${stages.startedAt} desc nulls last`,
      sql`${stages.finishedAt} desc nulls last`,
      desc(stages.id),
    )
    .limit(1);
  return row ?? null;
};

const assertNoActiveJob = async (deps: OrchestratorDeps, intentId: string): Promise<void> => {
  const [active] = await deps.db
    .select({ id: jobs.id, status: jobs.status })
    .from(jobs)
    .where(and(eq(jobs.intentId, intentId), inArray(jobs.status, ['queued', 'offered', 'running'])))
    .limit(1);
  if (active !== undefined) {
    throw new HttpError('CONFLICT', 'A job is active for this intent', {
      jobId: active.id,
      status: active.status,
    });
  }
};

// A blocked stage has no automated exit. A human resume starts the stage again and, through
// `lastStageResume`, restarts its round budget without bypassing the gate.
export async function resumeBlockedStage(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<IntentRow> {
  const current = await reload(deps, intent.id);
  if (isTerminalStatus(current.status)) throw new HttpError('CONFLICT', `Intent is ${current.status}`);
  const stage = await latestStageRow(deps, current.id);
  if (stage === null || stage.status !== 'blocked') {
    throw new HttpError('CONFLICT', 'The latest stage is not blocked');
  }
  if (
    stage.kind !== 'intake' &&
    stage.kind !== 'spec_critic' &&
    stage.kind !== 'review' &&
    stage.kind !== 'research' &&
    stage.kind !== 'reproduce'
  ) {
    throw new HttpError('CONFLICT', `Stage ${stage.kind} cannot be resumed`);
  }
  await assertNoActiveJob(deps, current.id);
  if (stage.kind === 'research' || stage.kind === 'reproduce') {
    const now = deps.now();
    const [closed] = await deps.db
      .update(stages)
      .set({
        status: 'failed',
        finishedAt: now,
        error: `resumed: restarting the ${stage.kind} stage`,
      })
      .where(and(eq(stages.id, stage.id), eq(stages.status, 'blocked')))
      .returning();
    if (!closed) throw new HttpError('CONFLICT', 'The stage was resumed concurrently');
    publishStage(deps, current, closed);
    await recordAudit(deps.db, {
      actorKind: 'user',
      actorId: actor.id,
      action: 'intent.stage.resume',
      target: current.id,
      meta: { stageId: stage.id, kind: stage.kind, reopened: stage.kind },
    });
    const resumed = await reload(deps, current.id);
    await startStage(deps, resumed, stage.kind);
    return resumed;
  }
  if (stage.kind === 'review') {
    // A blocked review resumes with the findings of its latest pass. Findings carried from an
    // earlier pass have already been re-checked; reusing them reopens tasks that are done.
    const findings = await findingsOfReviewStage(deps, current.id, stage.id);
    const blocking = findings.filter((finding) => finding.severity === 'blocking');
    if (blocking.length > 0) {
      // A review stage cannot clear a finding by re-reading the same bytes: its next real input
      // is a fresh work stage that carries the findings. For a workflow without a build stage that
      // is the stage before review (research), so the document review reopens the report.
      const target = stageBefore(intentWorkflowFor(current), 'review');
      if (target === null) throw new HttpError('CONFLICT', 'The review stage has no stage to rework');
      const plan = await readPlan(deps.db, current.id);
      const taskIds = plan === null ? undefined : reworkTaskIds(plan, blocking);
      const now = deps.now();
      const [closed] = await deps.db
        .update(stages)
        .set({
          status: 'failed',
          finishedAt: now,
          error: `resumed: reworking ${target.kind} with the review findings`,
        })
        .where(and(eq(stages.id, stage.id), eq(stages.status, 'blocked')))
        .returning();
      if (!closed) throw new HttpError('CONFLICT', 'The stage was resumed concurrently');
      publishStage(deps, current, closed);
      await carryOpenFindings(deps, current.id, REVIEW_ROLE);
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: actor.id,
        action: 'intent.stage.resume',
        target: current.id,
        meta: { stageId: stage.id, kind: stage.kind, reopened: target.kind },
      });
      const resumed = await reload(deps, current.id);
      await startStage(deps, resumed, target.kind, taskIds === undefined ? {} : { taskIds });
      return resumed;
    }
    // No blocking finding is left: the earlier round failed on nits or an empty changes verdict,
    // so re-run the reviewers in a fresh stage. The old jobs of the blocked visit must not sit in
    // the same stage, or their failed verdicts would keep the next pass from ever passing.
    const now = deps.now();
    const [closed] = await deps.db
      .update(stages)
      .set({ status: 'failed', finishedAt: now, error: 'resumed: re-running the review' })
      .where(and(eq(stages.id, stage.id), eq(stages.status, 'blocked')))
      .returning();
    if (!closed) throw new HttpError('CONFLICT', 'The stage was resumed concurrently');
    publishStage(deps, current, closed);
    await recordAudit(deps.db, {
      actorKind: 'user',
      actorId: actor.id,
      action: 'intent.stage.resume',
      target: current.id,
      meta: { stageId: stage.id, kind: stage.kind, reopened: 'review' },
    });
    const resumed = await reload(deps, current.id);
    await startReview(deps, resumed);
    return resumed;
  }

  // A blocked intake or spec_critic cannot make progress by re-running the same job: the spec
  // critic would judge the same bytes again, and the intake would submit the same card. Resume
  // means "give the stage its next real input": the grill asks the remaining questions, and the
  // critic's findings go back to the writer. The blocked stage closes before the resume audit, so
  // the round budget counts only the new work instead of the stage that already hit the limit.
  const card = await loadCard(deps, current.id);
  if (stage.kind === 'spec_critic' && card === null) {
    throw new HttpError('CONFLICT', 'The intent card is missing; restart the intake stage');
  }
  const open = card?.openQuestions ?? [];
  const now = deps.now();
  await recordAudit(deps.db, {
    actorKind: 'user',
    actorId: actor.id,
    action: 'intent.stage.resume',
    target: current.id,
    meta: {
      stageId: stage.id,
      kind: stage.kind,
      reopened: stage.kind === 'spec_critic' && open.length > 0 ? 'intake' : stage.kind,
    },
  });
  const [updated] = await deps.db
    .update(stages)
    .set({
      status: 'failed',
      finishedAt: now,
      error:
        stage.kind === 'intake'
          ? 'resumed: continue the grill'
          : open.length > 0
            ? 'resumed: the intent card has open questions; reopening the grill'
            : 'resumed: rework the spec',
    })
    .where(and(eq(stages.id, stage.id), eq(stages.status, 'blocked')))
    .returning();
  if (!updated) throw new HttpError('CONFLICT', 'The stage was resumed concurrently');
  publishStage(deps, current, updated);
  const resumed = await reload(deps, current.id);
  if (stage.kind === 'intake' || open.length > 0) {
    await startIntake(deps, resumed, open.length > 0 ? { openQuestions: open } : {});
  } else {
    await startSpec(deps, resumed);
  }
  return resumed;
}

// The human is the final arbiter of the spec: when the critic blocks it, they may accept it as
// written. The open spec findings are kept as `waived`, the spec becomes the approved version and
// the pipeline continues to the plan.
export async function acceptBlockedSpec(
  deps: OrchestratorDeps,
  actor: Actor,
  intent: IntentRow,
): Promise<IntentRow> {
  const current = await reload(deps, intent.id);
  if (current.status !== 'specified' && current.status !== 'critiqued') {
    throw new HttpError('CONFLICT', `The spec cannot be accepted while ${current.status}`);
  }
  const stage = await latestStageRow(deps, current.id);
  if (stage === null || stage.kind !== 'spec_critic' || stage.status !== 'blocked') {
    throw new HttpError('CONFLICT', 'The spec critic stage is not blocked');
  }
  const spec = await latestSpecRow(deps.db, current.id);
  if (spec === null || spec.status === 'draft') {
    throw new HttpError('CONFLICT', 'A mechanically accepted spec is required');
  }
  await assertNoActiveJob(deps, current.id);
  const now = deps.now();
  const result = await deps.db.transaction(async (tx) => {
    const waivedRows = await tx
      .update(findings)
      .set({ status: 'waived' })
      .where(
        and(
          eq(findings.intentId, current.id),
          eq(findings.role, SPEC_CRITIC_ROLE),
          inArray(findings.status, ['open', 'carried']),
        ),
      )
      .returning({ id: findings.id });
    await tx.update(specs).set({ status: 'approved' }).where(eq(specs.id, spec.id));
    const [finished] = await tx
      .update(stages)
      .set({ status: 'succeeded', finishedAt: now, error: null })
      .where(and(eq(stages.id, stage.id), eq(stages.status, 'blocked')))
      .returning();
    if (!finished) throw new HttpError('CONFLICT', 'The spec critic stage was resolved concurrently');
    return { stage: finished, waived: waivedRows.map((row) => row.id) };
  });
  if (current.status === 'specified') {
    await transitionIntent(deps, actor, current, 'critiqued');
  }
  publishStage(deps, await reload(deps, current.id), result.stage);
  await recordAudit(deps.db, {
    actorKind: 'user',
    actorId: actor.id,
    action: 'intent.spec.accept',
    target: current.id,
    meta: { stageId: stage.id, specSha256: spec.sha256, waivedFindings: result.waived },
  });
  const accepted = await reload(deps, current.id);
  await startPlan(deps, accepted);
  return accepted;
}

const latestVerdictOfJob = async (deps: OrchestratorDeps, jobId: string) => {
  const [row] = await deps.db
    .select()
    .from(verdicts)
    .where(eq(verdicts.jobId, jobId))
    .orderBy(desc(verdicts.round))
    .limit(1);
  return row ?? null;
};

const reportOf = (result: Record<string, unknown> | undefined): VerifyReport | null => {
  const candidate = result === undefined ? undefined : (result.report ?? result);
  const parsed = VerifyReportSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
};

const lastStageResume = async (deps: OrchestratorDeps, intentId: string): Promise<Date | null> => {
  const [row] = await deps.db
    .select({ at: auditLog.at })
    .from(auditLog)
    .where(
      and(
        // A human retry restarts a crashed stage from the top, so it resets the same round budget a
        // resume does; without it a stage that hits its cap could never be retried.
        inArray(auditLog.action, ['intent.stage.resume', 'intent.retry']),
        eq(auditLog.target, intentId),
      ),
    )
    .orderBy(desc(auditLog.at))
    .limit(1);
  return row?.at ?? null;
};

// A human resume restarts the round budget: only stages finished after the last resume count.
const stagePassRound = async (
  deps: OrchestratorDeps,
  intentId: string,
  kind: StageKind,
): Promise<number> => {
  const since = await lastStageResume(deps, intentId);
  const filters = [
    eq(stages.intentId, intentId),
    eq(stages.kind, kind),
    inArray(stages.status, ['failed', 'blocked']),
  ];
  if (since !== null) filters.push(sql`${stages.finishedAt} > ${since}`);
  const [row] = await deps.db
    .select({ value: sql<number>`count(*)` })
    .from(stages)
    .where(and(...filters));
  return Number(row?.value ?? 0) + 1;
};

const reviewPassRound = (deps: OrchestratorDeps, intentId: string): Promise<number> =>
  stagePassRound(deps, intentId, 'review');

const specCriticPassRound = (deps: OrchestratorDeps, intentId: string): Promise<number> =>
  stagePassRound(deps, intentId, 'spec_critic');

const verifyFinding = (report: VerifyReport): string[] => {
  const gates = report.gates
    .filter((gate) => gate.status === 'fail')
    .map((gate) => `gate ${gate.criterion} failed`);
  const claims = report.claims
    .filter((claim) => claim.status === 'contradicted')
    .map((claim) => `claim contradicted: ${claim.statement}`);
  return [...gates, ...claims];
};

// A failed task verify is not a failed stage: the task goes back to build on the same branch while
// the other tasks keep their progress. The stage is done when the latest run of every task
// succeeded; an earlier failed attempt of a task is history.
const verifyReportProblems = (report: VerifyReport): string[] => [
  ...verifyFinding(report),
  ...report.dodRows
    .filter((row) => row.status === 'fail')
    .map((row) => `DoD row ${row.dodRowId} failed`),
];

const buildStageDone = async (deps: OrchestratorDeps, stageId: string): Promise<boolean> => {
  const runs = await taskRunsOfStage(deps.db, stageId);
  if (runs.length === 0) return false;
  return [...latestTaskRuns(runs).values()].every((run) => run.status === 'succeeded');
};

// A build pass that continues a failed one skips the tasks that already landed, so its own runs
// name only the tasks it resumed. The review that follows still owes the tasks of every failed
// pass it continued their check: walk back over the consecutive failed build stages and union
// their runs with the current ones.
const buildReviewTaskIds = async (deps: OrchestratorDeps, stage: StageRow): Promise<string[]> => {
  const ids = new Set((await taskRunsOfStage(deps.db, stage.id)).map((run) => run.taskId));
  const rows = await deps.db
    .select()
    .from(stages)
    .where(eq(stages.intentId, stage.intentId))
    .orderBy(desc(stages.startedAt), desc(stages.finishedAt));
  const at = rows.findIndex((row) => row.id === stage.id);
  if (at < 0) return [...ids];
  for (let index = at + 1; index < rows.length; index += 1) {
    const previous = rows[index];
    if (previous === undefined || previous.kind !== 'build' || previous.status !== 'failed') break;
    for (const run of await taskRunsOfStage(deps.db, previous.id)) ids.add(run.taskId);
  }
  return [...ids];
};

const legacyStageDone = async (deps: OrchestratorDeps, stage: StageRow): Promise<boolean> => {
  const siblings = await deps.db.select().from(jobs).where(eq(jobs.stageId, stage.id));
  return siblings.every((sibling) => sibling.status === 'succeeded');
};

// A review pass decides only when the last lens has voted: the first changes verdict must not
// cancel the rest, or every build round fixes one finding and the next lens discovers another.
const stageHasActiveJobs = async (deps: OrchestratorDeps, stageId: string): Promise<boolean> => {
  const [active] = await deps.db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.stageId, stageId), inArray(jobs.status, ['queued', 'offered', 'running'])))
    .limit(1);
  return active !== undefined;
};

// The latest verdict of every review job in the stage; a retried job may hold several.
const stageVerdictDecisions = async (
  deps: OrchestratorDeps,
  stageId: string,
): Promise<Map<string, string>> => {
  const rows = await deps.db
    .select({ jobId: verdicts.jobId, decision: verdicts.decision, round: verdicts.round })
    .from(verdicts)
    .innerJoin(jobs, eq(jobs.id, verdicts.jobId))
    .where(eq(jobs.stageId, stageId))
    .orderBy(desc(verdicts.round));
  const byJob = new Map<string, string>();
  for (const row of rows) {
    if (!byJob.has(row.jobId)) byJob.set(row.jobId, row.decision);
  }
  return byJob;
};

async function onIntakeResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  const card = IntentCardSchema.safeParse(result?.card);
  if (!card.success) {
    await retryOrBlock(deps, job, 'intake result has no valid intent card');
    return;
  }
  if (card.data.openQuestions.length > 0) {
    // Persist the partial card: the next attempt reads it, and the UI shows what is still open.
    await submitIntentCard(deps, ORCHESTRATOR, intent, card.data);
    if (job.attempt >= INTAKE_QUESTION_ATTEMPTS) {
      await finishJob(deps, job, 'failed');
      await finishStageRow(
        deps,
        intent,
        stage,
        'blocked',
        `intake left ${card.data.openQuestions.length} open questions; ask the user before the spec`,
      );
      return;
    }
    const agent = await resolveJobAgent(deps, { stage: 'intake' });
    const prompt = await intakePrompt(deps, intent, agent.agentSection, {
      openQuestions: card.data.openQuestions,
    });
    await updateJobPayload(deps, job.id, withJobAgent({ ...jobPayloadOf(job), prompt }, agent));
    await retryOrBlock(deps, job, 'the intent card still has open questions; ask the user before submitting');
    return;
  }
  if ((await finishJob(deps, job, 'succeeded', result)) === null) return;
  await submitIntentCard(deps, ORCHESTRATOR, intent, card.data);
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  await startNext(deps, intent.id, 'intake', job.id);
}

async function onSpecResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
): Promise<void> {
  const latest = await latestSpecRow(deps.db, intent.id);
  // Only a spec this job submitted counts: the stage used to accept any non-draft spec, so a job
  // that returned without calling submit_spec re-ran the critic on the previous spec and silently
  // burned the round.
  const submitted = latest !== null && latest.jobId === job.id ? latest : null;
  if (submitted !== null && submitted.status !== 'draft') {
    if ((await finishJob(deps, job, 'succeeded')) === null) return;
    if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
    await startNext(deps, intent.id, 'spec', job.id);
    return;
  }
  if (submitted === null) {
    await retryOrBlock(deps, job, 'the spec job finished without submitting a spec');
    return;
  }
  const payload = jobPayloadOf(job);
  const card = await loadCard(deps, intent.id);
  if (card !== null && job.attempt < STAGE_LIMITS.spec) {
    const open = await deps.db
      .select()
      .from(findings)
      .where(
        and(eq(findings.intentId, intent.id), eq(findings.role, SPEC_CRITIC_ROLE), eq(findings.status, 'open')),
      );
    const agent = await resolveJobAgent(deps, { stage: 'spec' });
    const investigation = await latestInvestigation(deps, intent.id);
    const projectId = await promptAnchorOf(deps, intent);
    const prompt = await assembleSpecWriterPrompt(deps.memory, {
      projectId,
      intentId: intent.id,
      card,
      acceptedDecisions: await acceptedDecisions(deps, projectId, intent.id),
      agentSection: agent.agentSection,
      previousSpec: latest?.bodyMd ?? '',
      ...(investigation === null ? {} : { previousResearch: investigation }),
      findings: open.map((row) => ({
        ...(row.acId === null ? {} : { acId: row.acId }),
        class: row.class,
        severity: row.severity,
        requirement: row.requirement,
        ...(row.evidence === null ? {} : { evidence: row.evidence }),
        ...(row.requiredChange === null ? {} : { requiredChange: row.requiredChange }),
      })),
    });
    await updateJobPayload(deps, job.id, withJobAgent({ ...payload, prompt }, agent));
  }
  await retryOrBlock(deps, job, 'the mechanical spec critic rejected the spec');
}

async function onSpecCriticResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
): Promise<void> {
  const verdict = await latestVerdictOfJob(deps, job.id);
  if (verdict === null) {
    await retryOrBlock(deps, job, 'spec_critic result has no verdict');
    return;
  }
  if (verdict.decision !== 'approve') {
    if ((await specCriticPassRound(deps, intent.id)) >= STAGE_LIMITS.spec_critic) {
      await finishJob(deps, job, 'failed');
      await finishStageRow(deps, intent, stage, 'blocked', 'spec_critic round limit reached');
      return;
    }
    if ((await finishJob(deps, job, 'failed')) === null) return;
    if ((await finishStageRow(deps, intent, stage, 'failed', 'spec_critic requested changes')) === null) {
      return;
    }
    await startSpec(deps, await reload(deps, intent.id));
    return;
  }
  if ((await finishJob(deps, job, 'succeeded')) === null) return;
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  await startNext(deps, intent.id, 'spec_critic', job.id);
}

async function onPlanResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  const plan = PlanSchema.safeParse(result?.plan);
  if (!plan.success) {
    await retryOrBlock(deps, job, 'plan result has no valid plan');
    return;
  }
  const submitted = await submitPlan(deps, ORCHESTRATOR, intent, plan.data);
  if (submitted.findings.length > 0) {
    // The planner must see its own findings against the plan it just submitted; a blind retry
    // returns the same uncovered ACs and burns the stage budget.
    const [specMd, choices, agent, scope] = await Promise.all([
      latestSpecMd(deps, intent.id),
      planChoices(deps),
      resolveJobAgent(deps, { stage: 'plan' }),
      intentScopeProjects(deps.db, intent.id),
    ]);
    if (specMd !== null) {
      const prompt = planPrompt(specMd, await acIdsOf(deps, intent.id), {
        stacks: choices.stacks,
        lenses: choices.lenses,
        scope,
        agentSection: agent.agentSection,
        previousPlan: plan.data,
        findings: submitted.findings.map(findingView),
        quickFix: intent.workflowId === 'quick-fix',
      });
      await updateJobPayload(deps, job.id, withJobAgent({ ...jobPayloadOf(job), prompt }, agent));
    }
    await retryOrBlock(deps, job, 'the plan critic rejected the plan');
    return;
  }
  if ((await finishJob(deps, job, 'succeeded', result)) === null) return;
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  await startNext(deps, intent.id, 'plan', job.id);
}

async function onLegacyBuildResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  const report = reportOf(result);
  const failed = report === null ? [] : verifyFinding(report);
  if (failed.length > 0) {
    await retryOrBlock(deps, job, failed.join('; '));
    return;
  }
  if ((await finishJob(deps, job, 'succeeded', result)) === null) return;
  if (!(await legacyStageDone(deps, stage))) return;
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  await startNext(deps, intent.id, 'build', job.id);
}

const taskDiffSummaryOf = async (
  deps: OrchestratorDeps,
  intentId: string,
  taskId: string,
): Promise<ChangedFileView[]> => {
  const meta = await readArtifactMeta(deps.db, intentId, `diff_summary:${taskId}`);
  return parseChangedFiles(meta);
};

const taskStageRejection = async (
  deps: OrchestratorDeps,
  intentId: string,
  payload: JobPayload,
  taskId: string,
  result: Record<string, unknown> | undefined,
): Promise<string | null> => {
  const summary = result?.summary;
  switch (payload.kind) {
    case 'build': {
      const report = reportOf(result);
      const failed = report === null ? [] : verifyFinding(report);
      return failed.length === 0 ? null : failed.join('; ');
    }
    case 'reproduce': {
      const files = await taskDiffSummaryOf(deps, intentId, taskId);
      if (typeof summary !== 'string' || summary.trim() === '' || files.length === 0) {
        return 'the reproduce result changed no file and has no summary';
      }
      return null;
    }
    case 'research': {
      if (typeof summary !== 'string' || summary.trim() === '' || summary.length > 4096) {
        return 'the research result has no summary under 4096 characters';
      }
      const files = await taskDiffSummaryOf(deps, intentId, taskId);
      if (!files.some((file) => ResearchReportPathSchema.safeParse(file.path).success)) {
        return 'the research result names no docs/research/YYYY-MM-DD-<slug>.md report';
      }
      return null;
    }
    case 'tests':
    case 'docs':
      return null;
    default:
      return `the task workflow has no ${payload.kind} stage`;
  }
};

async function onTaskStageResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  payload: JobPayload,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  const run = await taskRunOfJob(deps.db, job.id);
  if (run === null) {
    await onLegacyBuildResult(deps, job, stage, intent, result);
    return;
  }
  const plan = await readPlan(deps.db, intent.id);
  const task =
    payload.taskId === undefined
      ? undefined
      : plan?.tasks.find((item) => item.id === payload.taskId);
  if (payload.taskId === undefined || task === undefined) {
    await finishJob(deps, job, 'failed');
    await failStageForJob(deps, job, `the plan no longer contains task ${payload.taskId ?? '(none)'}`);
    return;
  }
  if (payload.kind === 'verify') {
    await onTaskVerifyResult(deps, job, stage, intent, task, run, result);
    return;
  }
  const rejection = await taskStageRejection(deps, intent.id, payload, payload.taskId, result);
  if (rejection !== null) {
    if (job.attempt < MAX_JOB_ATTEMPTS) {
      await retryOrBlock(deps, job, rejection);
      return;
    }
    await finishJob(deps, job, 'failed');
    await failStageForJob(deps, job, rejection);
    return;
  }
  const nextKind = taskWorkflowStages(task.workflow)[run.ordinal + 1];
  const specMd = (await latestSpecMd(deps, intent.id)) ?? '';
  let nextPayload: JobPayload | null = null;
  if (nextKind !== undefined) {
    const [findings, verify, work, plan] = await Promise.all([
      latestReviewFindings(deps, intent.id),
      taskVerifyContext(deps, intent.id, task.id),
      buildWork(deps, intent.id),
      readPlan(deps.db, intent.id),
    ]);
    const planAcIds = plan === null ? new Set<string>() : acceptedAcIdsOfPlan(plan);
    nextPayload = await taskStagePayload(deps, intent.id, task, nextKind, specMd, task.dependsOn, {
      findings: findingsForTask(task, findings, planAcIds),
      verify,
      previousWork: work.get(task.id) ?? null,
    });
  }
  const now = deps.now();
  const next: { job: JobRow | null } = { job: null };
  const finished = await finishJob(deps, job, 'succeeded', result, async (tx) => {
    if (nextKind !== undefined && nextPayload !== null) {
      const inserted = await insertJob(tx, intent, stage, nextPayload, now);
      await insertTaskRun(
        tx,
        intent.id,
        {
          taskId: task.id,
          workflowId: workflowForTaskId(task.workflow).id,
          stageKind: nextKind,
          ordinal: run.ordinal + 1,
          attempt: run.attempt,
          jobId: inserted.id,
        },
        now,
      );
      next.job = inserted;
    }
    await finishTaskRun(tx, run.id, 'succeeded', now);
  });
  if (finished === null) return;
  if (next.job !== null) publishJob(deps, intent, next.job);
  if (!(await buildStageDone(deps, stage.id))) return;
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  await startNext(deps, intent.id, 'build', job.id, {
    taskIds: await buildReviewTaskIds(deps, stage),
  });
}

// The verify job status is the verdict of the task verify: a clean report closes it `succeeded`,
// merges the task branch through the runner and finishes the task pipeline; a failed gate, a
// contradicted claim or a failed DoD row closes it `failed` with the report kept on the job and
// sends only this task back to build on the same branch. The rework budget counts the verify
// rounds of this task inside the current build stage, not the journal attempt: a human retry
// starts a fresh build stage and a fresh budget, so a verify from an earlier pass never counts.
// The stage stays open while its other tasks keep working.
async function onTaskVerifyResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  task: PlanTask,
  run: TaskRunRow,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  const report = reportOf(result);
  if (report === null) {
    await retryOrBlock(deps, job, 'the verify result has no report');
    return;
  }
  const problems = verifyReportProblems(report);
  const finished = await finishJob(
    deps,
    job,
    problems.length === 0 ? 'succeeded' : 'failed',
    result,
    (tx) => applyVerifyReport(tx, intent.id, report),
  );
  if (finished === null) return;
  const now = deps.now();
  if (problems.length === 0) {
    await finishTaskRun(deps.db, run.id, 'succeeded', now);
    if (!(await buildStageDone(deps, stage.id))) return;
    if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
    await startNext(deps, intent.id, 'build', job.id, {
      taskIds: await buildReviewTaskIds(deps, stage),
    });
    return;
  }
  await finishTaskRun(deps.db, run.id, 'failed', now);
  const reason = `verify of task ${task.id} failed: ${problems.join('; ')}`;
  if ((await verifyRoundsInStage(deps.db, stage.id, task.id)) >= MAX_VERIFY_ROUNDS) {
    await finishStageRow(deps, intent, stage, 'failed', reason);
    await cancelStageJobs(deps, intent, stage.id);
    return;
  }
  await reworkTaskAfterVerify(deps, stage, intent, task, run, await verifyContextOf(deps, intent.id, report));
}

// A task whose verify did not land goes back to build on its own branch: every other task of the
// stage already merged, and a new round of verifies over the whole plan is exactly what the
// per-task verify replaced. `resume` keeps the branch the verify judged, so the build sees the
// failed bytes instead of starting over from the intent branch.
async function reworkTaskAfterVerify(
  deps: OrchestratorDeps,
  stage: StageRow,
  intent: IntentRow,
  task: PlanTask,
  run: TaskRunRow,
  verify: VerifyContextView | null,
): Promise<void> {
  const workflow = workflowForTaskId(task.workflow);
  // A failed task verify goes back to the stage that produced the bytes it judged, not to a
  // hardcoded `build`: test-authoring produces them in `tests` and bugfix in `build`.
  const stages = taskWorkflowStages(task.workflow);
  const verifyIndex = stages.indexOf('verify');
  const reworkKind: StageKind = verifyIndex > 0 ? (stages[verifyIndex - 1] ?? 'build') : 'build';
  const [findings, verifyFindings, work, specMd, plan] = await Promise.all([
    latestReviewFindings(deps, intent.id),
    openFindings(deps, intent.id, VERIFY_ROLE),
    buildWork(deps, intent.id),
    latestSpecMd(deps, intent.id),
    readPlan(deps.db, intent.id),
  ]);
  const reworkFindings = [...findings, ...verifyFindings];
  const planAcIds = plan === null ? new Set<string>() : acceptedAcIdsOfPlan(plan);
  const payload = await taskStagePayload(
    deps,
    intent.id,
    task,
    reworkKind,
    specMd ?? '',
    task.dependsOn,
    {
      findings: findingsForTask(task, reworkFindings, planAcIds),
      verify,
      previousWork: work.get(task.id) ?? null,
    },
  );
  const now = deps.now();
  const retry = await deps.db.transaction(async (tx) => {
    const inserted = await insertJob(tx, intent, stage, { ...payload, worktreeMode: 'resume' }, now);
    await insertTaskRun(
      tx,
      intent.id,
      {
        taskId: task.id,
        workflowId: workflow.id,
        stageKind: reworkKind,
        ordinal: Math.max(0, verifyIndex - 1),
        attempt: run.attempt + 1,
        jobId: inserted.id,
      },
      now,
    );
    return inserted;
  });
  publishJob(deps, intent, retry);
}

async function onReviewResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
): Promise<void> {
  const verdict = await latestVerdictOfJob(deps, job.id);
  if (verdict === null) {
    await retryOrBlock(deps, job, 'review result has no verdict');
    return;
  }
  const finished =
    verdict.decision === 'approve'
      ? await finishJob(deps, job, 'succeeded')
      : await finishJob(deps, job, 'failed');
  if (finished === null) return;
  // Wait for the other lenses of this pass: their findings belong to the same rework decision.
  if (await stageHasActiveJobs(deps, stage.id)) return;

  const decisions = await stageVerdictDecisions(deps, stage.id);
  const stageJobs = await deps.db.select({ id: jobs.id }).from(jobs).where(eq(jobs.stageId, stage.id));
  const approvedEverywhere =
    stageJobs.length > 0 && stageJobs.every((row) => decisions.get(row.id) === 'approve');
  if (approvedEverywhere) {
    // An approving lens that left a blocking finding open contradicts itself: treat the pass as
    // changes so the finding reaches the build instead of passing into verify.
    const open = await openFindings(deps, intent.id, REVIEW_ROLE);
    if (!open.some((finding) => finding.severity === 'blocking' && finding.status === 'open')) {
      await closeFindings(deps, intent.id, REVIEW_ROLE, ['open', 'carried']);
      if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
      await startNext(deps, intent.id, 'review', job.id);
      return;
    }
  }

  // Only the findings this pass filed drive its rework. An older carried finding was already
  // answered by its lens in this pass; treating it as open would send finished tasks to build.
  const findings = await findingsOfReviewStage(deps, intent.id, stage.id);
  if ((await reviewPassRound(deps, intent.id)) >= STAGE_LIMITS.review) {
    await carryOpenFindings(deps, intent.id, REVIEW_ROLE);
    if ((await finishStageRow(deps, intent, stage, 'blocked', 'review round limit reached')) === null) {
      return;
    }
    await cancelStageJobs(deps, intent, stage.id);
    return;
  }
  const target = stageBefore(intentWorkflowFor(intent), 'review');
  if (target === null) throw new HttpError('CONFLICT', 'The review stage has no stage to rework');
  const plan = await readPlan(deps.db, intent.id);
  const taskIds = plan === null ? undefined : reworkTaskIds(plan, findings);
  await carryOpenFindings(deps, intent.id, REVIEW_ROLE);
  if (
    (await finishStageRow(
      deps,
      intent,
      stage,
      'failed',
      `review requested changes; reworking ${target.kind}`,
    )) === null
  ) {
    return;
  }
  await startStage(deps, await reload(deps, intent.id), target.kind, taskIds === undefined ? {} : { taskIds });
}

// The plan task whose acceptance covers a failed DoD row goes back to build; a failure with no
// failed DoD row (a gate, a contradicted claim or no report) cannot be scoped and returns
// undefined, which the caller treats as the whole plan.
const verifyReworkTaskIds = async (
  deps: OrchestratorDeps,
  intentId: string,
  report: VerifyReport,
): Promise<readonly string[] | undefined> => {
  const failed = report.dodRows.filter((row) => row.status === 'fail');
  if (failed.length === 0) return undefined;
  const [plan, bundle] = await Promise.all([
    readPlan(deps.db, intentId),
    loadSpecBundle(deps.db, intentId),
  ]);
  if (plan === null) return undefined;
  const acByRequirement = new Map(
    (bundle?.requirements ?? []).map((requirement) => [requirement.id, requirement.acId]),
  );
  const acByDodRow = new Map(
    (bundle?.dodRows ?? []).map((row) => [row.id, acByRequirement.get(row.requirementId)]),
  );
  const acIds = new Set<string>();
  for (const row of failed) {
    const acId = acByDodRow.get(row.dodRowId);
    if (acId === undefined) return undefined;
    acIds.add(acId);
  }
  const selected = plan.tasks.filter((task) => task.acceptance.some((acId) => acIds.has(acId)));
  return selected.length === 0 ? undefined : selected.map((task) => task.id);
};

const rejectionFindingDrafts = (
  plan: Plan | null,
  routing: RejectionRouting,
  rejection: VerifyRejection,
): readonly {
  readonly acId: string | null;
  readonly requirement: string;
  readonly evidence: string;
  readonly requiredChange: string;
}[] => {
  const allPaths = rejection.rejectedPaths.join(', ');
  if (routing.taskIds.length === 0) {
    return [
      {
        acId: null,
        requirement: `Intent verify rejected non-mechanical edits: ${allPaths}`,
        evidence: allPaths,
        requiredChange: `Revert the rejected edits (${allPaths}) and keep the change scoped to the plan; intent verify may change only generated output and merge conflicts.`,
      },
    ];
  }
  const pathsByTask = new Map<string, string[]>();
  for (const entry of routing.paths) {
    if (entry.taskId === null) continue;
    const current = pathsByTask.get(entry.taskId) ?? [];
    current.push(entry.path);
    pathsByTask.set(entry.taskId, current);
  }
  const tasksById = new Map((plan?.tasks ?? []).map((task) => [task.id, task]));
  return routing.taskIds.flatMap((taskId) => {
    const paths = pathsByTask.get(taskId) ?? [];
    if (paths.length === 0) return [];
    const task = tasksById.get(taskId);
    const accepted = task?.acceptance[0];
    const acId = accepted === undefined ? null : normalizedAcId(accepted);
    const joined = paths.join(', ');
    return [
      {
        acId: acId === '' ? null : acId,
        requirement: `Intent verify rejected non-mechanical edits in task ${taskId}: ${joined}`,
        evidence: joined,
        requiredChange: `Revert the rejected edits (${joined}) and keep the change in task ${taskId}; intent verify may change only generated output and merge conflicts.`,
      },
    ];
  });
};

async function onVerifyRejection(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
  rejection: VerifyRejection,
  failure?: string,
): Promise<void> {
  const [plan, bundle] = await Promise.all([
    readPlan(deps.db, intent.id),
    loadSpecBundle(deps.db, intent.id),
  ]);
  const routing = resolveRejectionRouting(plan, bundle, rejection.rejectedPaths);
  const drafts = rejectionFindingDrafts(plan, routing, rejection);
  const roundRows = await deps.db
    .select({ round: findings.round })
    .from(findings)
    .where(and(eq(findings.intentId, intent.id), eq(findings.role, VERIFY_ROLE)))
    .orderBy(desc(findings.round))
    .limit(1);
  const round = (roundRows[0]?.round ?? 0) + 1;
  const created: FindingRow[] = [];
  const finished = await finishJob(deps, job, 'failed', result, async (tx) => {
    if (drafts.length === 0) return;
    const rows = await tx
      .insert(findings)
      .values(
        drafts.map((draft) => ({
          intentId: intent.id,
          jobId: job.id,
          role: VERIFY_ROLE,
          acId: draft.acId,
          class: 'scope' as const,
          severity: 'blocking' as const,
          requirement: draft.requirement,
          evidence: draft.evidence,
          requiredChange: draft.requiredChange,
          status: 'open' as const,
          round,
        })),
      )
      .returning();
    created.push(...rows);
  });
  if (finished === null) return;
  for (const row of created) {
    deps.events.publish({
      type: 'finding.created',
      projectId: intent.projectId,
      data: {
        id: row.id,
        intentId: intent.id,
        class: row.class,
        severity: row.severity,
        acId: row.acId,
      },
    });
  }
  const reason = `${failure ?? rejection.reason}: ${rejection.rejectedPaths.join(', ')}`;
  if ((await finishStageRow(deps, intent, stage, 'failed', reason)) === null) return;
  if (plan === null) return;
  const current = await reload(deps, intent.id);
  const reworking = await advance(deps, current, 'building');
  await notifyVerifyOutcome(deps, {
    intentId: reworking.id,
    projectId: await promptAnchorOf(deps, reworking),
    title: reworking.title,
    outcome: 'building',
    jobId: job.id,
  });
  const context: VerifyContextView = {
    gates: [],
    claims: [],
    dodRows: [],
    passed: false,
    note: `intent verify rejected non-mechanical edits: ${rejection.rejectedPaths.join(', ')}`,
  };
  await startStage(deps, reworking, 'build', {
    ...(routing.taskIds.length === 0 ? {} : { taskIds: routing.taskIds }),
    verify: context,
  });
}

// The intent verify is the full gate on the merged branch: its job status is its verdict, and a
// failed report sends only the tasks whose DoD rows failed back to build with the report as their
// context. A report that fixes a cross-task issue in place passes and is merged by the runner. An
// agent or runner failure without a report has no verdict to act on, so the stage fails for a
// human retry instead of spending a full build on an unknown cause.
async function onVerifyResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
  failure?: string,
): Promise<void> {
  const rejection = verifyRejectionOf(result);
  if (rejection !== null) {
    await onVerifyRejection(deps, job, stage, intent, result, rejection, failure);
    return;
  }
  const report = reportOf(result);
  if (report === null) {
    await finishJob(deps, job, 'failed', result);
    await finishStageRow(deps, intent, stage, 'failed', failure ?? 'verify report is missing');
    return;
  }
  const problems = verifyReportProblems(report);
  const failed = problems.length > 0 || failure !== undefined;
  const finished = await finishJob(
    deps,
    job,
    failed ? 'failed' : 'succeeded',
    result,
    (tx) => applyVerifyReport(tx, intent.id, report),
  );
  if (finished === null) return;
  if (problems.length === 0) {
    if (failure !== undefined) {
      await finishStageRow(deps, intent, stage, 'failed', failure);
      return;
    }
    await closeFindings(deps, intent.id, VERIFY_ROLE, ['open', 'carried']);
    if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
    await startNext(deps, intent.id, 'verify', job.id);
    return;
  }
  if ((await finishStageRow(deps, intent, stage, 'failed', problems.join('; '))) === null) return;
  // A legacy or synthetic intent may have no plan to scope the rework; the failed stage is then
  // the whole outcome and the human decides how to continue.
  if ((await readPlan(deps.db, intent.id)) === null) return;
  const context = await verifyContextOf(deps, intent.id, report);
  const taskIds = await verifyReworkTaskIds(deps, intent.id, report);
  const current = await reload(deps, intent.id);
  const reworking = await advance(deps, current, 'building');
  await notifyVerifyOutcome(deps, {
    intentId: reworking.id,
    projectId: await promptAnchorOf(deps, reworking),
    title: reworking.title,
    outcome: 'building',
    jobId: job.id,
  });
  await startStage(deps, reworking, 'build', {
    ...(taskIds === undefined ? {} : { taskIds }),
    verify: context,
  });
}

const stringOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

const diffSummaryOf = async (deps: OrchestratorDeps, job: JobRow): Promise<ChangedFileView[]> => {
  const meta = await readArtifactMeta(deps.db, job.intentId, `diff_summary:${job.id}`);
  return parseChangedFiles(meta);
};

const retryOrBlockStage = async (
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  reason: string,
): Promise<void> => {
  if (job.attempt < MAX_JOB_ATTEMPTS) {
    await retryOrBlock(deps, job, reason);
    return;
  }
  await finishJob(deps, job, 'failed');
  await finishStageRow(deps, intent, stage, 'blocked', reason);
};

async function failStudyStage(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  reason: string,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  await finishJob(deps, job, 'failed', result);
  await finishStageRow(deps, intent, stage, 'failed', reason);
  await cancelStageJobs(deps, intent, stage.id);
}

const studyFailureReason = (error: unknown, fallback: string): string => {
  if (error instanceof StudyExecutionError) return error.message;
  if (error instanceof Error && error.message.trim() !== '') return error.message;
  return fallback;
};

async function onStudyResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  const claims = deps.studyClaims;
  if (claims === undefined) {
    await failStudyStage(
      deps,
      job,
      stage,
      intent,
      'the study claim writer is not configured',
      result,
    );
    return;
  }
  let handle: StudyExecutionHandle;
  try {
    handle = await executeStudy({
      db: deps.db,
      memory: deps.memory,
      studyClaims: claims,
      intentId: intent.id,
      projectId: await promptAnchorOf(deps, intent),
      jobId: job.id,
      study: result?.study,
      commit: stringOrNull(result?.commit),
      branch: stringOrNull(result?.branch),
    });
  } catch (error: unknown) {
    await failStudyStage(
      deps,
      job,
      stage,
      intent,
      studyFailureReason(error, 'the study result could not be written'),
      result,
    );
    return;
  }
  if ((await finishJob(deps, job, 'succeeded', result)) === null) return;
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  const review = await startStageRow(deps, intent, 'review');
  try {
    await verifyStudyExecution({ memory: deps.memory, handle });
  } catch (error: unknown) {
    await finishStageRow(
      deps,
      intent,
      review,
      'failed',
      studyFailureReason(error, 'the study claims could not be verified'),
    );
    return;
  }
  if ((await finishStageRow(deps, intent, review, 'succeeded')) === null) return;
  const awaiting = await advance(deps, intent, 'awaiting_acceptance');
  await notifyVerifyOutcome(deps, {
    intentId: awaiting.id,
    projectId: await promptAnchorOf(deps, awaiting),
    title: awaiting.title,
    outcome: 'awaiting_acceptance',
    jobId: job.id,
  });
}

async function onResearchResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  if (intent.workflowId === 'study') {
    await onStudyResult(deps, job, stage, intent, result);
    return;
  }
  const summary = result?.summary;
  const files = await diffSummaryOf(deps, job);
  const reportPath =
    files
      .flatMap((file) => {
        const parsed = ResearchReportPathSchema.safeParse(file.path);
        return parsed.success ? [parsed.data] : [];
      })
      .at(0) ?? null;
  if (typeof summary !== 'string' || summary.trim() === '' || summary.length > 4096) {
    await retryOrBlockStage(
      deps,
      job,
      stage,
      intent,
      'the research result has no summary under 4096 characters',
    );
    return;
  }
  if (reportPath === null) {
    await retryOrBlockStage(
      deps,
      job,
      stage,
      intent,
      'the research result names no docs/research/YYYY-MM-DD-<slug>.md report',
    );
    return;
  }
  await writeArtifact(deps.db, {
    intentId: intent.id,
    kind: 'research',
    jobId: job.id,
    meta: {
      summary: summary.trim(),
      reportPath,
      files: files.map((file) => file.path),
      branch: stringOrNull(result?.branch),
      commit: stringOrNull(result?.commit),
      prUrl: stringOrNull(result?.link),
    },
  });
  if ((await finishJob(deps, job, 'succeeded', result)) === null) return;
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  await startNext(deps, intent.id, 'research', job.id);
}

async function onReproduceResult(
  deps: OrchestratorDeps,
  job: JobRow,
  stage: StageRow,
  intent: IntentRow,
  result: Record<string, unknown> | undefined,
): Promise<void> {
  const summary = result?.summary;
  const files = await diffSummaryOf(deps, job);
  if (typeof summary !== 'string' || summary.trim() === '' || files.length === 0) {
    await retryOrBlockStage(
      deps,
      job,
      stage,
      intent,
      'the reproduce result changed no file and has no summary',
    );
    return;
  }
  await writeArtifact(deps.db, {
    intentId: intent.id,
    kind: 'reproduce',
    jobId: job.id,
    meta: {
      summary: summary.trim(),
      files: files.map((file) => file.path),
      branch: stringOrNull(result?.branch),
      commit: stringOrNull(result?.commit),
      prUrl: stringOrNull(result?.link),
    },
  });
  if ((await finishJob(deps, job, 'succeeded', result)) === null) return;
  if ((await finishStageRow(deps, intent, stage, 'succeeded')) === null) return;
  await startNext(deps, intent.id, 'reproduce', job.id);
}

export async function onJobResult(
  deps: OrchestratorDeps,
  job: JobRow,
  status: JobResultStatus,
  result: Record<string, unknown> | undefined,
  error?: string,
): Promise<void> {
  const intent = await reload(deps, job.intentId);
  if (isTerminalStatus(intent.status)) return;
  if (job.status !== 'offered' && job.status !== 'running') return;
  const payload = jobPayloadOf(job);
  if (payload.kind === 'discuss' && job.stageId === null) {
    await onDiscussResult(deps, job, intent, status, result, error);
    return;
  }
  const stage = await loadStage(deps.db, job.stageId);
  if (!stage || (stage.status !== 'pending' && stage.status !== 'running')) return;
  if (status !== 'succeeded') {
    if (intent.workflowId === 'study' && payload.kind === 'research') {
      const reason = error?.trim() || `the study job ${status}`;
      await failStudyStage(deps, job, stage, intent, reason, result);
      return;
    }
    if (stage.kind === 'verify' && payload.kind === 'verify') {
      await onVerifyResult(deps, job, stage, intent, result, error ?? `job ${status}`);
      return;
    }
    const failedVerify =
      stage.kind === 'build' && payload.kind === 'verify' && payload.taskId !== undefined
        ? await taskRunOfJob(deps.db, job.id)
        : null;
    if (failedVerify !== null && payload.taskId !== undefined) {
      const plan = await readPlan(deps.db, intent.id);
      const task = plan?.tasks.find((item) => item.id === payload.taskId);
      if (task !== undefined) {
        // An agent failure or a merge conflict is still a failed verify of this task: the failed
        // job keeps the report it submitted, and the report is the context of the rework instead
        // of re-running the verify against the same bytes. Without a report the error is the note.
        const report = reportOf(result);
        const lastReport: VerifyContextView =
          report === null
            ? {
                gates: [],
                claims: [],
                dodRows: [],
                passed: false,
                note: error === undefined ? `the verify job ${status}` : `the verify job ${status}: ${error}`,
              }
            : await verifyContextOf(deps, intent.id, report);
        await finishJob(deps, job, 'failed', result, (tx) =>
          finishTaskRun(tx, failedVerify.id, 'failed', deps.now()),
        );
        const current = await reload(deps, intent.id);
        const activeStage = await loadStage(deps.db, stage.id);
        if (activeStage === null || (activeStage.status !== 'running' && activeStage.status !== 'pending')) {
          return;
        }
        if ((await verifyRoundsInStage(deps.db, activeStage.id, task.id)) >= MAX_VERIFY_ROUNDS) {
          await finishStageRow(deps, current, activeStage, 'failed', error ?? `the verify job ${status}`);
          await cancelStageJobs(deps, current, activeStage.id);
          return;
        }
        await reworkTaskAfterVerify(deps, activeStage, current, task, failedVerify, lastReport);
        return;
      }
    }
    await retryOrBlock(deps, job, error ?? `job ${status}`);
    return;
  }
  if (stage.kind === 'build') {
    await onTaskStageResult(deps, job, stage, intent, payload, result);
    return;
  }
  switch (payload.kind) {
    case 'intake':
      await onIntakeResult(deps, job, stage, intent, result);
      return;
    case 'spec':
      await onSpecResult(deps, job, stage, intent);
      return;
    case 'spec_critic':
      await onSpecCriticResult(deps, job, stage, intent);
      return;
    case 'plan':
      await onPlanResult(deps, job, stage, intent, result);
      return;
    case 'review':
      await onReviewResult(deps, job, stage, intent);
      return;
    case 'verify':
      await onVerifyResult(deps, job, stage, intent, result);
      return;
    case 'research':
      await onResearchResult(deps, job, stage, intent, result);
      return;
    case 'reproduce':
      await onReproduceResult(deps, job, stage, intent, result);
      return;
    case 'accept':
      await finishStageRow(deps, intent, stage, 'succeeded');
      return;
    case 'discuss':
    case 'tests':
    case 'docs':
      return;
  }
}

export async function onJobSpec(
  deps: OrchestratorDeps,
  job: JobRow,
  bodyMd: string,
): Promise<void> {
  const intent = await reload(deps, job.intentId);
  if (intent.status !== 'clarifying' && intent.status !== 'specified') return;
  await submitSpec(deps, ORCHESTRATOR, intent, { bodyMd }, job.id);
  const reloaded = await reload(deps, job.intentId);
  publishJob(deps, reloaded, job);
}

export async function onBuildDiff(
  deps: OrchestratorDeps,
  job: JobRow,
  kind: 'diff_summary' | 'link',
  meta: Record<string, unknown>,
): Promise<void> {
  const payload = jobPayloadOf(job);
  // The task diff is the work a task's review reads and its verdict binds to. Review and verify
  // jobs do not change the bytes, so their (empty) diff must not replace it under the task key.
  const workKinds = new Set(['build', 'tests', 'docs', 'research', 'reproduce']);
  const taskDiff = payload.taskId !== undefined && workKinds.has(payload.kind);
  const suffix = taskDiff ? payload.taskId : job.id;
  await writeArtifact(deps.db, {
    intentId: job.intentId,
    kind: `${kind}:${suffix}`,
    jobId: job.id,
    meta: { ...meta, jobId: job.id, taskId: payload.taskId ?? null },
  });
}
