import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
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
import { users, workspaceMembers } from '../src/db/schema.js';
import { upsertWorkspaceMember } from '../src/services/workspace-members.js';

const membershipsOf = (harness: Harness, workspaceId: string, userId: string) =>
  harness.db
    .select()
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));

const ownersOf = (harness: Harness, workspaceId: string) =>
  harness.db
    .select()
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, 'owner')));

describe.skipIf(!hasDatabase)('workspace members', () => {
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

  it('refuses to demote or remove the last owner', async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
    const editor = await seedUser(harness.db, { email: 'editor@example.com', name: 'Editor' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, editor.id, 'editor');
    const headers = authCookie(await seedSession(harness.db, owner.id));

    const demote = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/demo-ws/members/${owner.id}`,
      headers,
      payload: { role: 'editor' },
    });
    const remove = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/demo-ws/members/${owner.id}`,
      headers,
    });

    expect([demote.statusCode, remove.statusCode]).toEqual([409, 409]);
    expect(demote.json()).toMatchObject({ code: 'CONFLICT' });
    expect(remove.json()).toMatchObject({ code: 'CONFLICT' });
    const owners = await ownersOf(harness, workspace.id);
    expect(owners).toHaveLength(1);
    expect(owners[0]?.userId).toBe(owner.id);

    const demoteEditor = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/demo-ws/members/${editor.id}`,
      headers,
      payload: { role: 'viewer' },
    });
    const removeEditor = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/demo-ws/members/${editor.id}`,
      headers,
    });
    expect([demoteEditor.statusCode, removeEditor.statusCode]).toEqual([200, 204]);
    expect(demoteEditor.json()).toMatchObject({ userId: editor.id, role: 'viewer' });
    expect(await membershipsOf(harness, workspace.id, editor.id)).toHaveLength(0);
  });

  it('serializes two concurrent owner removals and keeps one owner', async () => {
    const first = await seedUser(harness.db, { email: 'first@example.com', name: 'First' });
    const second = await seedUser(harness.db, { email: 'second@example.com', name: 'Second' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    await addWorkspaceMember(harness.db, workspace.id, first.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, second.id, 'owner');
    const headers = authCookie(await seedSession(harness.db, first.id));

    const holder = await harness.pool.connect();
    const watcher = await harness.pool.connect();
    let pending: Promise<LightMyRequestResponse>[] = [];
    try {
      await holder.query('begin');
      await holder.query('select id from workspaces where id = $1 for update', [workspace.id]);
      pending = [
        harness.app.inject({
          method: 'DELETE',
          url: `/api/workspaces/demo-ws/members/${first.id}`,
          headers,
        }),
        harness.app.inject({
          method: 'DELETE',
          url: `/api/workspaces/demo-ws/members/${second.id}`,
          headers,
        }),
      ];
      await waitForLockWaiters(watcher, 2);
    } finally {
      await holder.query('rollback');
      holder.release();
      watcher.release();
    }
    const responses = await Promise.all(pending);

    expect(responses.map((response) => response.statusCode).sort((a, b) => a - b)).toEqual([204, 409]);
    const owners = await ownersOf(harness, workspace.id);
    expect(owners).toHaveLength(1);
    expect(
      await harness.db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspace.id)),
    ).toHaveLength(1);
  });

  it("clears the removed member's active context", async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
    const member = await seedUser(harness.db, { email: 'member@example.com', name: 'Member' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    const project = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'demo', 'Demo project');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, member.id, 'viewer');
    await harness.db
      .update(users)
      .set({ activeProjectId: project.id, activeWorkspaceId: workspace.id })
      .where(eq(users.id, member.id));
    const headers = authCookie(await seedSession(harness.db, owner.id));

    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/demo-ws/members/${member.id}`,
      headers,
    });

    expect(removed.statusCode).toBe(204);
    const [after] = await harness.db.select().from(users).where(eq(users.id, member.id));
    expect(after?.activeProjectId).toBeNull();
    expect(after?.activeWorkspaceId).toBeNull();
    expect(await membershipsOf(harness, workspace.id, member.id)).toHaveLength(0);
  });

  it('returns only kind and member from the member upsert', async () => {
    const invited = await seedUser(harness.db, { email: 'invited@example.com', name: 'Invited' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');

    const result = await upsertWorkspaceMember(harness.db, {
      workspaceId: workspace.id,
      userId: invited.id,
      role: 'editor',
      direct: true,
    });
    expect(Object.keys(result)).toEqual(['kind', 'member']);
    expect('created' in result).toBe(false);
    if (result.kind !== 'member') throw new Error('upsert returned a conflict for a new member');
    expect(result.member).toMatchObject({
      workspaceId: workspace.id,
      userId: invited.id,
      role: 'editor',
      direct: true,
    });

    const conflict = await upsertWorkspaceMember(harness.db, {
      workspaceId: workspace.id,
      userId: invited.id,
      role: 'viewer',
      direct: true,
    });
    expect(conflict).toEqual({ kind: 'conflict' });
    expect('created' in conflict).toBe(false);
    expect(
      await harness.db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspace.id)),
    ).toHaveLength(1);
  });
});
