import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { WebSocket } from 'ws';
import type { RunnerDetail } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProjectInWorkspace,
  seedSession,
  seedUser,
  seedWorkspace,
  waitForLockWaiters,
  type Harness,
} from './harness.js';
import { bindRunner } from './release-helpers.js';
import {
  intents,
  jobs,
  projectRunners,
  projects,
  runners,
  workspaceMembers,
  type ProjectRow,
  type RunnerRow,
  type UserRow,
  type WorkspaceRow,
} from '../src/db/schema.js';

type WsMessage = Record<string, unknown>;

interface MockRunner {
  readonly runnerId: string;
  next(timeoutMs?: number): Promise<WsMessage>;
  send(message: WsMessage): void;
  close(): void;
}

const HELLO: WsMessage = {
  type: 'hello',
  protocolVersion: 1,
  runnerVersion: '0.1.0',
  os: 'linux',
  arch: 'x86_64',
  adapters: [{ id: 'dsh', label: 'DSH' }],
};

const text = (message: WsMessage, key: string): string => {
  const value = message[key];
  if (typeof value !== 'string') throw new Error(`message has no string ${key}`);
  return value;
};

describe.skipIf(!hasDatabase)('binding sync', () => {
  let harness: Harness;
  let port = 0;
  const mocks: MockRunner[] = [];
  let owner: UserRow;
  let secondOwner: UserRow;
  let workspace: WorkspaceRow;
  let core: ProjectRow;
  let apiWorkspace: WorkspaceRow;
  let api: ProjectRow;
  let headers: { cookie: string; origin: string };
  let secondHeaders: { cookie: string; origin: string };

  beforeAll(async () => {
    harness = await createHarness();
    await harness.app.listen({ host: '127.0.0.1', port: 0 });
    const address = harness.app.server.address();
    if (typeof address !== 'object' || address === null) throw new Error('app is not listening');
    port = address.port;
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await resetDatabase(harness.db);
    owner = await seedUser(harness.db, { name: 'Runner Owner' });
    secondOwner = await seedUser(harness.db, { name: 'Second Owner' });
    workspace = await seedWorkspace(harness.db, 'core', 'Core');
    core = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'core', 'Core');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, secondOwner.id, 'owner');
    apiWorkspace = await seedWorkspace(harness.db, 'api-ws', 'Api Workspace');
    api = await seedProjectInWorkspace(harness.db, apiWorkspace.id, owner.id, 'api', 'Api');
    await addWorkspaceMember(harness.db, apiWorkspace.id, owner.id, 'viewer');
    headers = authCookie(await seedSession(harness.db, owner.id));
    secondHeaders = authCookie(await seedSession(harness.db, secondOwner.id));
  });

  afterEach(async () => {
    for (const mock of mocks) mock.close();
    for (const mock of mocks) {
      await expect
        .poll(() => harness.app.orchestrator.hub.online(mock.runnerId), { timeout: 3000 })
        .toBe(false);
    }
    mocks.length = 0;
  });

  const runnerRow = async (runnerId: string): Promise<RunnerRow> => {
    const [row] = await harness.db.select().from(runners).where(eq(runners.id, runnerId));
    if (!row) throw new Error(`runner ${runnerId} is missing`);
    return row;
  };

  const memberRow = async (userId: string): Promise<{ role: string }> => {
    const [row] = await harness.db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, userId)),
      );
    if (!row) throw new Error(`workspace member ${userId} is missing`);
    return row;
  };

  const bindingRows = (runnerId: string) =>
    harness.db
      .select({ projectId: projectRunners.projectId, staleAt: projectRunners.staleAt })
      .from(projectRunners)
      .where(eq(projectRunners.runnerId, runnerId));

  const registerRunner = async (): Promise<{ runnerId: string; token: string }> => {
    const tokenResponse = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/core/runners/registration-token',
      headers,
    });
    expect(tokenResponse.statusCode).toBe(201);
    const registrationToken = tokenResponse.json<{ token: string }>().token;
    const registered = await harness.app.inject({
      method: 'POST',
      url: '/api/runners/register',
      payload: {
        registrationToken,
        name: 'dsh-bound',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        capabilities: ['dsh'],
      },
    });
    expect(registered.statusCode).toBe(201);
    return registered.json<{ runnerId: string; token: string }>();
  };

  const connect = async (runnerId: string, token: string): Promise<MockRunner> => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/runners/ws?token=${encodeURIComponent(token)}`);
    const queue: WsMessage[] = [];
    const waiters: { resolve: (message: WsMessage) => void; timer: NodeJS.Timeout }[] = [];
    ws.on('message', (data: { toString(): string }) => {
      const parsed: unknown = JSON.parse(data.toString());
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return;
      const message = parsed as WsMessage;
      const waiter = waiters.shift();
      if (waiter === undefined) {
        queue.push(message);
        return;
      }
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    });
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    const mock: MockRunner = {
      runnerId,
      next: (timeoutMs = 15_000) => {
        const queued = queue.shift();
        if (queued !== undefined) return Promise.resolve(queued);
        return new Promise((resolve, reject) => {
          const waiter = {
            resolve,
            timer: setTimeout(() => {
              const index = waiters.indexOf(waiter);
              if (index !== -1) waiters.splice(index, 1);
              reject(new Error(`timeout waiting for a runner message on ${runnerId}`));
            }, timeoutMs),
          };
          waiters.push(waiter);
        });
      },
      send: (message) => ws.send(JSON.stringify(message)),
      close: () => ws.close(),
    };
    mocks.push(mock);
    return mock;
  };

  const settleHello = async (
    mock: MockRunner,
    workspaces: readonly string[],
    sentinel: number,
  ): Promise<void> => {
    mock.send({ ...HELLO, workspaces: [...workspaces] });
    mock.send({
      type: 'heartbeat',
      activeJobs: 0,
      lastSeenAt: new Date().toISOString(),
      cpuLoadPercent: sentinel,
    });
    await expect.poll(async () => (await runnerRow(mock.runnerId)).cpuLoadPercent).toBe(sentinel);
  };

  const detailOf = async (
    runnerId: string,
    requestHeaders: { cookie: string; origin: string } = headers,
  ): Promise<RunnerDetail> => {
    const response = await harness.app.inject({
      method: 'GET',
      url: `/api/runners/${runnerId}`,
      headers: requestHeaders,
    });
    expect(response.statusCode).toBe(200);
    return response.json<RunnerDetail>();
  };

  const seedQueuedJob = async (title: string): Promise<string> => {
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: core.id,
        workspaceId: workspace.id,
        title,
        statement: title,
        status: 'building',
        createdBy: owner.id,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: null,
        runtime: 'auto',
        status: 'queued',
        payload: {
          kind: 'build',
          prompt: 'binding sync job',
          context: '',
          limits: { timeoutSeconds: 3600 },
          dependsOn: [],
          gateCriteria: [],
        },
        nextAttemptAt: new Date(Date.now() - 1_000),
      })
      .returning();
    if (!job) throw new Error('job insert returned no row');
    return job.id;
  };

  it('binds only the declared keys the runner owner may edit', async () => {
    const registered = await registerRunner();
    expect(await bindingRows(registered.runnerId)).toHaveLength(0);
    const mock = await connect(registered.runnerId, registered.token);
    await settleHello(mock, ['core', 'api', '/home/runner/code'], 11);

    const rows = await bindingRows(registered.runnerId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.projectId).toBe(core.id);
    expect(rows[0]?.staleAt).toBeNull();
    expect(rows.some((row) => row.projectId === api.id)).toBe(false);
    const storedKeys = await harness.db.select({ key: projects.key }).from(projects);
    expect(storedKeys.map((row) => row.key).sort()).toEqual(['api', 'core']);
    expect(storedKeys.some((row) => row.key.includes('/'))).toBe(false);
    expect(JSON.stringify(rows)).not.toContain('/home/runner');

    const detail = await detailOf(registered.runnerId);
    expect(detail.projectKeys).toEqual(['core']);
    expect(detail.staleProjectKeys).toEqual([]);
  });

  it('marks a missing key stale, clears it on return and deletes on lost access', async () => {
    const registered = await registerRunner();
    const mock = await connect(registered.runnerId, registered.token);
    await settleHello(mock, ['core', 'api'], 21);
    expect(await bindingRows(registered.runnerId)).toHaveLength(1);
    const initialDetail = await detailOf(registered.runnerId);
    expect(initialDetail.projectKeys).toEqual(['core']);
    expect(initialDetail.staleProjectKeys).toEqual([]);

    const queuedJobId = await seedQueuedJob('Stale binding job');
    await settleHello(mock, [], 22);
    const staleRows = await bindingRows(registered.runnerId);
    expect(staleRows).toHaveLength(1);
    expect(staleRows[0]?.staleAt).not.toBeNull();
    const staleDetail = await detailOf(registered.runnerId);
    expect(staleDetail.projectKeys).toEqual([]);
    expect(staleDetail.staleProjectKeys).toEqual(['core']);
    await harness.app.orchestrator.dispatch();
    await expect(mock.next(400)).rejects.toThrow(/timeout/);

    await settleHello(mock, ['core'], 23);
    const returnedRows = await bindingRows(registered.runnerId);
    expect(returnedRows).toHaveLength(1);
    expect(returnedRows[0]?.staleAt).toBeNull();
    const returnedDetail = await detailOf(registered.runnerId);
    expect(returnedDetail.projectKeys).toEqual(['core']);
    expect(returnedDetail.staleProjectKeys).toEqual([]);

    const offer = await mock.next();
    expect(text(offer, 'type')).toBe('job.offer');
    expect(text(offer, 'jobId')).toBe(queuedJobId);
    mock.send({ type: 'job.accept', jobId: queuedJobId });
    mock.send({ type: 'job.result', seq: 1, jobId: queuedJobId, status: 'succeeded', result: {} });
    await expect
      .poll(async () => {
        const [row] = await harness.db
          .select({ runnerSeq: jobs.runnerSeq })
          .from(jobs)
          .where(eq(jobs.id, queuedJobId));
        return row?.runnerSeq;
      })
      .toBe(1);

    const demoted = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/core/members/${owner.id}`,
      headers: secondHeaders,
      payload: { role: 'viewer' },
    });
    expect(demoted.statusCode).toBe(200);
    expect(demoted.json<{ role: string }>().role).toBe('viewer');
    expect((await memberRow(owner.id)).role).toBe('viewer');
    expect(await bindingRows(registered.runnerId)).toHaveLength(0);
    const demotedDetail = await detailOf(registered.runnerId);
    expect(demotedDetail.projectKeys).toEqual([]);
    expect(demotedDetail.staleProjectKeys).toEqual([]);

    const promoted = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/core/members/${owner.id}`,
      headers: secondHeaders,
      payload: { role: 'editor' },
    });
    expect(promoted.statusCode).toBe(200);
    await settleHello(mock, ['core'], 24);
    expect(await bindingRows(registered.runnerId)).toHaveLength(1);

    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/core/members/${owner.id}`,
      headers: secondHeaders,
    });
    expect(removed.statusCode).toBe(204);
    expect(await bindingRows(registered.runnerId)).toHaveLength(0);

    await bindRunner(harness.db, core.id, registered.runnerId);
    const secondWorkspaceViewer = await detailOf(registered.runnerId);
    expect(secondWorkspaceViewer.projectKeys).toEqual([]);
    expect(secondWorkspaceViewer.staleProjectKeys).toEqual([]);
  }, 30_000);

  it('a hello in flight cannot recreate a binding a concurrent demotion removed', async () => {
    const registered = await registerRunner();
    const mock = await connect(registered.runnerId, registered.token);
    await settleHello(mock, ['core'], 31);
    expect(await bindingRows(registered.runnerId)).toHaveLength(1);

    const lock = await harness.pool.connect();
    const observer = await harness.pool.connect();
    try {
      await lock.query('begin');
      await lock.query('select 1 from workspaces where id = $1 for update', [workspace.id]);
      mock.send({ ...HELLO, workspaces: ['core'] });
      await waitForLockWaiters(observer, 1);
      const demotion = harness.app.inject({
        method: 'PATCH',
        url: `/api/workspaces/core/members/${owner.id}`,
        headers: secondHeaders,
        payload: { role: 'viewer' },
      });
      await lock.query('rollback');
      const demoted = await demotion;
      expect(demoted.statusCode).toBe(200);
      expect(demoted.json<{ role: string }>().role).toBe('viewer');
    } finally {
      await lock.query('rollback').catch(() => undefined);
      lock.release();
      observer.release();
    }

    expect((await memberRow(owner.id)).role).toBe('viewer');
    expect(await bindingRows(registered.runnerId)).toHaveLength(0);

    await settleHello(mock, ['core'], 32);
    expect((await memberRow(owner.id)).role).toBe('viewer');
    expect(await bindingRows(registered.runnerId)).toHaveLength(0);
  }, 30_000);
});
