import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import type { CreateEscalationInput, NotificationKind } from '@intentra/contracts';
import {
  addWorkspaceMember,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProjectInWorkspace,
  seedUser,
  seedWorkspace,
  type Harness,
} from './harness.js';
import {
  escalations,
  intents,
  notificationDeliveries,
  notificationPreferences,
  notificationSettings,
  notifications,
  pushSubscriptions,
  telegramLinks,
  users,
  type IntentRow,
  type NotificationRow,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import { notificationBody } from '../src/channels/messages.js';
import {
  type EmailMessage,
  type EmailTransport,
  type PushTarget,
  type PushTransport,
  type TelegramTransport,
  type TransportResult,
} from '../src/channels/transports.js';
import { escalate, type Actor, type IntentDeps } from '../src/intents/service.js';

const CLOCK = new Date('2026-11-28T12:00:00.000Z');
const NIGHT = new Date('2026-11-28T22:30:00.000Z');
const DIGEST_AT = new Date('2026-11-29T07:00:00.000Z');
const PUBLIC_URL = 'https://intentra.example.com';
const BOT_TOKEN = '123456:AAH-test-token';
const VAPID = {
  VAPID_PUBLIC_KEY: 'A'.repeat(87),
  VAPID_PRIVATE_KEY: 'B'.repeat(43),
  VAPID_SUBJECT: 'mailto:noreply@example.com',
};

const configuredEnv = {
  PUBLIC_URL,
  TELEGRAM_BOT_TOKEN: BOT_TOKEN,
  TELEGRAM_BOT_USERNAME: 'intentra_test_bot',
  TELEGRAM_WEBHOOK_SECRET: 'webhook-secret-0123456789',
  SMTP_URL: 'smtp://mail.example.com:25',
  EMAIL_FROM: 'intentra@example.com',
  EMAIL_UNSUBSCRIBE_SECRET: 'unsubscribe-secret-0123456789abcdef-long',
  ...VAPID,
};

const kinds: readonly NotificationKind[] = ['escalation', 'acceptance', 'gate_failed', 'runner_offline'];
const endpoint = (name: string): string => `https://fcm.googleapis.com/fcm/send/${name}`;

type PushBehavior = number | 'throw';

interface RecordedPush {
  readonly target: PushTarget;
  readonly payload: string;
}

class ScriptedPush implements PushTransport {
  readonly calls: RecordedPush[] = [];
  private readonly queues = new Map<string, PushBehavior[]>();

  script(endpointName: string, ...behaviors: PushBehavior[]): void {
    const existing = this.queues.get(endpointName) ?? [];
    this.queues.set(endpointName, [...existing, ...behaviors]);
  }

  callsFor(endpointName: string): readonly RecordedPush[] {
    return this.calls.filter((call) => call.target.endpoint === endpointName);
  }

  async send(target: PushTarget, payload: string): Promise<TransportResult> {
    this.calls.push({ target, payload });
    const queue = this.queues.get(target.endpoint);
    const behavior = queue?.shift() ?? 200;
    if (behavior === 'throw') throw new Error('transport failure');
    return { status: behavior };
  }
}

class BlockingPush implements PushTransport {
  readonly calls: RecordedPush[] = [];
  private release: ((result: TransportResult) => void) | null = null;

  async send(target: PushTarget, payload: string): Promise<TransportResult> {
    this.calls.push({ target, payload });
    return new Promise<TransportResult>((resolve) => {
      this.release = resolve;
    });
  }

  unblock(): void {
    const release = this.release;
    this.release = null;
    release?.({ status: 200 });
  }
}

class RecordingTelegram implements TelegramTransport {
  readonly calls: { chatId: string; text: string }[] = [];
  status = 200;
  description: string | undefined;

  async send(chatId: string, text: string): Promise<TransportResult> {
    this.calls.push({ chatId, text });
    return { status: this.status, ...(this.description === undefined ? {} : { description: this.description }) };
  }
}

class RecordingEmail implements EmailTransport {
  readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<TransportResult> {
    this.messages.push(message);
    return { status: 200 };
  }
}

interface SeededBase {
  readonly owner: UserRow;
  readonly project: ProjectRow;
  readonly intent: IntentRow;
}

const seedBase = async (harness: Harness): Promise<SeededBase> => {
  const owner = await seedUser(harness.db, { name: 'Owner' });
  const workspace = await seedWorkspace(harness.db, 'alpha', 'Alpha');
  const project = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'alpha', 'Alpha');
  await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
  const [intent] = await harness.db
    .insert(intents)
    .values({
      projectId: project.id,
      title: 'Alpha rollout',
      statement: 'Ship the alpha rollout.',
      status: 'building',
      createdBy: owner.id,
    })
    .returning();
  if (intent === undefined) throw new Error('intent seed failed');
  return { owner, project, intent };
};

interface NotificationSeed {
  readonly userId: string;
  readonly projectId: string | null;
  readonly intentId: string | null;
  readonly kind: NotificationKind;
  readonly title?: string;
  readonly sourceId?: string;
}

const insertNotifications = async (
  harness: Harness,
  seeds: readonly NotificationSeed[],
): Promise<NotificationRow[]> =>
  harness.db
    .insert(notifications)
    .values(
      seeds.map((seed) => ({
        userId: seed.userId,
        projectId: seed.projectId,
        kind: seed.kind,
        sourceId: seed.sourceId ?? randomUUID(),
        episodeKey: '',
        title: seed.title ?? 'Alpha rollout',
        intentId: seed.intentId,
      })),
    )
    .returning();

const preferredKinds = async (
  harness: Harness,
  userId: string,
  values: { push?: boolean; telegram?: boolean; email?: boolean },
): Promise<void> => {
  await harness.db.insert(notificationPreferences).values(
    kinds.map((kind) => ({
      userId,
      kind,
      ...(values.push === undefined ? {} : { pushEnabled: values.push }),
      ...(values.telegram === undefined ? {} : { telegramEnabled: values.telegram }),
      ...(values.email === undefined ? {} : { emailEnabled: values.email }),
    })),
  );
};

const subscribe = async (harness: Harness, userId: string, name: string): Promise<void> => {
  await harness.db.insert(pushSubscriptions).values({
    userId,
    endpoint: endpoint(name),
    p256dh: `p256dh-${name}`,
    auth: `auth-${name}`,
    label: name,
  });
};

const linkTelegram = async (harness: Harness, userId: string, chatId = '42'): Promise<void> => {
  await harness.db.insert(telegramLinks).values({ userId, chatId, username: 'ada' });
};

const deliveriesOf = async (
  harness: Harness,
  notificationIds: readonly string[],
): Promise<(typeof notificationDeliveries.$inferSelect)[]> =>
  harness.db
    .select()
    .from(notificationDeliveries)
    .where(inArray(notificationDeliveries.notificationId, [...notificationIds]));

describe.skipIf(!hasDatabase)('channel deliveries', () => {
  it('enqueues exactly the enabled, configured and targetable channels', async () => {
    const harness = await createHarness(configuredEnv, {
      now: () => CLOCK,
      channels: { push: new ScriptedPush(), telegram: new RecordingTelegram(), email: new RecordingEmail() },
    });
    try {
      await resetDatabase(harness.db);
      const { project, intent } = await seedBase(harness);
      const ada = await seedUser(harness.db, { name: 'Ada' });
      const ben = await seedUser(harness.db, { name: 'Ben' });
      const cleo = await seedUser(harness.db, { name: 'Cleo' });
      const dan = await seedUser(harness.db, { name: 'Dan' });

      await subscribe(harness, ada.id, 'ada');
      await preferredKinds(harness, ben.id, { push: false, telegram: true });
      await linkTelegram(harness, ben.id);
      await preferredKinds(harness, cleo.id, { push: false, telegram: true });
      await preferredKinds(harness, dan.id, { push: true });

      const seeded = await insertNotifications(
        harness,
        [ada, ben, cleo, dan].flatMap((user) =>
          kinds.map((kind) => ({
            userId: user.id,
            projectId: project.id,
            intentId: intent.id,
            kind,
          })),
        ),
      );
      await harness.channels.enqueue(seeded);

      const rows = await deliveriesOf(
        harness,
        seeded.map((row) => row.id),
      );
      const byUser = (user: UserRow) => rows.filter((row) => row.userId === user.id);
      expect(byUser(ada)).toHaveLength(4);
      expect(byUser(ada).every((row) => row.channel === 'push' && row.status === 'pending')).toBe(true);
      expect(byUser(ben)).toHaveLength(4);
      expect(byUser(ben).every((row) => row.channel === 'telegram' && row.status === 'pending')).toBe(true);
      expect(byUser(cleo)).toHaveLength(4);
      expect(
        byUser(cleo).every(
          (row) => row.channel === 'telegram' && row.status === 'skipped' && row.lastError === 'no_target',
        ),
      ).toBe(true);
      expect(byUser(dan)).toHaveLength(4);
      expect(
        byUser(dan).every(
          (row) => row.channel === 'push' && row.status === 'skipped' && row.lastError === 'no_target',
        ),
      ).toBe(true);
      expect(rows.filter((row) => row.channel === 'email')).toHaveLength(0);

      const beforeDuplicate = rows.length;
      await harness.channels.enqueue(seeded);
      expect(
        await deliveriesOf(
          harness,
          seeded.map((row) => row.id),
        ),
      ).toHaveLength(beforeDuplicate);
    } finally {
      await harness.close();
    }

    const unconfigured = await createHarness({ ...VAPID }, { now: () => CLOCK });
    try {
      await resetDatabase(unconfigured.db);
      const { project, intent } = await seedBase(unconfigured);
      const eve = await seedUser(unconfigured.db, { name: 'Eve' });
      await preferredKinds(unconfigured, eve.id, { push: false, telegram: true });
      const seeded = await insertNotifications(
        unconfigured,
        kinds.map((kind) => ({ userId: eve.id, projectId: project.id, intentId: intent.id, kind })),
      );
      await unconfigured.channels.enqueue(seeded);
      const eveRows = await deliveriesOf(
        unconfigured,
        seeded.map((row) => row.id),
      );
      expect(eveRows).toHaveLength(0);
      expect(await unconfigured.db.select().from(notificationDeliveries)).toHaveLength(0);
    } finally {
      await unconfigured.close();
    }
  });

  it('holds non-escalations through quiet hours and lets escalations through', async () => {
    const harness = await createHarness(configuredEnv, {
      now: () => NIGHT,
      channels: { push: new ScriptedPush() },
    });
    try {
      await resetDatabase(harness.db);
      const { project, intent } = await seedBase(harness);
      const berlin = await seedUser(harness.db, { name: 'Berlin' });
      await harness.db.update(users).set({ timezone: 'Europe/Berlin' }).where(eq(users.id, berlin.id));
      await subscribe(harness, berlin.id, 'berlin');

      const held = await insertNotifications(
        harness,
        kinds.map((kind) => ({ userId: berlin.id, projectId: project.id, intentId: intent.id, kind })),
      );
      await harness.channels.enqueue(held);
      const rows = await deliveriesOf(
        harness,
        held.map((row) => row.id),
      );
      const escalation = rows.find((row) => row.kind === 'escalation');
      expect(escalation?.status).toBe('pending');
      for (const kind of ['acceptance', 'gate_failed', 'runner_offline']) {
        const row = rows.find((candidate) => candidate.kind === kind);
        expect(row?.status).toBe('held');
        expect(row?.heldUntil?.toISOString()).toBe('2026-11-29T07:00:00.000Z');
      }

      await harness.db.insert(notificationSettings).values({ userId: berlin.id, quietHoursEnabled: false });
      const released = await insertNotifications(
        harness,
        kinds.map((kind) => ({ userId: berlin.id, projectId: project.id, intentId: intent.id, kind })),
      );
      await harness.channels.enqueue(released);
      const releasedRows = await deliveriesOf(
        harness,
        released.map((row) => row.id),
      );
      expect(releasedRows).toHaveLength(4);
      expect(releasedRows.every((row) => row.status === 'pending' && row.heldUntil === null)).toBe(true);
    } finally {
      await harness.close();
    }
  });

  it('sends one digest per user and channel and drops read or resolved rows', async () => {
    const push = new ScriptedPush();
    const email = new RecordingEmail();
    const harness = await createHarness(configuredEnv, {
      now: () => NIGHT,
      channels: { push, email },
    });
    try {
      await resetDatabase(harness.db);
      const { project, intent } = await seedBase(harness);
      const berlin = await seedUser(harness.db, { name: 'Berlin', email: 'ada@example.com' });
      await harness.db.update(users).set({ timezone: 'Europe/Berlin' }).where(eq(users.id, berlin.id));
      await subscribe(harness, berlin.id, 'berlin');
      await preferredKinds(harness, berlin.id, { push: true, email: true });

      const seeded = await insertNotifications(
        harness,
        [0, 1, 2].map(() => ({
          userId: berlin.id,
          projectId: project.id,
          intentId: intent.id,
          kind: 'acceptance' as const,
        })),
      );
      await harness.channels.enqueue(seeded);
      const held = await deliveriesOf(
        harness,
        seeded.map((row) => row.id),
      );
      expect(held).toHaveLength(6);
      expect(held.every((row) => row.status === 'held')).toBe(true);

      await harness.db
        .update(notifications)
        .set({ readAt: NIGHT })
        .where(eq(notifications.id, seeded[0]?.id ?? ''));
      await harness.db
        .update(notifications)
        .set({ resolvedAt: NIGHT })
        .where(eq(notifications.id, seeded[1]?.id ?? ''));

      await harness.channels.tick(DIGEST_AT);
      expect(push.calls).toHaveLength(1);
      expect(email.messages).toHaveLength(1);
      const payload = JSON.parse(push.calls[0]?.payload ?? '{}') as Record<string, unknown>;
      expect(payload).toEqual({
        kind: 'digest',
        projectName: null,
        title: 'Ночные уведомления · 1',
        deepLink: '/notifications',
        body: 'Готова приёмка · Alpha · Alpha rollout',
        tag: 'digest',
      });
      expect(Buffer.byteLength(push.calls[0]?.payload ?? '', 'utf8')).toBeLessThanOrEqual(2048);
      const message = email.messages[0];
      if (message === undefined) throw new Error('digest email missing');
      expect(message.subject).toBe('Ночные уведомления · 1');
      expect(message.text).toContain('Готова приёмка · Alpha · Alpha rollout');
      expect(message.text).toContain('https://intentra.example.com/notifications');

      const statuses = await deliveriesOf(
        harness,
        seeded.map((row) => row.id),
      );
      const delivered = statuses.filter(
        (row) => row.notificationId === seeded[2]?.id,
      );
      expect(delivered.map((row) => row.status).sort()).toEqual(['digested', 'digested']);
      const dropped = statuses.filter(
        (row) => row.notificationId !== seeded[2]?.id,
      );
      expect(dropped).toHaveLength(4);
      expect(dropped.every((row) => row.status === 'skipped')).toBe(true);

      await harness.channels.tick(new Date(DIGEST_AT.getTime() + 5_000));
      expect(push.calls).toHaveLength(1);
      expect(email.messages).toHaveLength(1);
    } finally {
      await harness.close();
    }
  });

  it('retries transients and skips a row the user already read', async () => {
    const push = new ScriptedPush();
    const harness = await createHarness({ ...VAPID }, { now: () => CLOCK, channels: { push } });
    try {
      await resetDatabase(harness.db);
      const { project, intent } = await seedBase(harness);
      const retryOnce = await seedUser(harness.db, { name: 'Retry Once' });
      const alwaysFails = await seedUser(harness.db, { name: 'Always Fails' });
      const alreadyRead = await seedUser(harness.db, { name: 'Already Read' });
      await subscribe(harness, retryOnce.id, 'retry-once');
      await subscribe(harness, alwaysFails.id, 'always-fails');
      await subscribe(harness, alreadyRead.id, 'already-read');
      push.script(endpoint('retry-once'), 'throw', 200);
      push.script(endpoint('always-fails'), 'throw', 'throw', 'throw', 'throw', 'throw');

      const seeded = await insertNotifications(
        harness,
        [retryOnce.id, alwaysFails.id, alreadyRead.id].map((userId) => ({
          userId,
          projectId: project.id,
          intentId: intent.id,
          kind: 'escalation' as const,
        })),
      );
      await harness.channels.enqueue(seeded);
      await harness.db
        .update(notifications)
        .set({ readAt: CLOCK })
        .where(eq(notifications.id, seeded[2]?.id ?? ''));

      const firstId = seeded[0]?.id ?? '';
      const secondId = seeded[1]?.id ?? '';
      const thirdId = seeded[2]?.id ?? '';
      const rowOf = async (notificationId: string) =>
        (
          await harness.db
            .select()
            .from(notificationDeliveries)
            .where(eq(notificationDeliveries.notificationId, notificationId))
        )[0];

      await harness.channels.tick(CLOCK);
      const first = await rowOf(firstId);
      expect(first?.status).toBe('pending');
      expect(first?.attempts).toBe(1);
      expect(first?.nextAttemptAt?.getTime()).toBe(CLOCK.getTime() + 2_000);
      const second = await rowOf(secondId);
      expect(second?.status).toBe('pending');
      expect(second?.attempts).toBe(1);
      const third = await rowOf(thirdId);
      expect(third?.status).toBe('skipped');
      expect(push.callsFor(endpoint('already-read'))).toHaveLength(0);

      const firstRetry = first?.nextAttemptAt ?? CLOCK;
      await harness.channels.tick(firstRetry);
      expect((await rowOf(firstId))?.status).toBe('sent');
      expect((await rowOf(secondId))?.attempts).toBe(2);

      for (let attempt = 2; attempt < 5; attempt += 1) {
        const current = await rowOf(secondId);
        const next = current?.nextAttemptAt;
        if (next === null || next === undefined) break;
        await harness.channels.tick(next);
      }
      const failed = await rowOf(secondId);
      expect(failed?.status).toBe('failed');
      expect(failed?.attempts).toBe(5);
      expect(failed?.lastError).toBe('transport_error');
      expect(push.callsFor(endpoint('always-fails'))).toHaveLength(5);
      expect(push.callsFor(endpoint('retry-once'))).toHaveLength(2);
    } finally {
      await harness.close();
    }
  });

  it('deletes a gone push endpoint', async () => {
    const push = new ScriptedPush();
    const harness = await createHarness({ ...VAPID }, { now: () => CLOCK, channels: { push } });
    try {
      await resetDatabase(harness.db);
      const { project, intent } = await seedBase(harness);
      const gone = await seedUser(harness.db, { name: 'Gone' });
      await subscribe(harness, gone.id, 'gone-410');
      await subscribe(harness, gone.id, 'gone-404');
      await subscribe(harness, gone.id, 'gone-403');
      push.script(endpoint('gone-410'), 410);
      push.script(endpoint('gone-404'), 404);
      push.script(endpoint('gone-403'), 403);
      const seeded = await insertNotifications(harness, [
        { userId: gone.id, projectId: project.id, intentId: intent.id, kind: 'escalation' },
      ]);
      await harness.channels.enqueue(seeded);
      await harness.channels.tick(CLOCK);
      expect(await harness.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, gone.id))).toHaveLength(0);
      const [delivery] = await deliveriesOf(harness, seeded.map((row) => row.id));
      expect(delivery?.status).toBe('failed');
      expect(delivery?.lastError).toBe('subscription_gone');
      expect(delivery?.attempts).toBe(1);

      const transient = await seedUser(harness.db, { name: 'Transient' });
      await subscribe(harness, transient.id, 'transient-500');
      push.script(endpoint('transient-500'), 500);
      const retried = await insertNotifications(harness, [
        { userId: transient.id, projectId: project.id, intentId: intent.id, kind: 'escalation' },
      ]);
      await harness.channels.enqueue(retried);
      await harness.channels.tick(CLOCK);
      const [pending] = await deliveriesOf(harness, retried.map((row) => row.id));
      expect(pending?.status).toBe('pending');
      expect(pending?.attempts).toBe(1);
    } finally {
      await harness.close();
    }
  });

  it('sends a privacy-bounded push payload to every subscription', async () => {
    const push = new ScriptedPush();
    const harness = await createHarness({ ...VAPID }, { now: () => CLOCK, channels: { push } });
    try {
      await resetDatabase(harness.db);
      const { project, intent } = await seedBase(harness);
      const ada = await seedUser(harness.db, { name: 'Ada' });
      await subscribe(harness, ada.id, 'ada-one');
      await subscribe(harness, ada.id, 'ada-two');
      const [escalation] = await harness.db
        .insert(escalations)
        .values({
          intentId: intent.id,
          stage: 'build',
          question: 'TOP-SECRET-QUESTION',
          context: 'Two paths are valid.',
          options: [
            { id: 'a', label: 'Path A' },
            { id: 'b', label: 'Path B' },
          ],
          recommendation: 'a',
          defaultOption: 'a',
        })
        .returning();
      if (escalation === undefined) throw new Error('escalation seed failed');
      const seeded = await insertNotifications(harness, [
        {
          userId: ada.id,
          projectId: project.id,
          intentId: intent.id,
          kind: 'escalation',
          sourceId: escalation.id,
        },
      ]);
      await harness.channels.enqueue(seeded);
      await harness.channels.tick(CLOCK);
      expect(push.calls).toHaveLength(2);
      for (const call of push.calls) {
        const payload = JSON.parse(call.payload) as {
          kind: string;
          projectName: string | null;
          title: string;
          deepLink: string;
        };
        expect(payload).toEqual({
          kind: 'escalation',
          projectName: 'Alpha',
          title: 'Alpha rollout',
          deepLink: `/intents/${intent.id}?q=${escalation.id}`,
          tag: `intent:${intent.id}`,
        });
        expect(notificationBody(payload.projectName, payload.title)).toBe('Alpha · Alpha rollout');
        expect(Buffer.byteLength(call.payload, 'utf8')).toBeLessThanOrEqual(2048);
        for (const forbidden of ['TOP-SECRET-QUESTION', 'spec', 'finding', 'path', 'diff']) {
          expect(call.payload).not.toContain(forbidden);
        }
      }
    } finally {
      await harness.close();
    }
  });

  it('sends the Telegram message and keeps the link when the bot is blocked', async () => {
    const telegram = new RecordingTelegram();
    const harness = await createHarness(configuredEnv, { now: () => CLOCK, channels: { telegram } });
    try {
      await resetDatabase(harness.db);
      const { project, intent } = await seedBase(harness);
      const ada = await seedUser(harness.db, { name: 'Ada' });
      await linkTelegram(harness, ada.id);
      await preferredKinds(harness, ada.id, { telegram: true });
      const seeded = await insertNotifications(harness, [
        { userId: ada.id, projectId: project.id, intentId: intent.id, kind: 'escalation' },
      ]);
      await harness.channels.enqueue(seeded);
      await harness.channels.tick(CLOCK);
      expect(telegram.calls).toHaveLength(1);
      const call = telegram.calls[0];
      if (call === undefined) throw new Error('telegram call missing');
      expect(call.chatId).toBe('42');
      expect(call.text).toContain('Alpha');
      expect(call.text).toContain('Alpha rollout');
      expect(call.text).toContain(`https://intentra.example.com/intents/${intent.id}`);
      expect(call.text).not.toContain('TOP-SECRET-QUESTION');
      const sent = (await deliveriesOf(harness, seeded.map((row) => row.id))).find(
        (row) => row.channel === 'telegram',
      );
      expect(sent?.status).toBe('sent');

      telegram.status = 403;
      telegram.description = 'Forbidden: bot was blocked by the user';
      const blocked = await insertNotifications(harness, [
        { userId: ada.id, projectId: project.id, intentId: intent.id, kind: 'escalation' },
      ]);
      await harness.channels.enqueue(blocked);
      await harness.channels.tick(CLOCK);
      const failed = (await deliveriesOf(harness, blocked.map((row) => row.id))).find(
        (row) => row.channel === 'telegram',
      );
      expect(failed?.status).toBe('failed');
      expect(failed?.attempts).toBe(1);
      expect(failed?.lastError).toBe('telegram_blocked');
      expect(await harness.db.select().from(telegramLinks).where(eq(telegramLinks.userId, ada.id))).toHaveLength(1);
    } finally {
      await harness.close();
    }

    const fetchCalls: { url: string; method: string; body: string; contentType: string | null }[] = [];
    const fakeFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      fetchCalls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : '',
        contentType: new Headers(init?.headers).get('content-type'),
      });
      return new Response(JSON.stringify({ ok: true, result: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const { TelegramSender } = await import('../src/channels/transports.js');
    const sender = new TelegramSender(BOT_TOKEN, fakeFetch);
    const text = 'Требуется ответ\nAlpha · Alpha rollout\nhttps://intentra.example.com/intents/abc';
    await expect(sender.send('42', text)).resolves.toEqual({ status: 200 });
    expect(fetchCalls[0]?.url).toBe(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`);
    expect(fetchCalls[0]?.method).toBe('POST');
    expect(fetchCalls[0]?.contentType).toBe('application/json');
    expect(JSON.parse(fetchCalls[0]?.body ?? '{}')).toEqual({
      chat_id: '42',
      text,
      disable_web_page_preview: true,
    });
  });

  it('enqueues in the escalation call and sends only on the worker tick', async () => {
    const push = new BlockingPush();
    const harness = await createHarness({ ...VAPID }, { now: () => CLOCK, channels: { push } });
    try {
      await resetDatabase(harness.db);
      const { owner, intent: intentRow } = await seedBase(harness);
      await subscribe(harness, owner.id, 'owner');
      const card: CreateEscalationInput = {
        stage: 'build',
        question: 'Which runtime executes the agent jobs?',
        context: 'Two paths are valid.',
        trigger: 'E2',
        options: [
          { id: 'a', label: 'Path A' },
          { id: 'b', label: 'Path B' },
        ],
        recommendation: 'a',
        defaultOption: 'a',
      };
      const deps: IntentDeps = {
        db: harness.db,
        events: harness.events,
        memory: harness.memory,
        now: harness.now,
        channels: harness.channels,
      };
      const actor: Actor = { kind: 'agent', id: 'runner-1' };
      await expect(escalate(deps, actor, intentRow, card)).resolves.toBeDefined();
      expect(push.calls).toHaveLength(0);
      const rows = await harness.db
        .select()
        .from(notificationDeliveries)
        .where(eq(notificationDeliveries.userId, owner.id));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.channel).toBe('push');
      expect(rows[0]?.status).toBe('pending');

      const ticking = harness.channels.tick(CLOCK);
      for (let attempt = 0; attempt < 100 && push.calls.length === 0; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      expect(push.calls).toHaveLength(1);
      push.unblock();
      await ticking;
      const settled = await harness.db
        .select()
        .from(notificationDeliveries)
        .where(eq(notificationDeliveries.userId, owner.id));
      expect(settled[0]?.status).toBe('sent');
      expect(settled[0]?.sentAt).not.toBeNull();
      const payload = JSON.parse(push.calls[0]?.payload ?? '{}') as { kind?: string };
      expect(payload.kind).toBe('escalation');
    } finally {
      await harness.close();
    }
  });
});
