import { z } from 'zod';
import type { VapidConfig } from '@intentra/contracts';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(8080),
  PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  INTERNAL_API_URL: z.string().url().optional(),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32).optional(),
  AUTH_MODE: z.enum(['oidc', 'dev']).optional(),
  OIDC_ISSUER: z.string().url().optional(),
  OIDC_CLIENT_ID: z.string().min(1).optional(),
  OIDC_CLIENT_SECRET: z.string().min(1).optional(),
  OIDC_REDIRECT_URI: z.string().url().optional(),
  OIDC_ADMIN_GROUP: z.string().min(1).default('intentra-admins'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  FALKORDB_URL: z.string().min(1).default('redis://localhost:6379'),
  QDRANT_URL: z.string().url().default('http://localhost:6333'),
  QDRANT_API_KEY: z.string().min(1).optional(),
  OLLAMA_URL: z.string().url().default('http://localhost:11434'),
  MEMORY_EMBEDDING_MODEL: z.string().min(1).default('bge-m3'),
  MEMORY_INTERNAL_TOKEN: z.string().min(16).optional(),
  MEMORY_OUTBOX_INTERVAL_MS: z.coerce.number().int().min(1_000).default(5_000),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_UNSUBSCRIBE_SECRET: z.string().optional(),
  RELEASE_PUBLISH_TOKEN: z.string().min(16).optional(),
  RELEASE_CACHE_DIR: z.string().min(1).default('/data/releases'),
  RELEASE_MAX_ARTIFACT_BYTES: z.coerce.number().int().min(1).default(268_435_456),
  GITHUB_RELEASE_TOKEN: z.string().min(1).optional(),
});

export type { VapidConfig };

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

export interface OidcConfig {
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly adminGroup: string;
}

export interface MemoryConfig {
  readonly falkordbUrl: string;
  readonly graphName: string;
  readonly qdrantUrl: string;
  readonly qdrantApiKey: string | null;
  readonly ollamaUrl: string;
  readonly embeddingModel: string;
  readonly embeddingDimension: number;
  readonly timeoutMs: number;
  readonly internalToken: string | null;
  readonly outboxIntervalMs: number;
}

export interface TelegramConfig {
  readonly botToken: string;
  readonly botUsername: string;
  readonly webhookSecret: string;
}

export interface EmailChannelConfig {
  readonly smtpUrl: string;
  readonly from: string;
  readonly unsubscribeSecret: string;
}

export interface ChannelsConfig {
  readonly vapid: VapidConfig | null;
  readonly telegram: TelegramConfig | null;
  readonly email: EmailChannelConfig | null;
}

export interface ReleaseConfig {
  readonly publishToken: string | null;
  readonly cacheDir: string;
  readonly maxArtifactBytes: number;
  readonly githubToken: string | null;
}

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly host: string;
  readonly port: number;
  readonly publicUrl: string;
  readonly internalApiUrl: string;
  readonly databaseUrl: string;
  readonly sessionSecret: string;
  readonly authMode: 'oidc' | 'dev';
  readonly oidc: OidcConfig | null;
  readonly logLevel: string;
  readonly cookieSecure: boolean;
  readonly memory: MemoryConfig;
  readonly channels: ChannelsConfig;
  readonly release: ReleaseConfig;
}

const GRAPH_NAME = 'intentra';
const EMBEDDING_DIMENSION = 1024;
const MEMORY_TIMEOUT_MS = 10_000;

const memoryConfig = (value: z.infer<typeof EnvSchema>): MemoryConfig => ({
  falkordbUrl: value.FALKORDB_URL,
  graphName: GRAPH_NAME,
  qdrantUrl: value.QDRANT_URL,
  qdrantApiKey: value.QDRANT_API_KEY ?? null,
  ollamaUrl: value.OLLAMA_URL,
  embeddingModel: value.MEMORY_EMBEDDING_MODEL,
  embeddingDimension: EMBEDDING_DIMENSION,
  timeoutMs: MEMORY_TIMEOUT_MS,
  internalToken: value.MEMORY_INTERNAL_TOKEN ?? null,
  outboxIntervalMs: value.MEMORY_OUTBOX_INTERVAL_MS,
});

const releaseConfig = (value: z.infer<typeof EnvSchema>): ReleaseConfig => ({
  publishToken: value.RELEASE_PUBLISH_TOKEN ?? null,
  cacheDir: value.RELEASE_CACHE_DIR,
  maxArtifactBytes: value.RELEASE_MAX_ARTIFACT_BYTES,
  githubToken: value.GITHUB_RELEASE_TOKEN ?? null,
});

const DEV_SESSION_SECRET = 'intentra-development-session-secret-000000';
const DEFAULT_OIDC_REDIRECT = (publicUrl: string) => `${publicUrl.replace(/\/$/, '')}/api/auth/callback`;

const BASE64URL_PUBLIC = /^[A-Za-z0-9_-]{87}$/;
const BASE64URL_PRIVATE = /^[A-Za-z0-9_-]{43}$/;
const TELEGRAM_USERNAME = /^[A-Za-z0-9_]{5,32}$/;
const TELEGRAM_SECRET = /^[A-Za-z0-9_-]{16,256}$/;
const EMAIL_ADDRESS = /^[^@\s]+@[^@\s]+$/;
const missingNames = (names: readonly (readonly [string, string | undefined])[]): string[] =>
  names.filter(([, value]) => value === undefined).map(([name]) => name);

const defaultVapidSubject = (publicUrl: string): string => {
  try {
    return `mailto:noreply@${new URL(publicUrl).hostname}`;
  } catch {
    return 'mailto:noreply@localhost';
  }
};

const channelsConfig = (value: z.infer<typeof EnvSchema>): ChannelsConfig => {
  if ((value.VAPID_PUBLIC_KEY === undefined) !== (value.VAPID_PRIVATE_KEY === undefined)) {
    throw new ConfigError('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set together');
  }
  let vapid: VapidConfig | null = null;
  if (value.VAPID_PUBLIC_KEY !== undefined && value.VAPID_PRIVATE_KEY !== undefined) {
    if (!BASE64URL_PUBLIC.test(value.VAPID_PUBLIC_KEY)) {
      throw new ConfigError('VAPID_PUBLIC_KEY must be an 87-character base64url string');
    }
    if (!BASE64URL_PRIVATE.test(value.VAPID_PRIVATE_KEY)) {
      throw new ConfigError('VAPID_PRIVATE_KEY must be a 43-character base64url string');
    }
    const subject = value.VAPID_SUBJECT ?? defaultVapidSubject(value.PUBLIC_URL);
    if (!/^(https:|mailto:)/.test(subject)) {
      throw new ConfigError('VAPID_SUBJECT must be an https: or mailto: URL');
    }
    vapid = { publicKey: value.VAPID_PUBLIC_KEY, privateKey: value.VAPID_PRIVATE_KEY, subject };
  }

  const telegramNames = [
    ['TELEGRAM_BOT_TOKEN', value.TELEGRAM_BOT_TOKEN],
    ['TELEGRAM_BOT_USERNAME', value.TELEGRAM_BOT_USERNAME],
    ['TELEGRAM_WEBHOOK_SECRET', value.TELEGRAM_WEBHOOK_SECRET],
  ] as const;
  const telegramMissing = missingNames(telegramNames);
  if (telegramMissing.length > 0 && telegramMissing.length < telegramNames.length) {
    throw new ConfigError(`Telegram configuration requires ${telegramMissing.join(', ')}`);
  }
  let telegram: TelegramConfig | null = null;
  if (telegramMissing.length === 0) {
    const botToken = value.TELEGRAM_BOT_TOKEN;
    const botUsername = value.TELEGRAM_BOT_USERNAME;
    const webhookSecret = value.TELEGRAM_WEBHOOK_SECRET;
    if (botToken === undefined || botUsername === undefined || webhookSecret === undefined) {
      throw new ConfigError('Telegram configuration is incomplete');
    }
    if (!TELEGRAM_USERNAME.test(botUsername)) {
      throw new ConfigError('TELEGRAM_BOT_USERNAME must be 5-32 characters of A-Z, a-z, 0-9 and _');
    }
    if (!TELEGRAM_SECRET.test(webhookSecret)) {
      throw new ConfigError('TELEGRAM_WEBHOOK_SECRET must be 16-256 characters of A-Z, a-z, 0-9, _ and -');
    }
    telegram = { botToken, botUsername, webhookSecret };
  }

  const emailNames = [
    ['SMTP_URL', value.SMTP_URL],
    ['EMAIL_FROM', value.EMAIL_FROM],
    ['EMAIL_UNSUBSCRIBE_SECRET', value.EMAIL_UNSUBSCRIBE_SECRET],
  ] as const;
  const emailMissing = missingNames(emailNames);
  if (emailMissing.length > 0 && emailMissing.length < emailNames.length) {
    throw new ConfigError(`Email configuration requires ${emailMissing.join(', ')}`);
  }
  let email: EmailChannelConfig | null = null;
  if (emailMissing.length === 0) {
    const smtpUrl = value.SMTP_URL;
    const from = value.EMAIL_FROM;
    const unsubscribeSecret = value.EMAIL_UNSUBSCRIBE_SECRET;
    if (smtpUrl === undefined || from === undefined || unsubscribeSecret === undefined) {
      throw new ConfigError('Email configuration is incomplete');
    }
    let protocol: string;
    try {
      protocol = new URL(smtpUrl).protocol;
    } catch {
      throw new ConfigError('SMTP_URL must be a valid smtp: or smtps: URL');
    }
    if (protocol !== 'smtp:' && protocol !== 'smtps:') {
      throw new ConfigError('SMTP_URL must be a valid smtp: or smtps: URL');
    }
    if (!EMAIL_ADDRESS.test(from)) throw new ConfigError('EMAIL_FROM must be an email address');
    if (unsubscribeSecret.length < 32) {
      throw new ConfigError('EMAIL_UNSUBSCRIBE_SECRET must be at least 32 characters');
    }
    email = { smtpUrl, from, unsubscribeSecret };
  }

  return { vapid, telegram, email };
};

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const definedEnv = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ''),
  );
  const parsed = EnvSchema.safeParse(definedEnv);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new ConfigError(`invalid environment: ${details}`);
  }
  const value = parsed.data;
  const isProduction = value.NODE_ENV === 'production';
  const authMode = value.AUTH_MODE ?? (isProduction || value.OIDC_ISSUER ? 'oidc' : 'dev');

  if (isProduction && authMode === 'dev') {
    throw new ConfigError('AUTH_MODE=dev is not allowed in production');
  }
  if (isProduction && !value.SESSION_SECRET) {
    throw new ConfigError('SESSION_SECRET is required in production');
  }
  if (isProduction && value.OIDC_ISSUER !== undefined && !value.OIDC_ISSUER.startsWith('https:')) {
    throw new ConfigError('OIDC_ISSUER must use https in production');
  }

  const channels = channelsConfig(value);

  if (authMode === 'dev') {
    return {
      nodeEnv: value.NODE_ENV,
      host: value.HOST,
      port: value.PORT,
      publicUrl: value.PUBLIC_URL,
      internalApiUrl: value.INTERNAL_API_URL ?? `http://127.0.0.1:${value.PORT}`,
      databaseUrl: value.DATABASE_URL,
      sessionSecret: value.SESSION_SECRET ?? DEV_SESSION_SECRET,
      authMode,
      oidc: null,
      logLevel: value.LOG_LEVEL,
      cookieSecure: isProduction,
      memory: memoryConfig(value),
      channels,
      release: releaseConfig(value),
    };
  }

  if (!value.OIDC_ISSUER || !value.OIDC_CLIENT_ID || !value.OIDC_CLIENT_SECRET || !value.SESSION_SECRET) {
    const missing = [
      !value.OIDC_ISSUER ? 'OIDC_ISSUER' : null,
      !value.OIDC_CLIENT_ID ? 'OIDC_CLIENT_ID' : null,
      !value.OIDC_CLIENT_SECRET ? 'OIDC_CLIENT_SECRET' : null,
      !value.SESSION_SECRET ? 'SESSION_SECRET' : null,
    ].filter((name): name is string => name !== null);
    throw new ConfigError(`OIDC mode requires ${missing.join(', ')}`);
  }

  return {
    nodeEnv: value.NODE_ENV,
    host: value.HOST,
    port: value.PORT,
    publicUrl: value.PUBLIC_URL,
    internalApiUrl: value.INTERNAL_API_URL ?? `http://127.0.0.1:${value.PORT}`,
    databaseUrl: value.DATABASE_URL,
    sessionSecret: value.SESSION_SECRET,
    authMode,
    oidc: {
      issuer: value.OIDC_ISSUER,
      clientId: value.OIDC_CLIENT_ID,
      clientSecret: value.OIDC_CLIENT_SECRET,
      redirectUri: value.OIDC_REDIRECT_URI ?? DEFAULT_OIDC_REDIRECT(value.PUBLIC_URL),
      adminGroup: value.OIDC_ADMIN_GROUP,
    },
    logLevel: value.LOG_LEVEL,
    cookieSecure: isProduction,
    memory: memoryConfig(value),
    channels,
    release: releaseConfig(value),
  };
}
