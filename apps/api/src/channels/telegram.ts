import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import {
  TELEGRAM_CODE_HOURLY_LIMIT,
  TELEGRAM_CODE_TTL_MS,
  TELEGRAM_UPDATE_MINUTE_LIMIT,
  type TelegramLinkCode,
  type TelegramLinkState,
} from '@intentra/contracts';
import type { AppConfig } from '../config.js';
import type { Database } from '../db/client.js';
import { HttpError } from '../errors.js';
import { telegramLinkCodes, telegramLinks } from '../db/schema.js';
import type { ChannelLogger } from './types.js';

export const TELEGRAM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TELEGRAM_CODE_HOURLY = TELEGRAM_CODE_HOURLY_LIMIT;

export interface TelegramDeps {
  readonly config: AppConfig;
  readonly db: Database;
  readonly now: () => Date;
  readonly logger?: ChannelLogger;
  readonly fetchImpl?: typeof fetch;
}

export const hashTelegramCode = (code: string): string =>
  createHash('sha256').update(code).digest('hex');

export function generateTelegramCode(): string {
  let code = '';
  for (let index = 0; index < 8; index += 1) {
    code += TELEGRAM_CODE_ALPHABET[randomInt(0, TELEGRAM_CODE_ALPHABET.length)];
  }
  return code;
}

const botUsername = (config: AppConfig): string => {
  const telegram = config.channels.telegram;
  if (telegram === null) throw new HttpError('VALIDATION', 'Telegram is not configured');
  return telegram.botUsername;
};

export async function issueTelegramLink(deps: TelegramDeps, userId: string): Promise<TelegramLinkCode> {
  const username = botUsername(deps.config);
  const now = deps.now();
  const since = new Date(now.getTime() - 60 * 60 * 1000);
  const [recent] = await deps.db
    .select({ count: sql<number>`count(*)::int` })
    .from(telegramLinkCodes)
    .where(and(eq(telegramLinkCodes.userId, userId), gt(telegramLinkCodes.createdAt, since)));
  if ((recent?.count ?? 0) >= TELEGRAM_CODE_HOURLY) {
    throw new HttpError('LIMIT', 'Too many Telegram link codes', { limit: TELEGRAM_CODE_HOURLY });
  }
  const code = generateTelegramCode();
  const expiresAt = new Date(now.getTime() + TELEGRAM_CODE_TTL_MS);
  await deps.db.transaction(async (tx) => {
    await tx
      .update(telegramLinkCodes)
      .set({ consumedAt: now })
      .where(and(eq(telegramLinkCodes.userId, userId), isNull(telegramLinkCodes.consumedAt)));
    await tx.insert(telegramLinkCodes).values({
      userId,
      codeHash: hashTelegramCode(code),
      expiresAt,
      createdAt: now,
    });
  });
  return {
    code,
    deepLink: `https://t.me/${username}?start=${code}`,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function unlinkTelegram(db: Database, userId: string): Promise<TelegramLinkState> {
  await db.delete(telegramLinks).where(eq(telegramLinks.userId, userId));
  return { linked: false, username: null };
}

export interface TelegramUpdate {
  readonly message?: {
    readonly text?: string;
    readonly chat?: { readonly id?: number | string; readonly username?: string };
    readonly from?: { readonly username?: string };
  };
}

const startCode = (text: string): string | null => {
  const match = /^\/start(?:\s+([A-HJ-NP-Z2-9]{8}))?$/.exec(text.trim());
  return match?.[1] ?? null;
};

export async function handleTelegramUpdate(deps: TelegramDeps, update: TelegramUpdate): Promise<void> {
  const message = update.message;
  const text = message?.text;
  const chatId = message?.chat?.id;
  if (text === undefined || chatId === undefined) return;
  const code = startCode(text);
  if (code === null) return;
  const now = deps.now();
  const username = message?.from?.username ?? message?.chat?.username ?? null;
  await deps.db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(telegramLinkCodes)
      .where(
        and(
          eq(telegramLinkCodes.codeHash, hashTelegramCode(code)),
          gt(telegramLinkCodes.expiresAt, now),
          isNull(telegramLinkCodes.consumedAt),
        ),
      )
      .limit(1);
    if (row === undefined) return;
    const consumed = await tx
      .update(telegramLinkCodes)
      .set({ consumedAt: now })
      .where(and(eq(telegramLinkCodes.id, row.id), isNull(telegramLinkCodes.consumedAt)))
      .returning({ id: telegramLinkCodes.id });
    if (consumed.length === 0) return;
    await tx.delete(telegramLinks).where(eq(telegramLinks.chatId, String(chatId)));
    await tx
      .insert(telegramLinks)
      .values({ userId: row.userId, chatId: String(chatId), username, linkedAt: now })
      .onConflictDoUpdate({
        target: telegramLinks.userId,
        set: { chatId: String(chatId), username, linkedAt: now },
      });
  });
}

export async function registerTelegramWebhook(deps: TelegramDeps): Promise<void> {
  const telegram = deps.config.channels.telegram;
  if (telegram === null) return;
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const url = `${deps.config.publicUrl.replace(/\/$/, '')}/api/webhooks/telegram`;
  const response = await fetchImpl(`https://api.telegram.org/bot${telegram.botToken}/setWebhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, secret_token: telegram.webhookSecret, allowed_updates: ['message'] }),
  });
  if (response.status !== 200) {
    deps.logger?.warn({ status: response.status }, 'telegram webhook registration failed');
  }
}

export const timingSafeEqualString = (left: string, right: string): boolean => {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};

export const secretMatches = (expected: string, provided: string | undefined): boolean =>
  provided !== undefined && timingSafeEqualString(expected, provided);

export class TelegramRateLimiter {
  private windowStart = 0;
  private count = 0;

  constructor(private readonly limit = TELEGRAM_UPDATE_MINUTE_LIMIT) {}

  hit(now: Date): boolean {
    const current = now.getTime();
    if (current - this.windowStart >= 60_000) {
      this.windowStart = current;
      this.count = 0;
    }
    this.count += 1;
    return this.count <= this.limit;
  }
}
