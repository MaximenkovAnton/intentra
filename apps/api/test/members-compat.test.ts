import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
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
import { workspaceMembers } from '../src/db/schema.js';

interface MemberListBody {
  readonly items: readonly {
    readonly userId: string;
    readonly email: string;
    readonly role: string;
  }[];
  readonly nextCursor: string | null;
}

interface OpenApiOperation {
  readonly deprecated?: boolean;
}

interface OpenApiPathItem {
  readonly get?: OpenApiOperation;
  readonly post?: OpenApiOperation;
  readonly delete?: OpenApiOperation;
}

interface OpenApiDocument {
  readonly paths: Record<string, OpenApiPathItem | undefined>;
}

const OPENAPI_PATH = fileURLToPath(
  new URL('../../../packages/contracts/openapi.json', import.meta.url),
);

const membershipsOf = (harness: Harness) =>
  harness.db.select().from(workspaceMembers).orderBy(asc(workspaceMembers.workspaceId), asc(workspaceMembers.userId));

describe.skipIf(!hasDatabase)('deprecated project member routes', () => {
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

  it('serves the project member list read-only and keeps the deprecated writes', async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
    const viewer = await seedUser(harness.db, { email: 'viewer@example.com', name: 'Viewer' });
    const candidate = await seedUser(harness.db, { email: 'candidate@example.com', name: 'Candidate' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'demo', 'Demo project');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
    const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));
    const ownerHeaders = authCookie(await seedSession(harness.db, owner.id));

    const listed = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/demo/members',
      headers: viewerHeaders,
    });
    expect(listed.statusCode).toBe(200);
    const listBody = listed.json<MemberListBody>();
    const expected = (await harness.db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, workspace.id)))
      .map((row) => ({ userId: row.userId, role: row.role }))
      .sort((left, right) => left.userId.localeCompare(right.userId));
    expect(
      listBody.items.map((item) => ({ userId: item.userId, role: item.role })).sort((left, right) =>
        left.userId.localeCompare(right.userId),
      ),
    ).toEqual(expected);

    const before = await membershipsOf(harness);
    const added = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/demo/members',
      headers: ownerHeaders,
      payload: { email: candidate.email, role: 'editor' },
    });
    const removed = await harness.app.inject({
      method: 'DELETE',
      url: `/api/projects/demo/members/${viewer.id}`,
      headers: ownerHeaders,
    });
    expect([added.statusCode, removed.statusCode]).toEqual([403, 403]);
    expect(added.json()).toEqual({ code: 'FORBIDDEN', message: 'Forbidden' });
    expect(removed.json()).toEqual({ code: 'FORBIDDEN', message: 'Forbidden' });
    expect(await membershipsOf(harness)).toEqual(before);

    const document = JSON.parse(readFileSync(OPENAPI_PATH, 'utf8')) as OpenApiDocument;
    const collection = document.paths['/api/projects/{key}/members'];
    const single = document.paths['/api/projects/{key}/members/{userId}'];
    expect({
      list: collection?.get !== undefined,
      post: collection?.post !== undefined,
      postDeprecated: collection?.post?.deprecated,
      remove: single?.delete !== undefined,
      removeDeprecated: single?.delete?.deprecated,
    }).toEqual({
      list: true,
      post: true,
      postDeprecated: true,
      remove: true,
      removeDeprecated: true,
    });
  });
});
