import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { NotificationKind, ProjectRole } from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Channels } from '../channels/service.js';
import type { Database } from '../db/client.js';
import {
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_RETENTION_MS,
  countUnreadForUser,
  notificationWindowStart,
} from '../read-models/notifications.js';
import {
  intents,
  notificationPreferences,
  notifications,
  projectMembers,
  type JobRow,
  type NotificationRow,
} from '../db/schema.js';

export { NOTIFICATION_RETENTION_DAYS, NOTIFICATION_RETENTION_MS };

export type NotificationDeps = Pick<AppDeps, 'db' | 'events' | 'now'> & {
  readonly channels?: Channels;
};

const RECIPIENT_ROLES: Record<NotificationKind, readonly ProjectRole[]> = {
  escalation: ['owner', 'editor'],
  acceptance: ['owner'],
  gate_failed: ['owner', 'editor'],
  runner_offline: ['owner'],
};

interface Recipient {
  readonly userId: string;
  readonly projectId: string | null;
}

interface NewNotification {
  readonly userId: string;
  readonly projectId: string | null;
  readonly kind: NotificationKind;
  readonly sourceId: string;
  readonly episodeKey: string;
  readonly title: string;
  readonly intentId: string | null;
  readonly runnerId: string | null;
}

async function projectRecipients(
  db: Database,
  projectId: string,
  roles: readonly ProjectRole[],
  excludeUserId: string | null,
): Promise<readonly string[]> {
  const rows = await db
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), inArray(projectMembers.role, [...roles])));
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.userId === excludeUserId) continue;
    seen.add(row.userId);
  }
  return [...seen];
}

async function enabledRecipients(
  db: Database,
  userIds: readonly string[],
  kind: NotificationKind,
): Promise<readonly string[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({ userId: notificationPreferences.userId })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.kind, kind),
        eq(notificationPreferences.inAppEnabled, false),
        inArray(notificationPreferences.userId, [...userIds]),
      ),
    );
  const disabled = new Set(rows.map((row) => row.userId));
  return userIds.filter((userId) => !disabled.has(userId));
}

async function insertAndPublish(
  deps: NotificationDeps,
  rows: readonly NewNotification[],
): Promise<readonly NotificationRow[]> {
  if (rows.length === 0) return [];
  const createdAt = deps.now();
  const inserted = await deps.db
    .insert(notifications)
    .values(rows.map((row) => ({ ...row, createdAt })))
    .onConflictDoNothing()
    .returning();
  for (const row of inserted) {
    const unreadCount = await countUnreadForUser(deps.db, row.userId, deps.now());
    deps.events.publish({
      type: 'notification.created',
      projectId: null,
      recipientUserId: row.userId,
      data: {
        notificationId: row.id,
        kind: row.kind,
        title: row.title,
        unreadCount,
        intentId: row.intentId,
        runnerId: row.runnerId,
      },
    });
  }
  await deps.channels?.enqueue(inserted);
  return inserted;
}

export async function notifyEscalationCreated(
  deps: NotificationDeps,
  input: {
    escalationId: string;
    intentId: string;
    projectId: string;
    title: string;
    actorUserId: string;
  },
): Promise<void> {
  const recipients = await projectRecipients(
    deps.db,
    input.projectId,
    RECIPIENT_ROLES.escalation,
    input.actorUserId,
  );
  const enabled = await enabledRecipients(deps.db, recipients, 'escalation');
  await insertAndPublish(
    deps,
    enabled.map((userId) => ({
      userId,
      projectId: input.projectId,
      kind: 'escalation' as const,
      sourceId: input.escalationId,
      episodeKey: '',
      title: input.title,
      intentId: input.intentId,
      runnerId: null,
    })),
  );
}

export async function notifyEscalationResolved(
  deps: NotificationDeps,
  escalationId: string,
): Promise<void> {
  await deps.db
    .update(notifications)
    .set({ resolvedAt: deps.now() })
    .where(
      and(
        eq(notifications.kind, 'escalation'),
        eq(notifications.sourceId, escalationId),
        isNull(notifications.resolvedAt),
      ),
    );
}

export async function notifyVerifyOutcome(
  deps: NotificationDeps,
  input: {
    intentId: string;
    projectId: string;
    title: string;
    outcome: 'awaiting_acceptance' | 'building';
    jobId?: string;
  },
): Promise<void> {
  const kind: NotificationKind = input.outcome === 'awaiting_acceptance' ? 'acceptance' : 'gate_failed';
  const sourceId = input.jobId ?? input.intentId;
  const recipients = await projectRecipients(deps.db, input.projectId, RECIPIENT_ROLES[kind], null);
  const enabled = await enabledRecipients(deps.db, recipients, kind);
  await insertAndPublish(
    deps,
    enabled.map((userId) => ({
      userId,
      projectId: input.projectId,
      kind,
      sourceId,
      episodeKey: '',
      title: input.title,
      intentId: input.intentId,
      runnerId: null,
    })),
  );
}

export async function notifyAcceptanceResolved(
  deps: NotificationDeps,
  intentId: string,
): Promise<void> {
  await deps.db
    .update(notifications)
    .set({ resolvedAt: deps.now() })
    .where(
      and(
        eq(notifications.kind, 'acceptance'),
        eq(notifications.intentId, intentId),
        isNull(notifications.resolvedAt),
      ),
    );
}

const byJobOrder = (a: JobRow, b: JobRow): number =>
  a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export async function notifyRunnerOffline(
  deps: NotificationDeps,
  input: {
    runnerId: string;
    runnerName: string;
    runnerOwnerId: string;
    jobs: readonly JobRow[];
    episodeAt: string;
  },
): Promise<void> {
  const ordered = [...input.jobs].sort(byJobOrder);
  const earliest = ordered[0];
  if (earliest === undefined) return;
  const projectRows =
    ordered.length === 0
      ? []
      : await deps.db
          .select({ id: intents.id, projectId: intents.projectId })
          .from(intents)
          .where(inArray(intents.id, [...new Set(ordered.map((job) => job.intentId))]));
  const projectByIntent = new Map(projectRows.map((row) => [row.id, row.projectId]));
  const recipients: Recipient[] = [{ userId: input.runnerOwnerId, projectId: null }];
  const seen = new Set<string>([input.runnerOwnerId]);
  for (const job of ordered) {
    const projectId = projectByIntent.get(job.intentId);
    if (projectId === undefined || projectId === null) continue;
    const owners = await projectRecipients(deps.db, projectId, RECIPIENT_ROLES.runner_offline, null);
    for (const userId of owners) {
      if (seen.has(userId)) continue;
      seen.add(userId);
      recipients.push({ userId, projectId });
    }
  }
  const enabled = await enabledRecipients(
    deps.db,
    recipients.map((recipient) => recipient.userId),
    'runner_offline',
  );
  const allowed = new Set(enabled);
  await insertAndPublish(
    deps,
    recipients
      .filter((recipient) => allowed.has(recipient.userId))
      .map((recipient) => ({
        userId: recipient.userId,
        projectId: recipient.projectId,
        kind: 'runner_offline' as const,
        sourceId: earliest.id,
        episodeKey: input.episodeAt,
        title: input.runnerName,
        intentId: null,
        runnerId: input.runnerId,
      })),
  );
}

export async function cleanupNotifications(deps: NotificationDeps, now: Date): Promise<number> {
  const deleted = await deps.db
    .delete(notifications)
    .where(lt(notifications.createdAt, notificationWindowStart(now)))
    .returning({ id: notifications.id });
  return deleted.length;
}
