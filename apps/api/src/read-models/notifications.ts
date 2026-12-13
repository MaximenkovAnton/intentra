import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  type ActiveNotificationItem,
  type ActiveNotificationList,
  type NotificationItem,
  type NotificationKind,
  type NotificationList,
  type NotificationReadAck,
  type NotificationStatus,
  type NotificationsQuery,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { afterCreatedAt, createdAtText, decodeCursor, encodeCursor, pageOf } from '../pagination.js';
import { intentProjectKeys } from '../intents/scope.js';
import { taskIdsOfJobs } from '../notifications/task-ids.js';
import {
  intents,
  notificationPreferences,
  notifications,
  projectMembers,
  projects,
  type NotificationRow,
} from '../db/schema.js';

export const NOTIFICATION_RETENTION_DAYS = 90;
export const NOTIFICATION_RETENTION_MS = NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const notificationWindowStart = (now: Date): Date =>
  new Date(now.getTime() - NOTIFICATION_RETENTION_MS);

const statusOf = (row: { readonly readAt: Date | null; readonly resolvedAt: Date | null }): NotificationStatus => {
  if (row.resolvedAt !== null) return 'resolved';
  if (row.readAt !== null) return 'read';
  return 'unread';
};

const unreadOnly = (): SQL => and(isNull(notifications.readAt), isNull(notifications.resolvedAt)) as SQL;

const statusPredicate = (status: NotificationsQuery['status']): SQL | undefined => {
  if (status === 'unread') return unreadOnly();
  if (status === 'read') return and(isNotNull(notifications.readAt), isNull(notifications.resolvedAt)) as SQL;
  if (status === 'resolved') return isNotNull(notifications.resolvedAt);
  if (status === 'history') {
    return or(isNotNull(notifications.readAt), isNotNull(notifications.resolvedAt)) as SQL;
  }
  return undefined;
};

const visibility = (
  userId: string,
  accessibleProjectIds: readonly string[],
  now: Date,
  status?: NotificationsQuery['status'],
): SQL => {
  const visible = and(
    eq(notifications.userId, userId),
    gte(notifications.createdAt, notificationWindowStart(now)),
    or(
      isNull(notifications.projectId),
      inArray(notifications.projectId, [...accessibleProjectIds]),
    ) as SQL,
  ) as SQL;
  const filtered = statusPredicate(status);
  return filtered === undefined ? visible : (and(visible, filtered) as SQL);
};

const inWorkspace = (workspaceId: string): SQL =>
  or(
    sql`exists (select 1 from ${projects} p where p.id = ${notifications.projectId} and p.workspace_id = ${workspaceId} and p.archived_at is null)`,
    sql`exists (select 1 from ${intents} i left join ${projects} ip on ip.id = i.project_id where i.id = ${notifications.intentId} and coalesce(i.workspace_id, ip.workspace_id) = ${workspaceId})`,
  ) as SQL;

interface NotificationItemRow {
  readonly notification: NotificationRow;
  readonly projectKey: string | null;
  readonly projectName: string | null;
  readonly projectWorkspaceId: string | null;
  readonly intentWorkspaceId: string | null;
  readonly anchorWorkspaceId: string | null;
}

const itemOf = (
  row: NotificationItemRow,
  scopeKeys: ReadonlyMap<string, readonly string[]>,
  taskByJob: ReadonlyMap<string, string | null>,
): NotificationItem => {
  const { notification } = row;
  const intentId = notification.intentId;
  return {
    id: notification.id,
    kind: notification.kind,
    status: statusOf(notification),
    title: notification.title,
    workspaceId:
      intentId === null ? row.projectWorkspaceId : (row.intentWorkspaceId ?? row.anchorWorkspaceId),
    project:
      notification.projectId === null || row.projectKey === null || row.projectName === null
        ? null
        : { id: notification.projectId, key: row.projectKey, name: row.projectName },
    projectKeys: intentId === null ? [] : [...(scopeKeys.get(intentId) ?? [])],
    intentId,
    questionId: notification.kind === 'escalation' ? notification.sourceId : null,
    taskId: notification.kind === 'gate_failed' ? (taskByJob.get(notification.sourceId) ?? null) : null,
    runnerId: notification.runnerId,
    createdAt: notification.createdAt.toISOString(),
    readAt: notification.readAt === null ? null : notification.readAt.toISOString(),
    resolvedAt: notification.resolvedAt === null ? null : notification.resolvedAt.toISOString(),
  };
};

const taskByJobOf = async (
  db: Database,
  rows: readonly { readonly notification: NotificationRow }[],
): Promise<Map<string, string | null>> =>
  taskIdsOfJobs(
    db,
    rows
      .filter((row) => row.notification.kind === 'gate_failed')
      .map((row) => row.notification.sourceId),
  );

async function countUnreadRows(db: Database, predicate: SQL): Promise<number> {
  const rows = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(notifications)
    .where(predicate);
  return rows[0]?.value ?? 0;
}

export async function countUnread(
  db: Database,
  userId: string,
  accessibleProjectIds: readonly string[],
  now: Date,
  workspaceId?: string,
): Promise<number> {
  const conditions = [visibility(userId, accessibleProjectIds, now), unreadOnly()];
  if (workspaceId !== undefined) conditions.push(inWorkspace(workspaceId));
  return countUnreadRows(db, and(...conditions) as SQL);
}

/**
 * The unread count for one recipient without resolving the accessible project
 * set first: the membership predicate is a subquery, so the service can publish
 * the same number the inbox would report right after an insert.
 */
export async function countUnreadForUser(db: Database, userId: string, now: Date): Promise<number> {
  const memberProjects = db
    .select({ id: projects.id })
    .from(projects)
    .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
    .where(and(isNull(projects.archivedAt), eq(projectMembers.userId, userId)));
  return countUnreadRows(
    db,
    and(
      eq(notifications.userId, userId),
      gte(notifications.createdAt, notificationWindowStart(now)),
      unreadOnly(),
      or(
        isNull(notifications.projectId),
        inArray(notifications.projectId, memberProjects),
      ) as SQL,
    ) as SQL,
  );
}

export interface NotificationListFilter {
  readonly userId: string;
  readonly accessibleProjectIds: readonly string[];
  readonly workspaceId?: string;
  readonly query: NotificationsQuery;
  readonly now: Date;
}

export async function listNotifications(
  db: Database,
  filter: NotificationListFilter,
): Promise<NotificationList> {
  const conditions: SQL[] = [
    visibility(filter.userId, filter.accessibleProjectIds, filter.now, filter.query.status),
  ];
  if (filter.workspaceId !== undefined) conditions.push(inWorkspace(filter.workspaceId));
  if (filter.query.unread === 'true') conditions.push(unreadOnly());
  const cursor = filter.query.cursor === undefined ? null : decodeCursor(filter.query.cursor);
  if (cursor !== null) {
    conditions.push(afterCreatedAt(notifications.createdAt, notifications.id, cursor));
  }
  const order =
    filter.query.sort === 'unread_first'
      ? [
          sql`(${notifications.readAt} is null and ${notifications.resolvedAt} is null) desc`,
          desc(notifications.createdAt),
          desc(notifications.id),
        ]
      : [desc(notifications.createdAt), desc(notifications.id)];
  const anchorProjects = alias(projects, 'anchor_projects');
  const rows = await db
    .select({
      notification: notifications,
      projectKey: projects.key,
      projectName: projects.name,
      projectWorkspaceId: projects.workspaceId,
      intentWorkspaceId: intents.workspaceId,
      anchorWorkspaceId: anchorProjects.workspaceId,
      cursorAt: createdAtText(notifications.createdAt),
    })
    .from(notifications)
    .leftJoin(projects, eq(notifications.projectId, projects.id))
    .leftJoin(intents, eq(notifications.intentId, intents.id))
    .leftJoin(anchorProjects, eq(intents.projectId, anchorProjects.id))
    .where(and(...conditions))
    .orderBy(...order)
    .limit(filter.query.limit + 1);
  const { page, nextCursor } = pageOf(rows, filter.query.limit, (row) =>
    encodeCursor({ createdAt: row.cursorAt, id: row.notification.id }),
  );
  const scopeKeys = await intentProjectKeys(
    db,
    page.flatMap((row) => (row.notification.intentId === null ? [] : [row.notification.intentId])),
  );
  const taskByJob = await taskByJobOf(db, page);
  const unreadCount = await countUnread(
    db,
    filter.userId,
    filter.accessibleProjectIds,
    filter.now,
    filter.workspaceId,
  );
  return {
    items: page.map((row) => itemOf(row, scopeKeys, taskByJob)),
    nextCursor: filter.query.sort === 'unread_first' ? null : nextCursor,
    unreadCount,
  };
}

export interface MarkNotificationReadResult {
  readonly ack: NotificationReadAck;
  readonly changed: boolean;
}

interface NotificationState {
  readonly id: string;
  readonly readAt: Date | null;
  readonly resolvedAt: Date | null;
}

const ackOf = (row: NotificationState, fallbackReadAt: Date, unreadCount: number): NotificationReadAck => ({
  id: row.id,
  status: statusOf(row),
  readAt: (row.readAt ?? fallbackReadAt).toISOString(),
  unreadCount,
});

export async function markNotificationRead(
  db: Database,
  input: {
    readonly userId: string;
    readonly accessibleProjectIds: readonly string[];
    readonly notificationId: string;
    readonly now: Date;
  },
): Promise<MarkNotificationReadResult | null> {
  const predicate = and(
    eq(notifications.id, input.notificationId),
    visibility(input.userId, input.accessibleProjectIds, input.now),
  ) as SQL;
  const updated = await db
    .update(notifications)
    .set({ readAt: input.now })
    .where(and(predicate, isNull(notifications.readAt)))
    .returning({
      id: notifications.id,
      readAt: notifications.readAt,
      resolvedAt: notifications.resolvedAt,
    });
  const changedRow = updated[0];
  if (changedRow !== undefined) {
    const unreadCount = await countUnread(db, input.userId, input.accessibleProjectIds, input.now);
    return { ack: ackOf(changedRow, input.now, unreadCount), changed: true };
  }
  const existing = await db
    .select({
      id: notifications.id,
      readAt: notifications.readAt,
      resolvedAt: notifications.resolvedAt,
    })
    .from(notifications)
    .where(predicate)
    .limit(1);
  const row = existing[0];
  if (row === undefined) return null;
  const unreadCount = await countUnread(db, input.userId, input.accessibleProjectIds, input.now);
  return { ack: ackOf(row, input.now, unreadCount), changed: false };
}

export async function markAllNotificationsRead(
  db: Database,
  input: {
    readonly userId: string;
    readonly accessibleProjectIds: readonly string[];
    readonly now: Date;
  },
): Promise<readonly string[]> {
  const rows = await db
    .update(notifications)
    .set({ readAt: input.now })
    .where(
      and(
        visibility(input.userId, input.accessibleProjectIds, input.now),
        unreadOnly(),
      ) as SQL,
    )
    .returning({ id: notifications.id });
  return rows.map((row) => row.id);
}

export async function listNotificationPreferences(
  db: Database,
  userId: string,
  kind: NotificationKind,
): Promise<boolean> {
  const rows = await db
    .select({ inAppEnabled: notificationPreferences.inAppEnabled })
    .from(notificationPreferences)
    .where(
      and(eq(notificationPreferences.userId, userId), eq(notificationPreferences.kind, kind)),
    )
    .limit(1);
  return rows[0]?.inAppEnabled ?? true;
}

const ACTIVE_KIND_RANK: Record<NotificationKind, number> = {
  escalation: 0,
  acceptance: 1,
  gate_failed: 2,
  runner_offline: 3,
};

export interface ActiveNotificationFilter {
  readonly userId: string;
  readonly workspaceId: string;
  readonly accessibleProjectIds: readonly string[];
  readonly now: Date;
}

interface ActiveNotificationRow {
  readonly notification: NotificationRow;
  readonly projectKey: string | null;
}

const groupIdOf = (row: NotificationRow): string => {
  if (row.intentId !== null) return `intent:${row.intentId}`;
  if (row.runnerId !== null) return `runner:${row.runnerId}`;
  return `notification:${row.id}`;
};

export async function activeNotificationGroups(
  db: Database,
  filter: ActiveNotificationFilter,
): Promise<ActiveNotificationList> {
  const rows: ActiveNotificationRow[] = await db
    .select({ notification: notifications, projectKey: projects.key })
    .from(notifications)
    .leftJoin(projects, eq(notifications.projectId, projects.id))
    .where(
      and(
        visibility(filter.userId, filter.accessibleProjectIds, filter.now),
        unreadOnly(),
        inWorkspace(filter.workspaceId),
      ) as SQL,
    )
    .orderBy(asc(notifications.createdAt), asc(notifications.id));
  const intentIds = rows.flatMap((row) =>
    row.notification.intentId === null ? [] : [row.notification.intentId],
  );
  const scopeKeys = await intentProjectKeys(db, intentIds);
  const taskByJob = await taskByJobOf(db, rows);
  const groups = new Map<string, ActiveNotificationRow[]>();
  for (const row of rows) {
    const id = groupIdOf(row.notification);
    const members = groups.get(id);
    if (members === undefined) groups.set(id, [row]);
    else members.push(row);
  }
  const items: ActiveNotificationItem[] = [];
  for (const [id, members] of groups) {
    const first = members[0];
    if (first === undefined) continue;
    let kind = first.notification.kind;
    let oldest = first;
    let questionId: string | null = null;
    let questionCount = 0;
    const projectKeys = new Set<string>();
    const notificationIds: string[] = [];
    let taskId: string | null = null;
    for (const member of members) {
      const row = member.notification;
      notificationIds.push(row.id);
      if (row.createdAt < oldest.notification.createdAt) oldest = member;
      if (ACTIVE_KIND_RANK[row.kind] < ACTIVE_KIND_RANK[kind]) kind = row.kind;
      if (row.kind === 'escalation') {
        questionCount += 1;
        questionId ??= row.sourceId;
      }
      if (row.kind === 'gate_failed' && taskId === null) {
        taskId = taskByJob.get(row.sourceId) ?? null;
      }
      if (row.intentId !== null) {
        for (const key of scopeKeys.get(row.intentId) ?? []) projectKeys.add(key);
      } else if (member.projectKey !== null) {
        projectKeys.add(member.projectKey);
      }
    }
    items.push({
      id,
      kind,
      title: oldest.notification.title,
      intentId: first.notification.intentId,
      questionId,
      questionCount,
      taskId,
      runnerId: first.notification.runnerId,
      projectKeys: [...projectKeys].sort(),
      createdAt: oldest.notification.createdAt.toISOString(),
      ageMs: Math.max(0, filter.now.getTime() - oldest.notification.createdAt.getTime()),
      notificationIds,
    });
  }
  items.sort(
    (left, right) =>
      ACTIVE_KIND_RANK[left.kind] - ACTIVE_KIND_RANK[right.kind] ||
      left.createdAt.localeCompare(right.createdAt),
  );
  return { items, total: items.length, generatedAt: filter.now.toISOString() };
}
