import type { Channels } from '../channels/service.js';
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, lt, lte, notExists, notInArray, or, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import {
  INTENT_PRIORITY_RANK,
  JobPayloadSchema,
  type FindingStatus,
  type JobPayload,
  type StageKind,
  type WorkflowId,
} from '@intentra/contracts';
import type { Database, QueryExecutor } from '../db/client.js';
import type { EventBus } from '../events/bus.js';
import type { MemoryApi } from '../memory/index.js';
import type { StudyClaimsClient } from '../study/claims-client.js';
import { laneForKind, laneRank } from './queue-rules.js';
import {
  findings,
  intentProjects,
  intentRunnerGroupProjects,
  intentRunnerGroups,
  intents,
  jobs,
  projects,
  runners,
  stages,
  taskRuns,
  type FindingRow,
  type IntentRow,
  type JobRow,
  type StageRow,
  type TaskRunRow,
} from '../db/schema.js';

export interface OrchestratorDeps {
  readonly db: Database;
  readonly events: EventBus;
  readonly memory: MemoryApi;
  readonly now: () => Date;
  readonly logger: FastifyBaseLogger;
  readonly channels?: Channels;
  /**
   * Tell the hub to stop a job that the centre has just requeued, expired or cancelled, so the
   * runner does not keep working on work the queue has taken back and the connection can take
   * the next offer.
   */
  readonly cancelJob?: (runnerId: string, jobId: string, reason: string) => void;
  /** Writes and reads study claims through the internal memory API with its token. */
  readonly studyClaims?: StudyClaimsClient;
}

export const MAX_JOB_ATTEMPTS = 3;
// A failed verify sends one task back to build. This counts the verify rounds of one task inside
// one build stage; `MAX_JOB_ATTEMPTS` stays the runner retry budget of a single job.
export const MAX_VERIFY_ROUNDS = 3;
// The runner renews a running job's lease every heartbeat (`DEFAULT_HEARTBEAT_SECONDS` = 30 s
// in `crates/runner-core/src/transport.rs`). Keep the centre's lease at three heartbeats so one
// late or queued heartbeat cannot requeue a job the runner is still working on.
export const LEASE_MS = 90_000;
// Self-healing renewal is bounded by the job's own timeout plus this grace: past that deadline
// the job is treated as dead even if the connection still claims it.
export const LEASE_RENEWAL_GRACE_MS = 5 * 60_000;

export const backoffFor = (attempt: number): number =>
  Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1));

const releaseClaim = (deps: OrchestratorDeps, job: JobRow, reason: string): void => {
  if (job.runnerId === null) return;
  deps.cancelJob?.(job.runnerId, job.id, reason);
};

export function jobPayloadOf(job: JobRow): JobPayload {
  const parsed = JobPayloadSchema.safeParse(job.payload);
  if (!parsed.success) throw new Error(`job ${job.id} has an invalid payload`);
  return parsed.data;
}

export function publishStage(deps: OrchestratorDeps, intent: IntentRow, stage: StageRow): void {
  deps.events.publish({
    type: 'stage.updated',
    projectId: intent.projectId,
    data: {
      id: stage.id,
      intentId: intent.id,
      kind: stage.kind,
      status: stage.status,
      attempt: stage.attempt,
    },
  });
}

export function publishJob(deps: OrchestratorDeps, intent: IntentRow, job: JobRow): void {
  deps.events.publish({
    type: 'job.updated',
    projectId: intent.projectId,
    data: { id: job.id, intentId: intent.id, stageId: job.stageId, status: job.status, attempt: job.attempt },
  });
  const payload = JobPayloadSchema.safeParse(job.payload);
  deps.events.publish({
    type: 'queue.updated',
    projectId: (payload.success ? payload.data.projectId : undefined) ?? intent.projectId,
    workspaceId: intent.workspaceId,
    data: { jobId: job.id },
  });
}

export async function loadIntent(db: Database, intentId: string): Promise<IntentRow | null> {
  const [row] = await db.select().from(intents).where(eq(intents.id, intentId)).limit(1);
  return row ?? null;
}

export async function loadStage(db: Database, stageId: string | null): Promise<StageRow | null> {
  if (stageId === null) return null;
  const [row] = await db.select().from(stages).where(eq(stages.id, stageId)).limit(1);
  return row ?? null;
}

export type InsertExecutor = Pick<Database, 'insert'>;

export async function insertStageRow(
  executor: InsertExecutor,
  intent: IntentRow,
  kind: StageKind,
  now: Date,
): Promise<StageRow> {
  const [stage] = await executor
    .insert(stages)
    .values({ intentId: intent.id, kind, status: 'running', startedAt: now })
    .returning();
  if (!stage) throw new Error('stage insert returned no row');
  return stage;
}

export async function startStageRow(
  deps: OrchestratorDeps,
  intent: IntentRow,
  kind: StageKind,
): Promise<StageRow> {
  const stage = await insertStageRow(deps.db, intent, kind, deps.now());
  publishStage(deps, intent, stage);
  return stage;
}

export async function finishStageRow(
  deps: OrchestratorDeps,
  intent: IntentRow,
  stage: StageRow,
  status: 'succeeded' | 'failed' | 'blocked' | 'cancelled',
  error?: string,
): Promise<StageRow | null> {
  const [updated] = await deps.db
    .update(stages)
    .set({ status, finishedAt: deps.now(), error: error ?? null })
    .where(and(eq(stages.id, stage.id), inArray(stages.status, ['pending', 'running'])))
    .returning();
  if (!updated) return null;
  publishStage(deps, intent, updated);
  return updated;
}

export async function insertJob(
  executor: InsertExecutor,
  intent: IntentRow,
  stage: StageRow | null,
  payload: JobPayload,
  now: Date,
): Promise<JobRow> {
  const [job] = await executor
    .insert(jobs)
    .values({
      intentId: intent.id,
      stageId: stage?.id ?? null,
      runtime: 'auto',
      status: 'queued',
      lane: laneForKind(payload.kind),
      payload: JobPayloadSchema.parse(payload),
      nextAttemptAt: now,
    })
    .returning();
  if (!job) throw new Error('job insert returned no row');
  return job;
}

export interface NewTaskRun {
  readonly taskId: string;
  readonly workflowId: WorkflowId;
  readonly stageKind: StageKind;
  readonly ordinal: number;
  readonly attempt: number;
  readonly jobId: string;
}

export async function insertTaskRun(
  executor: InsertExecutor,
  intentId: string,
  run: NewTaskRun,
  now: Date,
): Promise<TaskRunRow> {
  const [row] = await executor
    .insert(taskRuns)
    .values({
      intentId,
      taskId: run.taskId,
      workflowId: run.workflowId,
      stageKind: run.stageKind,
      ordinal: run.ordinal,
      attempt: run.attempt,
      status: 'running',
      jobId: run.jobId,
      createdAt: now,
    })
    .returning();
  if (!row) throw new Error('task run insert returned no row');
  return row;
}

export async function finishTaskRun(
  executor: QueryExecutor,
  runId: string,
  status: 'succeeded' | 'failed' | 'cancelled',
  now: Date,
): Promise<void> {
  await executor
    .update(taskRuns)
    .set({ status, finishedAt: now })
    .where(and(eq(taskRuns.id, runId), inArray(taskRuns.status, ['pending', 'running'])));
}

export async function failTaskRunsForJobs(
  executor: QueryExecutor,
  jobIds: readonly string[],
  status: 'failed' | 'cancelled',
  now: Date,
): Promise<void> {
  if (jobIds.length === 0) return;
  await executor
    .update(taskRuns)
    .set({ status, finishedAt: now })
    .where(and(inArray(taskRuns.jobId, [...jobIds]), inArray(taskRuns.status, ['pending', 'running'])));
}

export async function taskRunsOfStage(
  executor: QueryExecutor,
  stageId: string,
): Promise<readonly TaskRunRow[]> {
  const rows = await executor
    .select({ run: taskRuns })
    .from(taskRuns)
    .innerJoin(jobs, eq(jobs.id, taskRuns.jobId))
    .where(eq(jobs.stageId, stageId));
  return rows.map((row) => row.run);
}

export async function verifyRoundsInStage(
  executor: QueryExecutor,
  stageId: string,
  taskId: string,
): Promise<number> {
  const runs = await taskRunsOfStage(executor, stageId);
  return runs.filter((run) => run.stageKind === 'verify' && run.taskId === taskId).length;
}

export async function taskRunOfJob(executor: QueryExecutor, jobId: string): Promise<TaskRunRow | null> {
  const [row] = await executor.select().from(taskRuns).where(eq(taskRuns.jobId, jobId)).limit(1);
  return row ?? null;
}

export async function activeBuildStage(
  executor: QueryExecutor,
  intentId: string,
): Promise<StageRow | null> {
  const [row] = await executor
    .select()
    .from(stages)
    .where(
      and(
        eq(stages.intentId, intentId),
        eq(stages.kind, 'build'),
        inArray(stages.status, ['pending', 'running']),
      ),
    )
    .limit(1);
  return row ?? null;
}

// A new build pass numbers its task runs above every attempt already journaled for the intent.
// A task whose failed verify sent it back to build inside an earlier pass owns the next attempt
// number on that task, and the unique index is per (task, stage kind, attempt): deriving the pass
// number from the stage count would hand the retried pass an attempt the journal already uses.
export async function nextBuildAttempt(executor: QueryExecutor, intentId: string): Promise<number> {
  const [row] = await executor
    .select({ value: sql<number>`coalesce(max(${taskRuns.attempt}), -1)` })
    .from(taskRuns)
    .where(eq(taskRuns.intentId, intentId));
  return Number(row?.value ?? -1) + 1;
}

export async function enqueueJob(
  deps: OrchestratorDeps,
  intent: IntentRow,
  stage: StageRow,
  payload: JobPayload,
): Promise<JobRow> {
  const job = await insertJob(deps.db, intent, stage, payload, deps.now());
  publishJob(deps, intent, job);
  return job;
}

// A stage journals every attempt of a task pipeline: build, verify, a failed verify and its build
// retry. The latest run per task is the state of that task now, and an earlier failed attempt is
// history rather than a reason to keep the stage open or to hold a dependent task back.
export function latestTaskRuns(runs: readonly TaskRunRow[]): Map<string, TaskRunRow> {
  const latest = new Map<string, TaskRunRow>();
  for (const run of runs) {
    const previous = latest.get(run.taskId);
    if (
      previous === undefined ||
      previous.createdAt < run.createdAt ||
      (previous.createdAt.getTime() === run.createdAt.getTime() && previous.id < run.id)
    ) {
      latest.set(run.taskId, run);
    }
  }
  return latest;
}

async function isTaskReady(deps: OrchestratorDeps, job: JobRow, payload: JobPayload): Promise<boolean> {
  if (payload.taskId === undefined || payload.dependsOn.length === 0 || job.stageId === null) return true;
  const latest = latestTaskRuns(await taskRunsOfStage(deps.db, job.stageId));
  return payload.dependsOn.every((taskId) => {
    const run = latest.get(taskId);
    return run === undefined || run.status === 'succeeded';
  });
}

export interface RunnerEligibility {
  readonly runnerId: string;
  readonly projectIds: ReadonlySet<string>;
}

export interface QueuedJobOffer {
  readonly job: JobRow;
  readonly projectKey: string | null;
}

interface DispatchGroup {
  readonly runnerId: string | null;
  readonly projectIds: readonly string[];
}

interface IntentDispatchContext {
  readonly anchorProjectId: string | null;
  readonly anchorKey: string | null;
  readonly scope: readonly { readonly projectId: string; readonly key: string }[];
  readonly workspaceProjects: readonly { readonly projectId: string; readonly key: string }[];
  readonly groups: ReadonlyMap<string, DispatchGroup>;
}

const dispatchContext = async (
  db: Database,
  intentId: string,
  anchorProjectId: string | null,
  workspaceId: string | null,
): Promise<IntentDispatchContext> => {
  const [anchorRows, scope, workspaceProjects, groupRows] = await Promise.all([
    anchorProjectId === null
      ? Promise.resolve([])
      : db.select({ key: projects.key }).from(projects).where(eq(projects.id, anchorProjectId)).limit(1),
    db
      .select({ projectId: intentProjects.projectId, key: projects.key })
      .from(intentProjects)
      .innerJoin(projects, eq(projects.id, intentProjects.projectId))
      .where(eq(intentProjects.intentId, intentId))
      .orderBy(asc(intentProjects.position)),
    workspaceId === null
      ? Promise.resolve([])
      : db
          .select({ projectId: projects.id, key: projects.key })
          .from(projects)
          .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.archivedAt)))
          .orderBy(asc(projects.key)),
    db
      .select({ id: intentRunnerGroups.id, runnerId: intentRunnerGroups.runnerId })
      .from(intentRunnerGroups)
      .where(eq(intentRunnerGroups.intentId, intentId)),
  ]);
  const groupProjects =
    groupRows.length === 0
      ? []
      : await db
          .select({
            groupId: intentRunnerGroupProjects.groupId,
            projectId: intentRunnerGroupProjects.projectId,
          })
          .from(intentRunnerGroupProjects)
          .where(eq(intentRunnerGroupProjects.intentId, intentId));
  const projectIdsByGroup = new Map<string, string[]>();
  for (const row of groupProjects) {
    const list = projectIdsByGroup.get(row.groupId) ?? [];
    list.push(row.projectId);
    projectIdsByGroup.set(row.groupId, list);
  }
  return {
    anchorProjectId,
    anchorKey: anchorRows[0]?.key ?? null,
    scope,
    workspaceProjects,
    groups: new Map(
      groupRows.map((group) => [
        group.id,
        { runnerId: group.runnerId, projectIds: projectIdsByGroup.get(group.id) ?? [] },
      ]),
    ),
  };
};

const groupForProject = (
  context: IntentDispatchContext,
  projectId: string,
): DispatchGroup | null => {
  for (const group of context.groups.values()) {
    if (group.projectIds.includes(projectId)) return group;
  }
  return null;
};

// A job without a project is intent-level work: it goes to any runner bound to the anchor or to a
// scope project, and its offer names the anchor when that is bound, else the first bound project.
const offerKey = (
  context: IntentDispatchContext,
  projectId: string,
  bound: ReadonlySet<string>,
): string | null => {
  if (projectId === context.anchorProjectId) {
    return bound.has(projectId) ? context.anchorKey : null;
  }
  const inScope = context.scope.find((project) => project.projectId === projectId);
  return inScope === undefined || !bound.has(projectId) ? null : inScope.key;
};

export async function nextQueuedJob(
  deps: OrchestratorDeps,
  runner: RunnerEligibility,
  now: Date,
): Promise<QueuedJobOffer | null> {
  if (runner.projectIds.size === 0) return null;
  const priorityRank = sql`case ${intents.priority} when 'urgent' then ${INTENT_PRIORITY_RANK.urgent} when 'high' then ${INTENT_PRIORITY_RANK.high} when 'normal' then ${INTENT_PRIORITY_RANK.normal} when 'low' then ${INTENT_PRIORITY_RANK.low} else ${INTENT_PRIORITY_RANK.normal} end`;
  const laneOrder = sql`case ${jobs.lane} when 'interactive' then ${laneRank('interactive')} when 'batch' then ${laneRank('batch')} end`;
  const kindOrder = sql`case when ${jobs.lane} = 'interactive' and ${jobs.payload}->>'kind' = 'discuss' then 0 else 1 end`;
  const rows = await deps.db
    .select({ job: jobs })
    .from(jobs)
    .innerJoin(intents, eq(jobs.intentId, intents.id))
    .where(
      and(
        eq(jobs.status, 'queued'),
        lte(jobs.nextAttemptAt, now),
        or(
          inArray(intents.projectId, [...runner.projectIds]),
          exists(
            deps.db
              .select({ one: sql`1` })
              .from(intentProjects)
              .where(
                and(
                  eq(intentProjects.intentId, intents.id),
                  inArray(intentProjects.projectId, [...runner.projectIds]),
                ),
              ),
          ),
          and(
            isNull(intents.projectId),
            isNull(jobs.stageId),
            notExists(
              deps.db
                .select({ one: sql`1` })
                .from(intentProjects)
                .where(eq(intentProjects.intentId, intents.id)),
            ),
            exists(
              deps.db
                .select({ one: sql`1` })
                .from(projects)
                .where(
                  and(
                    inArray(projects.id, [...runner.projectIds]),
                    eq(projects.workspaceId, intents.workspaceId),
                    isNull(projects.archivedAt),
                  ),
                ),
            ),
          ),
        ),
        // A soft pause keeps the queued jobs unoffered until a human continues the intent.
        isNull(intents.pausedAt),
      ),
    )
    .orderBy(
      asc(laneOrder),
      asc(kindOrder),
      desc(priorityRank),
      asc(jobs.createdAt),
      asc(jobs.id),
    )
    .limit(50);
  const contexts = new Map<string, Promise<IntentDispatchContext>>();
  const contextOf = async (job: JobRow): Promise<IntentDispatchContext> => {
    const cached = contexts.get(job.intentId);
    if (cached !== undefined) return cached;
    const loaded = (async (): Promise<IntentDispatchContext> => {
      const [intent] = await deps.db
        .select({ anchorProjectId: intents.projectId, workspaceId: intents.workspaceId })
        .from(intents)
        .where(eq(intents.id, job.intentId))
        .limit(1);
      return dispatchContext(
        deps.db,
        job.intentId,
        intent?.anchorProjectId ?? null,
        intent?.workspaceId ?? null,
      );
    })();
    contexts.set(job.intentId, loaded);
    return loaded;
  };
  for (const row of rows) {
    const payload = JobPayloadSchema.safeParse(row.job.payload);
    if (!payload.success) continue;
    if (!(await isTaskReady(deps, row.job, payload.data))) continue;
    const context = await contextOf(row.job);
    const projectId = payload.data.projectId ?? context.anchorProjectId;
    if (projectId === null) {
      const boundScope = context.scope.filter((project) => runner.projectIds.has(project.projectId));
      const anchorBound =
        context.anchorProjectId !== null && runner.projectIds.has(context.anchorProjectId);
      const key = anchorBound ? context.anchorKey : (boundScope[0]?.key ?? null);
      if (key !== null) return { job: row.job, projectKey: key };
      // A projectless, scopeless discuss job still belongs to the intent workspace: any active
      // binding to a project of that workspace may take it, and the offer names that project.
      if (context.anchorProjectId === null && context.scope.length === 0) {
        const boundWorkspace = context.workspaceProjects.find((project) =>
          runner.projectIds.has(project.projectId),
        );
        if (boundWorkspace !== undefined) {
          return { job: row.job, projectKey: boundWorkspace.key };
        }
      }
      continue;
    }
    const inScope =
      projectId === context.anchorProjectId ||
      context.scope.some((project) => project.projectId === projectId);
    if (!inScope) continue;
    const group = groupForProject(context, projectId);
    if (group !== null && group.runnerId !== null) {
      if (group.runnerId !== runner.runnerId) continue;
      if (!group.projectIds.every((id) => runner.projectIds.has(id))) continue;
      return { job: row.job, projectKey: offerKey(context, projectId, runner.projectIds) };
    }
    const key = offerKey(context, projectId, runner.projectIds);
    if (key !== null) return { job: row.job, projectKey: key };
  }
  return null;
}

export async function claimJob(
  deps: OrchestratorDeps,
  job: JobRow,
  runnerId: string,
  runtime: string,
  now: Date,
): Promise<JobRow | null> {
  const [claimed] = await deps.db
    .update(jobs)
    .set({
      status: 'offered',
      runnerId,
      runtime,
      leaseUntil: new Date(now.getTime() + LEASE_MS),
      attempt: job.attempt + 1,
    })
    .where(
      and(
        eq(jobs.id, job.id),
        eq(jobs.status, 'queued'),
        // `nextQueuedJob` already skipped a paused intent, but a pause can land between that read
        // and this update; the same gate here keeps the dispatcher from overtaking the human.
        notExists(
          deps.db
            .select({ one: sql`1` })
            .from(intents)
            .where(and(eq(intents.id, jobs.intentId), isNotNull(intents.pausedAt))),
        ),
        or(
          eq(jobs.lane, 'interactive'),
          notExists(
            deps.db
              .select({ one: sql`1` })
              .from(runners)
              .where(and(eq(runners.id, runnerId), isNotNull(runners.batchPausedAt))),
          ),
        ),
      ),
    )
    .returning();
  // The dispatcher owns the runner's capacity and serialises its offer passes, so the claim only
  // has to win the queued -> offered transition.
  if (!claimed) return null;
  const intent = await loadIntent(deps.db, claimed.intentId);
  if (intent) publishJob(deps, intent, claimed);
  return claimed;
}

export async function markJobRunning(
  deps: OrchestratorDeps,
  jobId: string,
  runnerId: string,
  now: Date,
): Promise<JobRow | null> {
  const [job] = await deps.db
    .update(jobs)
    .set({ status: 'running', startedAt: now, leaseUntil: new Date(now.getTime() + LEASE_MS) })
    .where(and(eq(jobs.id, jobId), eq(jobs.runnerId, runnerId), inArray(jobs.status, ['offered', 'running'])))
    .returning();
  if (!job) return null;
  const intent = await loadIntent(deps.db, job.intentId);
  if (intent) publishJob(deps, intent, job);
  return job;
}

export async function renewJobLease(
  deps: OrchestratorDeps,
  jobId: string,
  runnerId: string,
  now: Date,
): Promise<boolean> {
  const [job] = await deps.db
    .update(jobs)
    .set({ leaseUntil: new Date(now.getTime() + LEASE_MS) })
    .where(and(eq(jobs.id, jobId), eq(jobs.runnerId, runnerId), inArray(jobs.status, ['offered', 'running'])))
    .returning({ id: jobs.id });
  return job !== undefined;
}

export async function finishJob(
  deps: OrchestratorDeps,
  job: JobRow,
  status: 'succeeded' | 'failed' | 'cancelled' | 'expired',
  result?: Record<string, unknown>,
  withinTransaction?: (executor: QueryExecutor) => Promise<void>,
): Promise<JobRow | null> {
  const update = async (executor: QueryExecutor): Promise<JobRow | undefined> => {
    const [row] = await executor
      .update(jobs)
      .set({
        status,
        finishedAt: deps.now(),
        leaseUntil: null,
        ...(result === undefined
          ? {}
          : { result: sql`coalesce(${jobs.result}, '{}'::jsonb) || ${JSON.stringify(result)}::jsonb` }),
      })
      .where(and(eq(jobs.id, job.id), notInArray(jobs.status, ['succeeded', 'failed', 'cancelled', 'expired'])))
      .returning();
    return row;
  };
  const updated =
    withinTransaction === undefined
      ? await update(deps.db)
      : await deps.db.transaction(async (tx) => {
          const row = await update(tx);
          if (row !== undefined) await withinTransaction(tx);
          return row;
        });
  if (updated === undefined) return null;
  const intent = await loadIntent(deps.db, updated.intentId);
  if (intent) publishJob(deps, intent, updated);
  return updated;
}

export async function failStageForJob(deps: OrchestratorDeps, job: JobRow, error: string): Promise<void> {
  const stage = await loadStage(deps.db, job.stageId);
  if (!stage || (stage.status !== 'running' && stage.status !== 'pending')) return;
  const intent = await loadIntent(deps.db, job.intentId);
  if (!intent) return;
  const now = deps.now();
  await finishStageRow(deps, intent, stage, 'failed', error);
  await failTaskRunsForJobs(deps.db, [job.id], 'failed', now);
  // A failed stage has no one to finish its other jobs, and a queued job from a failed stage would
  // still be offered to a runner and then ignored: cancel the remaining siblings with it.
  await cancelStageJobs(deps, intent, stage.id);
}

const isStudyResearchJob = async (
  deps: OrchestratorDeps,
  job: JobRow,
): Promise<boolean> => {
  const payload = JobPayloadSchema.safeParse(job.payload);
  if (!payload.success || payload.data.kind !== 'research') return false;
  const [row] = await deps.db
    .select({ workflowId: intents.workflowId })
    .from(intents)
    .where(eq(intents.id, job.intentId))
    .limit(1);
  return row?.workflowId === 'study';
};

export async function requeueJob(
  deps: OrchestratorDeps,
  job: JobRow,
  now: Date,
  reason: string,
  immediate = false,
): Promise<'requeued' | 'expired'> {
  if (await isStudyResearchJob(deps, job)) {
    const failed = await finishJob(deps, job, 'failed');
    if (failed !== null) {
      await failStageForJob(deps, job, reason);
      releaseClaim(deps, job, reason);
    }
    return 'expired';
  }
  if (job.attempt >= MAX_JOB_ATTEMPTS) {
    const expired = await finishJob(deps, job, 'expired');
    if (expired === null) return 'expired';
    await failStageForJob(deps, job, reason);
    releaseClaim(deps, job, reason);
    return 'expired';
  }
  const [updated] = await deps.db
    .update(jobs)
    .set({
      status: 'queued',
      runnerId: null,
      runnerSeq: null,
      leaseUntil: null,
      startedAt: null,
      nextAttemptAt: immediate ? now : new Date(now.getTime() + backoffFor(job.attempt)),
    })
    .where(and(eq(jobs.id, job.id), inArray(jobs.status, ['offered', 'running'])))
    .returning();
  if (updated) {
    const intent = await loadIntent(deps.db, updated.intentId);
    if (intent) publishJob(deps, intent, updated);
    releaseClaim(deps, job, reason);
  }
  return 'requeued';
}

const withinRenewalDeadline = (job: JobRow, now: Date): boolean => {
  if (job.startedAt === null) return false;
  const parsed = JobPayloadSchema.safeParse(job.payload);
  const timeoutSeconds = parsed.success ? parsed.data.limits.timeoutSeconds : 3600;
  return now.getTime() <= job.startedAt.getTime() + timeoutSeconds * 1_000 + LEASE_RENEWAL_GRACE_MS;
};

/**
 * Requeue every job whose lease expired. A job that a live runner connection still claims is
 * renewed instead of requeued: the heartbeat that should have renewed it can be late (or queued
 * behind other messages) while the runner is still working, and requeueing it would throw the
 * work away and wedge the connection. Past the job's own timeout the claim is not trusted.
 */
export async function requeueExpiredLeases(
  deps: OrchestratorDeps,
  now: Date,
  heldByLiveRunner: (job: JobRow) => boolean = () => false,
): Promise<number> {
  const rows = await deps.db
    .select()
    .from(jobs)
    .where(and(inArray(jobs.status, ['offered', 'running']), lt(jobs.leaseUntil, now)));
  let requeued = 0;
  for (const job of rows) {
    if (job.runnerId !== null && heldByLiveRunner(job) && withinRenewalDeadline(job, now)) {
      await renewJobLease(deps, job.id, job.runnerId, now);
      continue;
    }
    await requeueJob(deps, job, now, 'lease expired');
    requeued += 1;
  }
  return requeued;
}

export async function requeueRunnerJobs(
  deps: OrchestratorDeps,
  runnerId: string,
  now: Date,
): Promise<readonly JobRow[]> {
  const rows = await deps.db
    .select()
    .from(jobs)
    .where(and(eq(jobs.runnerId, runnerId), inArray(jobs.status, ['offered', 'running'])));
  const requeued: JobRow[] = [];
  for (const job of rows) {
    if ((await requeueJob(deps, job, now, 'runner disconnected', true)) === 'requeued') requeued.push(job);
  }
  return requeued;
}

export interface CancelledWork {
  readonly jobs: readonly JobRow[];
  readonly stages: readonly StageRow[];
}

export async function cancelActiveWork(
  executor: QueryExecutor,
  intentId: string,
  now: Date,
): Promise<CancelledWork> {
  const running = await executor
    .select()
    .from(jobs)
    .where(and(eq(jobs.intentId, intentId), inArray(jobs.status, ['queued', 'offered', 'running'])));
  const cancelled: JobRow[] = [];
  for (const job of running) {
    const [updated] = await executor
      .update(jobs)
      .set({ status: 'cancelled', finishedAt: now, leaseUntil: null })
      .where(and(eq(jobs.id, job.id), inArray(jobs.status, ['queued', 'offered', 'running'])))
      .returning();
    if (!updated) continue;
    cancelled.push(updated);
  }
  await failTaskRunsForJobs(
    executor,
    cancelled.map((job) => job.id),
    'cancelled',
    now,
  );
  const cancelledStages = await executor
    .update(stages)
    .set({ status: 'cancelled', finishedAt: now })
    .where(and(eq(stages.intentId, intentId), inArray(stages.status, ['pending', 'running'])))
    .returning();
  return { jobs: cancelled, stages: cancelledStages };
}

export function publishCancelledWork(
  deps: OrchestratorDeps,
  intent: IntentRow,
  work: CancelledWork,
  reason: string,
): void {
  for (const job of work.jobs) {
    publishJob(deps, intent, job);
    releaseClaim(deps, job, reason);
  }
  for (const stage of work.stages) publishStage(deps, intent, stage);
}

export async function cancelStageJobs(
  deps: OrchestratorDeps,
  intent: IntentRow,
  stageId: string,
): Promise<number> {
  const now = deps.now();
  const rows = await deps.db
    .update(jobs)
    .set({ status: 'cancelled', finishedAt: now, leaseUntil: null })
    .where(and(eq(jobs.stageId, stageId), inArray(jobs.status, ['queued', 'offered', 'running'])))
    .returning();
  await failTaskRunsForJobs(
    deps.db,
    rows.map((job) => job.id),
    'cancelled',
    now,
  );
  for (const job of rows) {
    publishJob(deps, intent, job);
    releaseClaim(deps, job, 'stage cancelled');
  }
  return rows.length;
}

export async function updateJobPayload(
  deps: OrchestratorDeps,
  jobId: string,
  payload: JobPayload,
): Promise<void> {
  await deps.db
    .update(jobs)
    .set({ payload: JobPayloadSchema.parse(payload) })
    .where(eq(jobs.id, jobId));
}

// A requeued job is handed to the same agent again; without the reason it repeats the result the
// centre just rejected. The note is appended to the prompt the agent will read next attempt. Read
// the row back first: the caller may have just replaced the prompt with stage context.
export const retryOrBlock = async (
  deps: OrchestratorDeps,
  job: JobRow,
  reason: string,
): Promise<void> => {
  const [current] = await deps.db.select().from(jobs).where(eq(jobs.id, job.id)).limit(1);
  const payload = jobPayloadOf(current ?? job);
  const note = [
    '## Previous attempt',
    reason,
    '',
    'The previous run did not complete this stage. Fix this cause before returning; do not repeat the same result.',
  ].join('\n');
  await updateJobPayload(deps, job.id, { ...payload, prompt: `${payload.prompt}\n\n${note}` });
  await requeueJob(deps, job, deps.now(), reason);
};

export const isRunnerSeqNew = (job: JobRow, seq: number): boolean =>
  job.runnerSeq === null || job.runnerSeq < seq;

export async function commitRunnerSeq(
  deps: OrchestratorDeps,
  jobId: string,
  seq: number,
): Promise<void> {
  await deps.db
    .update(jobs)
    .set({ runnerSeq: seq })
    .where(
      and(
        eq(jobs.id, jobId),
        inArray(jobs.status, ['offered', 'running']),
        or(isNull(jobs.runnerSeq), lt(jobs.runnerSeq, seq)),
      ),
    );
}

export async function mergeJobUsage(
  deps: OrchestratorDeps,
  jobId: string,
  usage: { readonly inputTokens?: number; readonly outputTokens?: number },
): Promise<void> {
  const input = usage.inputTokens ?? 0;
  const output = usage.outputTokens ?? 0;
  if (input === 0 && output === 0) return;
  await deps.db
    .update(jobs)
    .set({
      result: sql`jsonb_set(jsonb_set(coalesce(${jobs.result}, '{}'::jsonb), '{inputTokens}', to_jsonb(coalesce((${jobs.result} ->> 'inputTokens')::int, 0) + ${input})), '{outputTokens}', to_jsonb(coalesce((${jobs.result} ->> 'outputTokens')::int, 0) + ${output}))`,
    })
    .where(eq(jobs.id, jobId));
}

export async function closeFindings(
  deps: OrchestratorDeps,
  intentId: string,
  role: string,
  statuses: readonly FindingStatus[],
): Promise<void> {
  await deps.db
    .update(findings)
    .set({ status: 'closed' })
    .where(
      and(
        eq(findings.intentId, intentId),
        eq(findings.role, role),
        inArray(findings.status, [...statuses]),
      ),
    );
}

export async function closeCarriedFindings(
  deps: OrchestratorDeps,
  intentId: string,
  role: string,
): Promise<void> {
  await closeFindings(deps, intentId, role, ['carried']);
}

export async function carryOpenFindings(
  deps: OrchestratorDeps,
  intentId: string,
  role?: string,
): Promise<FindingRow[]> {
  return deps.db
    .update(findings)
    .set({ status: 'carried' })
    .where(
      and(
        eq(findings.intentId, intentId),
        eq(findings.status, 'open'),
        ...(role === undefined ? [] : [eq(findings.role, role)]),
      ),
    )
    .returning();
}
