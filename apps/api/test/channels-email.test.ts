import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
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
import { intents, notificationPreferences, notifications, users } from '../src/db/schema.js';
import { unsubscribeToken } from '../src/channels/unsubscribe.js';
import { EmailSender, type EmailMessage } from '../src/channels/transports.js';

const nodemailerMock = vi.hoisted(() => ({
  createTransport: vi.fn((_options: Record<string, unknown>) => ({
    sendMail: vi.fn(async (): Promise<unknown> => ({})),
  })),
}));
vi.mock('nodemailer', () => ({
  default: { createTransport: nodemailerMock.createTransport },
}));

const CLOCK = new Date('2026-11-28T12:00:00.000Z');
const PUBLIC_URL = 'https://intentra.example.com';
const SMTP_URL = 'smtp://mail.example.com:25';
const EMAIL_FROM = 'intentra@example.com';
const UNSUBSCRIBE_SECRET = 'unsubscribe-secret-0123456789abcdef-long';
const VAPID = {
  VAPID_PUBLIC_KEY: 'A'.repeat(87),
  VAPID_PRIVATE_KEY: 'B'.repeat(43),
  VAPID_SUBJECT: 'mailto:noreply@example.com',
};

const env = {
  PUBLIC_URL,
  SMTP_URL,
  EMAIL_FROM,
  EMAIL_UNSUBSCRIBE_SECRET: UNSUBSCRIBE_SECRET,
  ...VAPID,
};

const FORBIDDEN = ['TOP-SECRET-QUESTION', 'spec', 'finding', 'path', 'diff'];

class RecordingEmailTransport {
  readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<{ status: number }> {
    this.messages.push(message);
    return { status: 200 };
  }
}

interface Fixture {
  readonly harness: Harness;
  readonly email: RecordingEmailTransport;
  readonly userId: string;
  readonly projectId: string;
  readonly intentId: string;
}

const seed = async (locale: 'ru' | 'en'): Promise<Fixture> => {
  const email = new RecordingEmailTransport();
  const harness = await createHarness(env, { now: () => CLOCK, channels: { email } });
  await resetDatabase(harness.db);
  const user = await seedUser(harness.db, { email: 'ada@example.com', name: 'Ada', locale });
  const workspace = await seedWorkspace(harness.db, 'alpha', 'Alpha');
  const project = await seedProjectInWorkspace(harness.db, workspace.id, user.id, 'alpha', 'Alpha');
  await addWorkspaceMember(harness.db, workspace.id, user.id, 'owner');
  const [intent] = await harness.db
    .insert(intents)
    .values({
      projectId: project.id,
      title: 'Alpha rollout',
      statement: 'Ship the alpha rollout.',
      status: 'building',
      createdBy: user.id,
    })
    .returning();
  if (intent === undefined) throw new Error('intent seed failed');
  await harness.db.insert(notificationPreferences).values({
    userId: user.id,
    kind: 'escalation',
    emailEnabled: true,
  });
  return {
    harness,
    email,
    userId: user.id,
    projectId: project.id,
    intentId: intent.id,
  };
};

const enqueueEscalation = async (fixture: Fixture): Promise<void> => {
  const [row] = await fixture.harness.db
    .insert(notifications)
    .values({
      userId: fixture.userId,
      projectId: fixture.projectId,
      kind: 'escalation',
      sourceId: randomUUID(),
      episodeKey: '',
      title: 'Alpha rollout',
      intentId: fixture.intentId,
    })
    .returning();
  if (row === undefined) throw new Error('notification seed failed');
  await fixture.harness.channels.enqueue([row]);
};

describe.skipIf(!hasDatabase)('email channel', () => {
  it('renders RU and EN messages and signs the one-click opt-out', async () => {
    const fixture = await seed('ru');
    const { harness, email } = fixture;
    try {
      await enqueueEscalation(fixture);
      await harness.channels.tick(CLOCK);
      expect(email.messages).toHaveLength(1);
      const ru = email.messages[0];
      if (ru === undefined) throw new Error('RU message missing');
      expect(ru.from).toBe(EMAIL_FROM);
      expect(ru.to).toBe('ada@example.com');
      expect(ru.subject).toBe('Требуется ответ — Alpha rollout');
      const ruLink = `https://intentra.example.com/intents/${fixture.intentId}`;
      expect(ru.text).toContain('Alpha');
      expect(ru.text).toContain('Alpha rollout');
      expect(ru.text).toContain(ruLink);
      expect(ru.headers['List-Unsubscribe']).toContain('/api/channels/email/unsubscribe?token=');
      expect(ru.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      for (const forbidden of FORBIDDEN) {
        expect(ru.subject).not.toContain(forbidden);
        expect(ru.text).not.toContain(forbidden);
        expect(Object.values(ru.headers).join(' ')).not.toContain(forbidden);
      }

      await harness.db.update(users).set({ locale: 'en' }).where(eq(users.id, fixture.userId));
      await enqueueEscalation(fixture);
      await harness.channels.tick(CLOCK);
      expect(email.messages).toHaveLength(2);
      const en = email.messages[1];
      if (en === undefined) throw new Error('EN message missing');
      expect(en.from).toBe(EMAIL_FROM);
      expect(en.to).toBe('ada@example.com');
      expect(en.subject).toBe('Response needed — Alpha rollout');
      expect(en.text).toContain('Alpha');
      expect(en.text).toContain('Alpha rollout');
      expect(en.text).toContain(ruLink);
      expect(en.headers['List-Unsubscribe']).toContain('/api/channels/email/unsubscribe?token=');
      expect(en.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');

      nodemailerMock.createTransport.mockClear();
      new EmailSender(SMTP_URL);
      expect(nodemailerMock.createTransport).toHaveBeenCalledWith({
        url: SMTP_URL,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 10_000,
      });
    } finally {
      await harness.close();
    }
  });

  it('unsubscribes all email without a session idempotently', async () => {
    const fixture = await seed('ru');
    const { harness, userId } = fixture;
    try {
      await harness.db
        .update(notificationPreferences)
        .set({ pushEnabled: false, telegramEnabled: true })
        .where(
          and(
            eq(notificationPreferences.userId, userId),
            eq(notificationPreferences.kind, 'escalation'),
          ),
        );
      await harness.db.insert(notificationPreferences).values({
        userId,
        kind: 'gate_failed',
        pushEnabled: false,
        emailEnabled: true,
      });
      const token = unsubscribeToken(UNSUBSCRIBE_SECRET, userId);
      const url = `/api/channels/email/unsubscribe?token=${encodeURIComponent(token)}`;

      const first = await harness.app.inject({ method: 'GET', url });
      expect(first.statusCode).toBe(200);
      expect(first.headers['content-type']).toContain('text/html');
      expect(first.headers['cache-control']).toBe('no-store');
      expect(first.headers['content-security-policy']).toBe("default-src 'none'");
      expect(first.body).toContain('Вы отписаны');
      expect(first.body).toContain('You are unsubscribed');

      const afterFirst = await harness.db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId));
      expect(afterFirst).toHaveLength(4);
      expect(afterFirst.every((row) => !row.emailEnabled)).toBe(true);
      const escalation = afterFirst.find((row) => row.kind === 'escalation');
      expect(escalation?.pushEnabled).toBe(false);
      expect(escalation?.telegramEnabled).toBe(true);
      const gate = afterFirst.find((row) => row.kind === 'gate_failed');
      expect(gate?.pushEnabled).toBe(false);
      const acceptance = afterFirst.find((row) => row.kind === 'acceptance');
      expect(acceptance?.pushEnabled).toBe(true);
      expect(acceptance?.telegramEnabled).toBe(false);

      const repeat = await harness.app.inject({ method: 'GET', url });
      expect(repeat.statusCode).toBe(200);
      expect(repeat.body).toContain('Вы отписаны');
      const afterRepeat = await harness.db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId));
      expect(afterRepeat).toHaveLength(4);
      expect(afterRepeat.every((row) => !row.emailEnabled)).toBe(true);

      const posted = await harness.app.inject({ method: 'POST', url });
      expect(posted.statusCode).toBe(200);
      expect(posted.json()).toEqual({ emailDisabled: true });

      // Tamper the first signature character, not the last: base64url ignores the padding bits of
      // the final character, so changing it can decode to the same 32-byte signature.
      const dot = token.indexOf('.');
      const tampered = `${token.slice(0, dot + 1)}${token[dot + 1] === 'A' ? 'B' : 'A'}${token.slice(dot + 2)}`;
      const invalid = await harness.app.inject({
        method: 'GET',
        url: `/api/channels/email/unsubscribe?token=${encodeURIComponent(tampered)}`,
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json()).toMatchObject({ code: 'VALIDATION' });
      const afterTampered = await harness.db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId));
      expect(afterTampered).toHaveLength(4);
      expect(afterTampered.every((row) => !row.emailEnabled)).toBe(true);
    } finally {
      await harness.close();
    }
  });
});
