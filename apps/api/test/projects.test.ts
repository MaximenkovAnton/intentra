import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { desc, eq, sql } from 'drizzle-orm';
import { CreateProjectInputSchema, type ProjectRole } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  seedWorkspace,
  type Harness,
} from './harness.js';
import { auditLog, projects, users } from '../src/db/schema.js';
import { encodeCursor } from '../src/pagination.js';

describe.skipIf(!hasDatabase)('projects CRUD and audit', () => {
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

  const uniqueKey = (): string => `ws-${Math.random().toString(36).slice(2, 10)}`;

  const sessionFor = async (options: { isAdmin?: boolean; role?: ProjectRole } = {}) => {
    const user = await seedUser(harness.db, { isAdmin: options.isAdmin ?? false });
    const workspace = await seedWorkspace(harness.db, uniqueKey(), 'Workspace');
    await addWorkspaceMember(harness.db, workspace.id, user.id, options.role ?? 'owner');
    await harness.db.update(users).set({ activeWorkspaceId: workspace.id }).where(eq(users.id, user.id));
    return { user, workspace, cookie: authCookie(await seedSession(harness.db, user.id)) };
  };

  const createProject = async (
    cookie: { cookie: string; origin: string },
    payload: { key: string; name: string; description?: string; workspaceKey?: string },
  ) =>
    harness.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: cookie,
      payload,
    });

  it('creates a project in the caller workspace and audits it', async () => {
    const { user, workspace, cookie } = await sessionFor();
    const response = await createProject(cookie, {
      key: 'intentra',
      name: 'Intentra',
      description: 'Control plane',
    });
    expect(response.statusCode).toBe(201);
    const project = response.json<{
      key: string;
      name: string;
      createdBy: string;
      workspaceId: string;
      archivedAt: null;
    }>();
    expect(project).toMatchObject({
      key: 'intentra',
      name: 'Intentra',
      createdBy: user.id,
      workspaceId: workspace.id,
      archivedAt: null,
    });

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'project.create'))
      .orderBy(desc(auditLog.at));
    expect(audits).toHaveLength(1);
    expect(audits[0]?.actorId).toBe(user.id);
    expect(audits[0]?.target).toBe('intentra');
  });

  it('keeps project keys globally unique across workspaces', async () => {
    const first = await sessionFor();
    const second = await sessionFor();
    const created = await createProject(first.cookie, { key: 'acme', name: 'Acme' });
    expect(created.statusCode).toBe(201);

    const duplicate = await createProject(second.cookie, {
      key: 'acme',
      name: 'Acme elsewhere',
      workspaceKey: second.workspace.key,
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ code: 'CONFLICT' });

    const resolved = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme',
      headers: first.cookie,
    });
    expect(resolved.statusCode).toBe(200);
    expect(resolved.json<{ key: string }>().key).toBe('acme');

    const indexes = await harness.pool.query<{ indexname: string }>(
      "select indexname from pg_indexes where schemaname = 'public' and tablename = 'projects'",
    );
    expect(indexes.rows.map((row) => row.indexname)).toContain('projects_key_uq');
  });

  it('denies project creation to an editor, a viewer and a user without a workspace', async () => {
    const editor = await sessionFor({ role: 'editor' });
    const editorAttempt = await createProject(editor.cookie, { key: 'acme', name: 'Acme' });
    expect(editorAttempt.statusCode).toBe(403);
    expect(editorAttempt.json()).toMatchObject({ code: 'FORBIDDEN' });

    const viewer = await sessionFor({ role: 'viewer' });
    const viewerAttempt = await createProject(viewer.cookie, { key: 'acme', name: 'Acme' });
    expect(viewerAttempt.statusCode).toBe(403);
    expect(viewerAttempt.json()).toMatchObject({ code: 'FORBIDDEN' });

    const homeless = await seedUser(harness.db, { name: 'No Workspace' });
    const homelessCookie = authCookie(await seedSession(harness.db, homeless.id));
    const homelessAttempt = await createProject(homelessCookie, { key: 'beta', name: 'Beta' });
    expect(homelessAttempt.statusCode).toBe(403);
    expect(homelessAttempt.json()).toMatchObject({ code: 'FORBIDDEN' });

    const owner = await sessionFor();
    expect((await createProject(owner.cookie, { key: 'acme', name: 'Acme' })).statusCode).toBe(201);
    const duplicate = await createProject(owner.cookie, { key: 'acme', name: 'Other' });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ code: 'CONFLICT' });

    expect(Object.keys(CreateProjectInputSchema.shape)).toEqual([
      'key',
      'workspaceKey',
      'name',
      'description',
      'repoUrl',
      'defaultBranch',
    ]);
  });

  it('lists projects page by page with a cursor', async () => {
    const { cookie } = await sessionFor();
    for (const key of ['alpha', 'bravo', 'charlie']) {
      const created = await createProject(cookie, { key, name: key });
      expect(created.statusCode).toBe(201);
    }
    const firstPage = await harness.app.inject({
      method: 'GET',
      url: '/api/projects?limit=2',
      headers: cookie,
    });
    expect(firstPage.statusCode).toBe(200);
    const first = firstPage.json<{ items: { key: string }[]; nextCursor: string | null }>();
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();

    const secondPage = await harness.app.inject({
      method: 'GET',
      url: `/api/projects?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
      headers: cookie,
    });
    const second = secondPage.json<{ items: { key: string }[]; nextCursor: string | null }>();
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((item) => item.key).sort()).toEqual([
      'alpha',
      'bravo',
      'charlie',
    ]);
  });

  it('paginates rows created within the same millisecond without losing one', async () => {
    const { user, workspace, cookie } = await sessionFor();
    const createdIds: string[] = [];
    for (const [key, createdAt] of [
      ['alpha', '2026-01-01 00:00:00.123100+00'],
      ['bravo', '2026-01-01 00:00:00.123900+00'],
    ] as const) {
      const [row] = await harness.db
        .insert(projects)
        .values({
          key,
          name: key === 'alpha' ? 'Alpha' : 'Bravo',
          createdBy: user.id,
          workspaceId: workspace.id,
          createdAt: sql`${createdAt}::timestamptz`,
        })
        .returning();
      if (!row) throw new Error(`project ${key}: insert returned no row`);
      createdIds.push(row.id);
    }
    expect(createdIds).toHaveLength(2);
    const first = await harness.app.inject({ method: 'GET', url: '/api/projects?limit=1', headers: cookie });
    const firstPage = first.json<{ items: { key: string }[]; nextCursor: string | null }>();
    expect(firstPage.items.map((item) => item.key)).toEqual(['bravo']);
    expect(firstPage.nextCursor).not.toBeNull();
    const second = await harness.app.inject({
      method: 'GET',
      url: `/api/projects?limit=1&cursor=${encodeURIComponent(firstPage.nextCursor ?? '')}`,
      headers: cookie,
    });
    const secondPage = second.json<{ items: { key: string }[]; nextCursor: string | null }>();
    expect(secondPage.items.map((item) => item.key)).toEqual(['alpha']);
  });

  it('rejects a cursor whose id half is not a UUID with VALIDATION', async () => {
    const { cookie } = await sessionFor();
    const forged = encodeCursor({ createdAt: '2026-01-01T00:00:00.123100Z', id: 'not-a-uuid' });
    const response = await harness.app.inject({
      method: 'GET',
      url: `/api/projects?cursor=${encodeURIComponent(forged)}`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'VALIDATION' });
  });

  it('archives instead of deleting and hides the project from the list', async () => {
    const { cookie } = await sessionFor();
    expect((await createProject(cookie, { key: 'intentra', name: 'Intentra' })).statusCode).toBe(201);
    const archived = await harness.app.inject({
      method: 'DELETE',
      url: '/api/projects/intentra',
      headers: cookie,
    });
    expect(archived.statusCode).toBe(204);

    const [row] = await harness.db.select().from(projects).where(eq(projects.key, 'intentra'));
    expect(row?.archivedAt).toBeInstanceOf(Date);

    const list = await harness.app.inject({ method: 'GET', url: '/api/projects', headers: cookie });
    expect(list.json<{ items: unknown[] }>().items).toHaveLength(0);
    const again = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/intentra',
      headers: cookie,
    });
    expect(again.statusCode).toBe(403);
  });

  it('lists only member projects for an instance admin', async () => {
    const owner = await sessionFor();
    const created = await createProject(owner.cookie, { key: 'acme', name: 'Acme' });
    expect(created.statusCode).toBe(201);
    const { user: admin, cookie: adminCookie } = await sessionFor({ isAdmin: true });
    const emptyList = await harness.app.inject({ method: 'GET', url: '/api/projects', headers: adminCookie });
    expect(emptyList.json<{ items: unknown[] }>().items).toEqual([]);

    const workspaceId = created.json<{ workspaceId: string }>().workspaceId;
    expect(workspaceId).toBe(owner.workspace.id);
    await addWorkspaceMember(harness.db, workspaceId, admin.id, 'viewer');
    const memberList = await harness.app.inject({ method: 'GET', url: '/api/projects', headers: adminCookie });
    expect(memberList.json<{ items: { key: string }[] }>().items.map((item) => item.key)).toEqual(['acme']);
  });
});
