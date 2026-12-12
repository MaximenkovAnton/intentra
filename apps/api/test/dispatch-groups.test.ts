import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { WebSocket } from 'ws';
import type { RunnerGroupList } from '@intentra/contracts';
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
  sha256,
  type Harness,
  type MockRunner,
  type WsMessage,
} from './harness.js';
import {
  escalations,
  intentProjects,
  intents,
  jobs,
  projectRunners,
  requirements,
  specs,
  type IntentRow,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import { writeArtifact } from '../src/intents/artifacts.js';

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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

interface Offer {
  readonly jobId: string;
  readonly projectKey: string | undefined;
  readonly projectId: string | undefined;
}

const offerOf = async (mock: MockRunner): Promise<Offer> => {
  const message = await mock.next(5_000);
  expect(message.type).toBe('job.offer');
  const payload = isRecord(message.payload) ? message.payload : {};
  return {
    jobId: typeof message.jobId === 'string' ? message.jobId : '',
    projectKey: typeof payload.projectKey === 'string' ? payload.projectKey : undefined,
    projectId: typeof payload.projectId === 'string' ? payload.projectId : undefined,
  };
};

const expectNoOffer = async (mock: MockRunner): Promise<void> => {
  await expect(mock.next(400)).rejects.toThrow(/timeout/);
};

interface Setup {
  readonly owner: UserRow;
  readonly alpha: ProjectRow;
  readonly web: ProjectRow;
  readonly beta: ProjectRow;
  readonly headers: { cookie: string; origin: string };
}

describe.skipIf(!hasDatabase)('project-bound dispatch and runner groups', () => {
  let harness: Harness;
  let port = 0;
  const mocks: MockRunner[] = [];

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
  });
  afterEach(async () => {
    for (const mock of mocks) {
      if (mock.ws.readyState === WebSocket.OPEN) mock.close();
    }
    for (const mock of mocks) {
      await expect.poll(() => harness.app.orchestrator.hub.online(mock.runnerId), { timeout: 3_000 }).toBe(false);
    }
    mocks.length = 0;
  });

  const setup = async (): Promise<Setup> => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const workspace = await seedWorkspace(harness.db, 'acme', 'Acme');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    const alpha = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'alpha', 'alpha');
    const web = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'web', 'web');
    const beta = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'beta', 'beta');
    const headers = authCookie(await seedSession(harness.db, owner.id));
    return { owner, alpha, web, beta, headers };
  };

  const startRunner = async (
    headers: { cookie: string; origin: string },
    name: string,
    registrationKey: string,
    workspaces: readonly string[],
    maxConcurrentJobs?: number,
  ): Promise<{ runnerId: string; mock: MockRunner }> => {
    const runner = await registerRunner(harness.app, headers, name, registrationKey);
    const mock = await createMockRunner(port, runner.runnerId, runner.token);
    mocks.push(mock);
    mock.send(hello(workspaces, maxConcurrentJobs));
    await expect
      .poll(
        async () => {
          const rows = await harness.db
            .select({ projectId: projectRunners.projectId })
            .from(projectRunners)
            .where(and(eq(projectRunners.runnerId, runner.runnerId), isNull(projectRunners.staleAt)));
          return rows.length;
        },
        { timeout: 5_000 },
      )
      .toBe(workspaces.length);
    mock.send({ type: 'heartbeat', activeJobs: 0, lastSeenAt: new Date().toISOString(), cpuLoadPercent: 1 });
    return { runnerId: runner.runnerId, mock };
  };

  const seedIntent = async (
    input: {
      readonly owner: UserRow;
      readonly anchor: ProjectRow;
      readonly scope: readonly ProjectRow[];
      readonly status?: 'building' | 'awaiting_acceptance';
      readonly title?: string;
    },
  ): Promise<IntentRow> => {
    const intent = first(
      await harness.db
        .insert(intents)
        .values({
          workspaceId: input.anchor.workspaceId,
          projectId: input.anchor.id,
          title: input.title ?? 'Project-bound dispatch',
          statement: 'Dispatch work by project',
          status: input.status ?? 'building',
          createdBy: input.owner.id,
        })
        .returning(),
      'intent',
    );
    await harness.db.insert(intentProjects).values(
      input.scope.map((project, position) => ({
        intentId: intent.id,
        projectId: project.id,
        position,
      })),
    );
    return intent;
  };

  const seedSpec = async (intentId: string): Promise<void> => {
    const bodyMd = '# Project-bound dispatch\n';
    const spec = first(
      await harness.db
        .insert(specs)
        .values({ intentId, version: 1, bodyMd, status: 'approved', sha256: sha256(bodyMd) })
        .returning(),
      'spec',
    );
    await harness.db.insert(requirements).values({
      specId: spec.id,
      acId: 'AC-1',
      text: 'Dispatch by project',
      kind: 'functional',
      status: 'open',
    });
  };

  const seedJob = async (
    intentId: string,
    options: { readonly projectId?: string; readonly status?: 'queued' | 'succeeded'; readonly kind?: string } = {},
  ): Promise<{ id: string }> => {
    const row = first(
      await harness.db
        .insert(jobs)
        .values({
          intentId,
          runtime: 'test',
          status: options.status ?? 'queued',
          attempt: 1,
          ...(options.status === 'succeeded' ? { startedAt: harness.now(), finishedAt: harness.now() } : {}),
          payload: {
            kind: options.kind ?? 'build',
            prompt: 'Do the task',
            context: '',
            limits: { timeoutSeconds: 3600 },
            isolation: 'task',
            dependsOn: [],
            gateCriteria: [],
            ...(options.projectId === undefined ? {} : { projectId: options.projectId }),
          },
        })
        .returning(),
      'job',
    );
    return { id: row.id };
  };

  const groupsOf = async (intentId: string, headers: Setup['headers']): Promise<RunnerGroupList> => {
    const response = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intentId}/runner-groups`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    return response.json<RunnerGroupList>();
  };

  it('offers a job only to a runner bound to its project', async () => {
    const { owner, alpha, web, beta, headers } = await setup();
    const intent = await seedIntent({ owner, anchor: alpha, scope: [alpha, web, beta] });
    await seedJob(intent.id, { projectId: alpha.id });
    await seedJob(intent.id, { projectId: web.id });
    await seedJob(intent.id, { projectId: beta.id });
    const runnerA = await startRunner(headers, 'runner-a', 'alpha', ['alpha', 'web'], 2);
    const runnerB = await startRunner(headers, 'runner-b', 'beta', ['beta'], 1);

    await harness.app.orchestrator.dispatch();

    const offersA = [await offerOf(runnerA.mock), await offerOf(runnerA.mock)];
    const offerB = await offerOf(runnerB.mock);
    expect(offersA.map((offer) => offer.projectKey).sort()).toEqual(['alpha', 'web']);
    expect(offersA.map((offer) => offer.projectId).sort()).toEqual([alpha.id, web.id].sort());
    expect(offersA.find((offer) => offer.projectId === web.id)?.projectKey).toBe('web');
    expect(offerB.projectKey).toBe('beta');
    expect(offerB.projectId).toBe(beta.id);
    await expectNoOffer(runnerA.mock);
    await expectNoOffer(runnerB.mock);
  });

  it('keeps the intent building while a project without a runner waits', async () => {
    const { owner, alpha, web, beta, headers } = await setup();
    const intent = await seedIntent({ owner, anchor: alpha, scope: [alpha, web, beta] });
    await seedSpec(intent.id);
    await writeArtifact(harness.db, {
      intentId: intent.id,
      kind: 'plan',
      meta: {
        tasks: [
          { id: 'alpha-task', title: 'Alpha', spec: 'Serve alpha.', paths: ['apps/api/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', workflow: 'docs', projectId: alpha.id },
          { id: 'web-task', title: 'Web', spec: 'Serve web.', paths: ['apps/web/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', workflow: 'docs', projectId: web.id },
          { id: 'beta-task', title: 'Beta', spec: 'Serve beta.', paths: ['apps/api/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', workflow: 'docs', projectId: beta.id },
        ],
      },
    });
    await seedJob(intent.id, { projectId: alpha.id, status: 'succeeded', kind: 'docs' });
    const webJob = await seedJob(intent.id, { projectId: web.id, kind: 'docs' });
    const betaJob = await seedJob(intent.id, { projectId: beta.id, kind: 'docs' });
    const runner = await startRunner(headers, 'runner-web', 'web', ['web'], 1);

    await harness.app.orchestrator.dispatch();
    const webOffer = await offerOf(runner.mock);
    expect(webOffer.projectKey).toBe('web');
    expect(webOffer.projectId).toBe(web.id);
    await expectNoOffer(runner.mock);

    const evidence = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}/evidence`,
      headers,
    });
    expect(evidence.statusCode).toBe(200);
    const checks = evidence.json<{ acceptance: { projects: readonly { projectKey: string; state: string; reason: string | null }[] } }>()
      .acceptance.projects;
    expect(checks.map((check) => ({ key: check.projectKey, state: check.state, reason: check.reason }))).toEqual([
      { key: 'alpha', state: 'passed', reason: null },
      { key: 'web', state: 'passed', reason: null },
      { key: 'beta', state: 'waiting', reason: 'no_runner' },
    ]);
    const [reloaded] = await harness.db.select().from(intents).where(eq(intents.id, intent.id));
    expect(reloaded?.status).toBe('building');
    const [webRow] = await harness.db.select().from(jobs).where(eq(jobs.id, webJob.id));
    expect(webRow?.status).toBe('offered');
    const [betaRow] = await harness.db.select().from(jobs).where(eq(jobs.id, betaJob.id));
    expect(betaRow?.status).toBe('queued');
  });

  it('keeps a single-project intent working without task projects', async () => {
    const { owner, alpha, headers } = await setup();
    const intent = await seedIntent({ owner, anchor: alpha, scope: [alpha] });
    await seedSpec(intent.id);
    await writeArtifact(harness.db, {
      intentId: intent.id,
      kind: 'plan',
      meta: {
        tasks: [
          { id: 'alpha-task', title: 'Alpha', spec: 'Serve alpha.', paths: ['apps/api/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', workflow: 'docs' },
        ],
      },
    });
    const job = await seedJob(intent.id, { kind: 'docs' });
    const runner = await startRunner(headers, 'runner-a', 'alpha', ['alpha'], 1);

    await harness.app.orchestrator.dispatch();
    const offer = await offerOf(runner.mock);
    expect(offer.projectKey).toBe('alpha');
    expect(offer.projectId).toBeUndefined();

    await harness.db
      .update(jobs)
      .set({ status: 'succeeded', startedAt: harness.now(), finishedAt: harness.now() })
      .where(eq(jobs.id, job.id));
    await harness.db.update(intents).set({ status: 'awaiting_acceptance' }).where(eq(intents.id, intent.id));

    const accepted = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/accept`,
      headers,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json<{ status: string }>().status).toBe('accepted');
    const evidence = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}/evidence`,
      headers,
    });
    expect(evidence.json<{ acceptance: { projects: readonly unknown[] } }>().acceptance.projects).toEqual([
      { projectId: alpha.id, projectKey: 'alpha', projectName: 'alpha', state: 'passed', reason: null, tasks: [{ taskId: 'alpha-task', title: 'Alpha', verify: 'not_required' }] },
    ]);
  });

  it('accepts a pin only for a runner bound to every group project', async () => {
    const { owner, alpha, web, beta, headers } = await setup();
    const intent = await seedIntent({ owner, anchor: alpha, scope: [alpha, web, beta] });
    const runnerA = await startRunner(headers, 'runner-a', 'alpha', ['alpha'], 1);
    const runnerB = await startRunner(headers, 'runner-b', 'alpha', ['alpha', 'beta'], 1);
    const runnerStale = await startRunner(headers, 'runner-stale', 'alpha', ['alpha', 'beta'], 1);
    await harness.db
      .update(projectRunners)
      .set({ staleAt: harness.now() })
      .where(and(eq(projectRunners.runnerId, runnerStale.runnerId), eq(projectRunners.projectId, beta.id)));
    const put = async (groups: readonly unknown[]): Promise<{ statusCode: number; body: { message?: string } }> => {
      const response = await harness.app.inject({
        method: 'PUT',
        url: `/api/intents/${intent.id}/runner-groups`,
        headers,
        payload: { groups },
      });
      return { statusCode: response.statusCode, body: response.json<{ message?: string }>() };
    };

    const notBound = await put([
      { projectIds: [alpha.id, beta.id], runnerId: runnerA.runnerId },
      { projectIds: [web.id] },
    ]);
    expect(notBound.statusCode).toBe(400);
    expect(notBound.body.message).toBe('The pinned runner is not bound to every project of the group');

    const staleBinding = await put([
      { projectIds: [alpha.id, beta.id], runnerId: runnerStale.runnerId },
      { projectIds: [web.id] },
    ]);
    expect(staleBinding.statusCode).toBe(400);
    expect(staleBinding.body.message).toBe('The pinned runner is not bound to every project of the group');

    const valid = await harness.app.inject({
      method: 'PUT',
      url: `/api/intents/${intent.id}/runner-groups`,
      headers,
      payload: {
        groups: [
          { projectIds: [alpha.id, web.id] },
          { projectIds: [beta.id], runnerId: runnerB.runnerId },
        ],
      },
    });
    expect(valid.statusCode).toBe(200);
    const pinned = valid.json<RunnerGroupList>().groups[1];
    expect(pinned).toMatchObject({
      position: 1,
      state: 'pinned',
      reason: null,
      runner: { id: runnerB.runnerId, name: 'runner-b' },
    });

    const duplicated = await put([
      { projectIds: [alpha.id, beta.id] },
      { projectIds: [beta.id, web.id] },
    ]);
    expect(duplicated.statusCode).toBe(400);
    expect(duplicated.body.message).toBe('Every intent scope project must belong to exactly one group');

    const missing = await put([{ projectIds: [alpha.id] }, { projectIds: [beta.id] }]);
    expect(missing.statusCode).toBe(400);
    expect(missing.body.message).toBe('Every intent scope project must belong to exactly one group');
  });

  it('keeps the stored group ids and pins when a scope answer rewrites the scope', async () => {
    const { owner, alpha, web, beta, headers } = await setup();
    const intent = await seedIntent({ owner, anchor: alpha, scope: [alpha, web, beta] });
    const pinned = await startRunner(headers, 'pinned-runner', 'alpha', ['alpha', 'web', 'beta'], 3);
    const seeded = await harness.app.inject({
      method: 'PUT',
      url: `/api/intents/${intent.id}/runner-groups`,
      headers,
      payload: {
        groups: [
          { projectIds: [alpha.id, web.id] },
          { projectIds: [beta.id], runnerId: pinned.runnerId },
        ],
      },
    });
    expect(seeded.statusCode).toBe(200);
    const before = seeded.json<RunnerGroupList>();
    expect(before.groups).toHaveLength(2);

    const escalationId = randomUUID();
    await harness.db.insert(escalations).values({
      id: escalationId,
      intentId: intent.id,
      batchId: escalationId,
      kind: 'scope',
      position: 0,
      stage: 'intake',
      question: 'Какие проекты затронуть?',
      context: 'The stored partition must survive the scope answer.',
      options: [
        { id: 'keep', label: 'All three', projectKeys: ['alpha', 'web', 'beta'] },
        { id: 'beta-only', label: 'Beta only', projectKeys: ['beta'] },
      ],
      recommendation: 'keep',
      defaultOption: 'keep',
      status: 'open',
    });
    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers,
      payload: { batchId: escalationId, answers: [{ escalationId, optionId: 'keep' }] },
    });
    expect(answered.statusCode).toBe(200);

    const after = await groupsOf(intent.id, headers);
    expect(after.groups.map((group) => group.id)).toEqual(before.groups.map((group) => group.id));
    expect(after.groups[1]).toMatchObject({
      state: 'pinned',
      reason: null,
      runner: { id: pinned.runnerId, name: 'pinned-runner' },
    });
    expect(after.groups.map((group) => group.projects.map((project) => project.key))).toEqual([
      ['alpha', 'web'],
      ['beta'],
    ]);
    const scope = await harness.db
      .select()
      .from(intentProjects)
      .where(eq(intentProjects.intentId, intent.id));
    expect(scope).toHaveLength(3);
  });

  it('waits on an offline pinned runner and continues on auto', async () => {
    const { owner, alpha, beta, headers } = await setup();
    const intent = await seedIntent({ owner, anchor: alpha, scope: [alpha, beta] });
    const pinned = await startRunner(headers, 'pinned-runner', 'alpha', ['alpha', 'beta'], 2);
    const other = await startRunner(headers, 'other-runner', 'alpha', ['alpha', 'beta'], 2);
    const seeded = await harness.app.inject({
      method: 'PUT',
      url: `/api/intents/${intent.id}/runner-groups`,
      headers,
      payload: {
        groups: [
          { projectIds: [alpha.id] },
          { projectIds: [beta.id], runnerId: pinned.runnerId },
        ],
      },
    });
    expect(seeded.statusCode).toBe(200);
    await seedJob(intent.id, { projectId: alpha.id });
    await seedJob(intent.id, { projectId: beta.id });
    pinned.mock.close();
    await expect.poll(() => harness.app.orchestrator.hub.online(pinned.runnerId), { timeout: 3_000 }).toBe(false);

    await harness.app.orchestrator.dispatch();
    const alphaOffer = await offerOf(other.mock);
    expect(alphaOffer.projectKey).toBe('alpha');
    await expectNoOffer(other.mock);

    const waiting = await groupsOf(intent.id, headers);
    expect(waiting.groups[1]).toMatchObject({
      state: 'waiting',
      reason: 'runner_offline',
      runner: { id: pinned.runnerId, name: 'pinned-runner' },
    });

    const continued = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/runner-groups/${waiting.groups[1]?.id ?? ''}/continue-on-auto`,
      headers,
    });
    expect(continued.statusCode).toBe(200);
    expect(continued.json<RunnerGroupList>().groups[1]).toMatchObject({
      state: 'auto',
      reason: null,
      runner: null,
    });
    const betaOffer = await offerOf(other.mock);
    expect(betaOffer.projectKey).toBe('beta');
  });

  it('waits on a pinned runner that lost a binding and continues on auto', async () => {
    const { owner, alpha, beta, headers } = await setup();
    const intent = await seedIntent({ owner, anchor: alpha, scope: [alpha, beta] });
    const pinned = await startRunner(headers, 'pinned-runner', 'alpha', ['alpha', 'beta'], 2);
    const other = await startRunner(headers, 'other-runner', 'alpha', ['alpha', 'beta'], 2);
    const seeded = await harness.app.inject({
      method: 'PUT',
      url: `/api/intents/${intent.id}/runner-groups`,
      headers,
      payload: {
        groups: [
          { projectIds: [alpha.id] },
          { projectIds: [beta.id], runnerId: pinned.runnerId },
        ],
      },
    });
    expect(seeded.statusCode).toBe(200);
    await harness.db
      .update(projectRunners)
      .set({ staleAt: harness.now() })
      .where(and(eq(projectRunners.runnerId, pinned.runnerId), eq(projectRunners.projectId, beta.id)));
    pinned.mock.close();
    await expect.poll(() => harness.app.orchestrator.hub.online(pinned.runnerId), { timeout: 3_000 }).toBe(false);
    await seedJob(intent.id, { projectId: alpha.id });
    await seedJob(intent.id, { projectId: beta.id });

    await harness.app.orchestrator.dispatch();
    expect((await offerOf(other.mock)).projectKey).toBe('alpha');
    await expectNoOffer(other.mock);

    const waiting = await groupsOf(intent.id, headers);
    expect(waiting.groups[1]).toMatchObject({
      state: 'waiting',
      reason: 'runner_unbound',
      runner: { id: pinned.runnerId, name: 'pinned-runner' },
    });
    const continued = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/runner-groups/${waiting.groups[1]?.id ?? ''}/continue-on-auto`,
      headers,
    });
    expect(continued.statusCode).toBe(200);
    const betaOffer = await offerOf(other.mock);
    expect(betaOffer.projectKey).toBe('beta');
  });
});
