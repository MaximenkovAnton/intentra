import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, desc, eq } from 'drizzle-orm';
import { PROTOCOL_VERSION } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedSession,
  seedUser,
  sha256,
  type Harness,
} from './harness.js';
import { MANIFEST, SIGNATURE, bindRunner, seedRunner } from './release-helpers.js';
import {
  artifacts,
  auditLog,
  intents,
  jobs,
  projectRunners,
  projects,
  releases,
  runnerRegistrationTokens,
  runners,
  workspaceMembers,
} from '../src/db/schema.js';

describe.skipIf(!hasDatabase)('runner registry', () => {
  let harness: Harness;
  const queries: string[] = [];

  beforeAll(async () => {
    harness = await createHarness({}, { queryLog: (query) => queries.push(query) });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
  });

  const setup = async () => {
    const admin = await seedUser(harness.db, { isAdmin: true, name: 'Admin' });
    const project = await seedProject(harness.db, admin.id, 'acme');
    const cookie = authCookie(await seedSession(harness.db, admin.id));
    return { admin, project, cookie };
  };

  const createRegistrationToken = async (cookie: Record<string, string>): Promise<string> => {
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/runners/registration-token',
      headers: cookie,
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ token: string }>().token;
  };

  const register = async (registrationToken: string, name = 'laptop') =>
    harness.app.inject({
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

  it('issues a one-time registration token and stores only its hash', async () => {
    const { cookie } = await setup();
    const token = await createRegistrationToken(cookie);
    const rows = await harness.db.select().from(runnerRegistrationTokens);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(sha256(token));
    expect(rows[0]?.tokenHash).not.toBe(token);
    expect(rows[0]?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(rows[0]?.usedAt).toBeNull();
  });

  it('registers a runner once, returns the token once and stores only its hash', async () => {
    const { admin, cookie } = await setup();
    const registrationToken = await createRegistrationToken(cookie);
    const response = await register(registrationToken);
    expect(response.statusCode).toBe(201);
    const body = response.json<{ runnerId: string; token: string }>();
    expect(body.token).toHaveLength(43);

    const [runner] = await harness.db.select().from(runners).where(eq(runners.id, body.runnerId));
    expect(runner?.tokenHash).toBe(sha256(body.token));
    expect(runner?.tokenHash).not.toBe(body.token);
    expect(runner?.ownerUserId).toBe(admin.id);
    expect(runner?.status).toBe('offline');

    const bindings = await harness.db
      .select()
      .from(projectRunners)
      .where(eq(projectRunners.runnerId, body.runnerId));
    expect(bindings).toHaveLength(0);

    const second = await register(registrationToken);
    expect(second.statusCode).toBe(401);
    expect(second.json()).toMatchObject({ code: 'AUTH_REQUIRED' });

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'runner.register'))
      .orderBy(desc(auditLog.at));
    expect(audits).toHaveLength(1);
  });

  it('rejects expired or forged registration tokens', async () => {
    const { cookie } = await setup();
    const registrationToken = await createRegistrationToken(cookie);
    await harness.db
      .update(runnerRegistrationTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    const expired = await register(registrationToken);
    expect(expired.statusCode).toBe(401);
    const forged = await register('not-a-token');
    expect(forged.statusCode).toBe(401);
  });

  it('refuses registration with a token issued by a removed member', async () => {
    const { admin, project, cookie } = await setup();
    const second = await seedUser(harness.db, { name: 'Second Owner' });
    await addWorkspaceMember(harness.db, project.workspaceId, second.id, 'owner');
    const secondCookie = authCookie(await seedSession(harness.db, second.id));
    const token1 = await createRegistrationToken(cookie);

    const deprecated = await harness.app.inject({
      method: 'DELETE',
      url: `/api/projects/acme/members/${admin.id}`,
      headers: secondCookie,
    });
    expect(deprecated.statusCode).toBe(404);
    expect(deprecated.json()).toMatchObject({ code: 'NOT_FOUND' });
    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, project.workspaceId),
            eq(workspaceMembers.userId, admin.id),
          ),
        ),
    ).toHaveLength(1);

    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/acme/members/${admin.id}`,
      headers: secondCookie,
    });
    expect(removed.statusCode).toBe(204);

    const rejected = await register(token1);
    expect(rejected.statusCode).toBe(401);
    expect(rejected.json()).toEqual({
      code: 'AUTH_REQUIRED',
      message: 'Invalid or expired registration token',
    });
    expect(await harness.db.select().from(runners)).toHaveLength(0);
    expect(await harness.db.select().from(projectRunners)).toHaveLength(0);

    const token2 = await createRegistrationToken(secondCookie);
    const accepted = await register(token2);
    expect(accepted.statusCode).toBe(201);
    const created = (await harness.db.select().from(runners)).at(0);
    expect(created?.ownerUserId).toBe(second.id);
    expect(await harness.db.select().from(projectRunners)).toHaveLength(0);
  });

  it('lists runners for project members only', async () => {
    const { project, cookie } = await setup();
    const registrationToken = await createRegistrationToken(cookie);
    const registered = await register(registrationToken);
    expect(registered.statusCode).toBe(201);
    const adminList = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: cookie });
    expect(adminList.statusCode).toBe(200);
    expect(adminList.json<{ items: { name: string }[] }>().items.map((item) => item.name)).toEqual(['laptop']);

    const outsider = await seedUser(harness.db);
    const outsiderCookie = authCookie(await seedSession(harness.db, outsider.id));
    const outsiderList = await harness.app.inject({
      method: 'GET',
      url: '/api/runners',
      headers: outsiderCookie,
    });
    expect(outsiderList.json<{ items: unknown[] }>().items).toHaveLength(0);
    expect(project.id).toBeTruthy();
  });

  it('lists a runner for a project member who does not own it', async () => {
    const runnerOwner = await seedUser(harness.db, { name: 'Runner Owner' });
    const project = await seedProject(harness.db, runnerOwner.id, 'acme');
    const runner = await seedRunner(harness.db, { ownerUserId: runnerOwner.id });
    await bindRunner(harness.db, project.id, runner.runner.id);
    const member = await seedUser(harness.db, { name: 'Member' });
    await addWorkspaceMember(harness.db, project.workspaceId, member.id, 'editor');
    const memberCookie = authCookie(await seedSession(harness.db, member.id));

    const listed = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: memberCookie });
    expect(listed.statusCode).toBe(200);
    expect(listed.json<{ items: { id: string }[] }>().items.map((item) => item.id)).toEqual([
      runner.runner.id,
    ]);
  });

  it('hides a runner bound only to an archived project from its member', async () => {
    const runnerOwner = await seedUser(harness.db, { name: 'Runner Owner' });
    const project = await seedProject(harness.db, runnerOwner.id, 'acme');
    await harness.db.update(projects).set({ archivedAt: new Date() }).where(eq(projects.id, project.id));
    const runner = await seedRunner(harness.db, { ownerUserId: runnerOwner.id });
    await bindRunner(harness.db, project.id, runner.runner.id);
    const member = await seedUser(harness.db, { name: 'Member' });
    await addWorkspaceMember(harness.db, project.workspaceId, member.id, 'viewer');

    const ownerCookie = authCookie(await seedSession(harness.db, runnerOwner.id));
    const ownerList = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: ownerCookie });
    expect(ownerList.json<{ items: { id: string }[] }>().items.map((item) => item.id)).toEqual([
      runner.runner.id,
    ]);

    const memberCookie = authCookie(await seedSession(harness.db, member.id));
    const memberList = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: memberCookie });
    expect(memberList.statusCode).toBe(200);
    expect(memberList.json<{ items: unknown[] }>().items).toEqual([]);
  });

  it('hides runners from a non-member admin and shows an owned runner to its owner', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    const boundRunner = await seedRunner(harness.db, { ownerUserId: owner.id });
    await bindRunner(harness.db, project.id, boundRunner.runner.id);

    const admin = await seedUser(harness.db, { isAdmin: true, name: 'Admin' });
    const adminCookie = authCookie(await seedSession(harness.db, admin.id));
    const hiddenList = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: adminCookie });
    expect(hiddenList.statusCode).toBe(200);
    expect(hiddenList.json<{ items: unknown[] }>().items).toEqual([]);
    const hiddenDetail = await harness.app.inject({
      method: 'GET',
      url: `/api/runners/${boundRunner.runner.id}`,
      headers: adminCookie,
    });
    expect(hiddenDetail.statusCode).toBe(403);

    const owned = await seedRunner(harness.db, { ownerUserId: admin.id });
    const ownedList = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: adminCookie });
    expect(ownedList.json<{ items: { id: string }[] }>().items.map((item) => item.id)).toEqual([
      owned.runner.id,
    ]);
    const ownedDetail = await harness.app.inject({
      method: 'GET',
      url: `/api/runners/${owned.runner.id}`,
      headers: adminCookie,
    });
    expect(ownedDetail.statusCode).toBe(200);
    expect(ownedDetail.json<{ projectKeys: string[] }>().projectKeys).toEqual([]);
  });

  it('lists an owned runner bound to a foreign project without its key or jobs', async () => {
    const outsider = await seedUser(harness.db, { name: 'Outsider' });
    const beta = await seedProject(harness.db, outsider.id, 'beta');
    const admin = await seedUser(harness.db, { isAdmin: true, name: 'Admin' });
    const runner = await seedRunner(harness.db, { ownerUserId: admin.id });
    await bindRunner(harness.db, beta.id, runner.runner.id);

    const intent = await harness.db
      .insert(intents)
      .values({
        projectId: beta.id,
        title: 'Beta private intent',
        statement: 'The beta project is foreign to the runner owner.',
        status: 'building',
        createdBy: outsider.id,
      })
      .returning();
    const intentRow = intent[0];
    if (!intentRow) throw new Error('beta intent insert returned no row');
    const job = await harness.db
      .insert(jobs)
      .values({
        intentId: intentRow.id,
        stageId: null,
        runnerId: runner.runner.id,
        runtime: 'test',
        status: 'running',
        payload: {
          kind: 'build',
          prompt: 'fixture prompt',
          context: '',
          limits: { timeoutSeconds: 3600 },
          dependsOn: [],
          gateCriteria: [],
        },
        attempt: 1,
        startedAt: new Date(),
      })
      .returning();
    const jobRow = job[0];
    if (!jobRow) throw new Error('beta job insert returned no row');
    await harness.db.insert(artifacts).values([
      {
        intentId: intentRow.id,
        jobId: jobRow.id,
        kind: 'link:api',
        uri: 'artifact://beta/link:api',
        meta: { branch: 'feat/beta-private', commit: 'abc1234', prUrl: 'https://github.com/acme/beta/pull/1' },
      },
      {
        intentId: intentRow.id,
        jobId: jobRow.id,
        kind: 'diff_summary:api',
        uri: 'artifact://beta/diff_summary:api',
        meta: { files: [{ path: 'beta.ts', additions: 9, deletions: 2 }] },
      },
    ]);

    const adminCookie = authCookie(await seedSession(harness.db, admin.id));
    const detail = await harness.app.inject({
      method: 'GET',
      url: `/api/runners/${runner.runner.id}`,
      headers: adminCookie,
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json<{
      projectKeys: string[];
      activeJobs: unknown[];
      lastJob: unknown;
      branch: unknown;
      commit: unknown;
      prUrl: unknown;
      diff: { files: number; additions: number; deletions: number };
    }>();
    expect(body.projectKeys).toEqual([]);
    expect(body.activeJobs).toEqual([]);
    expect(body.lastJob).toBeNull();
    expect(body.branch).toBeNull();
    expect(body.commit).toBeNull();
    expect(body.prUrl).toBeNull();
    expect(body.diff).toEqual({ files: 0, additions: 0, deletions: 0 });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('"beta"');
    expect(serialized).not.toContain('Beta private intent');

    const outsiderCookie = authCookie(await seedSession(harness.db, outsider.id));
    const memberDetail = await harness.app.inject({
      method: 'GET',
      url: `/api/runners/${runner.runner.id}`,
      headers: outsiderCookie,
    });
    expect(memberDetail.statusCode).toBe(200);
    const memberBody = memberDetail.json<{
      projectKeys: string[];
      activeJobs: { intentTitle: string }[];
    }>();
    expect(memberBody.projectKeys).toEqual(['beta']);
    expect(memberBody.activeJobs.map((job) => job.intentTitle)).toEqual(['Beta private intent']);
  });

  it('lists every active job of a runner in the detail and none in the list summaries', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    const runner = await seedRunner(harness.db, { ownerUserId: owner.id });
    await bindRunner(harness.db, project.id, runner.runner.id);
    const payload = {
      kind: 'build',
      prompt: 'fixture prompt',
      context: '',
      limits: { timeoutSeconds: 3600 },
      dependsOn: [],
      gateCriteria: [],
    };
    const [firstIntent, secondIntent] = await harness.db
      .insert(intents)
      .values([
        { projectId: project.id, title: 'First intent', statement: 'first', status: 'building', createdBy: owner.id },
        { projectId: project.id, title: 'Second intent', statement: 'second', status: 'building', createdBy: owner.id },
      ])
      .returning();
    if (firstIntent === undefined || secondIntent === undefined) {
      throw new Error('intent insert returned no row');
    }
    await harness.db.insert(jobs).values([
      {
        intentId: firstIntent.id,
        stageId: null,
        runnerId: runner.runner.id,
        runtime: 'test',
        status: 'running',
        payload,
        attempt: 1,
        startedAt: new Date(Date.now() - 60_000),
      },
      {
        intentId: secondIntent.id,
        stageId: null,
        runnerId: runner.runner.id,
        runtime: 'test',
        status: 'running',
        payload,
        attempt: 1,
        startedAt: new Date(),
      },
    ]);

    const cookie = authCookie(await seedSession(harness.db, owner.id));
    const list = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: cookie });
    expect(list.statusCode).toBe(200);
    const [summary] = list.json<{ items: Record<string, unknown>[] }>().items;
    expect(summary).toBeDefined();
    expect(summary).not.toHaveProperty('activeJob');
    expect(summary).not.toHaveProperty('activeJobs');

    const detail = await harness.app.inject({
      method: 'GET',
      url: `/api/runners/${runner.runner.id}`,
      headers: cookie,
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json<{ activeJobs: { intentTitle: string }[] }>();
    expect(body.activeJobs.map((job) => job.intentTitle)).toEqual(['Second intent', 'First intent']);
  });

  it('returns the owner name, caller-visible projects and reported telemetry in the global list', async () => {
    const anton = await seedUser(harness.db, { name: 'Anton' });
    const alpha = await seedProject(harness.db, anton.id, 'alpha');
    const outsider = await seedUser(harness.db, { name: 'Outsider' });
    const beta = await seedProject(harness.db, outsider.id, 'beta');

    const visible = await seedRunner(harness.db, { ownerUserId: anton.id });
    await bindRunner(harness.db, alpha.id, visible.runner.id);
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
      .where(eq(runners.id, visible.runner.id));
    const [alphaIntent] = await harness.db
      .insert(intents)
      .values({
        projectId: alpha.id,
        title: 'Хранить интенты',
        statement: 'The runner shows its active job.',
        status: 'building',
        createdBy: anton.id,
      })
      .returning();
    if (!alphaIntent) throw new Error('alpha intent insert returned no row');
    await harness.db.insert(jobs).values({
      intentId: alphaIntent.id,
      stageId: null,
      runnerId: visible.runner.id,
      runtime: 'test',
      status: 'running',
      payload: {
        kind: 'build',
        prompt: 'fixture prompt',
        context: '',
        limits: { timeoutSeconds: 3600 },
        dependsOn: [],
        gateCriteria: [],
      },
      attempt: 1,
      startedAt: new Date(),
    });

    const foreign = await seedRunner(harness.db, { ownerUserId: anton.id });
    await bindRunner(harness.db, beta.id, foreign.runner.id);
    const [betaIntent] = await harness.db
      .insert(intents)
      .values({
        projectId: beta.id,
        title: 'Beta private intent',
        statement: 'The beta project is foreign to the runner owner.',
        status: 'building',
        createdBy: outsider.id,
      })
      .returning();
    if (!betaIntent) throw new Error('beta intent insert returned no row');
    await harness.db.insert(jobs).values({
      intentId: betaIntent.id,
      stageId: null,
      runnerId: foreign.runner.id,
      runtime: 'test',
      status: 'running',
      payload: {
        kind: 'build',
        prompt: 'fixture prompt',
        context: '',
        limits: { timeoutSeconds: 3600 },
        dependsOn: [],
        gateCriteria: [],
      },
      attempt: 1,
      startedAt: new Date(),
    });

    const cookie = authCookie(await seedSession(harness.db, anton.id));
    const response = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: cookie });
    expect(response.statusCode).toBe(200);
    const items = response.json<{
      items: {
        id: string;
        ownerName: string;
        projectKeys: string[];
        maxConcurrentJobs: number | null;
        cpuCores: number | null;
        cpuLoadPercent: number | null;
        memoryUsedBytes: number | null;
        memoryTotalBytes: number | null;
        adapters: { id: string; label: string }[];
      }[];
    }>().items;
    expect(items).toHaveLength(2);
    expect(items.find((item) => item.id === visible.runner.id)).toMatchObject({
      ownerName: 'Anton',
      projectKeys: ['alpha'],
      maxConcurrentJobs: 4,
      cpuCores: 8,
      cpuLoadPercent: 42,
      memoryUsedBytes: 8589934592,
      memoryTotalBytes: 17179869184,
      adapters: [{ id: 'cli', label: 'CLI (codex)' }],
    });
    expect(items.find((item) => item.id === foreign.runner.id)).toMatchObject({
      projectKeys: [],
    });
    const serialized = JSON.stringify(items);
    expect(serialized).not.toContain('"beta"');
    expect(serialized).not.toContain('Beta private intent');
  });

  it('lists runners without a per-runner releases query', async () => {
    const { admin, cookie } = await setup();
    await harness.db.insert(releases).values({
      version: '0.2.0',
      channel: 'stable',
      protocolVersion: PROTOCOL_VERSION,
      manifest: MANIFEST,
      signature: SIGNATURE,
      notes: '',
      publishedAt: new Date('2026-11-27T18:00:00Z'),
    });
    const plain = await seedRunner(harness.db, { ownerUserId: admin.id, version: '0.1.0' });
    const pinned = await seedRunner(harness.db, { ownerUserId: admin.id, version: '0.1.0' });
    await harness.db.update(runners).set({ pinnedVersion: '0.2.0' }).where(eq(runners.id, pinned.runner.id));
    const disabled = await seedRunner(harness.db, { ownerUserId: admin.id, version: '0.1.0' });
    await harness.db.update(runners).set({ autoUpdate: false }).where(eq(runners.id, disabled.runner.id));

    queries.length = 0;
    const response = await harness.app.inject({ method: 'GET', url: '/api/runners', headers: cookie });
    expect(response.statusCode).toBe(200);
    expect(queries.filter((query) => query.includes('from "releases"'))).toHaveLength(1);

    const items = response.json<{
      items: {
        id: string;
        latestVersion: string | null;
        updateAvailable: boolean;
        autoUpdate: boolean;
        pinnedVersion: string | null;
      }[];
    }>().items;
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get(plain.runner.id)).toMatchObject({
      latestVersion: '0.2.0',
      updateAvailable: true,
      autoUpdate: true,
    });
    expect(byId.get(pinned.runner.id)).toMatchObject({
      latestVersion: '0.2.0',
      updateAvailable: true,
      pinnedVersion: '0.2.0',
    });
    expect(byId.get(disabled.runner.id)).toMatchObject({
      latestVersion: '0.2.0',
      updateAvailable: false,
      autoUpdate: false,
    });
  });

  it('paginates runners with the shared opaque cursor encoding', async () => {
    const { cookie } = await setup();
    for (const name of ['alpha', 'bravo', 'charlie']) {
      const registered = await register(await createRegistrationToken(cookie), name);
      expect(registered.statusCode).toBe(201);
    }
    const first = await harness.app.inject({
      method: 'GET',
      url: '/api/runners?limit=2',
      headers: cookie,
    });
    expect(first.statusCode).toBe(200);
    const firstPage = first.json<{ items: { id: string }[]; nextCursor: string | null }>();
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();
    expect(firstPage.nextCursor).not.toBe(firstPage.items[1]?.id);

    const second = await harness.app.inject({
      method: 'GET',
      url: `/api/runners?limit=2&cursor=${encodeURIComponent(firstPage.nextCursor ?? '')}`,
      headers: cookie,
    });
    const secondPage = second.json<{ items: { id: string }[]; nextCursor: string | null }>();
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.nextCursor).toBeNull();
    expect(new Set([...firstPage.items, ...secondPage.items].map((runner) => runner.id))).toHaveLength(3);
  });

  it('rotates and revokes the runner token and audits both', async () => {
    const { cookie } = await setup();
    const registrationToken = await createRegistrationToken(cookie);
    const registered = await register(registrationToken);
    const runnerId = registered.json<{ runnerId: string }>().runnerId;

    const rotated = await harness.app.inject({
      method: 'POST',
      url: `/api/runners/${runnerId}/rotate-token`,
      headers: cookie,
    });
    expect(rotated.statusCode).toBe(200);
    const newToken = rotated.json<{ token: string }>().token;
    const [rotatedRow] = await harness.db.select().from(runners).where(eq(runners.id, runnerId));
    expect(rotatedRow?.tokenHash).toBe(sha256(newToken));

    const revoked = await harness.app.inject({
      method: 'DELETE',
      url: `/api/runners/${runnerId}`,
      headers: cookie,
    });
    expect(revoked.statusCode).toBe(204);
    const [revokedRow] = await harness.db.select().from(runners).where(eq(runners.id, runnerId));
    expect(revokedRow?.status).toBe('revoked');
    expect(revokedRow?.revokedAt).toBeInstanceOf(Date);

    const rotateRevoked = await harness.app.inject({
      method: 'POST',
      url: `/api/runners/${runnerId}/rotate-token`,
      headers: cookie,
    });
    expect(rotateRevoked.statusCode).toBe(409);

    const actions = await harness.db
      .select({ action: auditLog.action })
      .from(auditLog)
      .orderBy(desc(auditLog.at));
    expect(actions.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'runner.registration_token.create',
        'runner.register',
        'runner.rotate_token',
        'runner.revoke',
      ]),
    );
  });

  it('refuses a registration token for a non-owner', async () => {
    await setup();
    const outsider = await seedUser(harness.db);
    const outsiderCookie = authCookie(await seedSession(harness.db, outsider.id));
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/runners/registration-token',
      headers: outsiderCookie,
    });
    expect(response.statusCode).toBe(403);
  });
});
