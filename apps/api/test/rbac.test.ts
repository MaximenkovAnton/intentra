import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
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
import { bindRunner, seedRunner } from './release-helpers.js';
import {
  projectRunners,
  projects,
  runners,
  users,
  workspaceMembers,
} from '../src/db/schema.js';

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
    const workspace = await seedWorkspace(harness.db, 'acme', 'Acme');
    const project = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'acme', 'Acme');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
    await addWorkspaceMember(harness.db, workspace.id, editor.id, 'editor');
    return { owner, viewer, editor, outsider, admin, workspace, project };
  };

  const headersFor = async (userId: string) => authCookie(await seedSession(harness.db, userId));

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
    const { workspace } = await setupProject();
    const editor = await seedUser(harness.db, { isAdmin: true, name: 'Admin Editor' });
    const viewer = await seedUser(harness.db, { isAdmin: true, name: 'Admin Viewer' });
    await addWorkspaceMember(harness.db, workspace.id, editor.id, 'editor');
    await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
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
    const { owner, viewer, workspace } = await setupProject();
    const headers = await headersFor(owner.id);
    const list = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/members',
      headers,
    });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ items: { role: string }[] }>().items.map((item) => item.role).sort()).toEqual([
      'editor',
      'owner',
      'viewer',
    ]);

    const before = await harness.db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, workspace.id));
    const deprecatedRemove = await harness.app.inject({
      method: 'DELETE',
      url: `/api/projects/acme/members/${viewer.id}`,
      headers,
    });
    expect(deprecatedRemove.statusCode).toBe(404);
    expect(deprecatedRemove.json()).toMatchObject({ code: 'NOT_FOUND' });
    const deprecatedAdd = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/members',
      headers,
      payload: { email: 'invitee@example.com', role: 'editor' },
    });
    expect(deprecatedAdd.statusCode).toBe(404);
    expect(deprecatedAdd.json()).toMatchObject({ code: 'NOT_FOUND' });
    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, workspace.id)),
    ).toEqual(before);

    const promoted = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/acme/members/${viewer.id}`,
      headers,
      payload: { role: 'editor' },
    });
    expect(promoted.statusCode).toBe(200);
    expect(promoted.json<{ role: string }>().role).toBe('editor');

    const removeViewer = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/acme/members/${viewer.id}`,
      headers,
    });
    expect(removeViewer.statusCode).toBe(204);

    const demoteOwner = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/acme/members/${owner.id}`,
      headers,
      payload: { role: 'editor' },
    });
    expect(demoteOwner.statusCode).toBe(409);
    expect(demoteOwner.json()).toMatchObject({ code: 'CONFLICT' });

    const removeOwner = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/acme/members/${owner.id}`,
      headers,
    });
    expect(removeOwner.statusCode).toBe(409);
    expect(removeOwner.json()).toMatchObject({ code: 'CONFLICT' });

    const addBack = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/acme/members',
      headers,
      payload: { email: viewer.email, role: 'editor' },
    });
    expect(addBack.statusCode).toBe(201);
    expect(addBack.json<{ role: string; userId: string }>()).toMatchObject({
      role: 'editor',
      userId: viewer.id,
    });

    const duplicate = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/acme/members',
      headers,
      payload: { email: viewer.email, role: 'viewer' },
    });
    expect(duplicate.statusCode).toBe(409);

    const unknownEmail = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/acme/members',
      headers,
      payload: { email: 'nobody@example.com', role: 'viewer' },
    });
    expect(unknownEmail.statusCode).toBe(404);
  });

  it('keeps one owner when two owner removals race', async () => {
    const { owner, workspace } = await setupProject();
    const secondOwner = await seedUser(harness.db, { name: 'Second Owner' });
    await addWorkspaceMember(harness.db, workspace.id, secondOwner.id, 'owner');
    const headers = authCookie(await seedSession(harness.db, owner.id));
    const client = await harness.pool.connect();
    const observer = await harness.pool.connect();
    await client.query('begin');
    await client.query('select 1 from workspaces where id = $1 for update', [workspace.id]);
    const removals = Promise.all([
      harness.app.inject({
        method: 'DELETE',
        url: `/api/workspaces/acme/members/${owner.id}`,
        headers,
      }),
      harness.app.inject({
        method: 'DELETE',
        url: `/api/workspaces/acme/members/${secondOwner.id}`,
        headers,
      }),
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
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.role, 'owner')));
    expect(owners).toHaveLength(1);
  });

  it("clears the removed member's active project", async () => {
    const { owner, viewer, workspace, project } = await setupProject();
    await harness.db
      .update(users)
      .set({ activeProjectId: project.id, activeWorkspaceId: workspace.id })
      .where(eq(users.id, viewer.id));
    const headers = authCookie(await seedSession(harness.db, owner.id));
    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/acme/members/${viewer.id}`,
      headers,
    });
    expect(removed.statusCode).toBe(204);
    const [row] = await harness.db.select().from(users).where(eq(users.id, viewer.id));
    expect(row?.activeProjectId).toBeNull();
    expect(row?.activeWorkspaceId).toBeNull();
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
      url: `/api/workspaces/acme/members/${viewer.id}`,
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

  it('widens a workspace member to a project it never joined', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const viewer = await seedUser(harness.db, { name: 'Viewer' });
    const workspace = await seedWorkspace(harness.db, 'acme', 'Acme');
    await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'alpha', 'Alpha');
    await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'beta', 'Beta');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
    const headers = await headersFor(viewer.id);

    const detail = await harness.app.inject({ method: 'GET', url: '/api/projects/beta', headers });
    expect(detail.statusCode).toBe(200);
    expect(detail.json<{ key: string }>().key).toBe('beta');

    const list = await harness.app.inject({ method: 'GET', url: '/api/projects', headers });
    expect(list.statusCode).toBe(200);
    const items = list.json<{ items: { key: string }[] }>().items;
    expect(items.map((item) => item.key).sort()).toEqual(['alpha', 'beta']);

    const context = await harness.app.inject({ method: 'GET', url: '/api/me/context', headers });
    expect(context.statusCode).toBe(200);
    const projects = context.json<{ projects: { key: string; role: string }[] }>().projects;
    expect(projects.map((project) => project.key).sort()).toEqual(['alpha', 'beta']);
    expect(projects.map((project) => project.role)).toEqual(['viewer', 'viewer']);
  });

  it('denies a workspace member a project of another workspace', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const member = await seedUser(harness.db, { name: 'Member' });
    const home = await seedWorkspace(harness.db, 'acme', 'Acme');
    const other = await seedWorkspace(harness.db, 'other', 'Other');
    await seedProjectInWorkspace(harness.db, home.id, owner.id, 'alpha', 'Alpha');
    await seedProjectInWorkspace(harness.db, other.id, owner.id, 'gamma', 'Gamma');
    await addWorkspaceMember(harness.db, home.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, home.id, member.id, 'viewer');
    await addWorkspaceMember(harness.db, other.id, owner.id, 'owner');
    const headers = await headersFor(member.id);

    const foreign = await harness.app.inject({ method: 'GET', url: '/api/projects/gamma', headers });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.json()).toMatchObject({ code: 'FORBIDDEN' });

    const list = await harness.app.inject({ method: 'GET', url: '/api/projects', headers });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ items: { key: string }[] }>().items.map((item) => item.key)).toEqual(['alpha']);

    const context = await harness.app.inject({ method: 'GET', url: '/api/me/context', headers });
    expect(context.statusCode).toBe(200);
    expect(context.json<{ projects: { key: string }[] }>().projects.map((project) => project.key)).toEqual([
      'alpha',
    ]);
  });

  it('denies a non-member and an instance admin without membership', async () => {
    const { outsider, admin } = await setupProject();
    for (const user of [outsider, admin]) {
      const headers = await headersFor(user.id);
      const workspace = await harness.app.inject({ method: 'GET', url: '/api/workspaces/acme', headers });
      expect(workspace.statusCode).toBe(403);
      expect(workspace.json()).toMatchObject({ code: 'FORBIDDEN' });
      const unknownWorkspace = await harness.app.inject({
        method: 'GET',
        url: '/api/workspaces/does-not-exist',
        headers,
      });
      expect(unknownWorkspace.statusCode).toBe(403);
      expect(unknownWorkspace.json()).toEqual(workspace.json());

      const project = await harness.app.inject({ method: 'GET', url: '/api/projects/acme', headers });
      expect(project.statusCode).toBe(403);
      expect(project.json()).toMatchObject({ code: 'FORBIDDEN' });
      const unknownProject = await harness.app.inject({
        method: 'GET',
        url: '/api/projects/does-not-exist',
        headers,
      });
      expect(unknownProject.statusCode).toBe(403);
      expect(unknownProject.json()).toEqual(project.json());
    }
  });

  it('applies the owner, editor and viewer matrix to inherited project access', async () => {
    const { owner, editor, viewer } = await setupProject();
    const ownerHeaders = await headersFor(owner.id);
    const editorHeaders = await headersFor(editor.id);
    const viewerHeaders = await headersFor(viewer.id);
    const intent = { title: 'Matrix intent', statement: 'Prove the inherited matrix' };

    const ownerRename = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/acme',
      headers: ownerHeaders,
      payload: { name: 'Acme Renamed' },
    });
    expect(ownerRename.statusCode).toBe(200);
    const ownerProjectRename = await harness.app.inject({
      method: 'PATCH',
      url: '/api/projects/acme',
      headers: ownerHeaders,
      payload: { name: 'Owner Acme' },
    });
    expect(ownerProjectRename.statusCode).toBe(200);

    const editorIntent = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/intents',
      headers: editorHeaders,
      payload: intent,
    });
    expect(editorIntent.statusCode).toBe(201);
    const editorRename = await harness.app.inject({
      method: 'PATCH',
      url: '/api/projects/acme',
      headers: editorHeaders,
      payload: { name: 'Editor Acme' },
    });
    expect(editorRename.statusCode).toBe(403);

    const viewerRead = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme',
      headers: viewerHeaders,
    });
    expect(viewerRead.statusCode).toBe(200);
    const viewerIntent = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/intents',
      headers: viewerHeaders,
      payload: { title: 'Viewer intent', statement: 'Read only' },
    });
    expect(viewerIntent.statusCode).toBe(403);
    const viewerWorkspaceRename = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/acme',
      headers: viewerHeaders,
      payload: { name: 'Viewer Acme' },
    });
    expect(viewerWorkspaceRename.statusCode).toBe(403);
  });

  it('adds a workspace member and keeps the project member write removed', async () => {
    const { owner, workspace } = await setupProject();
    const invitee = await seedUser(harness.db, { email: 'invitee@example.com', name: 'Invitee' });
    const headers = await headersFor(owner.id);

    const deprecated = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/members',
      headers,
      payload: { email: invitee.email, role: 'editor' },
    });
    expect(deprecated.statusCode).toBe(404);
    expect(deprecated.json()).toMatchObject({ code: 'NOT_FOUND' });
    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, invitee.id)),
        ),
    ).toHaveLength(0);

    const added = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/acme/members',
      headers,
      payload: { email: invitee.email, role: 'editor' },
    });
    expect(added.statusCode).toBe(201);
    expect(added.json<{ userId: string; role: string }>()).toMatchObject({
      userId: invitee.id,
      role: 'editor',
    });

    const rows = await harness.db
      .select()
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, invitee.id)),
      );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: 'editor', direct: true });

    const sameRole = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/acme/members',
      headers,
      payload: { email: invitee.email, role: 'editor' },
    });
    expect(sameRole.statusCode).toBe(409);
    const lowerRole = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/acme/members',
      headers,
      payload: { email: invitee.email, role: 'viewer' },
    });
    expect(lowerRole.statusCode).toBe(409);
    const raised = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/acme/members',
      headers,
      payload: { email: invitee.email, role: 'owner' },
    });
    expect(raised.statusCode).toBe(201);
    expect(raised.json<{ role: string }>().role).toBe('owner');
  });

  it('removes a workspace member from a single-project workspace', async () => {
    const { owner, viewer, workspace, project } = await setupProject();
    await harness.db
      .update(users)
      .set({ activeWorkspaceId: workspace.id, activeProjectId: project.id })
      .where(eq(users.id, viewer.id));
    const headers = await headersFor(owner.id);

    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/acme/members/${viewer.id}`,
      headers,
    });
    expect(removed.statusCode).toBe(204);

    const rows = await harness.db
      .select()
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, viewer.id)),
      );
    expect(rows).toHaveLength(0);
    const [row] = await harness.db.select().from(users).where(eq(users.id, viewer.id));
    expect(row?.activeWorkspaceId).toBeNull();
  });

  it('removes a workspace member from a multi-project workspace', async () => {
    const { owner, workspace } = await setupProject();
    await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'beta', 'Beta');
    const member = await seedUser(harness.db, { name: 'Member' });
    await addWorkspaceMember(harness.db, workspace.id, member.id, 'viewer');
    const headers = await headersFor(owner.id);

    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/acme/members/${member.id}`,
      headers,
    });
    expect(removed.statusCode).toBe(204);

    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, member.id)),
        ),
    ).toHaveLength(0);
    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.role, 'owner'))),
    ).toHaveLength(1);
  });

  it('removes a directly invited workspace member', async () => {
    const { owner, workspace } = await setupProject();
    const member = await seedUser(harness.db, { name: 'Direct Member' });
    await addWorkspaceMember(harness.db, workspace.id, member.id, 'viewer', true);
    const headers = await headersFor(owner.id);

    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/acme/members/${member.id}`,
      headers,
    });
    expect(removed.statusCode).toBe(204);
    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, member.id)),
        ),
    ).toHaveLength(0);
  });
});
