import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  JobPayloadSchema,
  type IntentStatus,
  type IntentSummary,
  type NotificationKind,
  type ProjectRef,
  type WorkAttention,
  type WorkAttentionKind,
  type WorkHealth,
  type WorkSegments,
  type WorkSegment,
  type WorkView,
  type WorkQuery,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import type { ProjectRole } from '@intentra/contracts';
import {
  escalations,
  intentProjects,
  intents,
  jobs,
  notifications,
  projects,
  projectRunners,
  runners,
  type WorkspaceRow,
} from '../db/schema.js';
import { intentScopes } from '../intents/scope.js';
import { isQueueStale } from '../orchestrator/queue-rules.js';
import { decodeCursor } from '../pagination.js';
import { intentSummaryRows, projectIntentSummaries, type IntentRowWithProject } from './intents.js';
import { notificationWindowStart } from './notifications.js';
import { workspaceQueue } from './queue.js';

export const WORK_HEALTH_WINDOW_MS = 86_400_000;
const ATTENTION_CAP = 50;

const ACTIVE_STATUSES = ['building', 'verifying', 'awaiting_acceptance'] as const satisfies readonly IntentStatus[];
const QUEUED_STATUSES = ['draft', 'clarifying', 'specified', 'critiqued', 'planned'] as const satisfies readonly IntentStatus[];
const DONE_STATUSES = ['accepted', 'rejected', 'cancelled', 'dropped'] as const satisfies readonly IntentStatus[];

const ATTENTION_KIND_ORDER: Record<WorkAttentionKind, number> = {
  question: 0,
  acceptance: 1,
  gate_failed: 2,
  runner_offline: 3,
  missing_runner: 4,
};

const segmentStatuses = (segment: WorkSegment): readonly IntentStatus[] | undefined => {
  if (segment === 'active') return ACTIVE_STATUSES;
  if (segment === 'queued') return QUEUED_STATUSES;
  if (segment === 'done') return DONE_STATUSES;
  return undefined;
};

const statusCount = (statuses: readonly IntentStatus[]): SQL<number> =>
  sql<number>`(count(*) filter (where ${inArray(intents.status, [...statuses])}))::int`;

const iso = (value: Date): string => value.toISOString();
const dateOf = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));
const ageMs = (createdAt: string, now: Date): number => Math.max(0, now.getTime() - Date.parse(createdAt));

const compareAttention = (left: WorkAttention, right: WorkAttention): number => {
  const kind = ATTENTION_KIND_ORDER[left.kind] - ATTENTION_KIND_ORDER[right.kind];
  if (kind !== 0) return kind;
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
};

export interface WorkViewInput {
  readonly workspace: WorkspaceRow;
  readonly role: ProjectRole;
  readonly viewerId: string;
  readonly query: WorkQuery;
  readonly now: Date;
}

export async function buildWorkView(db: Database, input: WorkViewInput): Promise<WorkView> {
  const { workspace, viewerId, query, now } = input;
  const anchor = alias(projects, 'work_anchor');
  const notificationProject = alias(projects, 'work_notification_project');

  const projectRows = await db
    .select({ id: projects.id, key: projects.key, name: projects.name })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspace.id), isNull(projects.archivedAt)))
    .orderBy(asc(projects.key));
  const filteredProject =
    query.project === undefined ? undefined : projectRows.find((project) => project.key === query.project);
  if (query.project !== undefined && filteredProject === undefined) {
    throw new WorkQueryError(`Unknown project ${query.project}`);
  }
  const projectId = filteredProject?.id;

  const intentConditions = (): SQL[] => {
    const conditions: SQL[] = [
      sql`coalesce(${intents.workspaceId}, ${anchor.workspaceId}) = ${workspace.id}`,
      isNull(anchor.archivedAt),
    ];
    if (projectId !== undefined) {
      conditions.push(
        or(
          eq(intents.projectId, projectId),
          sql`exists (select 1 from ${intentProjects} ip where ip.intent_id = ${intents.id} and ip.project_id = ${projectId})`,
        ) as SQL,
      );
    }
    return conditions;
  };

  const mineCondition = sql`(exists (select 1 from ${escalations} e where e.intent_id = ${intents.id} and e.status = 'open') or exists (select 1 from ${notifications} n where n.intent_id = ${intents.id} and n.user_id = ${viewerId} and n.resolved_at is null))`;

  const [countsRow] = await db
    .select({
      all: sql<number>`count(*)::int`,
      mine: sql<number>`(count(*) filter (where ${mineCondition}))::int`,
      active: statusCount(ACTIVE_STATUSES),
      queued: statusCount(QUEUED_STATUSES),
      done: statusCount(DONE_STATUSES),
    })
    .from(intents)
    .leftJoin(anchor, eq(anchor.id, intents.projectId))
    .where(and(...intentConditions()));
  const segments: WorkSegments = {
    all: Number(countsRow?.all ?? 0),
    mine: Number(countsRow?.mine ?? 0),
    active: Number(countsRow?.active ?? 0),
    queued: Number(countsRow?.queued ?? 0),
    done: Number(countsRow?.done ?? 0),
  };

  const page = await intentSummaryRows(db, {
    viewer: { id: viewerId },
    workspaceId: workspace.id,
    projectId,
    statuses: segmentStatuses(query.segment),
    conditions: query.segment === 'mine' ? [mineCondition] : [],
    cursor: query.cursor === undefined ? undefined : decodeCursor(query.cursor),
    limit: query.limit,
  });
  const healthPage = await intentSummaryRows(db, {
    viewer: { id: viewerId },
    workspaceId: workspace.id,
    statuses: ['accepted'],
    orderBy: 'accepted',
    limit: 3,
  });

  const uniqueRows = new Map<string, IntentRowWithProject>();
  for (const row of [...page.page, ...healthPage.page]) uniqueRows.set(row.intent.id, row);
  const summaryRowsIn = [...uniqueRows.values()];
  const scopes =
    summaryRowsIn.length === 0
      ? new Map()
      : await intentScopes(db, summaryRowsIn.map((row) => row.intent), {
          id: workspace.id,
          key: workspace.key,
        });
  const summaries = await projectIntentSummaries(db, summaryRowsIn, now, scopes);
  const summaryById = new Map(summaries.map((summary) => [summary.id, summary]));
  const items = page.page.flatMap((row) => {
    const summary = summaryById.get(row.intent.id);
    return summary === undefined ? [] : [summary];
  });
  const results: IntentSummary[] = healthPage.page.flatMap((row) => {
    const summary = summaryById.get(row.intent.id);
    return summary === undefined ? [] : [summary];
  });

  const questionRows = await db
    .select({
      escalationId: escalations.id,
      intentId: escalations.intentId,
      intentTitle: intents.title,
      anchorKey: anchor.key,
      createdAt: escalations.createdAt,
      openCount: sql<number>`count(*) over (partition by ${escalations.intentId})::int`,
      oldestAt: sql<Date>`min(${escalations.createdAt}) over (partition by ${escalations.intentId})`,
      rank: sql<number>`row_number() over (partition by ${escalations.intentId} order by case when ${escalations.kind} = 'scope' then 0 else 1 end, ${escalations.position} asc, ${escalations.createdAt} asc, ${escalations.id} asc)::int`,
    })
    .from(escalations)
    .innerJoin(intents, eq(escalations.intentId, intents.id))
    .leftJoin(anchor, eq(intents.projectId, anchor.id))
    .where(and(eq(escalations.status, 'open'), ...intentConditions()));

  const notificationRows = await db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      sourceId: notifications.sourceId,
      intentId: notifications.intentId,
      runnerId: notifications.runnerId,
      projectId: notifications.projectId,
      createdAt: notifications.createdAt,
      intentTitle: intents.title,
      anchorKey: anchor.key,
      projectKey: notificationProject.key,
    })
    .from(notifications)
    .leftJoin(intents, eq(notifications.intentId, intents.id))
    .leftJoin(anchor, eq(intents.projectId, anchor.id))
    .leftJoin(notificationProject, eq(notifications.projectId, notificationProject.id))
    .where(
      and(
        eq(notifications.userId, viewerId),
        isNull(notifications.resolvedAt),
        gte(notifications.createdAt, notificationWindowStart(now)),
        inArray(notifications.kind, [
          'acceptance',
          'gate_failed',
          'runner_offline',
        ] as NotificationKind[]),
        or(
          and(
            isNotNull(notifications.intentId),
            sql`coalesce(${intents.workspaceId}, ${anchor.workspaceId}) = ${workspace.id}`,
            isNull(anchor.archivedAt),
            projectId === undefined
              ? undefined
              : or(
                  eq(intents.projectId, projectId),
                  sql`exists (select 1 from ${intentProjects} ip where ip.intent_id = ${intents.id} and ip.project_id = ${projectId})`,
                ),
          ),
          and(
            isNull(notifications.intentId),
            sql`exists (select 1 from ${projects} np where np.id = ${notifications.projectId} and np.workspace_id = ${workspace.id} and np.archived_at is null)`,
            projectId === undefined ? undefined : eq(notifications.projectId, projectId),
          ),
        ) as SQL,
      ),
    );

  const attentionIntentIds = new Set<string>();
  for (const row of questionRows) attentionIntentIds.add(row.intentId);
  for (const row of notificationRows) {
    if (row.intentId !== null) attentionIntentIds.add(row.intentId);
  }
  const scopeRows =
    attentionIntentIds.size === 0
      ? []
      : await db
          .select({ intentId: intentProjects.intentId, key: projects.key })
          .from(intentProjects)
          .innerJoin(projects, eq(projects.id, intentProjects.projectId))
          .where(
            and(
              inArray(intentProjects.intentId, [...attentionIntentIds]),
              isNull(projects.archivedAt),
            ),
          )
          .orderBy(intentProjects.position);
  const scopeKeys = new Map<string, string[]>();
  for (const row of scopeRows) {
    const keys = scopeKeys.get(row.intentId) ?? [];
    keys.push(row.key);
    scopeKeys.set(row.intentId, keys);
  }
  for (const row of questionRows) {
    if (!scopeKeys.has(row.intentId) && row.anchorKey !== null) {
      scopeKeys.set(row.intentId, [row.anchorKey]);
    }
  }
  for (const row of notificationRows) {
    if (row.intentId !== null && !scopeKeys.has(row.intentId) && row.anchorKey !== null) {
      scopeKeys.set(row.intentId, [row.anchorKey]);
    }
  }

  const gateSourceIds = [
    ...new Set(
      notificationRows
        .filter((row) => row.kind === 'gate_failed')
        .map((row) => row.sourceId),
    ),
  ];
  const gateJobs =
    gateSourceIds.length === 0
      ? []
      : await db
          .select({ id: jobs.id, payload: jobs.payload })
          .from(jobs)
          .where(inArray(jobs.id, gateSourceIds));
  const taskByJob = new Map<string, string | null>();
  for (const row of gateJobs) {
    const payload = JobPayloadSchema.safeParse(row.payload);
    taskByJob.set(row.id, payload.success ? (payload.data.taskId ?? null) : null);
  }

  const queue = await workspaceQueue(
    db,
    workspace,
    workspace.reservedInteractiveShare,
    now,
    filteredProject?.key,
  );

  const cards: WorkAttention[] = [];
  for (const row of questionRows) {
    if (Number(row.rank) !== 1) continue;
    const createdAt = iso(dateOf(row.oldestAt));
    cards.push({
      id: `question:${row.intentId}`,
      kind: 'question',
      intentId: row.intentId,
      intentTitle: row.intentTitle,
      projectKeys: [...(scopeKeys.get(row.intentId) ?? [])],
      questionId: row.escalationId,
      questionCount: Number(row.openCount),
      taskId: null,
      runnerId: null,
      createdAt,
      ageMs: ageMs(createdAt, now),
    });
  }

  const intentNotifications = (kind: NotificationKind): Map<string, typeof notificationRows> => {
    const grouped = new Map<string, typeof notificationRows>();
    for (const row of notificationRows) {
      if (row.kind !== kind || row.intentId === null) continue;
      const list = grouped.get(row.intentId) ?? [];
      list.push(row);
      grouped.set(row.intentId, list);
    }
    return grouped;
  };

  for (const [intentId, rows] of intentNotifications('acceptance')) {
    const ordered = [...rows].sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
    const first = ordered[0];
    if (first === undefined) continue;
    const createdAt = iso(first.createdAt);
    cards.push({
      id: `acceptance:${intentId}`,
      kind: 'acceptance',
      intentId,
      intentTitle: first.intentTitle,
      projectKeys: [...(scopeKeys.get(intentId) ?? [])],
      questionId: null,
      questionCount: 0,
      taskId: null,
      runnerId: null,
      createdAt,
      ageMs: ageMs(createdAt, now),
    });
  }

  for (const [intentId, rows] of intentNotifications('gate_failed')) {
    const ordered = [...rows].sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
    const first = ordered[0];
    if (first === undefined) continue;
    const createdAt = iso(first.createdAt);
    cards.push({
      id: `gate_failed:${intentId}`,
      kind: 'gate_failed',
      intentId,
      intentTitle: first.intentTitle,
      projectKeys: [...(scopeKeys.get(intentId) ?? [])],
      questionId: null,
      questionCount: 0,
      taskId: taskByJob.get(first.sourceId) ?? null,
      runnerId: null,
      createdAt,
      ageMs: ageMs(createdAt, now),
    });
  }

  const offlineByRunner = new Map<string, typeof notificationRows>();
  for (const row of notificationRows) {
    if (row.kind !== 'runner_offline' || row.runnerId === null) continue;
    const list = offlineByRunner.get(row.runnerId) ?? [];
    list.push(row);
    offlineByRunner.set(row.runnerId, list);
  }
  for (const [runnerId, rows] of offlineByRunner) {
    const ordered = [...rows].sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
    const first = ordered[0];
    if (first === undefined) continue;
    const createdAt = iso(first.createdAt);
    const keys = [
      ...new Set(
        rows.flatMap((row) => (row.projectKey === null ? [] : [row.projectKey])),
      ),
    ];
    cards.push({
      id: `runner_offline:${runnerId}`,
      kind: 'runner_offline',
      intentId: null,
      intentTitle: null,
      projectKeys: keys,
      questionId: null,
      questionCount: 0,
      taskId: null,
      runnerId,
      createdAt,
      ageMs: ageMs(createdAt, now),
    });
  }

  for (const project of queue.projects) {
    const waiting = project.items.filter((item) => item.reason === 'no_runner');
    if (waiting.length === 0) continue;
    const createdAt = waiting.reduce(
      (oldest, item) => (item.queuedAt < oldest ? item.queuedAt : oldest),
      waiting[0]?.queuedAt ?? iso(now),
    );
    cards.push({
      id: `missing_runner:${project.projectKey}`,
      kind: 'missing_runner',
      intentId: null,
      intentTitle: null,
      projectKeys: [project.projectKey],
      questionId: null,
      questionCount: 0,
      taskId: null,
      runnerId: null,
      createdAt,
      ageMs: ageMs(createdAt, now),
    });
  }

  const attention = [...cards].sort(compareAttention).slice(0, ATTENTION_CAP);

  const windowStart = new Date(now.getTime() - WORK_HEALTH_WINDOW_MS);
  const [checksRow] = await db
    .select({
      passed: sql<number>`(count(*) filter (where ${jobs.status} = 'succeeded'))::int`,
      failed: sql<number>`(count(*) filter (where ${jobs.status} = 'failed'))::int`,
    })
    .from(jobs)
    .innerJoin(intents, eq(jobs.intentId, intents.id))
    .leftJoin(anchor, eq(intents.projectId, anchor.id))
    .where(
      and(
        sql`${jobs.payload}->>'kind' = 'verify'`,
        inArray(jobs.status, ['succeeded', 'failed']),
        gte(jobs.finishedAt, windowStart),
        lte(jobs.finishedAt, now),
        ...intentConditions(),
      ),
    );

  const bindingRows = await db
    .select({
      projectKey: projects.key,
      runnerId: projectRunners.runnerId,
      status: runners.status,
      lastSeenAt: runners.lastSeenAt,
    })
    .from(projectRunners)
    .innerJoin(runners, eq(runners.id, projectRunners.runnerId))
    .innerJoin(projects, eq(projects.id, projectRunners.projectId))
    .where(
      and(
        eq(projects.workspaceId, workspace.id),
        isNull(projectRunners.staleAt),
        isNull(runners.revokedAt),
        isNull(projects.archivedAt),
      ),
    );
  const bindingsByProject = new Map<string, { total: Set<string>; online: Set<string> }>();
  for (const row of bindingRows) {
    const entry = bindingsByProject.get(row.projectKey) ?? { total: new Set(), online: new Set() };
    entry.total.add(row.runnerId);
    if (row.status === 'online' && !isQueueStale(row.lastSeenAt, now)) entry.online.add(row.runnerId);
    bindingsByProject.set(row.projectKey, entry);
  }
  const health: WorkHealth = {
    results,
    checks: {
      windowMs: WORK_HEALTH_WINDOW_MS,
      passed: Number(checksRow?.passed ?? 0),
      failed: Number(checksRow?.failed ?? 0),
    },
    runners: projectRows.map((project) => ({
      projectKey: project.key,
      online: bindingsByProject.get(project.key)?.online.size ?? 0,
      total: bindingsByProject.get(project.key)?.total.size ?? 0,
    })),
  };

  const viewProjects: ProjectRef[] = projectRows.map((project) => ({
    id: project.id,
    key: project.key,
    name: project.name,
  }));

  return {
    workspace: {
      key: workspace.key,
      name: workspace.name,
      role: input.role,
      projectCount: projectRows.length,
      reservedInteractiveShare: workspace.reservedInteractiveShare,
    },
    projects: viewProjects,
    attention,
    segments,
    intents: { items, nextCursor: page.nextCursor },
    queue,
    health,
    generatedAt: iso(now),
  };
}

export class WorkQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkQueryError';
  }
}
