import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import {
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedSession,
  seedUser,
  waitForLockWaiters,
  type Harness,
} from './harness.js';
import { bindRunner, seedRunner } from './release-helpers.js';
import { projectMembers, projectRunners, projects, runners, users } from '../src/db/schema.js';

describe.skipIf(!hasDatabase)('RBAC', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
  });

  const setupProject = async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const viewer = await seedUser(harness.db, { name: 'Viewer' });
    const editor = await seedUser(harness.db, { name: 'Editor' });
    const outsider = await seedUser(harness.db, { name: 'Outsider' });
    const admin = await seedUser(harness.db, { name: 'Admin', isAdmin: true });
    const project = await seedProject(harness.db, owner.id, 'acme');
    await harness.db
      .insert(projectMembers)
      .values({ projectId: project.id, userId: viewer.id, role: 'viewer' });
    await harness.db
      .insert(projectMembers)
      .values({ projectId: project.id, userId: editor.id, role: 'editor' });
    return { owner, viewer, editor, outsider, admin, project };
  };

  it('rejects a cookie-authenticated mutation from a foreign origin', async () => {
    const { owner } = await setupProject();
    const token = await seedSession(harness.db, owner.id);
    const response = await harness.app.inject({
      method: 'PATCH',
      url: '/api/projects/acme',
      headers: { cookie: `intentra_session=${token}`, origin: 'https://evil.example.com' },
      payload: { name: 'CSRF' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lets a viewer read but not mutate', async () => {
    const { viewer } = await setupProject();
    const token = await seedSession(harness.db, viewer.id);
    const read = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme',
      headers: authCookie(token),
    });
    expect(read.statusCode).toBe(200);
    const write = await harness.app.inject({
      method: 'PATCH',
      url: '/api/projects/acme',
      headers: authCookie(token),
      payload: { name: 'Renamed' },
    });
    expect(write.statusCode).toBe(403);
    expect(write.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lets a viewer read sources and study state and lets an editor update sources', async () => {
    const { viewer, editor, project } = await setupProject();
    await harness.db
      .update(projects)
      .set({ repoUrl: 'https://example.com/acme.git' })
      .where(eq(projects.id, project.id));
    const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));

    const sources = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/sources',
      headers: viewerHeaders,
    });
    expect(sources.statusCode).toBe(200);
    expect(sources.json()).toEqual({ mode: 'whole', paths: [] });

    const study = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/study',
      headers: viewerHeaders,
    });
    expect(study.statusCode).toBe(200);
    expect(study.json()).toMatchObject({
      run: { state: 'none' },
      sources: { mode: 'whole', paths: [] },
      runnerOnline: false,
      canRefresh: false,
      refreshBlockedBy: ['no_runner'],
    });

    const denied = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/sources',
      headers: viewerHeaders,
      payload: { paths: ['docs'] },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ code: 'FORBIDDEN' });

    const viewerRefresh = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/study/refresh',
      headers: viewerHeaders,
    });
    expect(viewerRefresh.statusCode).toBe(403);
    expect(viewerRefresh.json()).toMatchObject({ code: 'FORBIDDEN' });

    const editorHeaders = authCookie(await seedSession(harness.db, editor.id));
    const saved = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/sources',
      headers: editorHeaders,
      payload: { paths: ['docs'] },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ mode: 'paths', paths: ['docs'] });

    const editorRefresh = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/study/refresh',
      headers: editorHeaders,
    });
    expect(editorRefresh.statusCode).toBe(201);
    expect(editorRefresh.json<{ intent: { workflowId: string; status: string } }>().intent).toMatchObject({
      workflowId: 'study',
      status: 'clarifying',
    });
  });

  it('requires owner for settings and editor for nothing in this increment', async () => {
    const { editor, owner } = await setupProject();
    const editorToken = await seedSession(harness.db, editor.id);
    const editorPatch = await harness.app.inject({
      method: 'PATCH',
      url: '/api/projects/acme',
      headers: authCookie(editorToken),
      payload: { name: 'Editor rename' },
    });
    expect(editorPatch.statusCode).toBe(403);

    const ownerToken = await seedSession(harness.db, owner.id);
    const ownerPatch = await harness.app.inject({
      method: 'PATCH',
      url: '/api/projects/acme',
      headers: authCookie(ownerToken),
      payload: { name: 'Owner rename' },
    });
    expect(ownerPatch.statusCode).toBe(200);
    expect(ownerPatch.json<{ name: string }>().name).toBe('Owner rename');
  });

  it('answers 403 for a non-member without leaking whether the project exists', async () => {
    const { outsider } = await setupProject();
    const token = await seedSession(harness.db, outsider.id);
    const existing = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme',
      headers: authCookie(token),
    });
    const missing = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/does-not-exist',
      headers: authCookie(token),
    });
    expect(existing.statusCode).toBe(403);
    expect(missing.statusCode).toBe(403);
    expect(existing.json()).toEqual(missing.json());
  });

  it('denies an instance admin a project it does not belong to', async () => {
    const { admin } = await setupProject();
    const token = await seedSession(harness.db, admin.id);
    const existing = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme',
      headers: authCookie(token),
    });
    expect(existing.statusCode).toBe(403);
    expect(existing.json()).toMatchObject({ code: 'FORBIDDEN' });
    const missing = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/does-not-exist',
      headers: authCookie(token),
    });
    expect(missing.statusCode).toBe(403);
    expect(missing.json()).toEqual(existing.json());
    const runnersRoute = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/runners',
      headers: authCookie(token),
    });
    expect(runnersRoute.statusCode).toBe(403);
    expect(runnersRoute.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lets a member instance admin act with its role', async () => {
    const { project } = await setupProject();
    const editor = await seedUser(harness.db, { isAdmin: true, name: 'Admin Editor' });
    const viewer = await seedUser(harness.db, { isAdmin: true, name: 'Admin Viewer' });
    await harness.db.insert(projectMembers).values([
      { projectId: project.id, userId: editor.id, role: 'editor' },
      { projectId: project.id, userId: viewer.id, role: 'viewer' },
    ]);
    const editorHeaders = authCookie(await seedSession(harness.db, editor.id));
    const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));
    const createIntent = async (headers: { cookie: string; origin: string }) =>
      harness.app.inject({
        method: 'POST',
        url: '/api/projects/acme/intents',
        headers,
        payload: { title: 'Member admin intent', statement: 'Act with the project role' },
      });

    expect((await createIntent(editorHeaders)).statusCode).toBe(201);
    const patch = await harness.app.inject({
      method: 'PATCH',
      url: '/api/projects/acme',
      headers: editorHeaders,
      payload: { name: 'Editor admin rename' },
    });
    expect(patch.statusCode).toBe(403);
    expect(patch.json()).toMatchObject({ code: 'FORBIDDEN' });
    expect(
      (await harness.app.inject({ method: 'GET', url: '/api/projects/acme', headers: editorHeaders }))
        .statusCode,
    ).toBe(200);
    expect((await createIntent(viewerHeaders)).statusCode).toBe(403);
  });

  it('lets an owner add and remove members and refuses to remove the last owner', async () => {
    const { owner, viewer, project } = await setupProject();
    const token = await seedSession(harness.db, owner.id);
    const list = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/members',
      headers: authCookie(token),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ items: { role: string }[] }>().items.map((item) => item.role).sort()).toEqual([
      'editor',
      'owner',
      'viewer',
    ]);

    const removeViewer = await harness.app.inject({
      method: 'DELETE',
      url: `/api/projects/acme/members/${viewer.id}`,
      headers: authCookie(token),
    });
    expect(removeViewer.statusCode).toBe(204);

    const removeOwner = await harness.app.inject({
      method: 'DELETE',
      url: `/api/projects/acme/members/${owner.id}`,
      headers: authCookie(token),
    });
    expect(removeOwner.statusCode).toBe(409);
    expect(removeOwner.json()).toMatchObject({ code: 'CONFLICT' });

    const addBack = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/members',
      headers: authCookie(token),
      payload: { email: viewer.email, role: 'editor' },
    });
    expect(addBack.statusCode).toBe(201);
    expect(addBack.json<{ role: string; userId: string }>()).toMatchObject({
      role: 'editor',
      userId: viewer.id,
    });

    const duplicate = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/members',
      headers: authCookie(token),
      payload: { email: viewer.email, role: 'viewer' },
    });
    expect(duplicate.statusCode).toBe(409);

    const unknownEmail = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/members',
      headers: authCookie(token),
      payload: { email: 'nobody@example.com', role: 'viewer' },
    });
    expect(unknownEmail.statusCode).toBe(404);
    expect(project.id).toBeTruthy();
  });

  it('keeps one owner when two owner removals race', async () => {
    const { owner, project } = await setupProject();
    const secondOwner = await seedUser(harness.db, { name: 'Second Owner' });
    await harness.db
      .insert(projectMembers)
      .values({ projectId: project.id, userId: secondOwner.id, role: 'owner' });
    const headers = authCookie(await seedSession(harness.db, owner.id));
    const client = await harness.pool.connect();
    const observer = await harness.pool.connect();
    await client.query('begin');
    await client.query('select 1 from projects where id = $1 for update', [project.id]);
    const removals = Promise.all([
      harness.app.inject({ method: 'DELETE', url: `/api/projects/acme/members/${owner.id}`, headers }),
      harness.app.inject({ method: 'DELETE', url: `/api/projects/acme/members/${secondOwner.id}`, headers }),
    ]);
    try {
      await waitForLockWaiters(observer, 2);
    } finally {
      await client.query('rollback');
      client.release();
      observer.release();
    }
    const responses = await removals;
    expect(responses.map((response) => response.statusCode).sort()).toEqual([204, 409]);
    const owners = await harness.db
      .select()
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.role, 'owner')));
    expect(owners).toHaveLength(1);
  });

  it("clears the removed member's active project", async () => {
    const { owner, viewer, project } = await setupProject();
    await harness.db
      .update(users)
      .set({ activeProjectId: project.id })
      .where(eq(users.id, viewer.id));
    const headers = authCookie(await seedSession(harness.db, owner.id));
    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/projects/acme/members/${viewer.id}`,
      headers,
    });
    expect(removed.statusCode).toBe(204);
    const [row] = await harness.db.select().from(users).where(eq(users.id, viewer.id));
    expect(row?.activeProjectId).toBeNull();
  });

  it("unbinds the removed member's runners from the project", async () => {
    const { owner, viewer, editor, project } = await setupProject();
    const viewerRunner = await seedRunner(harness.db, { ownerUserId: viewer.id });
    const editorRunner = await seedRunner(harness.db, { ownerUserId: editor.id });
    await bindRunner(harness.db, project.id, viewerRunner.runner.id);
    await bindRunner(harness.db, project.id, editorRunner.runner.id);

    const headers = authCookie(await seedSession(harness.db, owner.id));
    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/projects/acme/members/${viewer.id}`,
      headers,
    });
    expect(removed.statusCode).toBe(204);

    const viewerBindings = await harness.db
      .select()
      .from(projectRunners)
      .where(eq(projectRunners.runnerId, viewerRunner.runner.id));
    expect(viewerBindings).toHaveLength(0);
    const editorBindings = await harness.db
      .select()
      .from(projectRunners)
      .where(eq(projectRunners.runnerId, editorRunner.runner.id));
    expect(editorBindings).toHaveLength(1);
    const [runnerRow] = await harness.db
      .select()
      .from(runners)
      .where(eq(runners.id, viewerRunner.runner.id));
    expect(runnerRow?.id).toBe(viewerRunner.runner.id);
  });
});
