import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { WebSocket } from 'ws';
import { JobPayloadSchema, type QueueView, type SseEvent } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  createMockRunner,
  hasDatabase,
  registerRunner,
  resetDatabase,
  seedProjectInWorkspace,
  seedSession,
  seedUser,
  seedWorkspace,
  type Harness,
  type MockRunner,
  type WsMessage,
} from './harness.js';
import {
  intents,
  projectRunners,
  type IntentRow,
  type ProjectRow,
  type UserRow,
  type WorkspaceRow,
} from '../src/db/schema.js';
import { insertJob } from '../src/orchestrator/jobs.js';

const hello = (workspaces: readonly string[], maxConcurrentJobs?: number): WsMessage => ({
  type: 'hello',
  protocolVersion: 1,
  runnerVersion: '0.1.0',
  os: 'linux',
  arch: 'x86_64',
  adapters: [{ id: 'dsh', label: 'DSH' }],
  workspaces,
  ...(maxConcurrentJobs === undefined ? {} : { parallelJobs: true, maxConcurrentJobs }),
});

const nextOffer = async (mock: MockRunner): Promise<string> => {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('timeout waiting for a job offer');
    const message = await mock.next(remaining);
    if (message.type === 'job.offer') {
      return typeof message.jobId === 'string' ? message.jobId : '';
    }
  }
};

const expectNoOffer = async (mock: MockRunner): Promise<void> => {
  const deadline = Date.now() + 400;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    try {
      const message = await mock.next(remaining);
      if (message.type === 'job.offer') throw new Error('received an unexpected job offer');
    } catch (error: unknown) {
      if (error instanceof Error && /timeout/.test(error.message)) return;
      throw error;
    }
  }
};

interface Setup {
  readonly owner: UserRow;
  readonly workspace: WorkspaceRow;
  readonly projects: readonly ProjectRow[];
  readonly headers: { cookie: string; origin: string };
}

describe.skipIf(!hasDatabase)('queue lane and batch pause', () => {
  let harness: Harness;
  let port = 0;
  let clock = new Date(Date.UTC(2026, 0, 2));
  const mocks: MockRunner[] = [];

  beforeAll(async () => {
    harness = await createHarness(undefined, { now: () => clock });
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
    clock = new Date(Date.UTC(2026, 0, 2));
  });
  afterEach(async () => {
    for (const mock of mocks) {
      if (mock.ws.readyState === WebSocket.OPEN) mock.close();
    }
    for (const mock of mocks) {
      await expect
        .poll(() => harness.app.orchestrator.hub.online(mock.runnerId), { timeout: 3_000 })
        .toBe(false);
    }
    mocks.length = 0;
  });

  const createSetup = async (projectKeys: readonly string[]): Promise<Setup> => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const workspace = await seedWorkspace(harness.db, 'acme', 'Acme');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    const projects: ProjectRow[] = [];
    for (const key of projectKeys) {
      projects.push(await seedProjectInWorkspace(harness.db, workspace.id, owner.id, key, key));
    }
    const headers = authCookie(await seedSession(harness.db, owner.id));
    return { owner, workspace, projects, headers };
  };

  const startRunner = async (
    setup: Setup,
    name: string,
    keys: readonly string[],
    maxConcurrentJobs?: number,
  ): Promise<MockRunner> => {
    const registrationKey = setup.projects.find((project) => project.key === keys[0])?.key ?? 'acme';
    const runner = await registerRunner(harness.app, setup.headers, name, registrationKey);
    const mock = await createMockRunner(port, runner.runnerId, runner.token);
    mocks.push(mock);
    mock.send(hello(keys, maxConcurrentJobs));
    await expect
      .poll(
        async () => {
          const rows = await harness.db
            .select({ projectId: projectRunners.projectId })
            .from(projectRunners)
            .where(
              and(eq(projectRunners.runnerId, runner.runnerId), isNull(projectRunners.staleAt)),
            );
          return rows.length;
        },
        { timeout: 5_000 },
      )
      .toBe(keys.length);
    mock.send({ type: 'heartbeat', activeJobs: 0, lastSeenAt: clock.toISOString(), cpuLoadPercent: 1 });
    return mock;
  };

  const seedIntent = async (
    setup: Setup,
    project: ProjectRow,
    title = 'Queue intent',
    priority: 'low' | 'normal' | 'high' | 'urgent' = 'normal',
  ): Promise<IntentRow> => {
    const [row] = await harness.db
      .insert(intents)
      .values({
        workspaceId: setup.workspace.id,
        projectId: project.id,
        title,
        statement: `${title} statement`,
        status: 'building',
        priority,
        createdBy: setup.owner.id,
      })
      .returning();
    if (!row) throw new Error('intent insert returned no row');
    return row;
  };

  const seedJob = (intent: IntentRow, project: ProjectRow, kind = 'build') =>
    insertJob(
      harness.db,
      intent,
      null,
      JobPayloadSchema.parse({
        kind,
        prompt: 'test',
        isolation: 'task',
        projectId: project.id,
      }),
      clock,
    );

  const queueOf = async (setup: Setup): Promise<QueueView> => {
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/acme/queue',
      headers: setup.headers,
    });
    expect(response.statusCode).toBe(200);
    return response.json<QueueView>();
  };

  const finishJob = async (mock: MockRunner, jobId: string): Promise<void> => {
    mock.send({ type: 'job.status', jobId, seq: 1, status: 'succeeded' });
  };

  it('offers interactive before batch when the reservation holds a slot', async () => {
    const setup = await createSetup(['acme']);
    const project = firstProject(setup);
    const mock = await startRunner(setup, 'runner-two', ['acme'], 2);
    const intent = await seedIntent(setup, project);

    const batchA = await seedJob(intent, project);
    await harness.app.orchestrator.dispatch();
    expect(await nextOffer(mock)).toBe(batchA.id);

    const batchB = await seedJob(intent, project);
    const queue = await queueOf(setup);
    expect(queue.runners).toHaveLength(1);
    expect(queue.runners[0]).toMatchObject({ capacity: 2, reserved: 1 });
    const waiting = queue.projects[0]?.items.find((item) => item.jobId === batchB.id);
    expect(waiting).toMatchObject({ lane: 'batch', reason: 'reserved_for_interactive', wait: null });

    const interactive = await seedJob(intent, project, 'discuss');
    expect(interactive.lane).toBe('interactive');
    await harness.app.orchestrator.dispatch();
    expect(await nextOffer(mock)).toBe(interactive.id);
    await expectNoOffer(mock);
    expect((await queueOf(setup)).projects[0]?.items.map((item) => item.jobId)).toEqual([batchB.id]);
  });

  it('lists a discuss job before an urgent intake job in the queue read model', async () => {
    const setup = await createSetup(['acme']);
    const project = firstProject(setup);
    const urgentIntent = await seedIntent(setup, project, 'Urgent intake', 'urgent');
    const normalIntent = await seedIntent(setup, project, 'Normal chat', 'normal');
    const intakeJob = await seedJob(urgentIntent, project, 'intake');
    const discussJob = await seedJob(normalIntent, project, 'discuss');

    const queue = await queueOf(setup);
    expect(queue.projects[0]?.items.map((item) => item.jobId)).toEqual([discussJob.id, intakeJob.id]);
    expect(queue.projects[0]?.items.map((item) => item.kind)).toEqual(['discuss', 'intake']);
  });

  it('fills batch only to the unreserved slots', async () => {
    const setup = await createSetup(['acme']);
    const project = firstProject(setup);
    const mock = await startRunner(setup, 'runner-three', ['acme'], 3);
    const intent = await seedIntent(setup, project);

    const seeded = [];
    for (let index = 0; index < 3; index += 1) seeded.push(await seedJob(intent, project));
    await harness.app.orchestrator.dispatch();

    const offered = [await nextOffer(mock), await nextOffer(mock)];
    expect(new Set(offered).size).toBe(2);
    await expectNoOffer(mock);

    const queue = await queueOf(setup);
    expect(queue.runners[0]).toMatchObject({ capacity: 3, reserved: 1 });
    const queued = queue.projects[0]?.items ?? [];
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ position: 1, wait: null, reason: 'reserved_for_interactive' });
    const remaining = seeded.find((job) => !offered.includes(job.id));
    expect(queued[0]?.jobId).toBe(remaining?.id);
  });

  it('reserves nothing on a capacity-one runner and runs interactive first', async () => {
    const setup = await createSetup(['acme']);
    const project = firstProject(setup);
    const mock = await startRunner(setup, 'runner-one', ['acme']);
    const intent = await seedIntent(setup, project);

    const batchA = await seedJob(intent, project);
    await harness.app.orchestrator.dispatch();
    expect(await nextOffer(mock)).toBe(batchA.id);

    const interactiveB = await seedJob(intent, project, 'discuss');
    const batchC = await seedJob(intent, project);
    await harness.app.orchestrator.dispatch();
    await expectNoOffer(mock);

    await finishJob(mock, batchA.id);
    expect(await nextOffer(mock)).toBe(interactiveB.id);
    await expectNoOffer(mock);

    await finishJob(mock, interactiveB.id);
    expect(await nextOffer(mock)).toBe(batchC.id);

    const queue = await queueOf(setup);
    expect(queue.runners[0]).toMatchObject({ capacity: 1, reserved: 0 });
  });

  it('pauses batch for the runner owner and keeps interactive running', async () => {
    const setup = await createSetup(['acme']);
    const project = firstProject(setup);
    const mock = await startRunner(setup, 'runner-pause', ['acme'], 3);
    const runnerId = mock.runnerId;
    const intent = await seedIntent(setup, project);
    const batchJob = await seedJob(intent, project);
    const interactiveJob = await seedJob(intent, project, 'discuss');

    const events: SseEvent[] = [];
    const unsubscribe = harness.events.subscribe((event) => {
      if (event.type === 'queue.updated') events.push(event);
    });

    const paused = await harness.app.inject({
      method: 'PUT',
      url: `/api/runners/${runnerId}/batch-pause`,
      headers: setup.headers,
      payload: { paused: true },
    });
    expect(paused.statusCode).toBe(200);
    expect(paused.json<{ batchPausedAt: string | null }>().batchPausedAt).not.toBeNull();

    const queue = await queueOf(setup);
    expect(queue.runners[0]?.batchPausedAt).not.toBeNull();
    expect(queue.projects[0]?.items.find((item) => item.jobId === batchJob.id)?.reason).toBe('batch_paused');

    const viewer = await seedUser(harness.db, { name: 'Viewer' });
    await addWorkspaceMember(harness.db, setup.workspace.id, viewer.id, 'viewer');
    const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));
    const forbidden = await harness.app.inject({
      method: 'PUT',
      url: `/api/runners/${runnerId}/batch-pause`,
      headers: viewerHeaders,
      payload: { paused: true },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json<{ code: string }>().code).toBe('FORBIDDEN');

    await harness.app.orchestrator.dispatch();
    expect(await nextOffer(mock)).toBe(interactiveJob.id);
    await expectNoOffer(mock);
    expect(events.some((event) => event.data?.['runnerId'] === runnerId)).toBe(true);

    const resumed = await harness.app.inject({
      method: 'PUT',
      url: `/api/runners/${runnerId}/batch-pause`,
      headers: setup.headers,
      payload: { paused: false },
    });
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json<{ batchPausedAt: string | null }>().batchPausedAt).toBeNull();
    await harness.app.orchestrator.dispatch();
    expect(await nextOffer(mock)).toBe(batchJob.id);
    unsubscribe();
  });

  it('reports an honest position and an unknown wait', async () => {
    const setup = await createSetup(['acme']);
    const project = firstProject(setup);
    const intent = await seedIntent(setup, project);
    const first = await seedJob(intent, project);
    clock = new Date(clock.getTime() + 1_000);
    const second = await seedJob(intent, project);

    const before = await queueOf(setup);
    expect(before.projects[0]?.items.map((item) => item.jobId)).toEqual([first.id, second.id]);
    expect(before.projects[0]?.items.map((item) => item.position)).toEqual([1, 2]);
    expect(before.projects[0]?.items.map((item) => item.wait)).toEqual([null, null]);

    clock = new Date(clock.getTime() + 5 * 60_000);
    const after = await queueOf(setup);
    expect(after.projects[0]?.items.map((item) => [item.position, item.wait])).toEqual(
      before.projects[0]?.items.map((item) => [item.position, item.wait]),
    );

    const mock = await startRunner(setup, 'runner-position', ['acme']);
    await harness.app.orchestrator.dispatch();
    expect(await nextOffer(mock)).toBe(first.id);
    const remaining = await queueOf(setup);
    expect(remaining.projects[0]?.items).toHaveLength(1);
    expect(remaining.projects[0]?.items[0]).toMatchObject({ jobId: second.id, position: 1, wait: null });
  });

  it('sums the workspace total from its projects', async () => {
    const setup = await createSetup(['alpha', 'beta']);
    const alpha = setup.projects[0];
    const beta = setup.projects[1];
    if (alpha === undefined || beta === undefined) throw new Error('projects missing');
    const mock = await startRunner(setup, 'runner-shared', ['alpha', 'beta']);
    const paused = await harness.app.inject({
      method: 'PUT',
      url: `/api/runners/${mock.runnerId}/batch-pause`,
      headers: setup.headers,
      payload: { paused: true },
    });
    expect(paused.statusCode).toBe(200);

    const alphaIntent = await seedIntent(setup, alpha, 'Alpha intent');
    const betaIntent = await seedIntent(setup, beta, 'Beta intent');
    await seedJob(alphaIntent, alpha);
    await seedJob(alphaIntent, alpha);
    await seedJob(betaIntent, beta);

    const queue = await queueOf(setup);
    expect(queue.totals.queued).toBe(3);
    expect(queue.projects.map((project) => [project.projectKey, project.queued])).toEqual([
      ['alpha', 2],
      ['beta', 1],
    ]);
    expect(queue.runners).toHaveLength(1);
    expect(queue.runners[0]).toMatchObject({ capacity: 1, reserved: 0 });
  });
});

const firstProject = (setup: Setup): ProjectRow => {
  const project = setup.projects[0];
  if (project === undefined) throw new Error('setup has no project');
  return project;
};
