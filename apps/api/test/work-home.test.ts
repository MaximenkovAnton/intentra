import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { WorkView } from '@intentra/contracts';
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
  type Harness,
} from './harness.js';
import { captureQueries } from './query-count.js';
import {
  escalations,
  intentProjects,
  intents,
  jobs,
  notifications,
  projectRunners,
  runners,
  type IntentRow,
  type ProjectRow,
  type RunnerRow,
  type UserRow,
  type WorkspaceRow,
} from '../src/db/schema.js';

const CLOCK = new Date('2026-01-02T00:00:00.000Z');
const id = (suffix: string): string => `00000000-0000-4000-8000-000000000${suffix}`;
const at = (value: string): Date => new Date(value);
const minutesAgo = (minutes: number): Date => new Date(CLOCK.getTime() - minutes * 60_000);
const secondsAgo = (seconds: number): Date => new Date(CLOCK.getTime() - seconds * 1_000);

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

interface Fixture {
  readonly viewer: UserRow;
  readonly workspace: WorkspaceRow;
  readonly alpha: ProjectRow;
  readonly api: ProjectRow;
  readonly beta: ProjectRow;
  readonly gamma: ProjectRow;
  readonly runner: RunnerRow;
  readonly intents: readonly IntentRow[];
}

const INTENT_IDS = [id('101'), id('102'), id('103'), id('104'), id('105'), id('106')] as const;

async function seedWork(db: Harness['db']): Promise<Fixture> {
  const viewer = await seedUser(db, { name: 'Viewer' });
  const workspace = await seedWorkspace(db, 'platform', 'Платформа');
  await addWorkspaceMember(db, workspace.id, viewer.id, 'owner');
  const alpha = await seedProjectInWorkspace(db, workspace.id, viewer.id, 'alpha', 'Alpha');
  const api = await seedProjectInWorkspace(db, workspace.id, viewer.id, 'api', 'Api');
  const beta = await seedProjectInWorkspace(db, workspace.id, viewer.id, 'beta', 'Beta');
  const gamma = await seedProjectInWorkspace(db, workspace.id, viewer.id, 'gamma', 'Gamma');

  const intentRows = await db
    .insert(intents)
    .values([
      {
        id: INTENT_IDS[0],
        projectId: alpha.id,
        title: 'Alpha question',
        statement: 'Alpha question.',
        status: 'building',
        priority: 'normal',
        createdBy: viewer.id,
        createdAt: at('2026-01-01T01:00:00.000Z'),
      },
      {
        id: INTENT_IDS[1],
        projectId: api.id,
        title: 'Api queued',
        statement: 'Api queued.',
        status: 'planned',
        priority: 'normal',
        createdBy: viewer.id,
        createdAt: at('2026-01-01T02:00:00.000Z'),
      },
      {
        id: INTENT_IDS[2],
        projectId: api.id,
        title: 'Api accepted',
        statement: 'Api accepted.',
        status: 'accepted',
        priority: 'normal',
        createdBy: viewer.id,
        createdAt: at('2026-01-01T03:00:00.000Z'),
        acceptedAt: at('2026-01-01T03:30:00.000Z'),
      },
      {
        id: INTENT_IDS[3],
        projectId: beta.id,
        title: 'Beta failed',
        statement: 'Beta failed.',
        status: 'building',
        priority: 'normal',
        createdBy: viewer.id,
        createdAt: at('2026-01-01T04:00:00.000Z'),
      },
      {
        id: INTENT_IDS[4],
        projectId: alpha.id,
        title: 'Alpha and api acceptance',
        statement: 'Alpha and api acceptance.',
        status: 'awaiting_acceptance',
        priority: 'normal',
        createdBy: viewer.id,
        createdAt: at('2026-01-01T05:00:00.000Z'),
      },
      {
        id: INTENT_IDS[5],
        projectId: gamma.id,
        title: 'Gamma work',
        statement: 'Gamma work.',
        status: 'planned',
        priority: 'normal',
        createdBy: viewer.id,
        createdAt: at('2026-01-01T06:00:00.000Z'),
      },
    ])
    .returning();

  const scopes: { intentId: string; projectId: string; position: number }[] = [
    { intentId: id('101'), projectId: alpha.id, position: 0 },
    { intentId: id('102'), projectId: api.id, position: 0 },
    { intentId: id('103'), projectId: api.id, position: 0 },
    { intentId: id('104'), projectId: beta.id, position: 0 },
    { intentId: id('105'), projectId: alpha.id, position: 0 },
    { intentId: id('105'), projectId: api.id, position: 1 },
    { intentId: id('106'), projectId: gamma.id, position: 0 },
  ];
  await db.insert(intentProjects).values(scopes);

  await db.insert(escalations).values([
    {
      id: id('201'),
      intentId: id('101'),
      kind: 'scope',
      position: 0,
      stage: 'build',
      question: 'Which scope?',
      context: 'Two scopes are valid.',
      options: [
        { id: 'a', label: 'Option A' },
        { id: 'b', label: 'Option B' },
      ],
      defaultOption: 'a',
      status: 'open',
      createdAt: at('2026-01-01T01:30:00.000Z'),
    },
    {
      id: id('202'),
      intentId: id('101'),
      kind: 'decision',
      position: 1,
      stage: 'build',
      question: 'Which decision?',
      context: 'Two decisions are valid.',
      options: [
        { id: 'a', label: 'Option A' },
        { id: 'b', label: 'Option B' },
      ],
      defaultOption: 'a',
      status: 'open',
      createdAt: at('2026-01-01T01:40:00.000Z'),
    },
  ]);

  const runner = first(
    await db
      .insert(runners)
      .values({
        id: id('301'),
        name: 'runner-a',
        ownerUserId: viewer.id,
        tokenHash: `token-${id('301')}`,
        os: 'linux',
        arch: 'x86_64',
        version: '1.0.0',
        status: 'online',
        lastSeenAt: secondsAgo(20),
        capacity: 2,
      })
      .returning(),
    'runner',
  );
  await db.insert(projectRunners).values([
    { projectId: alpha.id, runnerId: runner.id },
    { projectId: beta.id, runnerId: runner.id },
  ]);

  await db.insert(jobs).values([
    {
      id: id('402'),
      intentId: id('102'),
      runtime: 'auto',
      status: 'queued',
      lane: 'batch',
      payload: { kind: 'build', prompt: 'Build api', projectId: api.id },
      createdAt: at('2026-01-01T02:10:00.000Z'),
    },
    {
      id: id('406'),
      intentId: id('106'),
      runtime: 'auto',
      status: 'queued',
      lane: 'batch',
      payload: { kind: 'build', prompt: 'Build gamma', projectId: gamma.id },
      createdAt: at('2026-01-01T06:10:00.000Z'),
    },
    {
      id: id('404'),
      intentId: id('104'),
      runnerId: runner.id,
      runtime: 'auto',
      status: 'failed',
      lane: 'batch',
      payload: { kind: 'verify', prompt: 'Verify beta', taskId: 'task-1', projectId: beta.id },
      createdAt: minutesAgo(100),
      startedAt: minutesAgo(90),
      finishedAt: minutesAgo(60),
    },
    {
      id: id('405'),
      intentId: id('105'),
      runnerId: runner.id,
      runtime: 'auto',
      status: 'succeeded',
      lane: 'batch',
      payload: { kind: 'verify', prompt: 'Verify alpha', projectId: alpha.id },
      createdAt: minutesAgo(150),
      startedAt: minutesAgo(140),
      finishedAt: minutesAgo(120),
    },
  ]);

  await db.insert(notifications).values([
    {
      id: id('504'),
      userId: viewer.id,
      projectId: beta.id,
      kind: 'gate_failed',
      sourceId: id('404'),
      episodeKey: '',
      title: 'Beta failed',
      intentId: id('104'),
      createdAt: minutesAgo(90),
    },
    {
      id: id('505'),
      userId: viewer.id,
      projectId: alpha.id,
      kind: 'acceptance',
      sourceId: id('905'),
      episodeKey: '',
      title: 'Alpha and api acceptance',
      intentId: id('105'),
      createdAt: minutesAgo(30),
    },
    {
      id: id('507'),
      userId: viewer.id,
      projectId: alpha.id,
      kind: 'runner_offline',
      sourceId: runner.id,
      episodeKey: '',
      title: 'Runner offline',
      intentId: null,
      runnerId: runner.id,
      createdAt: minutesAgo(20),
    },
  ]);

  return { viewer, workspace, alpha, api, beta, gamma, runner, intents: intentRows };
}

describe.skipIf(!hasDatabase)('work home read model', () => {
  let harness: Harness;
  let clock: Date;
  let fixture: Fixture;

  beforeAll(async () => {
    clock = CLOCK;
    harness = await createHarness({}, { now: () => clock });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    clock = CLOCK;
    await resetDatabase(harness.db);
    fixture = await seedWork(harness.db);
  });

  const get = async (url: string) => {
    const headers = authCookie(await seedSession(harness.db, fixture.viewer.id));
    return harness.app.inject({ method: 'GET', url, headers });
  };

  const workView = async (query = ''): Promise<WorkView> => {
    const response = await get(`/api/workspaces/platform/work${query}`);
    expect(response.statusCode, response.body).toBe(200);
    return response.json<WorkView>();
  };

  it('scopes the list, the counts and the queue to the project filter', async () => {
    const view = await workView('?project=api');
    expect(view.segments).toEqual({ all: 3, mine: 1, active: 1, queued: 1, done: 1 });
    expect(view.intents.items.map((intent) => intent.title)).toEqual([
      'Alpha and api acceptance',
      'Api accepted',
      'Api queued',
    ]);
    for (const intent of view.intents.items) {
      expect(intent.projects.map((project) => project.key)).toContain('api');
    }
    expect(view.queue.projects.map((project) => project.projectKey)).toEqual(['api']);
    expect(view.queue.totals).toEqual({ queued: 1, active: 0, capacity: 0, free: 0, reserved: 0 });
    expect(view.attention.map((card) => card.id)).toEqual([
      `acceptance:${id('105')}`,
      'missing_runner:api',
    ]);
  });

  it('builds one attention card per exact target', async () => {
    const view = await workView();
    expect(view.workspace).toMatchObject({
      key: 'platform',
      name: 'Платформа',
      role: 'owner',
      projectCount: 4,
    });
    expect(view.projects.map((project) => project.key)).toEqual(['alpha', 'api', 'beta', 'gamma']);
    expect(view.segments).toEqual({ all: 6, mine: 3, active: 3, queued: 2, done: 1 });
    expect(view.intents.items.map((intent) => intent.title)).toEqual([
      'Gamma work',
      'Alpha and api acceptance',
      'Beta failed',
      'Api accepted',
      'Api queued',
      'Alpha question',
    ]);
    expect(view.attention.map((card) => card.id)).toEqual([
      `question:${id('101')}`,
      `acceptance:${id('105')}`,
      `gate_failed:${id('104')}`,
      `runner_offline:${id('301')}`,
      'missing_runner:gamma',
      'missing_runner:api',
    ]);
    const byId = new Map(view.attention.map((card) => [card.id, card]));
    expect(byId.get(`question:${id('101')}`)).toMatchObject({
      kind: 'question',
      intentId: id('101'),
      intentTitle: 'Alpha question',
      projectKeys: ['alpha'],
      questionId: id('201'),
      questionCount: 2,
      taskId: null,
      runnerId: null,
    });
    expect(byId.get(`acceptance:${id('105')}`)).toMatchObject({
      intentId: id('105'),
      projectKeys: ['alpha', 'api'],
      questionId: null,
    });
    expect(byId.get(`gate_failed:${id('104')}`)).toMatchObject({
      intentId: id('104'),
      taskId: 'task-1',
    });
    expect(byId.get(`runner_offline:${id('301')}`)).toMatchObject({
      intentId: null,
      runnerId: id('301'),
      projectKeys: ['alpha'],
    });
    expect(byId.get('missing_runner:gamma')).toMatchObject({
      intentId: null,
      runnerId: null,
      projectKeys: ['gamma'],
    });
    expect(view.queue.totals).toEqual({ queued: 2, active: 0, capacity: 2, free: 2, reserved: 1 });
    expect(view.queue.runners).toEqual([
      {
        runnerId: id('301'),
        name: 'runner-a',
        online: true,
        capacity: 2,
        reserved: 1,
        free: 2,
        batchPausedAt: null,
      },
    ]);
    expect(view.health.results.map((intent) => intent.title)).toEqual(['Api accepted']);
    expect(view.health.checks).toEqual({ windowMs: 86_400_000, passed: 1, failed: 1 });
    expect(view.health.runners).toEqual([
      { projectKey: 'alpha', online: 1, total: 1 },
      { projectKey: 'api', online: 0, total: 0 },
      { projectKey: 'beta', online: 1, total: 1 },
      { projectKey: 'gamma', online: 0, total: 0 },
    ]);
  });

  it('falls back to the execution panel when a failed job names no task', async () => {
    await harness.db.insert(jobs).values({
      id: id('407'),
      intentId: id('104'),
      runtime: 'auto',
      status: 'failed',
      lane: 'batch',
      payload: { kind: 'verify', prompt: 'Verify beta again' },
      createdAt: minutesAgo(130),
      finishedAt: minutesAgo(110),
    });
    await harness.db.insert(notifications).values({
      id: id('508'),
      userId: fixture.viewer.id,
      projectId: fixture.beta.id,
      kind: 'gate_failed',
      sourceId: id('407'),
      episodeKey: 'second',
      title: 'Beta failed again',
      intentId: id('104'),
      createdAt: minutesAgo(120),
    });
    const view = await workView();
    const card = view.attention.find((entry) => entry.kind === 'gate_failed');
    expect(card?.taskId).toBeNull();
  });

  it('answers a non-member with forbidden', async () => {
    const stranger = await seedUser(harness.db, { name: 'Stranger' });
    const headers = authCookie(await seedSession(harness.db, stranger.id));
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/platform/work',
      headers,
    });
    expect(response.statusCode).toBe(403);
  });

  it('stays within the work query budget', async () => {
    const headers = authCookie(await seedSession(harness.db, fixture.viewer.id));
    const capture = await captureQueries(harness.pool, () =>
      harness.app.inject({ method: 'GET', url: '/api/workspaces/platform/work', headers }),
    );
    expect(capture.result.statusCode).toBe(200);
    expect(capture.count).toBeGreaterThanOrEqual(1);
    expect(capture.count).toBeLessThanOrEqual(24);
  });
});
