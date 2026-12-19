import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Logger } from 'pino';
import type { Pool, PoolClient } from 'pg';
import { WebSocket } from 'ws';
import { loadConfig, type AppConfig } from '../src/config.js';
import { createDatabase, type Database } from '../src/db/client.js';
import { buildApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';
import { EventBus } from '../src/events/bus.js';
import { createMemory, type MemoryApi } from '../src/memory/index.js';
import { createChannels, type Channels } from '../src/channels/service.js';
import type { ChannelTransportOverrides } from '../src/channels/transports.js';
import { createOidcService, type OidcService } from '../src/auth/oidc.js';
import { createSession, SESSION_COOKIE } from '../src/auth/session.js';
import { provisionUser } from '../src/auth/provisioning.js';
import { createSkillSourceFetcher, type SkillSourceFetcher } from '../src/agents/skill-source.js';
import type { ProjectRole } from '@intentra/contracts';
import {
  projects,
  runners,
  users,
  workspaceMembers,
  workspaces,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import { createReleaseService } from '../src/services/releases.js';
import {
  createReleaseArtifacts,
  type ArtifactSource,
  type ReleaseArtifacts,
} from '../src/services/release-artifacts.js';
import { FakeArtifactSource, TEST_PUBLIC_KEY } from './release-helpers.js';
import { HttpStudyClaimsClient, type StudyClaimsClient } from '../src/study/claims-client.js';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const hasDatabase = TEST_DATABASE_URL !== undefined && TEST_DATABASE_URL.length > 0;

const SESSION_SECRET = 'test-session-secret-0123456789abcdef';

export function baseEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL ?? 'postgres://intentra:intentra@localhost:55432/intentra_test',
    SESSION_SECRET,
    PUBLIC_URL: 'http://localhost:5173',
    AUTH_MODE: 'dev',
    LOG_LEVEL: 'silent',
    ...overrides,
  };
}

export interface Harness {
  readonly app: FastifyInstance;
  readonly channels: Channels;
  readonly db: Database;
  readonly pool: Pool;
  readonly config: AppConfig;
  readonly oidc: OidcService | null;
  readonly events: EventBus;
  readonly memory: MemoryApi;
  readonly now: () => Date;
  readonly releases: ReturnType<typeof createReleaseService>;
  readonly releaseArtifacts: ReleaseArtifacts;
  readonly releaseCacheDir: string;
  readonly studyClaims: StudyClaimsClient;
  close(): Promise<void>;
}

export interface HarnessOptions {
  readonly memory?: MemoryApi;
  readonly now?: () => Date;
  readonly sseHeartbeatMs?: number;
  readonly channels?: ChannelTransportOverrides;
  readonly releasePublicKey?: string;
  readonly releaseArtifactSource?: ArtifactSource;
  readonly releaseCacheDir?: string;
  readonly releaseFetchTimeoutMs?: number;
  readonly queryLog?: (query: string) => void;
  readonly studyClaims?: (
    db: Database,
    memory: MemoryApi,
    now: () => Date,
  ) => StudyClaimsClient;
  readonly logger?: Logger;
  readonly skillSource?: SkillSourceFetcher;
}

export async function createHarness(
  overrides: Record<string, string> = {},
  options: HarnessOptions = {},
): Promise<Harness> {
  const config = loadConfig(baseEnv(overrides));
  const { db, pool } = createDatabase(config.databaseUrl);
  const queryLog = options.queryLog;
  if (queryLog !== undefined) {
    const session = db._.session as unknown as { logger: { logQuery: (query: string) => void } };
    session.logger = { logQuery: (query) => queryLog(query) };
  }
  const oidc = config.oidc ? await createOidcService(config.oidc, config.publicUrl) : null;
  const events = new EventBus();
  const now = options.now ?? ((): Date => new Date());
  const owned = options.memory === undefined ? createMemory({ config, db, logger: createLogger('silent'), now }) : null;
  let memory: MemoryApi;
  if (options.memory !== undefined) memory = options.memory;
  else if (owned !== null) memory = owned;
  else throw new Error('memory services are required');
  const releaseCacheDir = options.releaseCacheDir ?? (await mkdtemp(join(tmpdir(), 'intentra-releases-')));
  const releases = createReleaseService({
    db,
    now,
    publicKeyBase64: options.releasePublicKey ?? TEST_PUBLIC_KEY,
    maxArtifactBytes: config.release.maxArtifactBytes,
  });
  const releaseArtifacts = createReleaseArtifacts({
    cacheDir: releaseCacheDir,
    maxBytes: config.release.maxArtifactBytes,
    timeoutMs: options.releaseFetchTimeoutMs ?? 30_000,
    source: options.releaseArtifactSource ?? new FakeArtifactSource(),
  });
  const studyClaims =
    options.studyClaims === undefined
      ? new HttpStudyClaimsClient({
          baseUrl: config.internalApiUrl,
          token: config.memory.internalToken,
        })
      : options.studyClaims(db, memory, now);
  const base = {
    config,
    db,
    pool,
    logger: options.logger ?? createLogger('silent'),
    oidc,
    events,
    memory,
    releases,
    releaseArtifacts,
    skillSource: options.skillSource ?? createSkillSourceFetcher(),
    now,
    studyClaims,
    sseHeartbeatMs: options.sseHeartbeatMs,
  };
  const channels = createChannels(base, { transports: options.channels });
  const app = await buildApp({ ...base, channels });
  return {
    app,
    channels,
    db,
    pool,
    config,
    oidc,
    events,
    memory,
    now,
    releases,
    releaseArtifacts,
    releaseCacheDir,
    studyClaims,
    async close() {
      await app.close();
      if (owned !== null) await owned.stop();
      await pool.end();
      if (options.releaseCacheDir === undefined) await rm(releaseCacheDir, { recursive: true, force: true });
    },
  };
}

const RESET_ATTEMPTS = 6;

// A background flow, for example a notification delivery, can still run when the next test
// truncates the tables. Postgres then reports a deadlock, a lock timeout or a statement timeout.
// Retry the reset: the previous test already finished, and failing the next one hides the real
// result.
const transientReset = (error: unknown): boolean => {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current !== null && typeof current === 'object'; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (code === '40P01' || code === '55P03' || code === '57014') return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
};

export async function resetDatabase(db: Database): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await db.transaction(async (tx) => {
        // A lock wait past two seconds means a background transaction still holds a table; give
        // up on this attempt instead of spending the whole statement timeout on it.
        await tx.execute(sql`set local lock_timeout = '2s'`);
        await tx.execute(
          sql`DO $$ DECLARE r record; BEGIN FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP EXECUTE 'TRUNCATE TABLE ' || quote_ident(r.tablename) || ' RESTART IDENTITY CASCADE'; END LOOP; END $$;`,
        );
      });
      return;
    } catch (error) {
      if (attempt >= RESET_ATTEMPTS || !transientReset(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
}

export async function waitForLockWaiters(client: PoolClient, expected: number): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const result = await client.query<{ count: string }>(
      "select count(*)::text as count from pg_stat_activity where wait_event_type = 'Lock' and (query ilike '%for update%' or query ilike '%for share%')",
    );
    if (Number(result.rows[0]?.count) >= expected) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`expected ${expected} backend(s) to block on a row lock`);
}

export async function seedUser(
  db: Database,
  overrides: Partial<Pick<UserRow, 'email' | 'name' | 'isAdmin' | 'locale' | 'density'>> = {},
): Promise<UserRow> {
  const suffix = Math.random().toString(36).slice(2, 10);
  const [row] = await db
    .insert(users)
    .values({
      idpSubject: `subject-${suffix}`,
      email: overrides.email ?? `user-${suffix}@example.com`,
      name: overrides.name ?? 'Test User',
      avatarUrl: null,
      groups: [],
      locale: overrides.locale ?? 'ru',
      density: overrides.density ?? 'comfortable',
      isAdmin: overrides.isAdmin ?? false,
      status: 'active',
    })
    .returning();
  if (!row) throw new Error('seedUser: insert returned no row');
  return row;
}

export async function seedSession(db: Database, userId: string): Promise<string> {
  const session = await createSession(db, {
    userId,
    authMethod: 'dev',
    ip: null,
    userAgent: 'vitest',
    now: new Date(),
  });
  return session.token;
}

export type WorkspaceRow = typeof workspaces.$inferSelect;
export type WorkspaceMemberRow = typeof workspaceMembers.$inferSelect;

export async function seedWorkspace(
  db: Database,
  key = 'default',
  name = 'Пространство',
): Promise<WorkspaceRow> {
  const [workspace] = await db.insert(workspaces).values({ key, name }).returning();
  if (!workspace) throw new Error('seedWorkspace: insert returned no row');
  return workspace;
}

export async function addWorkspaceMember(
  db: Database,
  workspaceId: string,
  userId: string,
  role: ProjectRole = 'owner',
  direct = false,
): Promise<WorkspaceMemberRow> {
  const [member] = await db
    .insert(workspaceMembers)
    .values({ workspaceId, userId, role, direct })
    .returning();
  if (!member) throw new Error('addWorkspaceMember: insert returned no row');
  return member;
}

export async function seedProjectInWorkspace(
  db: Database,
  workspaceId: string,
  createdBy: string,
  key = 'intentra',
  name = 'Intentra',
): Promise<ProjectRow> {
  const [project] = await db
    .insert(projects)
    .values({
      key,
      name,
      description: null,
      repoUrl: null,
      defaultBranch: 'main',
      createdBy,
      workspaceId,
    })
    .returning();
  if (!project) throw new Error('seedProjectInWorkspace: insert returned no row');
  return project;
}

export async function seedProject(
  db: Database,
  ownerId: string,
  key = 'intentra',
): Promise<ProjectRow> {
  const workspace = await seedWorkspace(db, key, 'Intentra');
  const project = await seedProjectInWorkspace(db, workspace.id, ownerId, key);
  await addWorkspaceMember(db, workspace.id, ownerId, 'owner');
  return project;
}

export const authCookie = (token: string): { cookie: string; origin: string } => ({
  cookie: `${SESSION_COOKIE}=${token}`,
  origin: 'http://localhost:5173',
});

export const sha256 = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');

export async function provisionTestUser(
  db: Database,
  identity: {
    subject: string;
    email: string;
    name: string;
    groups: string[];
    emailVerified?: boolean;
  },
  adminGroup = 'intentra-admins',
): Promise<UserRow> {
  return provisionUser(db, { emailVerified: true, avatarUrl: null, ...identity }, adminGroup);
}

export type WsMessage = Record<string, unknown>;

const isWsMessage = (value: unknown): value is WsMessage =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export interface MockRunner {
  readonly runnerId: string;
  readonly ws: WebSocket;
  next(timeoutMs?: number): Promise<WsMessage>;
  send(message: WsMessage): void;
  close(): void;
}

export const RUNNER_HELLO: WsMessage = {
  type: 'hello',
  protocolVersion: 1,
  runnerVersion: '0.1.0',
  os: 'linux',
  arch: 'x86_64',
  adapters: [{ id: 'dsh', label: 'DSH' }],
  workspaces: ['acme'],
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function createMockRunner(
  port: number,
  runnerId: string,
  token: string,
  describe?: () => Promise<string>,
): Promise<MockRunner> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/runners/ws?token=${encodeURIComponent(token)}`);
  const queue: WsMessage[] = [];
  const waiters: { resolve: (message: WsMessage) => void; timer: NodeJS.Timeout }[] = [];
  ws.on('message', (data: { toString(): string }) => {
    const parsed: unknown = JSON.parse(data.toString());
    if (!isWsMessage(parsed)) return;
    const waiter = waiters.shift();
    if (waiter === undefined) {
      queue.push(parsed);
      return;
    }
    clearTimeout(waiter.timer);
    waiter.resolve(parsed);
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  return {
    runnerId,
    ws,
    next: (timeoutMs = 15_000) => {
      const queued = queue.shift();
      if (queued !== undefined) return Promise.resolve(queued);
      const callSite = new Error('next() call site').stack ?? '';
      return new Promise((resolve, reject) => {
        const waiter = {
          resolve,
          timer: setTimeout(() => {
            const index = waiters.indexOf(waiter);
            if (index !== -1) waiters.splice(index, 1);
            void (async () => {
              let state = 'runner state unavailable';
              try {
                state = describe === undefined ? state : await describe();
              } catch {
                // The snapshot is a diagnostic; the timeout is the failure.
              }
              reject(new Error(`timeout waiting for a runner message (${state})\n${callSite}`));
            })();
          }, timeoutMs),
        };
        waiters.push(waiter);
      });
    },
    send: (message) => ws.send(JSON.stringify(message)),
    close: () => ws.close(),
  };
}

export async function registerRunner(
  app: FastifyInstance,
  cookie: Record<string, string>,
  name = 'dsh-laptop',
  projectKey = 'acme',
): Promise<{ runnerId: string; token: string }> {
  const tokenResponse = await app.inject({
    method: 'POST',
    url: `/api/projects/${projectKey}/runners/registration-token`,
    headers: cookie,
  });
  if (tokenResponse.statusCode !== 201) {
    throw new Error(
      `runner registration token failed with ${String(tokenResponse.statusCode)}: ${tokenResponse.body}`,
    );
  }
  const registrationToken = tokenResponse.json<{ token: string }>().token;
  const registered = await app.inject({
    method: 'POST',
    url: '/api/runners/register',
    payload: {
      registrationToken,
      name,
      os: 'linux',
      arch: 'x86_64',
      version: '0.1.0',
      capabilities: ['dsh'],
    },
  });
  if (registered.statusCode !== 201) {
    throw new Error(`runner registration failed with ${String(registered.statusCode)}: ${registered.body}`);
  }
  return registered.json<{ runnerId: string; token: string }>();
}

export async function connectRunner(
  app: FastifyInstance,
  db: Database,
  port: number,
  cookie: Record<string, string>,
  name?: string,
  hello: WsMessage = RUNNER_HELLO,
): Promise<MockRunner> {
  const runner = await registerRunner(app, cookie, name);
  const mock = await createMockRunner(port, runner.runnerId, runner.token);
  mock.send(hello);
  const onlineDeadline = Date.now() + 5_000;
  for (;;) {
    const [row] = await db.select().from(runners).where(eq(runners.id, runner.runnerId));
    if (row?.status === 'online') break;
    if (Date.now() > onlineDeadline) throw new Error(`runner ${runner.runnerId} did not come online`);
    await sleep(20);
  }
  mock.send({
    type: 'heartbeat',
    activeJobs: 0,
    lastSeenAt: new Date().toISOString(),
    cpuLoadPercent: 1,
  });
  const heartbeatDeadline = Date.now() + 5_000;
  for (;;) {
    const [row] = await db
      .select({ cpuLoadPercent: runners.cpuLoadPercent })
      .from(runners)
      .where(eq(runners.id, runner.runnerId));
    if (row?.cpuLoadPercent === 1) break;
    if (Date.now() > heartbeatDeadline) {
      throw new Error(`runner ${runner.runnerId} did not store the heartbeat`);
    }
    await sleep(20);
  }
  return mock;
}
