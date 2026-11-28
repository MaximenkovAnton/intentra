import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { ConfigError, loadConfig } from '../src/config.js';
import { vapidKeys } from '../src/db/schema.js';
import { createHarness, hasDatabase, resetDatabase, TEST_DATABASE_URL } from './harness.js';

const CLOCK = new Date('2026-11-28T12:00:00.000Z');

const configEnv = {
  DATABASE_URL: TEST_DATABASE_URL ?? 'postgres://intentra:intentra@localhost:55432/intentra_test',
  SESSION_SECRET: 'test-session-secret-0123456789abcdef',
};

const envPair = {
  VAPID_PUBLIC_KEY: 'A'.repeat(87),
  VAPID_PRIVATE_KEY: 'B'.repeat(43),
  VAPID_SUBJECT: 'mailto:noreply@example.com',
};

describe.skipIf(!hasDatabase)('vapid keys', () => {
  it('creates one VAPID pair under concurrency and lets the environment win', async () => {
    const first = await createHarness({}, { now: () => CLOCK });
    const second = await createHarness({}, { now: () => CLOCK });
    try {
      await resetDatabase(first.db);
      const [pair, concurrentPair] = await Promise.all([
        first.channels.ensureVapid(),
        second.channels.ensureVapid(),
      ]);
      expect(pair).toEqual(concurrentPair);
      expect(pair.publicKey).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(pair.privateKey).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(pair.publicKey).toHaveLength(87);
      expect(pair.privateKey).toHaveLength(43);

      const rows = await first.db.select().from(vapidKeys);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.publicKey).toBe(pair.publicKey);
      expect(rows[0]?.privateKey).toBe(pair.privateKey);

      await first.db.execute(sql`truncate table vapid_keys`);
      const fromEnv = await createHarness(envPair, { now: () => CLOCK });
      try {
        const envVapid = await fromEnv.channels.ensureVapid();
        expect(envVapid).toEqual({
          publicKey: envPair.VAPID_PUBLIC_KEY,
          privateKey: envPair.VAPID_PRIVATE_KEY,
          subject: envPair.VAPID_SUBJECT,
        });
        const envRows = await fromEnv.db.select().from(vapidKeys);
        expect(envRows).toHaveLength(0);
      } finally {
        await fromEnv.close();
      }

      expect(() => loadConfig({ ...configEnv, VAPID_PUBLIC_KEY: envPair.VAPID_PUBLIC_KEY })).toThrow(
        ConfigError,
      );
      expect(() => loadConfig({ ...configEnv, VAPID_PUBLIC_KEY: envPair.VAPID_PUBLIC_KEY })).toThrow(
        /VAPID_PUBLIC_KEY/,
      );
      expect(() => loadConfig({ ...configEnv, VAPID_PUBLIC_KEY: envPair.VAPID_PUBLIC_KEY })).toThrow(
        /VAPID_PRIVATE_KEY/,
      );
    } finally {
      await first.close();
      await second.close();
    }
  });
});
