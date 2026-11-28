import { and, asc, eq, sql } from 'drizzle-orm';
import {
  NotificationKindSchema,
  SUBSCRIPTION_LIMIT,
  type ChannelPreference,
  type ChannelSettings,
  type NotificationKind,
  type PushSubscriptionInput,
  type PushSubscriptionView,
  type UpdateChannelSettingsInput,
} from '@intentra/contracts';
import type { AppConfig } from '../config.js';
import type { Database } from '../db/client.js';
import { HttpError } from '../errors.js';
import {
  notificationPreferences,
  notificationSettings,
  pushSubscriptions,
  telegramLinks,
  users,
  type PushSubscriptionRow,
} from '../db/schema.js';

export const NOTIFICATION_KINDS = NotificationKindSchema.options;

export interface SettingsDeps {
  readonly config: AppConfig;
  readonly db: Database;
  readonly now: () => Date;
}

const preferenceOf = (kind: NotificationKind, rows: readonly { kind: NotificationKind; inAppEnabled: boolean; pushEnabled: boolean; telegramEnabled: boolean; emailEnabled: boolean }[]): ChannelPreference => {
  const row = rows.find((entry) => entry.kind === kind);
  return {
    kind,
    inApp: row?.inAppEnabled ?? true,
    push: row?.pushEnabled ?? true,
    telegram: row?.telegramEnabled ?? false,
    email: row?.emailEnabled ?? false,
  };
};

const subscriptionView = (row: PushSubscriptionRow): PushSubscriptionView => ({
  id: row.id,
  label: row.label,
  createdAt: row.createdAt.toISOString(),
  lastSeenAt: row.lastSeenAt.toISOString(),
});

export async function readChannelSettings(
  deps: SettingsDeps,
  userId: string,
  publicKey: string | null,
): Promise<ChannelSettings> {
  const [user] = await deps.db
    .select({ locale: users.locale, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (user === undefined) throw new HttpError('NOT_FOUND', 'User not found');
  const preferenceRows = await deps.db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId));
  const [settings] = await deps.db
    .select()
    .from(notificationSettings)
    .where(eq(notificationSettings.userId, userId))
    .limit(1);
  const subscriptions = await deps.db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
    .orderBy(asc(pushSubscriptions.createdAt));
  const [telegram] = await deps.db
    .select()
    .from(telegramLinks)
    .where(eq(telegramLinks.userId, userId))
    .limit(1);
  const availability = (configured: boolean) =>
    configured ? { available: true, reason: null } : { available: false, reason: 'not_configured' as const };
  return {
    channels: {
      push: { available: true, reason: null },
      telegram: availability(deps.config.channels.telegram !== null),
      email: availability(deps.config.channels.email !== null),
    },
    preferences: NOTIFICATION_KINDS.map((kind) => preferenceOf(kind, preferenceRows)),
    quietHours: {
      enabled: settings?.quietHoursEnabled ?? true,
      start: settings?.quietHoursStart ?? '22:00',
      end: settings?.quietHoursEnd ?? '08:00',
      timezone: user.timezone ?? 'UTC',
    },
    push: {
      publicKey,
      subscriptions: subscriptions.map(subscriptionView),
    },
    telegram: { linked: telegram !== undefined, username: telegram?.username ?? null },
    digestHour: '08:00',
  };
}

const preferenceUpdate = (
  channel: 'push' | 'telegram' | 'email',
  enabled: boolean,
): { pushEnabled: boolean } | { telegramEnabled: boolean } | { emailEnabled: boolean } => {
  switch (channel) {
    case 'push':
      return { pushEnabled: enabled };
    case 'telegram':
      return { telegramEnabled: enabled };
    case 'email':
      return { emailEnabled: enabled };
  }
};

export async function writeChannelSettings(
  deps: SettingsDeps,
  userId: string,
  input: UpdateChannelSettingsInput,
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    for (const preference of input.preferences ?? []) {
      await tx
        .insert(notificationPreferences)
        .values({
          userId,
          kind: preference.kind,
          ...preferenceUpdate(preference.channel, preference.enabled),
        })
        .onConflictDoUpdate({
          target: [notificationPreferences.userId, notificationPreferences.kind],
          set: preferenceUpdate(preference.channel, preference.enabled),
        });
    }
    const quietHours = input.quietHours;
    if (quietHours !== undefined) {
      const current = await tx
        .select()
        .from(notificationSettings)
        .where(eq(notificationSettings.userId, userId))
        .limit(1);
      const start = quietHours.start ?? current[0]?.quietHoursStart ?? '22:00';
      const end = quietHours.end ?? current[0]?.quietHoursEnd ?? '08:00';
      if (start === end) throw new HttpError('VALIDATION', 'Quiet hours start and end must differ');
      await tx
        .insert(notificationSettings)
        .values({
          userId,
          quietHoursEnabled: quietHours.enabled ?? current[0]?.quietHoursEnabled ?? true,
          quietHoursStart: start,
          quietHoursEnd: end,
          updatedAt: deps.now(),
        })
        .onConflictDoUpdate({
          target: notificationSettings.userId,
          set: {
            ...(quietHours.enabled === undefined ? {} : { quietHoursEnabled: quietHours.enabled }),
            ...(quietHours.start === undefined ? {} : { quietHoursStart: quietHours.start }),
            ...(quietHours.end === undefined ? {} : { quietHoursEnd: quietHours.end }),
            updatedAt: deps.now(),
          },
        });
    }
  });
}

export async function addPushSubscription(
  db: Database,
  userId: string,
  input: PushSubscriptionInput,
  now: Date,
): Promise<PushSubscriptionView> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.endpoint}))`);
    const [existing] = await tx
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, input.endpoint))
      .limit(1);
    if (existing !== undefined && existing.userId === userId) {
      const [updated] = await tx
        .update(pushSubscriptions)
        .set({
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          ...(input.label === undefined ? {} : { label: input.label }),
          lastSeenAt: now,
        })
        .where(eq(pushSubscriptions.id, existing.id))
        .returning();
      if (updated === undefined) throw new HttpError('INTERNAL', 'Failed to update push subscription');
      return subscriptionView(updated);
    }
    if (existing !== undefined) {
      await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.id, existing.id));
    }
    const [counted] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    if ((counted?.count ?? 0) >= SUBSCRIPTION_LIMIT) {
      throw new HttpError('CONFLICT', 'Push subscription limit reached', { limit: SUBSCRIPTION_LIMIT });
    }
    const [inserted] = await tx
      .insert(pushSubscriptions)
      .values({
        userId,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        label: input.label ?? null,
        lastSeenAt: now,
      })
      .returning();
    if (inserted === undefined) throw new HttpError('INTERNAL', 'Failed to create push subscription');
    return subscriptionView(inserted);
  });
}

export async function deletePushSubscription(db: Database, userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, userId)))
    .returning({ id: pushSubscriptions.id });
  return deleted.length > 0;
}
