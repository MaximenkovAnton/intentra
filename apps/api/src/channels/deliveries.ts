import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import {
  CHANNEL_MAX_ATTEMPTS,
  isAllowedPushEndpoint,
  type Locale,
  type NotificationKind,
} from '@intentra/contracts';
import type { AppConfig } from '../config.js';
import type { Database } from '../db/client.js';
import { backoffMs } from '../backoff.js';
import {
  notificationDeliveries,
  notificationPreferences,
  notificationSettings,
  notifications,
  projects,
  pushSubscriptions,
  telegramLinks,
  users,
  type DeliveryState,
  type NotificationDeliveryRow,
  type NotificationRow,
  type PushSubscriptionRow,
} from '../db/schema.js';
import { isQuietHours, nextLocalInstant } from './quiet-hours.js';
import { taskIdsOfJobs } from '../notifications/task-ids.js';
import { renderDigest, renderNotification, type DigestEntry, type MessageSource } from './messages.js';
import { unsubscribeToken } from './unsubscribe.js';
import type { ChannelLogger } from './types.js';
import {
  InvalidPushEndpointError,
  type ChannelTransports,
  type PushTarget,
  type TransportResult,
} from './transports.js';

export interface EnqueueDeps {
  readonly config: AppConfig;
  readonly db: Database;
  readonly now: () => Date;
}

export interface DeliveryDeps extends EnqueueDeps {
  readonly logger: ChannelLogger;
  readonly transports: ChannelTransports;
}

interface ChannelTargets {
  readonly push: readonly PushSubscriptionRow[];
  readonly telegramChatId: string | null;
  readonly email: string | null;
}

interface UserContext {
  readonly locale: Locale;
  readonly timezone: string;
  readonly targets: ChannelTargets;
  readonly enabled: Readonly<Record<'push' | 'telegram' | 'email', boolean>>;
  readonly quietEnabled: boolean;
  readonly quietStart: string;
  readonly quietEnd: string;
}

const unavailable = (): TransportResult => ({ status: 0 });

export class NoopPushTransport {
  async send(): Promise<TransportResult> {
    return unavailable();
  }
}

export class NoopTelegramTransport {
  async send(): Promise<TransportResult> {
    return unavailable();
  }
}

export class NoopEmailTransport {
  async send(): Promise<TransportResult> {
    return unavailable();
  }
}

const targetOf = (subscription: PushSubscriptionRow): PushTarget => ({
  id: subscription.id,
  userId: subscription.userId,
  endpoint: subscription.endpoint,
  p256dh: subscription.p256dh,
  auth: subscription.auth,
});

const keyOf = (userId: string, kind: NotificationKind): string => `${userId}:${kind}`;

async function loadContexts(
  db: Database,
  rows: readonly NotificationRow[],
): Promise<Map<string, UserContext>> {
  const userIds = [...new Set(rows.map((row) => row.userId))];
  const kinds = [...new Set(rows.map((row) => row.kind))];
  if (userIds.length === 0) return new Map();
  const userRows = await db
    .select({ id: users.id, email: users.email, locale: users.locale, timezone: users.timezone })
    .from(users)
    .where(inArray(users.id, userIds));
  const preferenceRows = await db
    .select()
    .from(notificationPreferences)
    .where(and(inArray(notificationPreferences.userId, userIds), inArray(notificationPreferences.kind, kinds)));
  const settingsRows = await db
    .select()
    .from(notificationSettings)
    .where(inArray(notificationSettings.userId, userIds));
  const subscriptions = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, userIds));
  const links = await db.select().from(telegramLinks).where(inArray(telegramLinks.userId, userIds));
  const preferences = new Map(preferenceRows.map((row) => [keyOf(row.userId, row.kind), row]));
  const settings = new Map(settingsRows.map((row) => [row.userId, row]));
  const subscriptionsByUser = new Map<string, PushSubscriptionRow[]>();
  for (const subscription of subscriptions) {
    const list = subscriptionsByUser.get(subscription.userId) ?? [];
    list.push(subscription);
    subscriptionsByUser.set(subscription.userId, list);
  }
  const linkByUser = new Map(links.map((row) => [row.userId, row]));
  const contexts = new Map<string, UserContext>();
  for (const user of userRows) {
    const setting = settings.get(user.id);
    contexts.set(user.id, {
      locale: user.locale,
      timezone: user.timezone ?? 'UTC',
      targets: {
        push: subscriptionsByUser.get(user.id) ?? [],
        telegramChatId: linkByUser.get(user.id)?.chatId ?? null,
        email: user.email.length > 0 ? user.email : null,
      },
      enabled: {
        push: true,
        telegram: false,
        email: false,
      },
      quietEnabled: setting?.quietHoursEnabled ?? true,
      quietStart: setting?.quietHoursStart ?? '22:00',
      quietEnd: setting?.quietHoursEnd ?? '08:00',
    });
  }
  const merged = new Map<string, UserContext>();
  for (const user of userRows) {
    const base = contexts.get(user.id);
    if (base === undefined) continue;
    for (const kind of kinds) {
      const preference = preferences.get(keyOf(user.id, kind));
      merged.set(keyOf(user.id, kind), {
        ...base,
        enabled: {
          push: preference?.pushEnabled ?? true,
          telegram: preference?.telegramEnabled ?? false,
          email: preference?.emailEnabled ?? false,
        },
      });
    }
  }
  return merged;
}

export async function loadChannelAvailability(config: AppConfig): Promise<{
  push: boolean;
  telegram: boolean;
  email: boolean;
}> {
  return {
    push: true,
    telegram: config.channels.telegram !== null,
    email: config.channels.email !== null,
  };
}

export async function enqueueDeliveries(
  deps: EnqueueDeps,
  rows: readonly NotificationRow[],
): Promise<void> {
  if (rows.length === 0) return;
  const now = deps.now();
  const contexts = await loadContexts(deps.db, rows);
  const availability = await loadChannelAvailability(deps.config);
  const values: (typeof notificationDeliveries.$inferInsert)[] = [];
  for (const row of rows) {
    const context = contexts.get(keyOf(row.userId, row.kind));
    if (context === undefined) continue;
    const targets = {
      push: context.targets.push.length > 0,
      telegram: context.targets.telegramChatId !== null,
      email: context.targets.email !== null,
    };
    const channels = ['push', 'telegram', 'email'] as const;
    for (const channel of channels) {
      if (!context.enabled[channel] || !availability[channel]) continue;
      const targetable = targets[channel];
      const quiet =
        !targetable || row.kind === 'escalation'
          ? false
          : context.quietEnabled &&
            isQuietHours(now, context.quietStart, context.quietEnd, context.timezone);
      const heldUntil = quiet ? nextLocalInstant(context.timezone, now, '08:00') : null;
      const status: DeliveryState = !targetable ? 'skipped' : quiet ? 'held' : 'pending';
      values.push({
        notificationId: row.id,
        userId: row.userId,
        channel,
        kind: row.kind,
        status,
        attempts: 0,
        nextAttemptAt: status === 'held' ? heldUntil : status === 'pending' ? now : null,
        heldUntil,
        lastError: targetable ? null : 'no_target',
        createdAt: now,
      });
    }
  }
  if (values.length === 0) return;
  await deps.db.insert(notificationDeliveries).values(values).onConflictDoNothing();
}

interface PushOutcome {
  readonly gone: boolean;
  readonly invalid: boolean;
  readonly transient: boolean;
}

async function sendPush(
  deps: DeliveryDeps,
  subscriptions: readonly PushSubscriptionRow[],
  payload: string,
): Promise<PushOutcome> {
  let gone = false;
  let invalid = false;
  let transient = false;
  for (const subscription of subscriptions) {
    if (!isAllowedPushEndpoint(subscription.endpoint)) {
      invalid = true;
      continue;
    }
    try {
      const result = await deps.transports.push.send(targetOf(subscription), payload);
      if (result.status === 410 || result.status === 404 || result.status === 403) {
        await deps.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id));
        gone = true;
      } else if (result.status >= 200 && result.status < 300) {
        await deps.db
          .update(pushSubscriptions)
          .set({ lastSeenAt: deps.now() })
          .where(eq(pushSubscriptions.id, subscription.id));
      } else {
        transient = true;
      }
    } catch (error: unknown) {
      if (error instanceof InvalidPushEndpointError) invalid = true;
      else transient = true;
    }
  }
  return { gone, invalid, transient };
}

interface DeliveryFailure {
  readonly status: DeliveryState;
  readonly attempts: number;
  readonly lastError: string;
  readonly nextAttemptAt: Date | null;
}

const settleTransient = (attempts: number, at: Date): DeliveryFailure => {
  const next = attempts + 1;
  if (next >= CHANNEL_MAX_ATTEMPTS) {
    return { status: 'failed', attempts: next, lastError: 'transport_error', nextAttemptAt: null };
  }
  return {
    status: 'pending',
    attempts: next,
    lastError: 'transport_error',
    nextAttemptAt: new Date(at.getTime() + backoffMs(next)),
  };
};

const settleFailure = (
  outcome: { readonly gone: boolean; readonly invalid: boolean; readonly transient: boolean },
  attempts: number,
  at: Date,
): DeliveryFailure => {
  if (outcome.invalid) {
    return { status: 'failed', attempts: attempts + 1, lastError: 'invalid_endpoint', nextAttemptAt: null };
  }
  if (outcome.gone) {
    return { status: 'failed', attempts: attempts + 1, lastError: 'subscription_gone', nextAttemptAt: null };
  }
  return settleTransient(attempts, at);
};

interface RenderedContext {
  readonly notification: NotificationRow;
  readonly locale: Locale;
  readonly projectName: string | null;
  readonly questionId: string | null;
  readonly taskId: string | null;
}

const messageSource = (context: RenderedContext): MessageSource => ({
  kind: context.notification.kind,
  title: context.notification.title,
  intentId: context.notification.intentId,
  questionId: context.questionId,
  taskId: context.taskId,
  runnerId: context.notification.runnerId,
  projectName: context.projectName,
});

async function loadRendered(
  db: Database,
  rows: readonly NotificationDeliveryRow[],
): Promise<Map<string, RenderedContext>> {
  if (rows.length === 0) return new Map();
  const notificationIds = [...new Set(rows.map((row) => row.notificationId))];
  const notificationRows = await db
    .select()
    .from(notifications)
    .where(inArray(notifications.id, notificationIds));
  const projectIds = [
    ...new Set(
      notificationRows
        .map((row) => row.projectId)
        .filter((id): id is string => id !== null),
    ),
  ];
  const projectRows =
    projectIds.length === 0
      ? []
      : await db.select({ id: projects.id, name: projects.name }).from(projects).where(inArray(projects.id, projectIds));
  const projectName = new Map(projectRows.map((row) => [row.id, row.name]));
  const taskByJob = await taskIdsOfJobs(
    db,
    notificationRows
      .filter((row) => row.kind === 'gate_failed')
      .map((row) => row.sourceId),
  );
  const userRows = await db
    .select({ id: users.id, locale: users.locale })
    .from(users)
    .where(inArray(users.id, [...new Set(rows.map((row) => row.userId))]));
  const locale = new Map(userRows.map((row) => [row.id, row.locale]));
  const byId = new Map(notificationRows.map((row) => [row.id, row]));
  const result = new Map<string, RenderedContext>();
  for (const row of rows) {
    const notification = byId.get(row.notificationId);
    if (notification === undefined) continue;
    result.set(row.id, {
      notification,
      locale: locale.get(row.userId) ?? 'ru',
      projectName: notification.projectId === null ? null : (projectName.get(notification.projectId) ?? null),
      questionId: notification.kind === 'escalation' ? notification.sourceId : null,
      taskId: notification.kind === 'gate_failed' ? (taskByJob.get(notification.sourceId) ?? null) : null,
    });
  }
  return result;
}

async function sendEmail(
  deps: DeliveryDeps,
  to: string,
  subject: string,
  text: string,
  userId: string,
): Promise<TransportResult> {
  const email = deps.config.channels.email;
  if (email === null) return { status: 0 };
  const link = `${deps.config.publicUrl.replace(/\/$/, '')}/api/channels/email/unsubscribe?token=${encodeURIComponent(
    unsubscribeToken(email.unsubscribeSecret, userId),
  )}`;
  return deps.transports.email.send({
    from: email.from,
    to,
    subject,
    text,
    headers: {
      'List-Unsubscribe': `<${link}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
}

async function failOrRetry(
  deps: DeliveryDeps,
  rows: readonly NotificationDeliveryRow[],
  failure: DeliveryFailure,
): Promise<void> {
  for (const row of rows) {
    await deps.db
      .update(notificationDeliveries)
      .set({
        status: failure.status,
        attempts: failure.attempts,
        lastError: failure.lastError,
        nextAttemptAt: failure.nextAttemptAt,
        ...(failure.status === 'failed' ? { heldUntil: row.heldUntil } : {}),
      })
      .where(eq(notificationDeliveries.id, row.id));
  }
}

async function processPending(deps: DeliveryDeps, row: NotificationDeliveryRow, at: Date): Promise<void> {
  const rendered = await loadRendered(deps.db, [row]);
  const context = rendered.get(row.id);
  if (context === undefined) {
    await deps.db
      .update(notificationDeliveries)
      .set({ status: 'skipped', lastError: 'no_target', nextAttemptAt: null })
      .where(eq(notificationDeliveries.id, row.id));
    return;
  }
  const notification = context.notification;
  if (notification.readAt !== null || notification.resolvedAt !== null) {
    await deps.db
      .update(notificationDeliveries)
      .set({ status: 'skipped', nextAttemptAt: null })
      .where(eq(notificationDeliveries.id, row.id));
    return;
  }
  if (row.channel === 'push') {
    const subscriptions = await deps.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, row.userId));
    if (subscriptions.length === 0) {
      await deps.db
        .update(notificationDeliveries)
        .set({ status: 'skipped', lastError: 'no_target', nextAttemptAt: null })
        .where(eq(notificationDeliveries.id, row.id));
      return;
    }
    const message = renderNotification(
      messageSource(context),
      context.locale,
      deps.config.publicUrl,
    );
    const outcome = await sendPush(deps, subscriptions, JSON.stringify(message.push));
    if (outcome.transient || outcome.gone || outcome.invalid) {
      await failOrRetry(deps, [row], settleFailure(outcome, row.attempts, at));
      return;
    }
    await deps.db
      .update(notificationDeliveries)
      .set({ status: 'sent', sentAt: at, nextAttemptAt: null, lastError: null })
      .where(eq(notificationDeliveries.id, row.id));
    return;
  }
  if (row.channel === 'telegram') {
    const [link] = await deps.db.select().from(telegramLinks).where(eq(telegramLinks.userId, row.userId)).limit(1);
    if (link === undefined) {
      await deps.db
        .update(notificationDeliveries)
        .set({ status: 'skipped', lastError: 'no_target', nextAttemptAt: null })
        .where(eq(notificationDeliveries.id, row.id));
      return;
    }
    const message = renderNotification(
      messageSource(context),
      context.locale,
      deps.config.publicUrl,
    );
    const text = `${message.label}\n${message.body}\n${absolute(deps.config.publicUrl, message.deepLink)}`;
    try {
      const result = await deps.transports.telegram.send(link.chatId, text);
      if (result.status === 200) {
        await deps.db
          .update(notificationDeliveries)
          .set({ status: 'sent', sentAt: at, nextAttemptAt: null, lastError: null })
          .where(eq(notificationDeliveries.id, row.id));
      } else if (result.status === 403) {
        await deps.db
          .update(notificationDeliveries)
          .set({ status: 'failed', attempts: row.attempts + 1, lastError: 'telegram_blocked', nextAttemptAt: null })
          .where(eq(notificationDeliveries.id, row.id));
      } else {
        await failOrRetry(deps, [row], settleTransient(row.attempts, at));
      }
    } catch (error: unknown) {
      void error;
      await failOrRetry(deps, [row], settleTransient(row.attempts, at));
    }
    return;
  }
  const [user] = await deps.db.select({ email: users.email }).from(users).where(eq(users.id, row.userId)).limit(1);
  if (user === undefined || user.email.length === 0) {
    await deps.db
      .update(notificationDeliveries)
      .set({ status: 'skipped', lastError: 'no_target', nextAttemptAt: null })
      .where(eq(notificationDeliveries.id, row.id));
    return;
  }
  const message = renderNotification(
    messageSource(context),
    context.locale,
    deps.config.publicUrl,
  );
  try {
    const result = await sendEmail(deps, user.email, message.emailSubject, message.emailText, row.userId);
    if (result.status >= 200 && result.status < 300) {
      await deps.db
        .update(notificationDeliveries)
        .set({ status: 'sent', sentAt: at, nextAttemptAt: null, lastError: null })
        .where(eq(notificationDeliveries.id, row.id));
    } else {
      await failOrRetry(deps, [row], settleTransient(row.attempts, at));
    }
  } catch (error: unknown) {
    void error;
    await failOrRetry(deps, [row], settleTransient(row.attempts, at));
  }
}

const absolute = (publicUrl: string, path: string): string => {
  const base = publicUrl.endsWith('/') ? publicUrl : `${publicUrl}/`;
  return new URL(path.replace(/^\//, ''), base).toString();
};

async function processDigests(deps: DeliveryDeps, at: Date): Promise<void> {
  const held = await deps.db
    .select()
    .from(notificationDeliveries)
    .where(and(eq(notificationDeliveries.status, 'held'), lte(notificationDeliveries.heldUntil, at)))
    .orderBy(asc(notificationDeliveries.heldUntil), asc(notificationDeliveries.createdAt))
    .limit(500);
  const groups = new Map<string, NotificationDeliveryRow[]>();
  for (const row of held) {
    const key = `${row.userId}:${row.channel}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  for (const rows of groups.values()) {
    await processDigestGroup(deps, rows, at);
  }
}

async function processDigestGroup(
  deps: DeliveryDeps,
  rows: readonly NotificationDeliveryRow[],
  at: Date,
): Promise<void> {
  const first = rows[0];
  if (first === undefined) return;
  const rendered = await loadRendered(deps.db, rows);
  const included: { row: NotificationDeliveryRow; context: RenderedContext }[] = [];
  for (const row of rows) {
    const context = rendered.get(row.id);
    if (context === undefined) {
      await deps.db
        .update(notificationDeliveries)
        .set({ status: 'skipped', nextAttemptAt: null })
        .where(eq(notificationDeliveries.id, row.id));
      continue;
    }
    if (context.notification.readAt !== null || context.notification.resolvedAt !== null) {
      await deps.db
        .update(notificationDeliveries)
        .set({ status: 'skipped', nextAttemptAt: null })
        .where(eq(notificationDeliveries.id, row.id));
      continue;
    }
    included.push({ row, context });
  }
  if (included.length === 0) return;
  const locale = included[0]?.context.locale ?? 'ru';
  const entries: DigestEntry[] = included.map(({ context }) => ({
    kind: context.notification.kind,
    title: context.notification.title,
    projectName: context.projectName,
  }));
  const digest = renderDigest(entries, locale, deps.config.publicUrl);
  let ok = false;
  let failure: DeliveryFailure = settleTransient(first.attempts, at);
  if (first.channel === 'push') {
    const subscriptions = await deps.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, first.userId));
    if (subscriptions.length === 0) {
      await markRows(deps, rows, { status: 'skipped', attempts: first.attempts, lastError: 'no_target', nextAttemptAt: null });
      return;
    }
    const outcome = await sendPush(deps, subscriptions, JSON.stringify(digest.push));
    if (outcome.transient || outcome.gone || outcome.invalid) {
      failure = settleFailure(outcome, first.attempts, at);
    } else {
      ok = true;
    }
  } else if (first.channel === 'telegram') {
    const [link] = await deps.db.select().from(telegramLinks).where(eq(telegramLinks.userId, first.userId)).limit(1);
    if (link === undefined) {
      await markRows(deps, rows, { status: 'skipped', attempts: first.attempts, lastError: 'no_target', nextAttemptAt: null });
      return;
    }
    try {
      const result = await deps.transports.telegram.send(link.chatId, digest.telegramText);
      if (result.status === 200) ok = true;
      else if (result.status === 403) {
        failure = { status: 'failed', attempts: first.attempts + 1, lastError: 'telegram_blocked', nextAttemptAt: null };
      } else {
        failure = settleTransient(first.attempts, at);
      }
    } catch (error: unknown) {
      void error;
      failure = settleTransient(first.attempts, at);
    }
  } else {
    const [user] = await deps.db.select({ email: users.email }).from(users).where(eq(users.id, first.userId)).limit(1);
    if (user === undefined || user.email.length === 0) {
      await markRows(deps, rows, { status: 'skipped', attempts: first.attempts, lastError: 'no_target', nextAttemptAt: null });
      return;
    }
    try {
      const result = await sendEmail(deps, user.email, digest.emailSubject, digest.emailText, first.userId);
      ok = result.status >= 200 && result.status < 300;
      if (!ok) failure = settleTransient(first.attempts, at);
    } catch (error: unknown) {
      void error;
      failure = settleTransient(first.attempts, at);
    }
  }
  const includedRows = included.map((entry) => entry.row);
  if (ok) {
    await markRows(deps, includedRows, {
      status: 'digested',
      attempts: first.attempts,
      lastError: null,
      nextAttemptAt: null,
      sentAt: at,
    });
  } else if (failure.status === 'failed') {
    await markRows(deps, includedRows, {
      status: 'failed',
      attempts: failure.attempts,
      lastError: failure.lastError,
      nextAttemptAt: null,
    });
  } else {
    const retryAt = new Date(at.getTime() + backoffMs(failure.attempts));
    await markRows(deps, includedRows, {
      status: 'held',
      attempts: failure.attempts,
      lastError: failure.lastError,
      nextAttemptAt: retryAt,
      heldUntil: retryAt,
    });
  }
}

async function markRows(
  deps: DeliveryDeps,
  rows: readonly NotificationDeliveryRow[],
  patch: Partial<NotificationDeliveryRow>,
): Promise<void> {
  for (const row of rows) {
    await deps.db.update(notificationDeliveries).set(patch).where(eq(notificationDeliveries.id, row.id));
  }
}

export async function tickDeliveries(deps: DeliveryDeps, at: Date): Promise<void> {
  await processDigests(deps, at);
  const due = await deps.db
    .select()
    .from(notificationDeliveries)
    .where(and(eq(notificationDeliveries.status, 'pending'), lte(notificationDeliveries.nextAttemptAt, at)))
    .orderBy(asc(notificationDeliveries.nextAttemptAt), asc(notificationDeliveries.createdAt))
    .limit(50);
  for (const row of due) {
    try {
      await processPending(deps, row, at);
    } catch (error: unknown) {
      deps.logger.error(
        { channel: row.channel, kind: row.kind, outcome: 'error', deliveryId: row.id },
        'channel delivery failed',
      );
      void error;
    }
  }
}
