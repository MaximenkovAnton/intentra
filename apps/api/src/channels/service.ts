import { sql } from 'drizzle-orm';
import {
  CHANNEL_TICK_MS,
  type ChannelSettings,
  type PushSubscriptionInput,
  type PushSubscriptionView,
  type TelegramLinkCode,
  type TelegramLinkState,
  type UpdateChannelSettingsInput,
} from '@intentra/contracts';
import type { VapidConfig } from '../config.js';
import type { BaseDeps } from '../deps.js';
import { vapidKeys, type NotificationRow } from '../db/schema.js';
import { HttpError } from '../errors.js';
import {
  tickDeliveries,
  enqueueDeliveries,
  NoopEmailTransport,
  NoopPushTransport,
  NoopTelegramTransport,
} from './deliveries.js';
import {
  addPushSubscription,
  deletePushSubscription,
  readChannelSettings,
  writeChannelSettings,
  type SettingsDeps,
} from './preferences.js';
import {
  handleTelegramUpdate,
  issueTelegramLink,
  registerTelegramWebhook,
  unlinkTelegram,
  type TelegramDeps,
  type TelegramUpdate,
} from './telegram.js';
import { unsubscribeAllEmail, verifyUnsubscribeToken as verifyToken } from './unsubscribe.js';
import {
  EmailSender,
  TelegramSender,
  WebPushSender,
  generateVapidKeys,
  type ChannelTransports,
  type ChannelTransportOverrides,
  type EmailTransport,
  type PushTransport,
  type TelegramTransport,
} from './transports.js';
import type { ChannelLogger } from './types.js';

export interface Channels {
  ensureVapid(): Promise<VapidConfig>;
  ensureWebhook(): Promise<void>;
  start(): void;
  stop(): void;
  tick(at?: Date): Promise<void>;
  enqueue(rows: readonly NotificationRow[]): Promise<void>;
  readSettings(userId: string): Promise<ChannelSettings>;
  updateSettings(userId: string, input: UpdateChannelSettingsInput): Promise<ChannelSettings>;
  addSubscription(userId: string, input: PushSubscriptionInput): Promise<PushSubscriptionView>;
  deleteSubscription(userId: string, id: string): Promise<{ removed: boolean }>;
  issueTelegramLink(userId: string): Promise<TelegramLinkCode>;
  unlinkTelegram(userId: string): Promise<TelegramLinkState>;
  handleTelegramUpdate(update: TelegramUpdate): Promise<void>;
  unsubscribeEmail(userId: string): Promise<void>;
  verifyUnsubscribeToken(token: string): string | null;
  sendTransactionalEmail(to: string, subject: string, text: string): Promise<boolean>;
}

export interface ChannelsOptions {
  readonly transports?: ChannelTransportOverrides;
}

export function createChannels(base: BaseDeps, options: ChannelsOptions = {}): Channels {
  const deps: SettingsDeps = { config: base.config, db: base.db, now: base.now };
  const logger: ChannelLogger = base.logger;
  const telegramDeps: TelegramDeps = {
    config: base.config,
    db: base.db,
    now: base.now,
    logger,
  };
  let vapid: VapidConfig | null = base.config.channels.vapid;
  let push: PushTransport | null = options.transports?.push ?? null;
  const telegram: TelegramTransport =
    options.transports?.telegram ??
    (base.config.channels.telegram === null
      ? new NoopTelegramTransport()
      : new TelegramSender(base.config.channels.telegram.botToken));
  const email: EmailTransport =
    options.transports?.email ??
    (base.config.channels.email === null
      ? new NoopEmailTransport()
      : new EmailSender(base.config.channels.email.smtpUrl));
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  const ensureVapid = async (): Promise<VapidConfig> => {
    if (vapid !== null) {
      if (push === null) push = new WebPushSender(vapid);
      return vapid;
    }
    const loaded = await base.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('vapid'))`);
      const [existing] = await tx.select().from(vapidKeys).limit(1);
      if (existing !== undefined) {
        return { publicKey: existing.publicKey, privateKey: existing.privateKey, subject: subjectFor(base) };
      }
      const generated = generateVapidKeys();
      await tx
        .insert(vapidKeys)
        .values({ publicKey: generated.publicKey, privateKey: generated.privateKey })
        .onConflictDoNothing();
      return { ...generated, subject: subjectFor(base) };
    });
    vapid = loaded;
    if (push === null) push = new WebPushSender(vapid);
    return vapid;
  };

  const transports = (): ChannelTransports => ({
    push: push ?? new NoopPushTransport(),
    telegram,
    email,
  });

  const tick = async (at: Date = base.now()): Promise<void> => {
    if (running) return;
    running = true;
    try {
      await ensureVapid();
      await tickDeliveries({ ...deps, logger, transports: transports() }, at);
    } catch (error: unknown) {
      logger.error({ outcome: 'tick_failed', message: error instanceof Error ? error.message : 'unknown' }, 'channel tick failed');
    } finally {
      running = false;
    }
  };

  const ensureWebhook = async (): Promise<void> => {
    await registerTelegramWebhook({ ...telegramDeps, logger });
  };

  const service: Channels = {
    ensureVapid,
    ensureWebhook,
    tick,
    enqueue: (rows) => enqueueDeliveries(deps, rows),
    start() {
      if (timer !== null) return;
      void tick().catch(() => undefined);
      timer = setInterval(() => {
        void tick().catch(() => undefined);
      }, CHANNEL_TICK_MS);
      timer.unref();
      void ensureWebhook().catch((error: unknown) => {
        logger.warn({ message: error instanceof Error ? error.message : 'unknown' }, 'telegram webhook registration failed');
      });
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
    async readSettings(userId) {
      const keys = await ensureVapid();
      return readChannelSettings(deps, userId, keys.publicKey);
    },
    async updateSettings(userId, input) {
      await ensureVapid();
      await writeChannelSettings(deps, userId, input);
      const keys = await ensureVapid();
      return readChannelSettings(deps, userId, keys.publicKey);
    },
    addSubscription: (userId, input) => addPushSubscription(base.db, userId, input, base.now()),
    async deleteSubscription(userId, id) {
      const removed = await deletePushSubscription(base.db, userId, id);
      if (!removed) throw new HttpError('NOT_FOUND', 'Push subscription not found');
      return { removed: true };
    },
    async issueTelegramLink(userId) {
      return issueTelegramLink({ ...telegramDeps, logger }, userId);
    },
    async unlinkTelegram(userId) {
      return unlinkTelegram(base.db, userId);
    },
    async handleTelegramUpdate(update) {
      await handleTelegramUpdate({ ...telegramDeps, logger }, update);
    },
    async unsubscribeEmail(userId) {
      await unsubscribeAllEmail(base.db, userId);
    },
    verifyUnsubscribeToken(token) {
      const secret = base.config.channels.email?.unsubscribeSecret;
      return secret === undefined ? null : verifyToken(secret, token);
    },
    async sendTransactionalEmail(to, subject, text) {
      const config = base.config.channels.email;
      if (config === null) return false;
      try {
        const result = await email.send({ from: config.from, to, subject, text, headers: {} });
        return result.status >= 200 && result.status < 300;
      } catch {
        return false;
      }
    },
  };
  return service;
}

function subjectFor(base: BaseDeps): string {
  if (base.config.channels.vapid !== null) return base.config.channels.vapid.subject;
  try {
    return `mailto:noreply@${new URL(base.config.publicUrl).hostname}`;
  } catch {
    return 'mailto:noreply@localhost';
  }
}
