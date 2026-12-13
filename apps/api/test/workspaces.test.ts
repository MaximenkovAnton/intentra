import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { UpdateWorkspaceInputSchema } from '@intentra/contracts';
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
import { users } from '../src/db/schema.js';

interface WorkspaceDetailBody {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly reservedInteractiveShare: number;
  readonly role: string;
  readonly counts: { readonly projects: number; readonly members: number };
}

interface WorkspaceListBody {
  readonly items: readonly { readonly key: string; readonly name: string; readonly role: string }[];
}

interface MemberListBody {
  readonly items: readonly { readonly userId: string; readonly email: string; readonly role: string }[];
}

interface MemberBody {
  readonly userId: string;
  readonly email: string;
  readonly role: string;
}

interface MeContextBody {
  readonly user: { readonly activeWorkspace: string | null };
  readonly activeWorkspace: { readonly key: string; readonly name: string; readonly role: string } | null;
  readonly workspaces: readonly { readonly key: string; readonly name: string; readonly role: string }[];
}

describe.skipIf(!hasDatabase)('workspaces API', () => {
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

  const sessionFor = async (overrides: { isAdmin?: boolean } = {}) => {
    const user = await seedUser(harness.db, { isAdmin: overrides.isAdmin ?? false });
    return { user, headers: authCookie(await seedSession(harness.db, user.id)) };
  };

  it('lists, creates and reads the workspaces of the caller', async () => {
    const { user: admin, headers: adminHeaders } = await sessionFor({ isAdmin: true });

    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: adminHeaders,
      payload: { key: 'default', name: 'Пространство' },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json<WorkspaceDetailBody>()).toMatchObject({
      key: 'default',
      name: 'Пространство',
      role: 'owner',
      counts: { projects: 0, members: 1 },
    });

    const normal = await sessionFor();
    const deniedCreate = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: normal.headers,
      payload: { key: 'other', name: 'Other' },
    });
    expect(deniedCreate.statusCode).toBe(403);
    expect(deniedCreate.json()).toMatchObject({ code: 'FORBIDDEN' });

    const list = await harness.app.inject({ method: 'GET', url: '/api/workspaces', headers: adminHeaders });
    expect(list.statusCode).toBe(200);
    const items = list.json<WorkspaceListBody>().items;
    expect(items[0]).toMatchObject({ key: 'default', role: 'owner' });
    expect(items).toHaveLength(1);

    const renamed = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/default',
      headers: adminHeaders,
      payload: { name: 'Новое пространство' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<WorkspaceDetailBody>().name).toBe('Новое пространство');

    const members = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/default/members',
      headers: adminHeaders,
    });
    expect(members.statusCode).toBe(200);
    expect(members.json<MemberListBody>().items.map((member) => member.userId)).toEqual([admin.id]);

    const invitee = await seedUser(harness.db, { email: 'invitee@example.com', name: 'Invitee' });
    const invited = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/default/members',
      headers: adminHeaders,
      payload: { email: invitee.email, role: 'editor' },
    });
    expect(invited.statusCode).toBe(201);
    expect(invited.json<MemberBody>()).toMatchObject({ userId: invitee.id, role: 'editor' });

    const afterInvite = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/default/members',
      headers: adminHeaders,
    });
    expect(afterInvite.json<MemberListBody>().items.map((member) => member.role).sort()).toEqual([
      'editor',
      'owner',
    ]);
  });

  it('returns 403 for a non-member workspace', async () => {
    const { headers: adminHeaders } = await sessionFor({ isAdmin: true });
    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: adminHeaders,
      payload: { key: 'default', name: 'Пространство' },
    });
    expect(created.statusCode).toBe(201);

    const { headers: outsiderHeaders } = await sessionFor();
    const existing = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/default',
      headers: outsiderHeaders,
    });
    const missing = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/does-not-exist',
      headers: outsiderHeaders,
    });
    expect(existing.statusCode).toBe(403);
    expect(existing.json()).toMatchObject({ code: 'FORBIDDEN' });
    expect(missing.statusCode).toBe(403);
    expect(existing.json()).toEqual(missing.json());

    const list = await harness.app.inject({ method: 'GET', url: '/api/workspaces', headers: outsiderHeaders });
    expect(list.statusCode).toBe(200);
    expect(list.json<WorkspaceListBody>().items).toEqual([]);

    const deniedPatch = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/default',
      headers: outsiderHeaders,
      payload: { name: 'Hijacked' },
    });
    expect(deniedPatch.statusCode).toBe(403);
    expect(deniedPatch.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('returns 200 with the viewer role and the counts', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const viewer = await seedUser(harness.db, { name: 'Viewer' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
    await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'core', 'Core');
    await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'api', 'API');

    const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));
    const detail = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/demo-ws',
      headers: viewerHeaders,
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json<WorkspaceDetailBody>()).toMatchObject({
      key: 'demo-ws',
      role: 'viewer',
      counts: { projects: 2, members: 2 },
    });

    const outsider = await seedUser(harness.db);
    const outsiderHeaders = authCookie(await seedSession(harness.db, outsider.id));
    const denied = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/demo-ws',
      headers: outsiderHeaders,
    });
    const missing = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/does-not-exist',
      headers: outsiderHeaders,
    });
    expect(denied.statusCode).toBe(403);
    expect(missing.statusCode).toBe(403);
    expect(denied.json()).toEqual(missing.json());
  });

  it('updates the name, the key and the reserved share', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    const headers = authCookie(await seedSession(harness.db, owner.id));

    const renamed = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/demo-ws',
      headers,
      payload: { name: 'Новое пространство' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<WorkspaceDetailBody>().name).toBe('Новое пространство');

    const shared = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/demo-ws',
      headers,
      payload: { reservedInteractiveShare: 35 },
    });
    expect(shared.statusCode).toBe(200);
    expect(shared.json<WorkspaceDetailBody>().reservedInteractiveShare).toBe(35);

    const moved = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/demo-ws',
      headers,
      payload: { key: 'demo-renamed' },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json<WorkspaceDetailBody>()).toMatchObject({
      key: 'demo-renamed',
      name: 'Новое пространство',
      reservedInteractiveShare: 35,
    });

    const newKey = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/demo-renamed',
      headers,
    });
    expect(newKey.statusCode).toBe(200);
    expect(newKey.json<WorkspaceDetailBody>()).toMatchObject({ key: 'demo-renamed', role: 'owner' });

    const oldKey = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/demo-ws',
      headers,
    });
    expect(oldKey.statusCode).toBe(403);

    await seedWorkspace(harness.db, 'taken', 'Taken');
    const collision = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/demo-renamed',
      headers,
      payload: { key: 'taken' },
    });
    expect(collision.statusCode).toBe(409);
    expect(collision.json()).toMatchObject({ code: 'CONFLICT' });

    for (const reservedInteractiveShare of [101, -1]) {
      const rejected = await harness.app.inject({
        method: 'PATCH',
        url: '/api/workspaces/demo-renamed',
        headers,
        payload: { reservedInteractiveShare },
      });
      expect(rejected.statusCode).toBe(400);
      expect(rejected.json()).toMatchObject({ code: 'VALIDATION' });
    }

    expect(Object.keys(UpdateWorkspaceInputSchema.shape)).toEqual([
      'name',
      'key',
      'reservedInteractiveShare',
    ]);
  });

  it('persists the active workspace through PATCH /api/me/context', async () => {
    const user = await seedUser(harness.db, { name: 'Member' });
    const workspace = await seedWorkspace(harness.db, 'default', 'Пространство');
    await addWorkspaceMember(harness.db, workspace.id, user.id, 'owner');
    const headers = authCookie(await seedSession(harness.db, user.id));

    const patched = await harness.app.inject({
      method: 'PATCH',
      url: '/api/me/context',
      headers,
      payload: { workspaceKey: 'default' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json<MeContextBody>()).toMatchObject({ activeWorkspace: { key: 'default' } });

    const context = await harness.app.inject({ method: 'GET', url: '/api/me/context', headers });
    expect(context.statusCode).toBe(200);
    const body = context.json<MeContextBody>();
    expect(body.activeWorkspace).toMatchObject({ key: 'default', role: 'owner' });
    expect(body.user.activeWorkspace).toBe('default');
    expect(body.workspaces).toContainEqual(expect.objectContaining({ key: 'default', role: 'owner' }));

    const outsider = await seedUser(harness.db);
    const outsiderHeaders = authCookie(await seedSession(harness.db, outsider.id));
    const denied = await harness.app.inject({
      method: 'PATCH',
      url: '/api/me/context',
      headers: outsiderHeaders,
      payload: { workspaceKey: 'default' },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('sets the active workspace idempotently', async () => {
    const user = await seedUser(harness.db, { name: 'Member' });
    const workspace = await seedWorkspace(harness.db, 'default', 'Пространство');
    await addWorkspaceMember(harness.db, workspace.id, user.id, 'owner');
    const headers = authCookie(await seedSession(harness.db, user.id));

    const first = await harness.app.inject({
      method: 'PATCH',
      url: '/api/me/context',
      headers,
      payload: { workspaceKey: 'default' },
    });
    expect(first.statusCode).toBe(200);
    const firstBody = first.json<MeContextBody>();
    expect(firstBody.activeWorkspace?.key).toBe('default');

    const [stored] = await harness.db
      .select({ activeWorkspaceId: users.activeWorkspaceId })
      .from(users)
      .where(eq(users.id, user.id));

    const second = await harness.app.inject({
      method: 'PATCH',
      url: '/api/me/context',
      headers,
      payload: { workspaceKey: 'default' },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(firstBody);

    const [after] = await harness.db
      .select({ activeWorkspaceId: users.activeWorkspaceId })
      .from(users)
      .where(eq(users.id, user.id));
    expect(stored?.activeWorkspaceId).toBe(workspace.id);
    expect(after?.activeWorkspaceId).toBe(workspace.id);
  });
});
