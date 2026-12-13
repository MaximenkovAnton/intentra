import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { ChannelSettings, NotificationKind, PushSubscriptionView } from '@intentra/contracts';
import {
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  type Harness,
} from './harness.js';
import { notificationPreferences, notificationSettings, pushSubscriptions, users, vapidKeys } from '../src/db/schema.js';
import { SESSION_COOKIE } from '../src/auth/session.js';
import { renderDigest, renderNotification, type MessageSource } from '../src/channels/messages.js';

const CLOCK = new Date('2026-11-28T12:00:00.000Z');
const SECRET_ENV = {
  PUBLIC_URL: 'https://intentra.example.com',
  VAPID_PUBLIC_KEY: 'A'.repeat(87),
  VAPID_PRIVATE_KEY: 'B'.repeat(43),
  VAPID_SUBJECT: 'mailto:noreply@example.com',
  TELEGRAM_BOT_TOKEN: '123456:BOT-TOKEN-SECRET-VALUE',
  TELEGRAM_BOT_USERNAME: 'intentra_test_bot',
  TELEGRAM_WEBHOOK_SECRET: 'WEBHOOK-SECRET-VALUE-0123456789',
  SMTP_URL: 'smtp://mailer:SMTP-PASSWORD@mail.example.com:25',
  EMAIL_FROM: 'intentra@example.com',
  EMAIL_UNSUBSCRIBE_SECRET: 'UNSUBSCRIBE-SECRET-VALUE-0123456789abcdef',
};

const sessionHeaders = async (
  harness: Harness,
  userId: string,
): Promise<{ cookie: string; origin: string }> => ({
  cookie: `${SESSION_COOKIE}=${await seedSession(harness.db, userId)}`,
  origin: harness.config.publicUrl,
});

const endpointOf = (index: number): string => `https://fcm.googleapis.com/fcm/send/device-${index}`;

const subscriptionBody = (index: number) => ({
  endpoint: endpointOf(index),
  keys: { p256dh: `p256dh-${index}-${'x'.repeat(20)}`, auth: `auth-${index}-${'y'.repeat(10)}` },
  label: `device-${index}`,
});

describe.skipIf(!hasDatabase)('channel settings', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness({}, { now: () => CLOCK });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
  });

  it('returns the decided defaults and channel availability', async () => {
    const user = await seedUser(harness.db, { name: 'Ada' });
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/channels',
      headers: await sessionHeaders(harness, user.id),
    });
    expect(response.statusCode).toBe(200);
    const settings = response.json<ChannelSettings>();

    expect(settings.preferences.map((preference) => preference.kind)).toEqual([
      'escalation',
      'acceptance',
      'gate_failed',
      'runner_offline',
    ]);
    for (const preference of settings.preferences) {
      expect(preference).toMatchObject({
        inApp: true,
        push: true,
        telegram: false,
        email: false,
      });
    }
    expect(settings.quietHours).toEqual({
      enabled: true,
      start: '22:00',
      end: '08:00',
      timezone: 'UTC',
    });
    expect(settings.digestHour).toBe('08:00');
    expect(settings.channels.push).toEqual({ available: true, reason: null });
    expect(settings.channels.telegram).toEqual({ available: false, reason: 'not_configured' });
    expect(settings.channels.email).toEqual({ available: false, reason: 'not_configured' });
    expect(settings.push.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(settings.push.subscriptions).toEqual([]);

    const keys = await harness.db.select().from(vapidKeys);
    expect(keys).toHaveLength(1);
    expect(keys[0]?.publicKey).toBe(settings.push.publicKey);
  });

  it('updates the matrix and quiet hours and rejects invalid values', async () => {
    const user = await seedUser(harness.db, { name: 'Ada' });
    const headers = await sessionHeaders(harness, user.id);

    const patched = await harness.app.inject({
      method: 'PATCH',
      url: '/api/channels',
      headers,
      payload: {
        preferences: [
          { kind: 'escalation', channel: 'push', enabled: false },
          { kind: 'acceptance', channel: 'telegram', enabled: true },
        ],
        quietHours: { start: '23:15', end: '07:45' },
      },
    });
    expect(patched.statusCode).toBe(200);
    const updated = patched.json<ChannelSettings>();
    expect(updated.preferences.find((preference) => preference.kind === 'escalation')?.push).toBe(false);
    expect(updated.preferences.find((preference) => preference.kind === 'acceptance')?.telegram).toBe(true);
    expect(updated.quietHours.start).toBe('23:15');
    expect(updated.quietHours.end).toBe('07:45');

    const profile = await harness.app.inject({
      method: 'PATCH',
      url: '/api/auth/me',
      headers,
      payload: { timezone: 'Europe/Berlin' },
    });
    expect(profile.statusCode).toBe(200);
    const afterProfile = await harness.app.inject({ method: 'GET', url: '/api/channels', headers });
    expect(afterProfile.statusCode).toBe(200);
    const settings = afterProfile.json<ChannelSettings>();
    expect(settings.quietHours.start).toBe('23:15');
    expect(settings.quietHours.end).toBe('07:45');
    expect(settings.quietHours.timezone).toBe('Europe/Berlin');

    const invalidBodies: Record<string, unknown>[] = [
      { quietHours: { start: '23:15', end: '23:15' } },
      { quietHours: { start: '25:00' } },
      { preferences: [{ kind: 'escalation', channel: 'inApp', enabled: false }] },
      { quietHours: { start: '23:15', end: '07:45', timezone: 'Europe/Berlin' } },
    ];
    for (const payload of invalidBodies) {
      const rejected = await harness.app.inject({
        method: 'PATCH',
        url: '/api/channels',
        headers,
        payload,
      });
      expect(rejected.statusCode).toBe(400);
      expect(rejected.json()).toMatchObject({ code: 'VALIDATION' });
    }
    const invalidZone = await harness.app.inject({
      method: 'PATCH',
      url: '/api/auth/me',
      headers,
      payload: { timezone: 'Mars/Base' },
    });
    expect(invalidZone.statusCode).toBe(400);
    expect(invalidZone.json()).toMatchObject({ code: 'VALIDATION' });

    const preferences = await harness.db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, user.id));
    const escalationRow = preferences.find((row) => row.kind === 'escalation');
    const acceptanceRow = preferences.find((row) => row.kind === 'acceptance');
    expect(escalationRow?.pushEnabled).toBe(false);
    expect(acceptanceRow?.telegramEnabled).toBe(true);

    const [settingsRow] = await harness.db
      .select()
      .from(notificationSettings)
      .where(eq(notificationSettings.userId, user.id));
    expect(settingsRow?.quietHoursStart).toBe('23:15');
    expect(settingsRow?.quietHoursEnd).toBe('07:45');
    const [userRow] = await harness.db.select().from(users).where(eq(users.id, user.id));
    expect(userRow?.timezone).toBe('Europe/Berlin');
  });

  it('caps subscriptions at twenty and moves a taken-over endpoint to the caller', async () => {
    const ada = await seedUser(harness.db, { name: 'Ada' });
    const ben = await seedUser(harness.db, { name: 'Ben' });
    const adaHeaders = await sessionHeaders(harness, ada.id);
    const benHeaders = await sessionHeaders(harness, ben.id);
    const created: PushSubscriptionView[] = [];
    for (let index = 0; index < 20; index += 1) {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/api/channels/push/subscriptions',
        headers: adaHeaders,
        payload: subscriptionBody(index),
      });
      expect(response.statusCode).toBe(201);
      created.push(response.json<PushSubscriptionView>());
    }
    expect(await harness.db.select().from(pushSubscriptions)).toHaveLength(20);
    const firstId = created[0]?.id;

    const duplicateResponse = await harness.app.inject({
      method: 'POST',
      url: '/api/channels/push/subscriptions',
      headers: adaHeaders,
      payload: subscriptionBody(0),
    });
    expect(duplicateResponse.statusCode).toBe(201);
    expect(duplicateResponse.json<PushSubscriptionView>().id).toBe(firstId);
    expect(await harness.db.select().from(pushSubscriptions)).toHaveLength(20);

    const overLimit = await harness.app.inject({
      method: 'POST',
      url: '/api/channels/push/subscriptions',
      headers: adaHeaders,
      payload: subscriptionBody(20),
    });
    expect(overLimit.statusCode).toBe(409);
    expect(overLimit.json()).toMatchObject({ code: 'CONFLICT', details: { limit: 20 } });

    const takeover = await harness.app.inject({
      method: 'POST',
      url: '/api/channels/push/subscriptions',
      headers: benHeaders,
      payload: subscriptionBody(0),
    });
    expect(takeover.statusCode).toBe(201);
    const takeoverRow = takeover.json<PushSubscriptionView>();
    expect(takeoverRow.id).not.toBe(firstId);

    const adaSettings = (
      await harness.app.inject({ method: 'GET', url: '/api/channels', headers: adaHeaders })
    ).json<ChannelSettings>();
    const benSettings = (
      await harness.app.inject({ method: 'GET', url: '/api/channels', headers: benHeaders })
    ).json<ChannelSettings>();
    expect(adaSettings.push.subscriptions).toHaveLength(19);
    expect(benSettings.push.subscriptions).toHaveLength(1);

    const foreignDelete = await harness.app.inject({
      method: 'DELETE',
      url: `/api/channels/push/subscriptions/${takeoverRow.id}`,
      headers: adaHeaders,
    });
    expect(foreignDelete.statusCode).toBe(404);
    expect(foreignDelete.json()).toMatchObject({ code: 'NOT_FOUND' });

    const ownDelete = await harness.app.inject({
      method: 'DELETE',
      url: `/api/channels/push/subscriptions/${created[1]?.id ?? ''}`,
      headers: adaHeaders,
    });
    expect(ownDelete.statusCode).toBe(200);
    expect(ownDelete.json()).toEqual({ removed: true });
    const afterDelete = (
      await harness.app.inject({ method: 'GET', url: '/api/channels', headers: adaHeaders })
    ).json<ChannelSettings>();
    expect(afterDelete.push.subscriptions).toHaveLength(18);
  });

  it('never exposes a secret through the settings response', async () => {
    const secrets = await createHarness(SECRET_ENV, { now: () => CLOCK });
    try {
      await resetDatabase(secrets.db);
      const user = await seedUser(secrets.db, { name: 'Ada' });
      const response = await secrets.app.inject({
        method: 'GET',
        url: '/api/channels',
        headers: await sessionHeaders(secrets, user.id),
      });
      expect(response.statusCode).toBe(200);
      const text = response.body;
      for (const secret of [
        SECRET_ENV.VAPID_PRIVATE_KEY,
        SECRET_ENV.TELEGRAM_BOT_TOKEN,
        SECRET_ENV.TELEGRAM_WEBHOOK_SECRET,
        SECRET_ENV.SMTP_URL,
        SECRET_ENV.EMAIL_UNSUBSCRIBE_SECRET,
      ]) {
        expect(text).not.toContain(secret);
      }
      const settings = response.json<ChannelSettings>();
      expect(settings.push.publicKey).toBe(SECRET_ENV.VAPID_PUBLIC_KEY);
      expect(settings.channels.telegram).toEqual({ available: true, reason: null });
      expect(settings.channels.email).toEqual({ available: true, reason: null });
    } finally {
      await secrets.close();
    }
  });
});

const targetSource = (
  kind: NotificationKind,
  overrides: Partial<MessageSource> = {},
): MessageSource => ({
  kind,
  title: 'Alpha rollout',
  intentId: '00000000-0000-4000-8000-000000000101',
  questionId: null,
  taskId: null,
  runnerId: null,
  projectName: 'Alpha',
  ...overrides,
});

describe('notification rendering', () => {
  it('renders the exact deep link for every notification kind', () => {
    const intentId = '00000000-0000-4000-8000-000000000101';
    const questionId = '00000000-0000-4000-8000-000000000201';
    const runnerId = '00000000-0000-4000-8000-000000000301';
    const cases: readonly {
      readonly name: string;
      readonly source: MessageSource;
      readonly target: string;
    }[] = [
      {
        name: 'escalation',
        source: targetSource('escalation', { questionId }),
        target: `/intents/${intentId}?q=${questionId}`,
      },
      {
        name: 'acceptance',
        source: targetSource('acceptance'),
        target: `/intents/${intentId}?panel=acceptance`,
      },
      {
        name: 'gate failed with a task',
        source: targetSource('gate_failed', { taskId: 'task-1' }),
        target: `/intents/${intentId}?panel=execution&task=task-1`,
      },
      {
        name: 'gate failed without a task',
        source: targetSource('gate_failed'),
        target: `/intents/${intentId}?panel=execution`,
      },
      {
        name: 'runner offline',
        source: targetSource('runner_offline', { intentId: null, runnerId }),
        target: `/runners?runner=${runnerId}`,
      },
      {
        name: 'missing pointer',
        source: targetSource('runner_offline', { intentId: null }),
        target: '/notifications',
      },
    ];
    for (const { name, source, target } of cases) {
      const rendered = renderNotification(source, 'ru', 'https://intentra.example.com');
      expect(rendered.deepLink, name).toBe(target);
      expect(rendered.push.deepLink, name).toBe(target);
      expect(rendered.emailText, name).toContain(`https://intentra.example.com${target}`);
    }
  });

  it('tags a push by intent, then runner, then digest', () => {
    const intentId = '00000000-0000-4000-8000-000000000101';
    const runnerId = '00000000-0000-4000-8000-000000000301';
    const render = (source: MessageSource) =>
      renderNotification(source, 'ru', 'https://intentra.example.com').push;

    expect(render(targetSource('escalation')).tag).toBe(`intent:${intentId}`);
    expect(render(targetSource('acceptance')).tag).toBe(`intent:${intentId}`);
    expect(render(targetSource('runner_offline', { intentId: null, runnerId })).tag).toBe(
      `runner:${runnerId}`,
    );
    expect(render(targetSource('runner_offline', { intentId: null })).tag).toBe('digest');

    const digest = renderDigest(
      [{ kind: 'gate_failed', title: 'Alpha rollout', projectName: 'Alpha' }],
      'ru',
      'https://intentra.example.com',
    );
    expect(digest.push.tag).toBe('digest');

    const huge = render(
      targetSource('escalation', { title: 'x'.repeat(4_000), projectName: 'y'.repeat(600) }),
    );
    expect(huge.title.length).toBeLessThan(4_000);
    expect(huge.tag).toBe(`intent:${intentId}`);
    expect(JSON.stringify(huge).length).toBeLessThanOrEqual(2_048);
  });
});
