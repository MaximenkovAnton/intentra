import { readFile } from 'node:fs/promises';
import { asc, eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import type { TelegramLinkCode } from '@intentra/contracts';
import {
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  sha256,
} from './harness.js';
import { telegramLinkCodes, telegramLinks } from '../src/db/schema.js';
import { SESSION_COOKIE } from '../src/auth/session.js';

const CLOCK = new Date('2026-11-28T12:00:00.000Z');
const BOT_TOKEN = '123456:AAH-test-token';
const BOT_USERNAME = 'intentra_test_bot';
const WEBHOOK_SECRET = 'webhook-secret-0123456789';
const PUBLIC_URL = 'https://intentra.example.com';

const env = {
  PUBLIC_URL,
  TELEGRAM_BOT_TOKEN: BOT_TOKEN,
  TELEGRAM_BOT_USERNAME: BOT_USERNAME,
  TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

interface FetchCall {
  readonly url: string;
  readonly method: string;
  readonly body: string;
}

const stubFetch = (calls: FetchCall[]): void => {
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
};

const sessionHeaders = async (
  db: Parameters<typeof seedSession>[0],
  userId: string,
): Promise<{ cookie: string; origin: string }> => ({
  cookie: `${SESSION_COOKIE}=${await seedSession(db, userId)}`,
  origin: PUBLIC_URL,
});

describe.skipIf(!hasDatabase)('telegram channel', () => {
  it('issues a single-use hashed code and rate-limits to three an hour', async () => {
    const harness = await createHarness(env, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const user = await seedUser(harness.db, { name: 'Ada' });
      const headers = await sessionHeaders(harness.db, user.id);
      const issue = async (): Promise<TelegramLinkCode> =>
        (
          await harness.app.inject({ method: 'POST', url: '/api/channels/telegram/link', headers })
        ).json<TelegramLinkCode>();

      const firstResponse = await harness.app.inject({
        method: 'POST',
        url: '/api/channels/telegram/link',
        headers,
      });
      expect(firstResponse.statusCode).toBe(200);
      const first = firstResponse.json<TelegramLinkCode>();
      expect(first.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      expect(first.deepLink).toBe(`https://t.me/${BOT_USERNAME}?start=${first.code}`);
      expect(new Date(first.expiresAt).getTime() - CLOCK.getTime()).toBe(600_000);

      const firstRows = await harness.db.select().from(telegramLinkCodes);
      expect(firstRows).toHaveLength(1);
      expect(firstRows[0]?.codeHash).toBe(sha256(first.code));
      expect(firstRows[0]?.codeHash).not.toBe(first.code);
      expect(firstRows[0]?.consumedAt).toBeNull();

      const second = await issue();
      expect(second.code).not.toBe(first.code);
      const afterSecond = await harness.db
        .select()
        .from(telegramLinkCodes)
        .orderBy(asc(telegramLinkCodes.createdAt), asc(telegramLinkCodes.id));
      expect(afterSecond).toHaveLength(2);
      const firstCodeRow = afterSecond.find((row) => row.codeHash === sha256(first.code));
      expect(firstCodeRow?.consumedAt).not.toBeNull();
      expect(afterSecond.find((row) => row.codeHash === sha256(second.code))?.consumedAt).toBeNull();

      await issue();
      const fourth = await harness.app.inject({
        method: 'POST',
        url: '/api/channels/telegram/link',
        headers,
      });
      expect(fourth.statusCode).toBe(429);
      expect(fourth.json()).toMatchObject({ code: 'LIMIT' });
      expect(await harness.db.select().from(telegramLinkCodes)).toHaveLength(3);

      const plaintextRows = await harness.db.execute(
        sql`select count(*)::int as count from telegram_link_codes where code_hash in (${first.code}, ${second.code})`,
      );
      expect(Number(plaintextRows.rows[0]?.count ?? 0)).toBe(0);

      const source = await readFile(new URL('../src/channels/telegram.ts', import.meta.url), 'utf8');
      expect(source).not.toContain('Math.random');
      expect(source).toContain('randomInt');
    } finally {
      await harness.close();
    }
  });

  it('registers the webhook, verifies its secret and rate-limits updates', async () => {
    const harness = await createHarness(env, { now: () => CLOCK });
    const calls: FetchCall[] = [];
    try {
      await resetDatabase(harness.db);
      stubFetch(calls);
      await harness.channels.ensureWebhook();
      expect(calls).toHaveLength(1);
      expect(calls[0]?.url).toBe(`https://api.telegram.org/bot${BOT_TOKEN}/setWebhook`);
      expect(calls[0]?.method).toBe('POST');
      expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
        url: `${PUBLIC_URL}/api/webhooks/telegram`,
        secret_token: WEBHOOK_SECRET,
        allowed_updates: ['message'],
      });
      vi.unstubAllGlobals();

      const webhook = async (body: unknown, secret?: string) =>
        harness.app.inject({
          method: 'POST',
          url: '/api/webhooks/telegram',
          headers: secret === undefined ? {} : { 'x-telegram-bot-api-secret-token': secret },
          payload: body as Record<string, unknown>,
        });

      const missing = await webhook({ message: { text: 'hello' } });
      expect(missing.statusCode).toBe(401);
      expect(missing.json()).toMatchObject({ code: 'AUTH_REQUIRED' });
      const wrong = await webhook({ message: { text: 'hello' } }, 'wrong-webhook-secret');
      expect(wrong.statusCode).toBe(401);
      expect(wrong.json()).toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(await harness.db.select().from(telegramLinks)).toHaveLength(0);

      const user = await seedUser(harness.db, { name: 'Ada' });
      const headers = await sessionHeaders(harness.db, user.id);
      const codeResponse = await harness.app.inject({
        method: 'POST',
        url: '/api/channels/telegram/link',
        headers,
      });
      const code = codeResponse.json<TelegramLinkCode>().code;

      const link = await webhook(
        { update_id: 1, message: { text: `/start ${code}`, chat: { id: 42 }, from: { username: 'ada' } } },
        WEBHOOK_SECRET,
      );
      expect(link.statusCode).toBe(200);
      expect(link.json()).toEqual({ ok: true });
      const links = await harness.db.select().from(telegramLinks);
      expect(links).toHaveLength(1);
      expect(links[0]?.chatId).toBe('42');
      expect(links[0]?.username).toBe('ada');

      const replay = await webhook(
        { update_id: 2, message: { text: `/start ${code}`, chat: { id: 42 }, from: { username: 'ada' } } },
        WEBHOOK_SECRET,
      );
      expect(replay.statusCode).toBe(200);
      expect(await harness.db.select().from(telegramLinks)).toHaveLength(1);

      const other = await seedUser(harness.db, { name: 'Ben' });
      const otherHeaders = await sessionHeaders(harness.db, other.id);
      const expiredCode = (
        await harness.app.inject({ method: 'POST', url: '/api/channels/telegram/link', headers: otherHeaders })
      ).json<TelegramLinkCode>().code;
      await harness.db
        .update(telegramLinkCodes)
        .set({ expiresAt: new Date(CLOCK.getTime() - 1_000) })
        .where(eq(telegramLinkCodes.codeHash, sha256(expiredCode)));
      const expired = await webhook(
        { update_id: 3, message: { text: `/start ${expiredCode}`, chat: { id: 43 } } },
        WEBHOOK_SECRET,
      );
      expect(expired.statusCode).toBe(200);
      expect(await harness.db.select().from(telegramLinks)).toHaveLength(1);

      const plain = await webhook({ update_id: 4, message: { text: 'hello', chat: { id: 44 } } }, WEBHOOK_SECRET);
      expect(plain.statusCode).toBe(200);
      expect(await harness.db.select().from(telegramLinks)).toHaveLength(1);

      for (let request = 7; request <= 60; request += 1) {
        const denied = await webhook({ message: { text: 'hello' } }, 'wrong-webhook-secret');
        expect(denied.statusCode).toBe(401);
        expect(denied.json()).toMatchObject({ code: 'AUTH_REQUIRED' });
      }
      const limited = await webhook({ message: { text: 'hello' } }, 'wrong-webhook-secret');
      expect(limited.statusCode).toBe(429);
      expect(limited.json()).toMatchObject({ code: 'LIMIT' });
    } finally {
      vi.unstubAllGlobals();
      await harness.close();
    }
  });
});
