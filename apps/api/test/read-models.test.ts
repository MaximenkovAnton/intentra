import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import type {
  IntentDetail,
  IntentMessageList,
  IntentOverview,
  IntentSummary,
  IntentSummaryList,
  Me,
  MeContext,
  MemoryBundle,
  NotificationList,
  RunnerDetail,
  RunnerSummaryList,
  SearchResponse,
  SpecVersionList,
  Today,
} from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  seedWorkspace,
  sha256,
  type Harness,
  type WorkspaceRow,
} from './harness.js';
import { captureQueries } from './query-count.js';
import { bindRunner, seedRunner } from './release-helpers.js';
import { openEventStream, streamEnded } from './sse.js';
import {
  artifacts,
  auditLog,
  decisions,
  dodRows,
  escalations,
  findings,
  intentMessages,
  intentProjects,
  intents,
  jobs,
  memoryClaims,
  notifications,
  projectRunners,
  projects,
  requirements,
  runners,
  specs,
  stages,
  users,
  workspaceMembers,
  type IntentRow,
  type ProjectRow,
  type RunnerRow,
  type UserRow,
} from '../src/db/schema.js';

const CLOCK = new Date('2026-11-27T22:30:00.000Z');
const SECOND = 1_000;
const HOUR = 60 * 60 * 1_000;
const DAY = 24 * HOUR;

const ago = (milliseconds: number): Date => new Date(CLOCK.getTime() - milliseconds);
interface Fixture {
  readonly member: UserRow;
  readonly alphaOnly: UserRow;
  readonly admin: UserRow;
  readonly stranger: UserRow;
  readonly nobody: UserRow;
  readonly alpha: ProjectRow;
  readonly beta: ProjectRow;
  readonly gamma: ProjectRow;
  readonly omega: ProjectRow;
  readonly alphaWorkspace: WorkspaceRow;
  readonly betaWorkspace: WorkspaceRow;
  readonly gammaWorkspace: WorkspaceRow;
  readonly omegaWorkspace: WorkspaceRow;
  readonly runnerA: RunnerRow;
  readonly runnerB: RunnerRow;
  readonly runnerC: RunnerRow;
  readonly runnerD: RunnerRow;
  readonly runnerG: RunnerRow;
  readonly runnerO: RunnerRow;
  readonly i1: IntentRow;
  readonly i2: IntentRow;
  readonly i3: IntentRow;
  readonly i4: IntentRow;
  readonly i5: IntentRow;
  readonly i6: IntentRow;
  readonly i7: IntentRow;
  readonly i8: IntentRow;
  readonly i9: IntentRow;
  readonly specV2Body: string;
}

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

async function seedBaseFixture(db: Harness['db']): Promise<Fixture> {
  // A.4 users, in the listed order.
  const member = await seedUser(db, { name: 'Member', locale: 'ru' });
  const alphaOnly = await seedUser(db, { name: 'Alpha Only' });
  const admin = await seedUser(db, { name: 'Admin', isAdmin: true });
  const stranger = await seedUser(db, { name: 'Stranger' });
  const nobody = await seedUser(db, { name: 'Nobody' });

  // A.4 projects with explicit createdAt (Today's scope chain reads them).
  const alphaWorkspace = await seedWorkspace(db, 'alpha', 'Alpha');
  const betaWorkspace = await seedWorkspace(db, 'beta', 'Beta');
  const gammaWorkspace = await seedWorkspace(db, 'gamma', 'Gamma');
  const omegaWorkspace = await seedWorkspace(db, 'omega', 'Omega');
  const alpha = first(
    await db
      .insert(projects)
      .values({
        key: 'alpha',
        name: 'Alpha',
        createdBy: member.id,
        workspaceId: alphaWorkspace.id,
        createdAt: ago(4 * DAY),
      })
      .returning(),
    'alpha',
  );
  const beta = first(
    await db
      .insert(projects)
      .values({
        key: 'beta',
        name: 'Beta',
        createdBy: member.id,
        workspaceId: betaWorkspace.id,
        createdAt: ago(3 * DAY),
      })
      .returning(),
    'beta',
  );
  const gamma = first(
    await db
      .insert(projects)
      .values({
        key: 'gamma',
        name: 'Alpha Gamma',
        createdBy: stranger.id,
        workspaceId: gammaWorkspace.id,
        createdAt: ago(2 * DAY),
      })
      .returning(),
    'gamma',
  );
  const omega = first(
    await db
      .insert(projects)
      .values({
        key: 'omega',
        name: 'Alpha Omega',
        createdBy: member.id,
        workspaceId: omegaWorkspace.id,
        createdAt: ago(DAY),
        archivedAt: ago(12 * HOUR),
      })
      .returning(),
    'omega',
  );

  await addWorkspaceMember(db, alphaWorkspace.id, member.id, 'owner');
  await addWorkspaceMember(db, alphaWorkspace.id, alphaOnly.id, 'owner');
  await addWorkspaceMember(db, betaWorkspace.id, member.id, 'editor');
  await addWorkspaceMember(db, betaWorkspace.id, stranger.id, 'owner');
  await addWorkspaceMember(db, gammaWorkspace.id, stranger.id, 'owner');
  await addWorkspaceMember(db, omegaWorkspace.id, member.id, 'viewer');

  // A.4 runners and their project bindings.
  const runnerA = first(
    await db
      .insert(runners)
      .values({
        name: 'runner-a',
        ownerUserId: member.id,
        tokenHash: 'token-runner-a',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: ago(3 * SECOND),
      })
      .returning(),
    'runner-a',
  );
  const runnerB = first(
    await db
      .insert(runners)
      .values({
        name: 'runner-b',
        ownerUserId: stranger.id,
        tokenHash: 'token-runner-b',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: ago(10 * SECOND),
      })
      .returning(),
    'runner-b',
  );
  const runnerC = first(
    await db
      .insert(runners)
      .values({
        name: 'runner-c',
        ownerUserId: stranger.id,
        tokenHash: 'token-runner-c',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: ago(15 * SECOND),
      })
      .returning(),
    'runner-c',
  );
  const runnerD = first(
    await db
      .insert(runners)
      .values({
        name: 'alpha-ops',
        ownerUserId: member.id,
        tokenHash: 'token-runner-d',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: ago(20 * SECOND),
      })
      .returning(),
    'runner-d',
  );
  const runnerG = first(
    await db
      .insert(runners)
      .values({
        name: 'alpha-runner-gamma',
        ownerUserId: stranger.id,
        tokenHash: 'token-runner-g',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: ago(25 * SECOND),
      })
      .returning(),
    'runner-g',
  );
  const runnerO = first(
    await db
      .insert(runners)
      .values({
        name: 'alpha-runner-omega',
        ownerUserId: stranger.id,
        tokenHash: 'token-runner-o',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: ago(30 * SECOND),
      })
      .returning(),
    'runner-o',
  );
  await db.insert(projectRunners).values([
    { projectId: alpha.id, runnerId: runnerA.id },
    { projectId: alpha.id, runnerId: runnerB.id },
    { projectId: beta.id, runnerId: runnerB.id },
    { projectId: beta.id, runnerId: runnerC.id },
    { projectId: alpha.id, runnerId: runnerD.id },
    { projectId: gamma.id, runnerId: runnerG.id },
    { projectId: omega.id, runnerId: runnerO.id },
  ]);

  // A.4 intents, each with an explicit createdAt so page order is frozen.
  const intentRows = await db
    .insert(intents)
    .values([
      {
        projectId: alpha.id,
        title: 'Alpha rollout',
        statement: 'Roll the alpha feature out',
        status: 'awaiting_acceptance',
        priority: 'high',
        createdBy: member.id,
        createdAt: ago(5 * DAY),
      },
      {
        projectId: alpha.id,
        title: 'Second intent',
        statement: 'Second statement',
        status: 'building',
        createdBy: member.id,
        createdAt: ago(DAY),
      },
      {
        projectId: alpha.id,
        title: 'Third intent',
        statement: 'Third statement',
        status: 'accepted',
        createdBy: member.id,
        createdAt: ago(8 * DAY),
        acceptedAt: new Date('2026-11-26T23:30:00.000Z'),
      },
      {
        projectId: alpha.id,
        title: 'Fourth intent',
        statement: 'Fourth statement',
        status: 'accepted',
        createdBy: member.id,
        createdAt: ago(7 * DAY),
        acceptedAt: new Date('2026-11-27T09:00:00.000Z'),
      },
      {
        projectId: alpha.id,
        title: 'Fifth intent',
        statement: 'Fifth statement',
        status: 'accepted',
        createdBy: member.id,
        createdAt: ago(9 * DAY),
        acceptedAt: new Date('2026-11-20T12:00:00.000Z'),
      },
      {
        projectId: beta.id,
        title: 'Beta intent',
        statement: 'Beta statement',
        status: 'draft',
        createdBy: stranger.id,
        createdAt: ago(3 * DAY),
      },
      {
        projectId: beta.id,
        title: 'Beta active intent',
        statement: 'Beta active statement',
        status: 'building',
        createdBy: stranger.id,
        createdAt: ago(2 * DAY),
      },
      {
        projectId: gamma.id,
        title: 'Alpha gamma leak',
        statement: 'Alpha gamma statement',
        status: 'draft',
        createdBy: stranger.id,
        createdAt: ago(6 * DAY),
      },
      {
        projectId: omega.id,
        title: 'Alpha omega archive',
        statement: 'Alpha omega statement',
        status: 'draft',
        createdBy: member.id,
        createdAt: ago(4 * DAY),
      },
    ])
    .returning();
  const [i1, i2, i3, i4, i5, i6, i7, i8, i9] = intentRows;
  if (
    i1 === undefined ||
    i2 === undefined ||
    i3 === undefined ||
    i4 === undefined ||
    i5 === undefined ||
    i6 === undefined ||
    i7 === undefined ||
    i8 === undefined ||
    i9 === undefined
  ) {
    throw new Error('intent fixture: insert returned fewer rows than expected');
  }

  // i1: five stages ascending, the build stage still running.
  const i1Stages = await db
    .insert(stages)
    .values([
      {
        intentId: i1.id,
        kind: 'intake',
        status: 'succeeded',
        startedAt: ago(300 * SECOND),
        finishedAt: ago(290 * SECOND),
      },
      {
        intentId: i1.id,
        kind: 'spec',
        status: 'succeeded',
        startedAt: ago(260 * SECOND),
        finishedAt: ago(250 * SECOND),
      },
      {
        intentId: i1.id,
        kind: 'spec_critic',
        status: 'succeeded',
        startedAt: ago(220 * SECOND),
        finishedAt: ago(210 * SECOND),
      },
      {
        intentId: i1.id,
        kind: 'plan',
        status: 'succeeded',
        startedAt: ago(180 * SECOND),
        finishedAt: ago(170 * SECOND),
      },
      { intentId: i1.id, kind: 'build', status: 'running', startedAt: ago(140 * SECOND) },
    ])
    .returning();
  const i1BuildStage = first(
    i1Stages.filter((stage) => stage.kind === 'build'),
    'i1 build stage',
  );

  // i2: build finished, review running, no active job.
  const i2Stages = await db
    .insert(stages)
    .values([
      {
        intentId: i2.id,
        kind: 'build',
        status: 'succeeded',
        startedAt: ago(300 * SECOND),
        finishedAt: ago(250 * SECOND),
      },
      { intentId: i2.id, kind: 'review', status: 'running', startedAt: ago(100 * SECOND) },
    ])
    .returning();
  const i2BuildStage = first(
    i2Stages.filter((stage) => stage.kind === 'build'),
    'i2 build stage',
  );

  const payloadOf = (kind: 'build'): Record<string, unknown> => ({
    kind,
    prompt: 'fixture prompt',
    context: '',
    limits: { timeoutSeconds: 3600 },
    dependsOn: [],
    gateCriteria: [],
  });

  const [i1Job, i2Job] = await db
    .insert(jobs)
    .values([
      {
        intentId: i1.id,
        stageId: i1BuildStage.id,
        runnerId: runnerA.id,
        runtime: 'test',
        status: 'running',
        payload: payloadOf('build'),
        attempt: 1,
        startedAt: ago(120 * SECOND),
      },
      {
        intentId: i2.id,
        stageId: i2BuildStage.id,
        runnerId: runnerB.id,
        runtime: 'test',
        status: 'succeeded',
        payload: payloadOf('build'),
        attempt: 1,
        startedAt: ago(200 * SECOND),
        finishedAt: ago(80 * SECOND),
      },
    ])
    .returning();
  if (i1Job === undefined || i2Job === undefined) throw new Error('i1/i2 job insert returned no row');

  await db.insert(jobs).values({
    intentId: i7.id,
    stageId: null,
    runnerId: runnerB.id,
    runtime: 'test',
    status: 'running',
    payload: payloadOf('build'),
    attempt: 1,
    startedAt: ago(60 * SECOND),
  });

  // i1: findings, artifacts and one open escalation.
  await db.insert(findings).values([
    {
      intentId: i1.id,
      jobId: i1Job.id,
      role: 'verifier',
      class: 'contradiction' as const,
      severity: 'blocking',
      requirement: 'The rollout is not covered by a passing test',
      evidence: 'apps/api/src/read-models/intents.ts:100',
      status: 'open',
    },
    {
      intentId: i1.id,
      jobId: i1Job.id,
      role: 'verifier',
      class: 'missing-evidence',
      severity: 'nit',
      requirement: 'The summary has no runbook link',
      status: 'open',
    },
  ]);
  await db.insert(artifacts).values([
    {
      intentId: i1.id,
      jobId: i1Job.id,
      kind: 'diff_summary:api',
      uri: 'artifact://i1/diff_summary:api',
      meta: { files: [{ path: 'a.ts', additions: 12, deletions: 3 }] },
    },
    {
      intentId: i1.id,
      jobId: i1Job.id,
      kind: 'link:api',
      uri: 'artifact://i1/link:api',
      meta: {
        branch: 'feat/runner',
        commit: 'abc1234',
        prUrl: 'https://github.com/acme/alpha/pull/7',
      },
    },
  ]);
  await db.insert(escalations).values({
    intentId: i1.id,
    stage: 'build',
    question: 'Which environment gets the rollout?',
    context: 'The fixture needs one open escalation.',
    options: [
      { id: 'staging', label: 'Staging' },
      { id: 'production', label: 'Production' },
    ],
    defaultOption: 'staging',
    status: 'open',
    createdAt: ago(200 * SECOND),
  });

  // i6/i7: the runner link schema admits a javascript: url; the read model nulls it.
  await db.insert(artifacts).values([
    {
      intentId: i6.id,
      kind: 'link:api',
      uri: 'artifact://i6/link:api',
      meta: { prUrl: 'javascript:alert(1)' },
    },
    {
      intentId: i7.id,
      kind: 'link:api',
      uri: 'artifact://i7/link:api',
      meta: { prUrl: 'javascript:alert(1)' },
    },
  ]);

  // i1 spec versions: v1 superseded, v2 approved; two requirements each; v2 has two DoD rows.
  const specV1Body = '# Spec v1\n\nSuperseded.';
  const specV2Body = '# Spec v2\n\nApproved.';
  const [specV1, specV2] = await db
    .insert(specs)
    .values([
      {
        intentId: i1.id,
        version: 1,
        bodyMd: specV1Body,
        status: 'superseded',
        sha256: sha256(specV1Body),
        createdAt: ago(400 * SECOND),
      },
      {
        intentId: i1.id,
        version: 2,
        bodyMd: specV2Body,
        status: 'approved',
        sha256: sha256(specV2Body),
        createdAt: ago(350 * SECOND),
      },
    ])
    .returning();
  if (specV1 === undefined || specV2 === undefined) throw new Error('spec insert returned no row');
  const v1Requirements = await db
    .insert(requirements)
    .values([
      { specId: specV1.id, acId: 'AC-1', text: 'First criterion v1', kind: 'functional' },
      { specId: specV1.id, acId: 'AC-2', text: 'Second criterion v1', kind: 'nonfunctional' },
    ])
    .returning();
  const v2Requirements = await db
    .insert(requirements)
    .values([
      { specId: specV2.id, acId: 'AC-1', text: 'First criterion v2', kind: 'functional' },
      { specId: specV2.id, acId: 'AC-2', text: 'Second criterion v2', kind: 'nonfunctional' },
    ])
    .returning();
  if (v1Requirements.length !== 2 || v2Requirements.length !== 2) {
    throw new Error('requirement insert returned fewer rows than expected');
  }
  const v2Ac1 = first(
    v2Requirements.filter((requirement) => requirement.acId === 'AC-1'),
    'v2 AC-1',
  );
  const v2Ac2 = first(
    v2Requirements.filter((requirement) => requirement.acId === 'AC-2'),
    'v2 AC-2',
  );
  await db.insert(dodRows).values([
    {
      requirementId: v2Ac1.id,
      testRef: 'apps/api/test/read-models.test.ts::returns project context with roles and counts',
      probe: null,
    },
    { requirementId: v2Ac2.id, testRef: null, probe: 'pnpm -w typecheck' },
  ]);

  await db.insert(intentMessages).values([
    { intentId: i1.id, role: 'user', body: 'first', createdAt: ago(600 * SECOND) },
    { intentId: i1.id, role: 'assistant', body: 'second', createdAt: ago(500 * SECOND) },
  ]);

  // A.4 memory claims: one per project, gamma/omega ones prove the ACL.
  await db.insert(memoryClaims).values([
    {
      id: randomUUID(),
      projectId: alpha.id,
      key: 'alpha-deploy',
      statement: 'Alpha deployment',
      probe: { type: 'command', spec: 'pnpm -w deploy' },
      expected: 'deploys',
      status: 'fresh',
    },
    {
      id: randomUUID(),
      projectId: beta.id,
      key: 'alpha-beta',
      statement: 'Alpha beta shared',
      probe: { type: 'grep', spec: 'shared' },
      expected: 'shared',
      status: 'fresh',
    },
    {
      id: randomUUID(),
      projectId: gamma.id,
      key: 'alpha-gamma',
      statement: 'Alpha gamma claim',
      probe: { type: 'grep', spec: 'gamma' },
      expected: 'gamma',
      status: 'fresh',
    },
    {
      id: randomUUID(),
      projectId: omega.id,
      key: 'alpha-omega',
      statement: 'Alpha omega claim',
      probe: { type: 'grep', spec: 'omega' },
      expected: 'omega',
      status: 'fresh',
    },
  ]);

  return {
    member,
    alphaOnly,
    admin,
    stranger,
    nobody,
    alpha,
    beta,
    gamma,
    omega,
    alphaWorkspace,
    betaWorkspace,
    gammaWorkspace,
    omegaWorkspace,
    runnerA,
    runnerB,
    runnerC,
    runnerD,
    runnerG,
    runnerO,
    i1,
    i2,
    i3,
    i4,
    i5,
    i6,
    i7,
    i8,
    i9,
    specV2Body,
  };
}

describe.skipIf(!hasDatabase)('read models', () => {
  let harness: Harness;
  let address = '';
  let fixture: Fixture;

  beforeAll(async () => {
    harness = await createHarness({}, { now: () => CLOCK, sseHeartbeatMs: 25 });
    address = await harness.app.listen({ port: 0, host: '127.0.0.1' });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
    fixture = await seedBaseFixture(harness.db);
  });

  const sessionHeaders = async (user: UserRow): Promise<{ cookie: string; origin: string }> =>
    authCookie(await seedSession(harness.db, user.id));

  const get = (headers: { cookie: string; origin: string }, url: string) =>
    harness.app.inject({ method: 'GET', url, headers });

  const setActiveProject = async (userId: string, projectId: string | null): Promise<void> => {
    await harness.db.update(users).set({ activeProjectId: projectId }).where(eq(users.id, userId));
  };

  const findByTitle = (items: readonly IntentSummary[], title: string): IntentSummary => {
    const item = items.find((entry) => entry.title === title);
    if (item === undefined) throw new Error(`intent summary "${title}" is absent`);
    return item;
  };

  it('returns project context with roles and counts', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);

    const baseline = await get(memberHeaders, '/api/me/context');
    expect(baseline.statusCode).toBe(200);
    const context = baseline.json<MeContext>();
    expect(context.projects.map((project) => project.key)).toEqual(['alpha', 'beta']);
    expect(context.projects.map((project) => project.role)).toEqual(['owner', 'editor']);
    expect(context.projects[0]?.counts).toEqual({ intents: 5, openIntents: 2, members: 2, runners: 3, openEscalations: 1 });
    expect(context.projects[1]?.counts).toEqual({ intents: 2, openIntents: 2, members: 2, runners: 2, openEscalations: 0 });
    expect(context.activeProject).toEqual({
      id: context.projects[0]?.id,
      key: 'alpha',
      name: 'Alpha',
      role: 'owner',
    });
    expect(context.user.locale).toBe('ru');
    expect(context.user.theme).toBe('dark');

    await setActiveProject(fixture.member.id, fixture.beta.id);
    const storedBeta = await get(memberHeaders, '/api/me/context');
    expect(storedBeta.json<MeContext>().activeProject?.key).toBe('beta');

    await setActiveProject(fixture.member.id, fixture.gamma.id);
    const storedGamma = await get(memberHeaders, '/api/me/context');
    expect(storedGamma.json<MeContext>().activeProject?.key).toBe('alpha');

    await setActiveProject(fixture.member.id, null);
    const nobodyHeaders = await sessionHeaders(fixture.nobody);
    const nobodyContext = await get(nobodyHeaders, '/api/me/context');
    expect(nobodyContext.statusCode).toBe(200);
    const empty = nobodyContext.json<MeContext>();
    expect(empty.projects).toEqual([]);
    expect(empty.activeProject).toBeNull();
  });

  it('scopes an instance admin to its memberships in context, intents, today, search, notifications', async () => {
    const adminHeaders = await sessionHeaders(fixture.admin);

    const intentsPage = (await get(adminHeaders, '/api/intents')).json<IntentSummaryList>();
    expect(intentsPage.items).toEqual([]);
    const searchResponse = (await get(adminHeaders, '/api/search?q=Alp')).json<SearchResponse>();
    expect(searchResponse.total).toBe(0);
    const inbox = (await get(adminHeaders, '/api/notifications')).json<NotificationList>();
    expect(inbox.items).toEqual([]);
    const today = (await get(adminHeaders, '/api/today')).json<Today>();
    expect(today.project).toBeNull();

    const context = (await get(adminHeaders, '/api/me/context')).json<MeContext>();
    expect(context.projects).toEqual([]);
    expect(context.activeProject).toBeNull();
    expect(context.user.activeProject).toBeNull();

    await setActiveProject(fixture.admin.id, fixture.alpha.id);
    const staleContext = (await get(adminHeaders, '/api/me/context')).json<MeContext>();
    expect(staleContext.activeProject).toBeNull();
    expect(staleContext.user.activeProject).toBeNull();

    await addWorkspaceMember(harness.db, fixture.alphaWorkspace.id, fixture.admin.id, 'viewer');
    const memberPage = (await get(adminHeaders, '/api/intents')).json<IntentSummaryList>();
    expect(new Set(memberPage.items.map((item) => item.project?.key))).toEqual(new Set(['alpha']));
    const memberContext = (await get(adminHeaders, '/api/me/context')).json<MeContext>();
    expect(memberContext.projects.map((project) => ({ key: project.key, role: project.role }))).toEqual([
      { key: 'alpha', role: 'viewer' },
    ]);
    expect(memberContext.activeProject).toEqual({
      id: memberContext.projects[0]?.id,
      key: 'alpha',
      name: 'Alpha',
      role: 'viewer',
    });
    expect(memberContext.user.activeProject).toBe('alpha');
  });

  it('lists intents across exactly the accessible projects', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const memberResponse = await get(memberHeaders, '/api/intents');
    expect(memberResponse.statusCode).toBe(200);
    const memberPage = memberResponse.json<IntentSummaryList>();
    expect(memberPage.items).toHaveLength(7);
    expect(new Set(memberPage.items.map((item) => item.project?.key))).toEqual(new Set(['alpha', 'beta']));
    expect(memberPage.items.some((item) => item.project?.key === 'gamma')).toBe(false);
    expect(memberPage.items.some((item) => item.id === fixture.i9.id)).toBe(false);

    const i1 = findByTitle(memberPage.items, 'Alpha rollout');
    expect(i1.stage?.kind).toBe('build');
    expect(i1.runner?.name).toBe('runner-a');
    expect(i1.elapsedMs).toBe(120_000);
    expect(i1.findings).toEqual({ open: 2, blocking: 1 });
    expect(i1.diff).toEqual({ files: 1, additions: 12, deletions: 3 });

    const i2 = findByTitle(memberPage.items, 'Second intent');
    expect(i2.stage?.kind).toBe('review');
    expect(i2.runner?.name).toBe('runner-b');

    const i6 = findByTitle(memberPage.items, 'Beta intent');
    expect(i6.prUrl).toBeNull();

    const adminHeaders = await sessionHeaders(fixture.admin);
    const adminPage = (await get(adminHeaders, '/api/intents')).json<IntentSummaryList>();
    expect(adminPage.items).toEqual([]);

    const firstPage = (await get(memberHeaders, '/api/intents?limit=2')).json<IntentSummaryList>();
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();
    const cursor = firstPage.nextCursor ?? '';
    const secondPage = (
      await get(memberHeaders, `/api/intents?limit=2&cursor=${encodeURIComponent(cursor)}`)
    ).json<IntentSummaryList>();
    const firstIds = new Set(firstPage.items.map((item) => item.id));
    expect(secondPage.items.length).toBeGreaterThan(0);
    expect(secondPage.items.every((item) => !firstIds.has(item.id))).toBe(true);
  });

  it('returns the priority and the author on every intent summary', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const page = (await get(memberHeaders, '/api/intents')).json<IntentSummaryList>();
    expect(page.items.length).toBeGreaterThan(0);
    for (const item of page.items) {
      expect(['low', 'normal', 'high', 'urgent']).toContain(item.priority);
      expect(item.author.userId).toHaveLength(36);
      expect(item.author.name.length).toBeGreaterThan(0);
      expect(item.author.avatarUrl).toBeNull();
    }
    const rollout = findByTitle(page.items, 'Alpha rollout');
    expect(rollout.priority).toBe('high');
    expect(rollout.author).toEqual({ userId: fixture.member.id, name: 'Member', avatarUrl: null });

    const today = (await get(memberHeaders, '/api/today')).json<Today>();
    const summaries = [...today.requiresYou.awaitingAcceptance, ...today.inMotion];
    expect(summaries.length).toBeGreaterThan(0);
    for (const item of summaries) {
      expect(['low', 'normal', 'high', 'urgent']).toContain(item.priority);
      expect(item.author.userId).toHaveLength(36);
    }
    const todayRollout = today.requiresYou.awaitingAcceptance.find(
      (item) => item.id === fixture.i1.id,
    );
    expect(todayRollout?.priority).toBe('high');
    expect(todayRollout?.author).toEqual({
      userId: fixture.member.id,
      name: 'Member',
      avatarUrl: null,
    });
  });

  it('reads a stored priority outside the scale as normal', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    await harness.db.execute(
      sql`update intents set priority = 'critical' where id = ${fixture.i1.id}`,
    );

    const list = await get(memberHeaders, '/api/intents');
    expect(list.statusCode).toBe(200);
    expect(findByTitle(list.json<IntentSummaryList>().items, 'Alpha rollout').priority).toBe(
      'normal',
    );

    const detail = await get(memberHeaders, `/api/intents/${fixture.i1.id}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json<IntentDetail>().intent.priority).toBe('normal');
  });

  it('filters by project, status and stage and forbids an outsider', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const combined = (
      await get(
        memberHeaders,
        '/api/intents?project=alpha&status=awaiting_acceptance&stage=build',
      )
    ).json<IntentSummaryList>();
    expect(combined.items).toHaveLength(1);
    expect(combined.items[0]?.id).toBe(fixture.i1.id);
    expect(combined.items[0]?.status).toBe('awaiting_acceptance');

    const buildStage = (await get(memberHeaders, '/api/intents?stage=build')).json<IntentSummaryList>();
    expect(buildStage.items).toHaveLength(1);
    expect(buildStage.items[0]?.id).toBe(fixture.i1.id);

    const reviewStage = (await get(memberHeaders, '/api/intents?stage=review')).json<IntentSummaryList>();
    expect(reviewStage.items).toHaveLength(1);
    expect(reviewStage.items[0]?.id).toBe(fixture.i2.id);

    const strangerHeaders = await sessionHeaders(fixture.stranger);
    const outsider = await get(strangerHeaders, '/api/intents?project=alpha');
    expect(outsider.statusCode).toBe(403);
    expect(outsider.json<{ code: string }>().code).toBe('FORBIDDEN');
  });

  it('returns seven accepted-intent days in the profile timezone', async () => {
    await harness.db
      .update(users)
      .set({ timezone: 'Europe/Berlin' })
      .where(eq(users.id, fixture.member.id));
    const memberHeaders = await sessionHeaders(fixture.member);
    const response = await get(memberHeaders, '/api/today');
    expect(response.statusCode).toBe(200);
    const today = response.json<Today>();

    expect(today.project?.key).toBe('alpha');
    expect(today.week.days).toHaveLength(7);
    expect(today.week.days[0]?.date).toBe('2026-11-21');
    expect(today.week.days[6]?.date).toBe('2026-11-27');
    const acceptedByDate = new Map(today.week.days.map((day) => [day.date, day.accepted]));
    expect(acceptedByDate.get('2026-11-26')).toBe(0);
    expect(acceptedByDate.get('2026-11-27')).toBe(2);
    expect(today.week.total).toBe(2);
    // i3 is 2026-11-26T23:30Z = 2026-11-27 00:30 in Berlin, so it lands on day 27.
    expect(today.requiresYou.escalations).toHaveLength(1);
    expect(today.requiresYou.awaitingAcceptance[0]?.id).toBe(fixture.i1.id);
    expect(today.inMotion[0]?.id).toBe(fixture.i2.id);
    expect(today.runners[0]?.name).toBe('runner-a');
    expect(today.runners[0]?.projectKeys).toEqual(['alpha']);
    expect(today.runners.find((runner) => runner.name === 'runner-b')?.projectKeys).toEqual([
      'alpha',
      'beta',
    ]);
  });

  it('returns the intent overview with stages, active job, last event and next', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const response = await get(memberHeaders, `/api/intents/${fixture.i1.id}/overview`);
    expect(response.statusCode).toBe(200);
    const overview = response.json<IntentOverview>();
    expect(overview.stages.map((stage) => stage.kind)).toEqual([
      'intake',
      'spec',
      'spec_critic',
      'plan',
      'build',
    ]);
    expect(overview.activeJob?.status).toBe('running');
    expect(overview.activeJob?.intentTitle).toBe('Alpha rollout');
    expect(overview.lastEvent?.type).toBe('job.updated');
    expect(overview.lastEvent?.at).toBe(overview.activeJob?.startedAt);
    expect(overview.next?.kind).toBe('accept');

    const strangerHeaders = await sessionHeaders(fixture.stranger);
    const forbidden = await get(strangerHeaders, `/api/intents/${fixture.i1.id}/overview`);
    expect(forbidden.statusCode).toBe(403);
  });

  it('returns runner detail with active job and artifacts', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const runnerAResponse = await get(memberHeaders, `/api/runners/${fixture.runnerA.id}`);
    expect(runnerAResponse.statusCode).toBe(200);
    const runnerA = runnerAResponse.json<RunnerDetail>();
    expect(runnerA.ownerName).toBe('Member');
    expect(runnerA.projectKeys).toEqual(['alpha']);
    expect(runnerA.activeJobs.map((job) => job.intentTitle)).toEqual(['Alpha rollout']);
    expect(runnerA.branch).toBe('feat/runner');
    expect(runnerA.commit).toBe('abc1234');
    expect(runnerA.prUrl).toContain('pull/7');
    expect(runnerA.diff.files).toBe(1);
    expect(runnerA.heartbeat.ageMs).toBe(3_000);

    const alphaOnlyHeaders = await sessionHeaders(fixture.alphaOnly);
    const runnerBScoped = (
      await get(alphaOnlyHeaders, `/api/runners/${fixture.runnerB.id}`)
    ).json<RunnerDetail>();
    expect(runnerBScoped.projectKeys).toEqual(['alpha']);
    expect(runnerBScoped.activeJobs).toEqual([]);
    expect(runnerBScoped.lastJob?.intentTitle).toBe('Second intent');
    expect(runnerBScoped.branch).toBeNull();
    expect(runnerBScoped.diff).toEqual({ files: 0, additions: 0, deletions: 0 });
    const scopedJson = JSON.stringify(runnerBScoped);
    expect(scopedJson).not.toContain('"beta"');
    expect(scopedJson).not.toContain('Beta active intent');

    const runnerBVisible = (await get(memberHeaders, `/api/runners/${fixture.runnerB.id}`)).json<RunnerDetail>();
    expect(runnerBVisible.projectKeys).toEqual(['alpha', 'beta']);
    expect(runnerBVisible.activeJobs.map((job) => job.intentTitle)).toEqual(['Beta active intent']);
    expect(runnerBVisible.prUrl).toBeNull();
    expect(runnerBVisible.branch).toBeNull();

    const strangerHeaders = await sessionHeaders(fixture.stranger);
    const forbidden = await get(strangerHeaders, `/api/runners/${fixture.runnerA.id}`);
    expect(forbidden.statusCode).toBe(403);

    const unknown = await get(memberHeaders, '/api/runners/00000000-0000-4000-8000-000000000000');
    expect(unknown.statusCode).toBe(404);
  });

  it('renames a runner for its owner and rejects another member', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const seen: { type: string; projectId: string | null; data?: Record<string, unknown> }[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event));
    try {
      const rename = await harness.app.inject({
        method: 'PATCH',
        url: `/api/runners/${fixture.runnerA.id}`,
        headers: memberHeaders,
        payload: { name: 'renamed-runner' },
      });
      expect(rename.statusCode).toBe(200);
      expect(rename.json<{ name: string }>().name).toBe('renamed-runner');

      const audit = await harness.db.select().from(auditLog).where(eq(auditLog.action, 'runner.rename'));
      expect(audit).toHaveLength(1);
      expect(audit[0]?.target).toBe(fixture.runnerA.id);

      const renamedEvent = seen.find(
        (event) => event.type === 'runner.updated' && event.data?.runnerId === fixture.runnerA.id,
      );
      expect(renamedEvent?.projectId).toBe(fixture.alpha.id);
    } finally {
      unsubscribe();
    }

    const alphaOnlyHeaders = await sessionHeaders(fixture.alphaOnly);
    const forbidden = await harness.app.inject({
      method: 'PATCH',
      url: `/api/runners/${fixture.runnerA.id}`,
      headers: alphaOnlyHeaders,
      payload: { name: 'not-mine' },
    });
    expect(forbidden.statusCode).toBe(403);

    const unknown = await harness.app.inject({
      method: 'PATCH',
      url: '/api/runners/00000000-0000-4000-8000-000000000000',
      headers: memberHeaders,
      payload: { name: 'renamed-unknown' },
    });
    expect(unknown.statusCode).toBe(404);

    const empty = await harness.app.inject({
      method: 'PATCH',
      url: `/api/runners/${fixture.runnerA.id}`,
      headers: memberHeaders,
      payload: { name: '' },
    });
    expect(empty.statusCode).toBe(400);
  });

  it('refuses a rename from an instance admin who is not the owner', async () => {
    const adminHeaders = await sessionHeaders(fixture.admin);
    const response = await harness.app.inject({
      method: 'PATCH',
      url: `/api/runners/${fixture.runnerD.id}`,
      headers: adminHeaders,
      payload: { name: 'admin-renamed' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: 'FORBIDDEN' });
    const [runnerD] = await harness.db
      .select()
      .from(runners)
      .where(eq(runners.id, fixture.runnerD.id));
    expect(runnerD?.name).toBe('alpha-ops');
  });

  it('lists the runners of one project', async () => {
    const alphaOnlyHeaders = await sessionHeaders(fixture.alphaOnly);
    const response = await get(alphaOnlyHeaders, '/api/projects/alpha/runners');
    expect(response.statusCode).toBe(200);
    const list = response.json<RunnerSummaryList>();
    expect(list.items.map((runner) => runner.name).sort()).toEqual(['alpha-ops', 'runner-a', 'runner-b']);
    expect(list.items.map((runner) => runner.id)).toEqual([...list.items.map((runner) => runner.id)].sort());

    const byName = new Map(list.items.map((runner) => [runner.name, runner]));
    expect(byName.get('runner-a')?.projectKeys).toEqual(['alpha']);
    expect(byName.get('runner-b')?.projectKeys).toEqual(['alpha']);
    expect(byName.get('alpha-ops')?.projectKeys).toEqual(['alpha']);
    expect(byName.has('runner-c')).toBe(false);
    for (const runner of list.items) {
      expect(runner).not.toHaveProperty('activeJob');
    }

    const strangerHeaders = await sessionHeaders(fixture.stranger);
    const forbidden = await get(strangerHeaders, '/api/projects/alpha/runners');
    expect(forbidden.statusCode).toBe(403);
  });

  it('returns the owner name, telemetry and adapters in the project runner list', async () => {
    const anton = await seedUser(harness.db, { name: 'Anton' });
    await addWorkspaceMember(harness.db, fixture.alphaWorkspace.id, anton.id, 'viewer');
    const seeded = await seedRunner(harness.db, { ownerUserId: anton.id });
    await bindRunner(harness.db, fixture.alpha.id, seeded.runner.id);
    await harness.db
      .update(runners)
      .set({
        adapters: [{ id: 'cli', label: 'CLI (codex)' }],
        maxConcurrentJobs: 4,
        cpuCores: 8,
        cpuLoadPercent: 42,
        memoryUsedBytes: 8589934592,
        memoryTotalBytes: 17179869184,
      })
      .where(eq(runners.id, seeded.runner.id));

    const antonHeaders = await sessionHeaders(anton);
    const response = await get(antonHeaders, '/api/projects/alpha/runners');
    expect(response.statusCode).toBe(200);
    const list = response.json<RunnerSummaryList>();
    expect(list.items.find((item) => item.id === seeded.runner.id)).toMatchObject({
      ownerName: 'Anton',
      maxConcurrentJobs: 4,
      cpuCores: 8,
      cpuLoadPercent: 42,
      memoryUsedBytes: 8589934592,
      memoryTotalBytes: 17179869184,
      adapters: [{ id: 'cli', label: 'CLI (codex)' }],
      projectKeys: ['alpha'],
    });
  });

  it('persists profile preferences and rejects a foreign active project', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const patch = (payload: Record<string, unknown>) =>
      harness.app.inject({ method: 'PATCH', url: '/api/auth/me', headers: memberHeaders, payload });

    const initial = (await get(memberHeaders, '/api/auth/me')).json<Me>();
    expect(initial.density).toBe('comfortable');

    const updated = await patch({
      locale: 'en',
      theme: 'system',
      density: 'compact',
      timezone: 'Europe/Berlin',
      activeProject: 'beta',
    });
    expect(updated.statusCode).toBe(200);
    const me = updated.json<Me>();
    expect(me.locale).toBe('en');
    expect(me.theme).toBe('system');
    expect(me.density).toBe('compact');
    expect(me.timezone).toBe('Europe/Berlin');
    expect(me.activeProject).toBe('beta');

    const reloaded = (await get(memberHeaders, '/api/auth/me')).json<Me>();
    expect(reloaded.locale).toBe('en');
    expect(reloaded.theme).toBe('system');
    expect(reloaded.density).toBe('compact');
    expect(reloaded.timezone).toBe('Europe/Berlin');
    expect(reloaded.activeProject).toBe('beta');
    const context = (await get(memberHeaders, '/api/me/context')).json<MeContext>();
    expect(context.user.density).toBe('compact');

    const audit = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'user.profile.update'));
    expect(audit.length).toBeGreaterThan(0);

    const invalidDensity = await patch({ density: 'wide' });
    expect(invalidDensity.statusCode).toBe(400);
    const invalidTheme = await patch({ theme: 'neon' });
    expect(invalidTheme.statusCode).toBe(400);
    const invalidTimezone = await patch({ timezone: 'Mars/Phobos' });
    expect(invalidTimezone.statusCode).toBe(400);
    const invalidLocale = await patch({ locale: 'de' });
    expect(invalidLocale.statusCode).toBe(400);
    const empty = await patch({});
    expect(empty.statusCode).toBe(400);

    const foreign = await patch({ activeProject: 'gamma' });
    expect(foreign.statusCode).toBe(403);
    const unknown = await patch({ activeProject: 'nope' });
    expect(unknown.statusCode).toBe(403);
  });

  it('refuses active project for a non-member admin', async () => {
    const adminHeaders = await sessionHeaders(fixture.admin);
    const response = await harness.app.inject({
      method: 'PATCH',
      url: '/api/auth/me',
      headers: adminHeaders,
      payload: { activeProject: 'alpha' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('does not echo a non-member active project in the profile', async () => {
    await setActiveProject(fixture.admin.id, fixture.alpha.id);
    const adminHeaders = await sessionHeaders(fixture.admin);
    const profile = (await get(adminHeaders, '/api/auth/me')).json<Me>();
    expect(profile.activeProject).toBeNull();
  });

  it('pages message history newest first', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const pageOne = (await get(memberHeaders, `/api/intents/${fixture.i1.id}/messages`)).json<IntentMessageList>();
    expect(pageOne.items.map((message) => message.body)).toEqual(['second', 'first']);

    const single = (await get(memberHeaders, `/api/intents/${fixture.i1.id}/messages?limit=1`)).json<IntentMessageList>();
    expect(single.items).toHaveLength(1);
    expect(single.nextCursor).not.toBeNull();
    const cursor = single.nextCursor ?? '';
    const pageTwo = (
      await get(memberHeaders, `/api/intents/${fixture.i1.id}/messages?limit=1&cursor=${encodeURIComponent(cursor)}`)
    ).json<IntentMessageList>();
    expect(pageTwo.items.map((message) => message.body)).toEqual(['first']);

    const empty = (await get(memberHeaders, `/api/intents/${fixture.i2.id}/messages`)).json<IntentMessageList>();
    expect(empty).toEqual({ items: [], nextCursor: null });

    const alphaOnlyHeaders = await sessionHeaders(fixture.alphaOnly);
    expect((await get(alphaOnlyHeaders, `/api/intents/${fixture.i1.id}/messages`)).statusCode).toBe(200);

    const strangerHeaders = await sessionHeaders(fixture.stranger);
    expect((await get(strangerHeaders, `/api/intents/${fixture.i1.id}/messages`)).statusCode).toBe(403);
  });

  it('lists spec versions without bodies', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const response = await get(memberHeaders, `/api/intents/${fixture.i1.id}/spec/versions`);
    expect(response.statusCode).toBe(200);
    const list = response.json<SpecVersionList>();
    expect(list.items.map((version) => version.version)).toEqual([2, 1]);
    const v1 = list.items.find((version) => version.version === 1);
    const v2 = list.items.find((version) => version.version === 2);
    expect(v1?.status).toBe('superseded');
    expect(v2?.requirements).toBe(2);
    expect(v2?.dodRows).toBe(2);
    expect(v2?.sha256).toBe(sha256(fixture.specV2Body));
    expect(v2 === undefined ? true : 'bodyMd' in v2).toBe(false);

    const strangerHeaders = await sessionHeaders(fixture.stranger);
    expect((await get(strangerHeaders, `/api/intents/${fixture.i1.id}/spec/versions`)).statusCode).toBe(403);
  });

  it('searches only accessible entities via trigram', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const search = (headers: { cookie: string; origin: string }, query: string) =>
      harness.app.inject({ method: 'GET', url: `/api/search?q=${encodeURIComponent(query)}`, headers });

    const response = await search(memberHeaders, 'Alp');
    expect(response.statusCode).toBe(200);
    const member = response.json<SearchResponse>();
    expect(Object.keys(member).sort()).toEqual(['intents', 'memory', 'projects', 'query', 'runners', 'total']);
    expect(member.projects[0]?.title).toBe('Alpha');
    expect(member.projects[0]).toMatchObject({ subtitle: 'alpha', projectKey: 'alpha' });
    expect(member.intents.map((hit) => hit.title)).toContain('Alpha rollout');
    expect(member.runners.map((hit) => hit.title)).toEqual(['alpha-ops']);
    expect(member.memory.map((hit) => hit.title).sort()).toEqual(['alpha-beta', 'alpha-deploy']);
    expect(member.runners[0]).toMatchObject({ subtitle: 'online', projectKey: null });
    expect(member.runners[0]?.score).toBeGreaterThan(0);
    const rollout = member.intents.find((hit) => hit.title === 'Alpha rollout');
    expect(rollout).toMatchObject({ subtitle: 'Roll the alpha feature out', projectKey: 'alpha' });
    expect(rollout?.score).toBeGreaterThan(0);
    const betaClaim = member.memory.find((hit) => hit.title === 'alpha-beta');
    expect(betaClaim).toMatchObject({ subtitle: 'Alpha beta shared', projectKey: 'beta' });
    expect(betaClaim?.score).toBeGreaterThan(0);

    const statementOnly = (await search(memberHeaders, 'feature')).json<SearchResponse>();
    expect(statementOnly.intents).toHaveLength(1);
    expect(statementOnly.intents[0]).toMatchObject({
      title: 'Alpha rollout',
      subtitle: 'Roll the alpha feature out',
      projectKey: 'alpha',
    });
    expect(statementOnly.intents[0]?.score).toBeGreaterThan(0);

    // gamma is inaccessible, omega is archived: no entity of either leaks.
    expect(member.projects.map((hit) => hit.title)).not.toContain('Alpha Gamma');
    expect(member.intents.map((hit) => hit.title)).not.toContain('Alpha gamma leak');
    expect(member.runners.map((hit) => hit.title)).not.toContain('alpha-runner-gamma');
    expect(member.memory.map((hit) => hit.title)).not.toContain('alpha-gamma');
    expect(member.projects.map((hit) => hit.title)).not.toContain('Alpha Omega');
    expect(member.intents.map((hit) => hit.title)).not.toContain('Alpha omega archive');
    expect(member.runners.map((hit) => hit.title)).not.toContain('alpha-runner-omega');
    expect(member.memory.map((hit) => hit.title)).not.toContain('alpha-omega');

    const adminHeaders = await sessionHeaders(fixture.admin);
    const adminResponse = await search(adminHeaders, 'Alp');
    expect(adminResponse.statusCode).toBe(200);
    const admin = adminResponse.json<SearchResponse>();
    expect(admin.total).toBe(0);
    expect(admin.projects).toEqual([]);
    expect(admin.intents).toEqual([]);
    expect(admin.runners).toEqual([]);
    expect(admin.memory).toEqual([]);

    // Escaped LIKE metacharacters: two-character queries are admitted by the schema.
    for (const literalQuery of ['a%', '%%', 'a_']) {
      const literal = await search(memberHeaders, literalQuery);
      expect(literal.statusCode).toBe(200);
      expect(literal.json<SearchResponse>().total).toBe(0);
    }
    const percent = await search(memberHeaders, '%');
    expect(percent.statusCode).toBe(400);
    const injection = await search(memberHeaders, "' OR 1=1 --");
    expect(injection.statusCode).toBe(200);
    expect(injection.json<SearchResponse>().total).toBe(0);

    const titleLists = (body: SearchResponse) => ({
      projects: body.projects.map((hit) => hit.title).sort(),
      intents: body.intents.map((hit) => hit.title).sort(),
      runners: body.runners.map((hit) => hit.title).sort(),
      memory: body.memory.map((hit) => hit.title).sort(),
    });
    const padded = await search(memberHeaders, '  Alp  ');
    expect(padded.statusCode).toBe(200);
    expect(padded.json<SearchResponse>().query).toBe('Alp');
    expect(titleLists(padded.json<SearchResponse>())).toEqual(titleLists(member));

    const tooShort = await search(memberHeaders, 'A');
    expect(tooShort.statusCode).toBe(400);

    // 60 extra matching alpha intents must still cap the merged page at the limit.
    await harness.db.insert(intents).values(
      Array.from({ length: 60 }, (_, index) => ({
        projectId: fixture.alpha.id,
        title: `Alpha extra ${String(index)}`,
        statement: `Extra statement ${String(index)}`,
        status: 'draft' as const,
        createdBy: fixture.member.id,
        createdAt: ago(DAY + index * SECOND),
      })),
    );
    const capped = (await search(memberHeaders, 'Alp')).json<SearchResponse>();
    expect(capped.total).toBe(50);
    expect(
      capped.projects.length + capped.intents.length + capped.runners.length + capped.memory.length,
    ).toBe(50);
  });

  it('scopes search to one workspace', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const searchIn = async (workspace: string) =>
      harness.app.inject({
        method: 'GET',
        url: `/api/search?q=Alp&workspace=${workspace}`,
        headers: memberHeaders,
      });

    const alpha = await searchIn('alpha');
    expect(alpha.statusCode).toBe(200);
    const alphaHits = alpha.json<SearchResponse>();
    expect(alphaHits.intents.map((hit) => hit.title)).toContain('Alpha rollout');
    expect(alphaHits.intents.map((hit) => hit.title)).not.toContain('Alpha gamma leak');
    expect(alphaHits.intents.map((hit) => hit.title)).not.toContain('Alpha omega archive');

    const betaHits = (await searchIn('beta')).json<SearchResponse>();
    expect(betaHits.intents.map((hit) => hit.title)).not.toContain('Alpha rollout');

    const gamma = await searchIn('gamma');
    expect(gamma.statusCode).toBe(403);
    expect(gamma.json<{ code: string }>().code).toBe('FORBIDDEN');
  });

  it('groups a null-batch escalation as a one-question decision batch', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const row = first(
      await harness.db
        .insert(escalations)
        .values({
          intentId: fixture.i1.id,
          stage: 'intake',
          question: 'Which environment gets the rollout?',
          context: 'The read model falls back to the row id.',
          options: [
            { id: 'staging', label: 'Staging' },
            { id: 'production', label: 'Production' },
          ],
          defaultOption: 'staging',
          status: 'open',
          batchId: null,
          kind: null,
          createdAt: CLOCK,
        })
        .returning(),
      'null-batch escalation',
    );
    const response = await get(memberHeaders, `/api/intents/${fixture.i1.id}`);
    expect(response.statusCode).toBe(200);
    const detail = response.json<IntentDetail>();
    const found = detail.openEscalations.find((item) => item.id === row.id);
    if (found === undefined) throw new Error('the open escalation is missing');
    expect(found.batchId).toBe(row.id);
    expect(found.kind).toBe('decision');
    expect(found.status).toBe('open');
  });

  it('carries workspaceId and the scope keys and records an anchorless drop decision', async () => {
    const member = await seedUser(harness.db, { name: 'Scope Member' });
    const workspace = await seedWorkspace(harness.db, 'demo-scope', 'Demo Scope');
    const core = first(
      await harness.db
        .insert(projects)
        .values({ key: 'core', name: 'Core', createdBy: member.id, workspaceId: workspace.id })
        .returning(),
      'core scope project',
    );
    const api = first(
      await harness.db
        .insert(projects)
        .values({ key: 'api', name: 'Api', createdBy: member.id, workspaceId: workspace.id })
        .returning(),
      'api scope project',
    );
    await addWorkspaceMember(harness.db, workspace.id, member.id, 'owner');
    const memberHeaders = await sessionHeaders(member);

    const scoped = first(
      await harness.db
        .insert(intents)
        .values({
          projectId: core.id,
          workspaceId: workspace.id,
          title: 'Scoped roll-out',
          statement: 'Roll the scoped feature out',
          status: 'building',
          createdBy: member.id,
        })
        .returning(),
      'scoped intent',
    );
    await harness.db.insert(intentProjects).values([
      { intentId: scoped.id, projectId: core.id, position: 0 },
      { intentId: scoped.id, projectId: api.id, position: 1 },
    ]);
    await harness.db.insert(notifications).values({
      userId: member.id,
      kind: 'escalation',
      sourceId: randomUUID(),
      title: 'Scoped question',
      projectId: core.id,
      intentId: scoped.id,
    });

    const inbox = (await get(memberHeaders, '/api/notifications')).json<NotificationList>();
    const item = inbox.items.find((entry) => entry.intentId === scoped.id);
    expect(item?.workspaceId).toBe(workspace.id);
    expect(item?.projectKeys).toEqual(['core', 'api']);

    const searchResponse = (
      await get(memberHeaders, `/api/search?q=${encodeURIComponent('Scoped')}`)
    ).json<SearchResponse>();
    expect(searchResponse.intents).toHaveLength(1);
    expect(searchResponse.intents[0]?.id).toBe(scoped.id);
    expect(searchResponse.intents[0]?.workspaceId).toBe(workspace.id);
    expect(searchResponse.intents[0]?.projectKeys).toEqual(['core', 'api']);

    const anchorless = first(
      await harness.db
        .insert(intents)
        .values({
          workspaceId: workspace.id,
          title: 'Anchorless drop',
          statement: 'Drop an intent without an anchor project',
          status: 'building',
          createdBy: member.id,
        })
        .returning(),
      'anchorless intent',
    );
    const dropped = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${anchorless.id}/drop`,
      headers: memberHeaders,
      payload: { reason: 'No project fits this intent' },
    });
    expect(dropped.statusCode).toBe(200);
    const [decision] = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.intentId, anchorless.id));
    if (!decision) throw new Error('decision is missing');
    expect(decision.workspaceId).toBe(workspace.id);
    expect(decision.projectId).toBeNull();

    const memoryResponse = await get(memberHeaders, `/api/intents/${anchorless.id}/memory`);
    expect(memoryResponse.statusCode).toBe(200);
    const memory = memoryResponse.json<MemoryBundle>();
    const memoryDecision = memory.decisions.find((entry) => entry.id === decision.id);
    expect(memoryDecision?.workspaceId).toBe(workspace.id);
    expect(memoryDecision?.projectId).toBeNull();
    expect(memoryDecision?.projectKeys).toEqual([]);
  });

  it('does not stream project events to a non-member admin', async () => {
    const adminHeaders = await sessionHeaders(fixture.admin);
    const response = await fetch(`${address}/api/events?project=gamma`, {
      headers: { cookie: adminHeaders.cookie },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('streams all user projects and filters the rest', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const stream = await openEventStream(address, memberHeaders.cookie, {});
    try {
      const alphaEvent = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.alpha.id,
        data: { intentId: fixture.i1.id },
      });
      const betaEvent = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.beta.id,
        data: { intentId: fixture.i6.id },
      });
      const delivered = await stream.readUntil(
        (buffer) => buffer.includes(alphaEvent.id) && buffer.includes(betaEvent.id),
      );
      expect(delivered).toContain(`event: intent.updated\ndata: ${JSON.stringify(alphaEvent)}\n\n`);
      expect(delivered).toContain(`event: intent.updated\ndata: ${JSON.stringify(betaEvent)}\n\n`);

      const gammaEvent = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.gamma.id,
        data: { intentId: fixture.i8.id },
      });
      const afterGamma = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.alpha.id,
        data: { intentId: fixture.i2.id },
      });
      const filtered = await stream.readUntil((buffer) => buffer.includes(afterGamma.id));
      expect(filtered).not.toContain(gammaEvent.id);

      // Removing the beta membership stops beta frames while alpha keeps arriving.
      await harness.db
        .delete(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, fixture.betaWorkspace.id),
            eq(workspaceMembers.userId, fixture.member.id),
          ),
        );
      const betaAfterRemoval = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.beta.id,
        data: { intentId: fixture.i7.id },
      });
      const alphaAfterRemoval = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.alpha.id,
        data: { intentId: fixture.i3.id },
      });
      const afterRemoval = await stream.readUntil((buffer) => buffer.includes(alphaAfterRemoval.id));
      expect(afterRemoval).not.toContain(betaAfterRemoval.id);

      // The project-scoped stream keeps its byte-identical project filter.
      const projectStream = await openEventStream(address, memberHeaders.cookie, { project: 'alpha' });
      try {
        const betaFrame = harness.events.publish({
          type: 'intent.updated',
          projectId: fixture.beta.id,
          data: { intentId: fixture.i6.id },
        });
        const alphaFrame = harness.events.publish({
          type: 'intent.updated',
          projectId: fixture.alpha.id,
          data: { intentId: fixture.i4.id },
        });
        const scoped = await projectStream.readUntil((buffer) => buffer.includes(alphaFrame.id));
        expect(scoped).not.toContain(betaFrame.id);
      } finally {
        projectStream.abort();
      }

      // Replay after lastEventId keeps the user-scope filter.
      const marker = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.alpha.id,
        data: { intentId: fixture.i5.id },
      });
      const hiddenFromReplay = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.gamma.id,
        data: { intentId: fixture.i8.id },
      });
      const replayable = harness.events.publish({
        type: 'intent.updated',
        projectId: fixture.alpha.id,
        data: { intentId: fixture.i2.id },
      });
      const replayStream = await openEventStream(address, memberHeaders.cookie, {
        lastEventId: marker.id,
      });
      try {
        const replayed = await replayStream.readUntil((buffer) => buffer.includes(replayable.id));
        expect(replayed).not.toContain(hiddenFromReplay.id);
      } finally {
        replayStream.abort();
      }

      // Session invalidation closes the stream within one heartbeat.
      const logout = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: memberHeaders,
      });
      expect(logout.statusCode).toBe(200);
      await streamEnded(stream, 1_000);
    } finally {
      stream.abort();
    }
  });

  it('keeps the read models within the query budget', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const budget = async (url: string, minimum: number, maximum: number): Promise<void> => {
      const capture = await captureQueries(harness.pool, () => get(memberHeaders, url));
      expect(capture.result.statusCode).toBe(200);
      expect(capture.count).toBeGreaterThanOrEqual(minimum);
      expect(capture.count).toBeLessThanOrEqual(maximum);
    };

    // 9: the batched scope loader adds the ordered project rows, anchors and workspace keys (+3, not per row).
    await budget('/api/intents', 1, 9);
    // 2: the workspace key is joined into the list instead of one lookup per project.
    await budget('/api/projects', 1, 2);
    // 8: the session, project and membership guards, the anchor and scope branches (+1) and one
    // batched scope load for five intents.
    await budget('/api/projects/alpha/intents', 1, 8);
    // 11: the runner rows resolve their update state against the release pool (AC-RM-14 budget +1).
    // 14: the batched scope loader adds the ordered project rows, anchors and workspace keys (+3, not per row).
    await budget('/api/today', 1, 14);
    await budget('/api/me/context', 1, 5);
    // 8: runner detail now resolves the update state (release pool + last event) for the update cell.
    await budget(`/api/runners/${fixture.runnerA.id}`, 1, 8);
    // 8: the merged session guard touches the session row once per request (AC-RM-14 budget +1).
    // 9: the shared scope-key loader adds one batched query (+1, not per row).
    await budget('/api/search?q=Alp', 1, 9);
    // 22: the Work guards and one aggregate read for the workspace snapshot.
    await budget('/api/workspaces/alpha/work', 1, 24);

    // The control proves the counter is live: two raw statements must count.
    const control = await captureQueries(harness.pool, async () => {
      await harness.pool.query('select 1');
      await harness.pool.query('select 1');
    });
    expect(control.count).toBe(2);
  });

  it('resolves the Today scope and the default timezone', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);

    const explicitBeta = (await get(memberHeaders, '/api/today?project=beta')).json<Today>();
    expect(explicitBeta.project?.key).toBe('beta');

    await setActiveProject(fixture.member.id, fixture.beta.id);
    expect((await get(memberHeaders, '/api/today')).json<Today>().project?.key).toBe('beta');

    await setActiveProject(fixture.member.id, fixture.gamma.id);
    expect((await get(memberHeaders, '/api/today')).json<Today>().project?.key).toBe('alpha');

    await setActiveProject(fixture.member.id, null);
    expect((await get(memberHeaders, '/api/today')).json<Today>().project?.key).toBe('alpha');

    const nobodyHeaders = await sessionHeaders(fixture.nobody);
    const nobodyToday = (await get(nobodyHeaders, '/api/today')).json<Today>();
    expect(nobodyToday.project).toBeNull();
    expect(nobodyToday.requiresYou).toEqual({ escalations: [], awaitingAcceptance: [] });
    expect(nobodyToday.inMotion).toEqual([]);
    expect(nobodyToday.runners).toEqual([]);
    expect(nobodyToday.week.days).toHaveLength(7);
    expect(nobodyToday.week.days.every((day) => day.accepted === 0)).toBe(true);
    expect(nobodyToday.week.total).toBe(0);

    // timezone:null falls back to UTC, where i3 is still on 2026-11-26.
    const utcToday = (await get(memberHeaders, '/api/today')).json<Today>();
    expect(utcToday.week.days.map((day) => day.date)).toEqual([
      '2026-11-21',
      '2026-11-22',
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
    ]);
    const utcAccepted = new Map(utcToday.week.days.map((day) => [day.date, day.accepted]));
    expect(utcAccepted.get('2026-11-26')).toBe(1);
    expect(utcAccepted.get('2026-11-27')).toBe(1);
    expect(utcToday.week.total).toBe(2);

    const forbidden = await get(memberHeaders, '/api/today?project=gamma');
    expect(forbidden.statusCode).toBe(403);
  });

  it('makes the search predicate trigram-indexable', async () => {
    const memberHeaders = await sessionHeaders(fixture.member);
    const capture = await captureQueries(harness.pool, () => get(memberHeaders, '/api/search?q=Alp'));
    expect(capture.result.statusCode).toBe(200);
    const intentsSql = capture.queries
      .map((query) => query.text)
      .find((text) => text.toLowerCase().includes('from "intents"') && text.toLowerCase().includes('ilike'));
    expect(intentsSql).toBeDefined();
    const sqlText = intentsSql ?? '';
    const lower = sqlText.toLowerCase();
    const whereStart = lower.indexOf(' where ');
    const orderStart = lower.indexOf(' order by ');
    expect(whereStart).toBeGreaterThanOrEqual(0);
    expect(orderStart).toBeGreaterThan(whereStart);
    const whereClause = sqlText.slice(whereStart, orderStart).toLowerCase();
    expect(whereClause).toContain('ilike');
    expect(whereClause).not.toContain('similarity(');

    const client = await harness.pool.connect();
    try {
      await client.query('ANALYZE intents');
      await client.query('BEGIN');
      await client.query('SET LOCAL enable_seqscan = off');
      const positive = await client.query<{ 'QUERY PLAN': unknown }>(
        `EXPLAIN (FORMAT JSON)
         SELECT id FROM intents
         WHERE (title ILIKE '%Alp%' ESCAPE '\\' OR statement ILIKE '%Alp%' ESCAPE '\\')
         ORDER BY similarity(title,'Alp') DESC, title, id
         LIMIT 50`,
      );
      const negative = await client.query<{ 'QUERY PLAN': unknown }>(
        `EXPLAIN (FORMAT JSON)
         SELECT id FROM intents
         WHERE title ILIKE '%Alp%' OR similarity(title,'Alp') > 0.1`,
      );
      await client.query('ROLLBACK');
      const positivePlan = JSON.stringify(positive.rows[0]?.['QUERY PLAN']);
      const negativePlan = JSON.stringify(negative.rows[0]?.['QUERY PLAN']);
      expect(positivePlan).toContain('BitmapOr');
      expect(positivePlan).toContain('intents_title_trgm_idx');
      expect(positivePlan).toContain('intents_statement_trgm_idx');
      expect(negativePlan).toContain('Seq Scan');
    } finally {
      client.release();
    }
  });
});
