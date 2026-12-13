import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { UpdateMemberInputSchema } from '@intentra/contracts';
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
import { workspaceMembers } from '../src/db/schema.js';

interface RouteCase {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly url: string;
  readonly payload?: Record<string, unknown>;
}

const memberRoutes = (memberId: string): readonly RouteCase[] => [
  { method: 'PATCH', url: '/api/workspaces/demo-ws', payload: { name: 'Renamed' } },
  {
    method: 'POST',
    url: '/api/workspaces/demo-ws/invitations',
    payload: { email: null, role: 'editor' },
  },
  { method: 'GET', url: '/api/workspaces/demo-ws/invitations' },
  { method: 'PATCH', url: `/api/workspaces/demo-ws/members/${memberId}`, payload: { role: 'editor' } },
  { method: 'DELETE', url: `/api/workspaces/demo-ws/members/${memberId}` },
];

const membershipsOf = (harness: Harness, workspaceId: string) =>
  harness.db
    .select()
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.userId));

describe.skipIf(!hasDatabase)('workspace owner-only guards', () => {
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

  it('refuses owner-only workspace mutations to editors, viewers and outsiders and scopes member targets to the path workspace', async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
    const editor = await seedUser(harness.db, { email: 'editor@example.com', name: 'Editor' });
    const viewer = await seedUser(harness.db, { email: 'viewer@example.com', name: 'Viewer' });
    const outsider = await seedUser(harness.db, { email: 'outsider@example.com', name: 'Outsider' });
    const foreign = await seedUser(harness.db, { email: 'foreign@example.com', name: 'Foreign' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    const other = await seedWorkspace(harness.db, 'other-ws', 'Other');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, editor.id, 'editor');
    await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
    await addWorkspaceMember(harness.db, other.id, foreign.id, 'owner');

    const headersFor = async (userId: string) => authCookie(await seedSession(harness.db, userId));
    const ownerHeaders = await headersFor(owner.id);
    const editorHeaders = await headersFor(editor.id);
    const viewerHeaders = await headersFor(viewer.id);
    const outsiderHeaders = await headersFor(outsider.id);

    const before = await membershipsOf(harness, workspace.id);
    const denials: LightMyRequestResponse[] = [];
    for (const headers of [editorHeaders, viewerHeaders, outsiderHeaders]) {
      for (const route of memberRoutes(editor.id)) {
        denials.push(await harness.app.inject({ ...route, headers }));
      }
    }
    expect(denials.map((response) => response.statusCode)).toEqual(
      Array.from({ length: 15 }, () => 403),
    );
    expect(denials.map((response) => response.json<{ code: string }>().code)).toEqual(
      Array.from({ length: 15 }, () => 'FORBIDDEN'),
    );
    expect(await membershipsOf(harness, workspace.id)).toEqual(before);

    const workspacePatch = await harness.app.inject({
      method: 'PATCH',
      url: '/api/workspaces/demo-ws',
      headers: ownerHeaders,
      payload: { name: 'Demo renamed' },
    });
    const invitationPost = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/demo-ws/invitations',
      headers: ownerHeaders,
      payload: { email: null, role: 'editor' },
    });
    const invitationList = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/demo-ws/invitations',
      headers: ownerHeaders,
    });
    const memberPatch = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/demo-ws/members/${viewer.id}`,
      headers: ownerHeaders,
      payload: { role: 'editor' },
    });
    const memberDelete = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/demo-ws/members/${editor.id}`,
      headers: ownerHeaders,
    });
    expect([
      workspacePatch.statusCode,
      invitationPost.statusCode,
      invitationList.statusCode,
      memberPatch.statusCode,
      memberDelete.statusCode,
    ]).toEqual([200, 201, 200, 200, 204]);
    expect(workspacePatch.json<{ name: string }>().name).toBe('Demo renamed');
    expect(memberPatch.json<{ role: string }>().role).toBe('editor');

    const otherBefore = await membershipsOf(harness, other.id);
    const foreignPatch = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/demo-ws/members/${foreign.id}`,
      headers: ownerHeaders,
      payload: { role: 'editor' },
    });
    const foreignDelete = await harness.app.inject({
      method: 'DELETE',
      url: `/api/workspaces/demo-ws/members/${foreign.id}`,
      headers: ownerHeaders,
    });
    expect([foreignPatch.statusCode, foreignDelete.statusCode]).toEqual([404, 404]);
    expect(foreignPatch.json()).toEqual({ code: 'NOT_FOUND', message: 'Member not found' });
    expect(foreignDelete.json()).toEqual({ code: 'NOT_FOUND', message: 'Member not found' });
    expect(await membershipsOf(harness, other.id)).toEqual(otherBefore);
    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, workspace.id)),
    ).not.toContainEqual(expect.objectContaining({ userId: foreign.id }));

    expect(Object.keys(UpdateMemberInputSchema.shape)).toEqual(['role']);
  });
});
