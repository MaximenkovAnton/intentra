import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { ChannelSettings } from '@intentra/contracts';
import type { Logger, LoggerOptions } from 'pino';
import { createHarness, hasDatabase, resetDatabase, seedSession, seedUser } from './harness.js';
import { createLogger } from '../src/logger.js';
import { SESSION_COOKIE } from '../src/auth/session.js';

type PinoFactory = (
  options: LoggerOptions,
  destination: { write(line: string): void },
) => Logger;

const captureLines = vi.hoisted(() => ({ lines: [] as string[] }));
vi.mock('pino', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown> & { pino: PinoFactory }>();
  return {
    ...actual,
    pino: (options: LoggerOptions) =>
      actual.pino(options, {
        write: (line: string): void => {
          captureLines.lines.push(line);
        },
      }),
  };
});

const CLOCK = new Date('2026-11-28T12:00:00.000Z');
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SECRETS = {
  PUBLIC_URL: 'https://intentra.example.com',
  VAPID_PUBLIC_KEY: 'A'.repeat(87),
  VAPID_PRIVATE_KEY: 'V'.repeat(43),
  VAPID_SUBJECT: 'mailto:noreply@example.com',
  TELEGRAM_BOT_TOKEN: '123456:BOT-TOKEN-SECRET-VALUE',
  TELEGRAM_BOT_USERNAME: 'intentra_test_bot',
  TELEGRAM_WEBHOOK_SECRET: 'WEBHOOK-SECRET-VALUE-0123456789',
  SMTP_URL: 'smtp://mailer:SMTP-PASSWORD@mail.example.com:25',
  EMAIL_FROM: 'intentra@example.com',
  EMAIL_UNSUBSCRIBE_SECRET: 'UNSUBSCRIBE-SECRET-VALUE-0123456789abcdef',
};

const TEXT_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.css', '.html', '.json', '.svg', '.md', '.txt'];

const collectTextFiles = async (root: string): Promise<string[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        TEXT_EXTENSIONS.some((extension) => entry.name.endsWith(extension)),
    )
    .map((entry) => join(entry.parentPath, entry.name));
  return Promise.all(files.map((file) => readFile(file, 'utf8')));
};

describe.skipIf(!hasDatabase)('channel security', () => {
  it('redacts the channel secrets and never serves the private half', async () => {
    const logger = createLogger('info');
    const flat = {
      botToken: 'BOT-TOKEN',
      webhookSecret: 'WEBHOOK-SECRET',
      smtpPassword: 'SMTP-PASSWORD',
      vapidPrivateKey: 'VAPID-PRIVATE-KEY',
      unsubscribeSecret: 'UNSUBSCRIBE-SECRET',
    };
    const real = {
      channels: {
        telegram: { botToken: 'BOT-TOKEN', webhookSecret: 'WEBHOOK-SECRET' },
        vapid: { privateKey: 'VAPID-PRIVATE-KEY' },
        email: { smtpUrl: 'smtp://user:password@mail.example.com:25', unsubscribeSecret: 'UNSUBSCRIBE-SECRET' },
      },
    };
    logger.info(flat, 'flat');
    logger.info(real, 'real');
    const records = captureLines.lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      botToken: '[redacted]',
      webhookSecret: '[redacted]',
      smtpPassword: '[redacted]',
      vapidPrivateKey: '[redacted]',
      unsubscribeSecret: '[redacted]',
    });
    expect(records[1]).toMatchObject({
      channels: {
        telegram: { botToken: '[redacted]', webhookSecret: '[redacted]' },
        vapid: { privateKey: '[redacted]' },
        email: { smtpUrl: '[redacted]', unsubscribeSecret: '[redacted]' },
      },
      msg: 'real',
    });
    expect(JSON.stringify(records)).not.toContain('BOT-TOKEN');
    expect(JSON.stringify(records)).not.toContain('WEBHOOK-SECRET');
    expect(JSON.stringify(records)).not.toContain('SMTP-PASSWORD');
    expect(JSON.stringify(records)).not.toContain('VAPID-PRIVATE-KEY');
    expect(JSON.stringify(records)).not.toContain('UNSUBSCRIBE-SECRET');
    expect(JSON.stringify(records).match(/\[redacted\]/g)).toHaveLength(10);

    const harness = await createHarness(SECRETS, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const user = await seedUser(harness.db, { name: 'Ada' });
      const response = await harness.app.inject({
        method: 'GET',
        url: '/api/channels',
        headers: {
          cookie: `${SESSION_COOKIE}=${await seedSession(harness.db, user.id)}`,
          origin: harness.config.publicUrl,
        },
      });
      expect(response.statusCode).toBe(200);
      const settings = response.json<ChannelSettings>();
      expect(settings.push.publicKey).toBe(SECRETS.VAPID_PUBLIC_KEY);
      for (const secret of [
        SECRETS.VAPID_PRIVATE_KEY,
        SECRETS.TELEGRAM_BOT_TOKEN,
        SECRETS.TELEGRAM_WEBHOOK_SECRET,
        SECRETS.SMTP_URL,
        SECRETS.EMAIL_UNSUBSCRIBE_SECRET,
        'SMTP-PASSWORD',
      ]) {
        expect(response.body).not.toContain(secret);
      }
    } finally {
      await harness.close();
    }

    const webSources = await collectTextFiles(join(REPO_ROOT, 'apps/web/src'));
    const publicSources = await collectTextFiles(join(REPO_ROOT, 'apps/web/public'));
    const indexHtml = await readFile(join(REPO_ROOT, 'apps/web/index.html'), 'utf8');
    const scanned = [...webSources, ...publicSources, indexHtml];
    expect(webSources.length).toBeGreaterThan(0);
    for (const literal of ['VAPID_PRIVATE_KEY', 'TELEGRAM_BOT_TOKEN', 'SMTP_URL', 'EMAIL_UNSUBSCRIBE_SECRET']) {
      const hits = scanned.filter((text) => text.includes(literal));
      expect(hits).toHaveLength(0);
    }
  });
});
