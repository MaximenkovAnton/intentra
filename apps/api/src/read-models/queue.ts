import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  JobPayloadSchema,
  type JobLane,
  type JobStatus,
  type StageKind,
  type QueueItem,
  type QueueProject,
  type QueueRunner,
  type QueueView,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { intents, jobs, projects, projectRunners, runners, type WorkspaceRow } from '../db/schema.js';
import { intentPriorityOf } from '../dto.js';
import { compareQueueOrder, isQueueStale, queueReason, reservedSlots } from '../orchestrator/queue-rules.js';

interface QueuedJobRow {
  readonly jobId: string;
  readonly intentId: string;
  readonly lane: JobLane;
  readonly status: JobStatus;
  readonly payload: Record<string, unknown>;
  readonly createdAt: Date;
  readonly intentTitle: string;
  readonly intentPriority: string;
  readonly intentPausedAt: Date | null;
  readonly projectId: string | null;
}

const kindOf = (row: QueuedJobRow): StageKind => {
  const parsed = JobPayloadSchema.safeParse(row.payload);
  return parsed.success ? parsed.data.kind : 'build';
};

interface RunnerState {
  readonly view: QueueRunner;
  readonly free: number;
  readonly batchPaused: boolean;
}

export async function workspaceQueue(
  db: Database,
  workspace: WorkspaceRow,
  share: number,
  now: Date,
  projectKey?: string,
): Promise<QueueView> {
  const projectConditions = [eq(projects.workspaceId, workspace.id), isNull(projects.archivedAt)];
  if (projectKey !== undefined) projectConditions.push(eq(projects.key, projectKey));
  const projectRows = await db
    .select({ id: projects.id, key: projects.key, name: projects.name })
    .from(projects)
    .where(and(...projectConditions))
    .orderBy(asc(projects.key));
  const projectById = new Map(projectRows.map((project) => [project.id, project]));
  const projectIds = [...projectById.keys()];
  if (projectIds.length === 0) {
    return {
      workspaceKey: workspace.key,
      generatedAt: now.toISOString(),
      totals: { queued: 0, active: 0, capacity: 0, free: 0, reserved: 0 },
      projects: [],
      runners: [],
    };
  }

  const jobRows: readonly QueuedJobRow[] = await db
    .select({
      jobId: jobs.id,
      intentId: jobs.intentId,
      lane: jobs.lane,
      status: jobs.status,
      payload: jobs.payload,
      createdAt: jobs.createdAt,
      intentTitle: intents.title,
      intentPriority: intents.priority,
      intentPausedAt: intents.pausedAt,
      projectId: sql<string | null>`coalesce(${jobs.payload}->>'projectId', ${intents.projectId}::text)`,
    })
    .from(jobs)
    .innerJoin(intents, eq(jobs.intentId, intents.id))
    .where(
      and(
        inArray(jobs.status, ['queued', 'offered', 'running']),
        sql`coalesce(${jobs.payload}->>'projectId', ${intents.projectId}::text) = any(${sql.param(projectIds)}::text[])`,
      ),
    );

  const bindingRows = await db
    .select({
      projectId: projectRunners.projectId,
      runnerId: runners.id,
      runnerName: runners.name,
      capacity: runners.capacity,
      status: runners.status,
      lastSeenAt: runners.lastSeenAt,
      batchPausedAt: runners.batchPausedAt,
    })
    .from(projectRunners)
    .innerJoin(runners, eq(runners.id, projectRunners.runnerId))
    .innerJoin(projects, eq(projects.id, projectRunners.projectId))
    .where(
      and(
        eq(projects.workspaceId, workspace.id),
        inArray(projectRunners.projectId, projectIds),
        isNull(projectRunners.staleAt),
        isNull(runners.revokedAt),
        isNull(projects.archivedAt),
      ),
    )
    .orderBy(asc(projectRunners.runnerId));

  const runnerIds = [...new Set(bindingRows.map((binding) => binding.runnerId))];
  const activeByRunner = new Map<string, number>();
  if (runnerIds.length > 0) {
    const counts = await db
      .select({ runnerId: jobs.runnerId, value: sql<number>`count(*)::int` })
      .from(jobs)
      .where(and(inArray(jobs.runnerId, runnerIds), inArray(jobs.status, ['offered', 'running'])))
      .groupBy(jobs.runnerId);
    for (const row of counts) {
      if (row.runnerId !== null) activeByRunner.set(row.runnerId, Number(row.value));
    }
  }

  const runnerStates = new Map<string, RunnerState>();
  const boundByProject = new Map<string, string[]>();
  for (const binding of bindingRows) {
    const bound = boundByProject.get(binding.projectId) ?? [];
    bound.push(binding.runnerId);
    boundByProject.set(binding.projectId, bound);
    if (runnerStates.has(binding.runnerId)) continue;
    const online = binding.status === 'online' && !isQueueStale(binding.lastSeenAt, now);
    runnerStates.set(binding.runnerId, {
      view: {
        runnerId: binding.runnerId,
        name: binding.runnerName,
        online,
        capacity: binding.capacity,
        reserved: reservedSlots(binding.capacity, share),
        free: binding.capacity - (activeByRunner.get(binding.runnerId) ?? 0),
        batchPausedAt: binding.batchPausedAt?.toISOString() ?? null,
      },
      free: binding.capacity - (activeByRunner.get(binding.runnerId) ?? 0),
      batchPaused: binding.batchPausedAt !== null,
    });
  }

  const queuedByProject = new Map<string, QueuedJobRow[]>();
  const activeByProject = new Map<string, number>();
  for (const row of jobRows) {
    if (row.projectId === null || !projectById.has(row.projectId)) continue;
    if (row.status === 'queued') {
      const list = queuedByProject.get(row.projectId) ?? [];
      list.push(row);
      queuedByProject.set(row.projectId, list);
    } else {
      activeByProject.set(row.projectId, (activeByProject.get(row.projectId) ?? 0) + 1);
    }
  }

  const itemsByProject = new Map<string, QueueItem[]>();
  for (const [projectId, rows] of queuedByProject) {
    const ordered = [...rows].sort((left, right) =>
      compareQueueOrder(
        {
          lane: left.lane,
          kind: kindOf(left),
          priority: intentPriorityOf(left.intentPriority),
          createdAt: left.createdAt,
          id: left.jobId,
        },
        {
          lane: right.lane,
          kind: kindOf(right),
          priority: intentPriorityOf(right.intentPriority),
          createdAt: right.createdAt,
          id: right.jobId,
        },
      ),
    );
    const boundRunnerIds = boundByProject.get(projectId) ?? [];
    const boundStates = boundRunnerIds.flatMap((runnerId) => {
      const state = runnerStates.get(runnerId);
      return state === undefined || !state.view.online ? [] : [state];
    });
    const items: QueueItem[] = [];
    for (const row of ordered) {
      const payload = JobPayloadSchema.safeParse(row.payload);
      if (!payload.success) continue;
      items.push({
        jobId: row.jobId,
        intentId: row.intentId,
        intentTitle: row.intentTitle,
        intentPriority: intentPriorityOf(row.intentPriority),
        kind: payload.data.kind,
        lane: row.lane,
        position: items.length + 1,
        reason: queueReason({
          lane: row.lane,
          intentPaused: row.intentPausedAt !== null,
          boundRunnerCount: boundRunnerIds.length,
          runners: boundStates.map((state) => ({
            free: state.free,
            reserved: state.view.reserved,
            batchPaused: state.batchPaused,
          })),
        }),
        wait: null,
        queuedAt: row.createdAt.toISOString(),
      });
    }
    itemsByProject.set(projectId, items);
  }

  const projectEntries: QueueProject[] = projectRows.map((project) => {
    const items = itemsByProject.get(project.id) ?? [];
    return {
      projectKey: project.key,
      projectName: project.name,
      queued: items.length,
      active: activeByProject.get(project.id) ?? 0,
      items,
    };
  });

  return {
    workspaceKey: workspace.key,
    generatedAt: now.toISOString(),
    totals: {
      queued: projectEntries.reduce((sum, project) => sum + project.queued, 0),
      active: projectEntries.reduce((sum, project) => sum + project.active, 0),
      capacity: [...runnerStates.values()].reduce((sum, state) => sum + state.view.capacity, 0),
      free: [...runnerStates.values()].reduce((sum, state) => sum + Math.max(0, state.free), 0),
      reserved: [...runnerStates.values()].reduce((sum, state) => sum + state.view.reserved, 0),
    },
    projects: projectEntries,
    runners: [...runnerStates.values()].map((state) => state.view).sort((left, right) =>
      left.runnerId < right.runnerId ? -1 : left.runnerId > right.runnerId ? 1 : 0,
    ),
  };
}
