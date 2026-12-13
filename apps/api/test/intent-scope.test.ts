import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import { eq } from 'drizzle-orm';
import type {
  Intent,
  IntentDetail,
  IntentOverview,
  IntentSummaryList,
  SearchResponse,
  Today,
} from '@intentra/contracts';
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
import { captureQueries, type QueryCapture } from './query-count.js';
import {
  intentProjects,
  intents,
  jobs,
  projects,
  type ProjectRow,
  type UserRow,
  type WorkspaceRow,
} from '../src/db/schema.js';

interface Session {
  readonly user: UserRow;
  readonly headers: { readonly cookie: string; readonly origin: string };
}

interface ScopeFixture {
  readonly owner: Session;
  readonly editor: Session;
  readonly viewer: Session;
  readonly outsider: Session;
  readonly workspace: WorkspaceRow;
  readonly core: ProjectRow;
  readonly api: ProjectRow;
  readonly web: ProjectRow;
}

const TWELVE_KEYS = [
  'p01',
  'p02',
  'p03',
  'p04',
  'p05',
  'p06',
  'p07',
  'p08',
  'p09',
  'p10',
  'p11',
  'p12',
];

describe.skipIf(!hasDatabase)('intent scope and workspace intent create', () => {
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

  const session = async (overrides: { name?: string } = {}): Promise<Session> => {
    const user = await seedUser(harness.db, overrides);
    return { user, headers: authCookie(await seedSession(harness.db, user.id)) };
  };

  const seedScope = async (): Promise<ScopeFixture> => {
    const owner = await session({ name: 'Owner' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    await addWorkspaceMember(harness.db, workspace.id, owner.user.id, 'owner');
    const core = await seedProjectInWorkspace(harness.db, workspace.id, owner.user.id, 'core', 'Core');
    const api = await seedProjectInWorkspace(harness.db, workspace.id, owner.user.id, 'api', 'API');
    const web = await seedProjectInWorkspace(harness.db, workspace.id, owner.user.id, 'web', 'Web');
    const editor = await session({ name: 'Editor' });
    await addWorkspaceMember(harness.db, workspace.id, editor.user.id, 'editor');
    const viewer = await session({ name: 'Viewer' });
    await addWorkspaceMember(harness.db, workspace.id, viewer.user.id, 'viewer');
    const outsider = await session({ name: 'Outsider' });
    return { owner, editor, viewer, outsider, workspace, core, api, web };
  };

  const intentCount = async (): Promise<number> => (await harness.db.select().from(intents)).length;

  const scopeRowCount = async (): Promise<number> =>
    (await harness.db.select().from(intentProjects)).length;

  const scopeRowsOf = async (
    intentId: string,
  ): Promise<readonly { readonly position: number; readonly key: string }[]> =>
    harness.db
      .select({ position: intentProjects.position, key: projects.key })
      .from(intentProjects)
      .innerJoin(projects, eq(projects.id, intentProjects.projectId))
      .where(eq(intentProjects.intentId, intentId))
      .orderBy(intentProjects.position);

  const createWorkspaceIntent = (
    headers: Session['headers'],
    payload: Record<string, unknown>,
  ): Promise<LightMyRequestResponse> =>
    harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/demo-ws/intents',
      headers,
      payload,
    });

  const listPages = async (
    headers: Session['headers'],
    url: string,
  ): Promise<readonly string[]> => {
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const separator = url.includes('?') ? '&' : '?';
      const suffix: string = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
      const response: LightMyRequestResponse = await harness.app.inject({
        method: 'GET',
        url: `${url}${separator}limit=1${suffix}`,
        headers,
      });
      expect(response.statusCode, response.body).toBe(200);
      const body = response.json<{
        readonly items: readonly { readonly id: string }[];
        readonly nextCursor: string | null;
      }>();
      ids.push(...body.items.map((item) => item.id));
      cursor = body.nextCursor;
    } while (cursor !== null);
    return ids;
  };

  const branchQueries = (
    capture: QueryCapture<unknown>,
  ): {
    readonly anchored: readonly { readonly text: string }[];
    readonly scoped: readonly { readonly text: string }[];
  } => ({
    anchored: capture.queries.filter(
      (query) =>
        query.text.includes('from "intents"') &&
        query.text.includes('"intents"."project_id" = $1'),
    ),
    scoped: capture.queries.filter((query) =>
      query.text.includes(
        'from "intent_projects" inner join "intents" on "intent_projects"."intent_id" = "intents"."id"',
      ),
    ),
  });

  it('stores a three-project scope, seeds the kept route and refuses non-editors', async () => {
    const fixture = await seedScope();

    const viewerAttempt = await createWorkspaceIntent(fixture.viewer.headers, {
      title: 'Viewer attempt',
      statement: 'A viewer cannot create a workspace intent',
      projectKeys: ['core'],
    });
    expect(viewerAttempt.statusCode).toBe(403);
    expect(viewerAttempt.json()).toMatchObject({ code: 'FORBIDDEN' });

    const outsiderAttempt = await createWorkspaceIntent(fixture.outsider.headers, {
      title: 'Outsider attempt',
      statement: 'A non-member cannot create a workspace intent',
      projectKeys: ['core'],
    });
    expect(outsiderAttempt.statusCode).toBe(403);
    expect(outsiderAttempt.json()).toMatchObject({ code: 'FORBIDDEN' });

    expect(await intentCount()).toBe(0);
    expect(await scopeRowCount()).toBe(0);

    const created = await createWorkspaceIntent(fixture.editor.headers, {
      title: 'Three-project scope',
      statement: 'One workspace intent spans the ordered project scope',
      priority: 'normal',
      projectKeys: ['core', 'api', 'web'],
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json<Intent>();
    expect(createdBody).toMatchObject({
      workspaceId: fixture.workspace.id,
      workspaceKey: 'demo-ws',
      projectId: fixture.core.id,
    });
    expect(createdBody.projects.map((project) => project.key)).toEqual(['core', 'api', 'web']);

    const storedRows = await scopeRowsOf(createdBody.id);
    expect(storedRows.map((row) => row.position)).toEqual([0, 1, 2]);
    expect(storedRows.map((row) => row.key)).toEqual(['core', 'api', 'web']);

    const detail = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${createdBody.id}`,
      headers: fixture.viewer.headers,
    });
    expect(detail.statusCode).toBe(200);
    const detailIntent = detail.json<IntentDetail>().intent;
    expect(detailIntent).toMatchObject({
      workspaceId: fixture.workspace.id,
      workspaceKey: 'demo-ws',
      projectId: fixture.core.id,
    });
    expect(detailIntent.projects.map((project) => project.key)).toEqual(['core', 'api', 'web']);

    const list = await harness.app.inject({
      method: 'GET',
      url: '/api/intents',
      headers: fixture.viewer.headers,
    });
    expect(list.statusCode).toBe(200);
    const listed = list
      .json<IntentSummaryList>()
      .items.find((item) => item.id === createdBody.id);
    expect(listed).toMatchObject({
      workspaceId: fixture.workspace.id,
      workspaceKey: 'demo-ws',
      project: { key: 'core', name: 'Core' },
    });
    expect(listed?.projects.map((project) => project.key)).toEqual(['core', 'api', 'web']);

    await harness.db.update(intents).set({ status: 'clarifying' }).where(eq(intents.id, createdBody.id));
    const today = await harness.app.inject({
      method: 'GET',
      url: '/api/today?project=core',
      headers: fixture.viewer.headers,
    });
    expect(today.statusCode).toBe(200);
    const inMotion = today.json<Today>().inMotion.find((item) => item.id === createdBody.id);
    expect(inMotion).toMatchObject({
      workspaceId: fixture.workspace.id,
      workspaceKey: 'demo-ws',
      project: { key: 'core', name: 'Core' },
    });
    expect(inMotion?.projects.map((project) => project.key)).toEqual(['core', 'api', 'web']);

    const kept = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/core/intents',
      headers: fixture.editor.headers,
      payload: {
        title: 'Kept project route',
        statement: 'The kept project route seeds the path project only',
        priority: 'normal',
      },
    });
    expect(kept.statusCode).toBe(201);
    const keptBody = kept.json<Intent>();
    expect(keptBody).toMatchObject({
      workspaceId: fixture.workspace.id,
      projectId: fixture.core.id,
    });
    expect(keptBody.projects.map((project) => project.key)).toEqual(['core']);
    expect(await scopeRowsOf(keptBody.id)).toEqual([{ position: 0, key: 'core' }]);

    expect(await intentCount()).toBe(2);
    expect(await scopeRowCount()).toBe(4);
  });

  it('creates an unseeded intent and puts the scope question first', async () => {
    const fixture = await seedScope();

    const created = await createWorkspaceIntent(fixture.editor.headers, {
      title: 'Unseeded scope intent',
      statement: 'No project is chosen yet',
      priority: 'normal',
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json<Intent>();
    expect(createdBody.workspaceId).toBe(fixture.workspace.id);
    expect(createdBody.workspaceKey).toBe('demo-ws');
    expect(createdBody.projectId).toBeNull();
    expect(createdBody.projects).toEqual([]);

    const list = await harness.app.inject({
      method: 'GET',
      url: '/api/intents',
      headers: fixture.editor.headers,
    });
    expect(list.statusCode).toBe(200);
    const listed = list
      .json<IntentSummaryList>()
      .items.find((item) => item.id === createdBody.id);
    expect(listed).toBeDefined();
    expect(listed?.workspaceId).toBe(fixture.workspace.id);
    expect(listed?.project).toBeNull();
    expect(listed?.projects).toEqual([]);

    const searchResponse = await harness.app.inject({
      method: 'GET',
      url: '/api/search?q=Unseeded',
      headers: fixture.editor.headers,
    });
    expect(searchResponse.statusCode, searchResponse.body).toBe(200);
    const searchBody = searchResponse.json<SearchResponse>();
    expect(searchBody.intents).toHaveLength(1);
    expect(searchBody.intents[0]).toMatchObject({
      id: createdBody.id,
      workspaceId: fixture.workspace.id,
      projectKey: null,
      projectKeys: [],
    });

    const started = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${createdBody.id}/start`,
      headers: fixture.editor.headers,
    });
    expect(started.statusCode).toBe(400);
    expect(started.json()).toMatchObject({ code: 'VALIDATION' });

    const message = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${createdBody.id}/messages`,
      headers: fixture.editor.headers,
      payload: { body: 'Which projects should this intent touch?' },
    });
    expect(message.statusCode, message.body).toBe(201);
    const [discussion] = await harness.db
      .select()
      .from(jobs)
      .where(eq(jobs.intentId, createdBody.id));
    const payload = discussion?.payload ?? {};
    const prompt = payload['prompt'];
    expect(typeof prompt).toBe('string');
    if (typeof prompt !== 'string') throw new Error('the discussion job has no prompt');
    for (const line of [
      '## Workspace projects',
      'Какие проекты затронуть?',
      '- core (Core)',
      '- api (API)',
      '- web (Web)',
    ]) {
      expect(prompt).toContain(line);
    }
    expect(prompt.indexOf('## Workspace projects')).toBeLessThan(
      prompt.indexOf('## Conversation'),
    );

    expect(await scopeRowCount()).toBe(0);
  });

  it('reports no anchor project for an anchorless intent that carries a scope', async () => {
    const fixture = await seedScope();
    const created = await createWorkspaceIntent(fixture.editor.headers, {
      title: 'Scope without anchor',
      statement: 'The scope was decided before the anchor',
      priority: 'normal',
      projectKeys: [],
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json<Intent>();
    await harness.db.insert(intentProjects).values([
      { intentId: createdBody.id, projectId: fixture.api.id, position: 0 },
      { intentId: createdBody.id, projectId: fixture.web.id, position: 1 },
    ]);

    const overview = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${createdBody.id}/overview`,
      headers: fixture.editor.headers,
    });
    expect(overview.statusCode).toBe(200);
    const data = overview.json<IntentOverview>();
    expect(data.project).toBeNull();
    expect(data.projects.map((project) => project.key)).toEqual(['api', 'web']);
  });

  it('lists a scope-only intent in its project list exactly once in keyset order', async () => {
    const fixture = await seedScope();
    const anchored = await createWorkspaceIntent(fixture.editor.headers, {
      title: 'Anchor and scope',
      statement: 'The anchor project is also the first scope project',
      priority: 'normal',
      projectKeys: ['api', 'web'],
    });
    expect(anchored.statusCode).toBe(201);
    const anchoredBody = anchored.json<Intent>();
    const scopeOnly = await createWorkspaceIntent(fixture.editor.headers, {
      title: 'Scope without anchor',
      statement: 'The project list must find the scope row without the anchor',
      priority: 'normal',
      projectKeys: [],
    });
    expect(scopeOnly.statusCode).toBe(201);
    const scopeOnlyBody = scopeOnly.json<Intent>();
    await harness.db.insert(intentProjects).values([
      { intentId: scopeOnlyBody.id, projectId: fixture.api.id, position: 0 },
      { intentId: scopeOnlyBody.id, projectId: fixture.web.id, position: 1 },
    ]);
    await harness.db
      .update(intents)
      .set({ createdAt: new Date('2026-01-02T00:00:00Z') })
      .where(eq(intents.id, anchoredBody.id));
    await harness.db
      .update(intents)
      .set({ createdAt: new Date('2026-01-01T00:00:00Z') })
      .where(eq(intents.id, scopeOnlyBody.id));

    for (const url of ['/api/projects/api/intents', '/api/intents?project=api']) {
      expect(await listPages(fixture.viewer.headers, url)).toEqual([
        anchoredBody.id,
        scopeOnlyBody.id,
      ]);
    }
  });

  it('reads the project list through two index-supported branches', async () => {
    const fixture = await seedScope();
    const created = await createWorkspaceIntent(fixture.editor.headers, {
      title: 'Branch shape',
      statement: 'The list must split the anchor and the scope',
      priority: 'normal',
      projectKeys: ['api'],
    });
    expect(created.statusCode).toBe(201);

    for (const url of ['/api/projects/api/intents', '/api/intents?project=api']) {
      const capture = await captureQueries(harness.pool, () =>
        harness.app.inject({ method: 'GET', url, headers: fixture.viewer.headers }),
      );
      expect(capture.result.statusCode, capture.result.body).toBe(200);
      const { anchored, scoped } = branchQueries(capture);
      expect(anchored, url).toHaveLength(1);
      expect(scoped, url).toHaveLength(1);
      expect(anchored[0]?.text).not.toMatch(/or exists/i);
      expect(scoped[0]?.text).toContain('"intent_projects"."project_id" = $1');
      expect(scoped[0]?.text).toMatch(/"intents"\."project_id" is distinct from \$\d+/);
      expect(
        capture.queries.some((query) => /or exists \(select 1 from intent_projects/i.test(query.text)),
      ).toBe(false);
    }
  });

  it('rejects unknown and foreign keys identically and accepts an uncapped seed', async () => {
    const fixture = await seedScope();
    const foreignWorkspace = await seedWorkspace(harness.db, 'other-ws', 'Other');
    await addWorkspaceMember(harness.db, foreignWorkspace.id, fixture.editor.user.id, 'editor');
    await seedProjectInWorkspace(harness.db, foreignWorkspace.id, fixture.owner.user.id, 'foreign', 'Foreign');

    const seedRequest = (projectKeys: string[]) => ({
      title: 'Seed check',
      statement: 'The seed must name projects of the path workspace',
      priority: 'normal',
      projectKeys,
    });

    const unknown = await createWorkspaceIntent(fixture.editor.headers, seedRequest(['unknown']));
    expect(unknown.statusCode).toBe(403);
    const foreign = await createWorkspaceIntent(fixture.editor.headers, seedRequest(['foreign']));
    expect(foreign.statusCode).toBe(403);
    expect(unknown.json()).toEqual(foreign.json());
    expect(unknown.body).toBe(foreign.body);
    expect(await intentCount()).toBe(0);
    expect(await scopeRowCount()).toBe(0);

    const repeated = await createWorkspaceIntent(
      fixture.editor.headers,
      seedRequest(['core', 'core']),
    );
    expect(repeated.statusCode).toBe(400);
    expect(repeated.json()).toMatchObject({ code: 'VALIDATION' });
    expect(await intentCount()).toBe(0);
    expect(await scopeRowCount()).toBe(0);

    const twelveProjects: ProjectRow[] = [];
    for (const key of TWELVE_KEYS) {
      twelveProjects.push(
        await seedProjectInWorkspace(harness.db, fixture.workspace.id, fixture.owner.user.id, key, key),
      );
    }
    const twelve = await createWorkspaceIntent(fixture.editor.headers, seedRequest(TWELVE_KEYS));
    expect(twelve.statusCode).toBe(201);
    const twelveBody = twelve.json<Intent>();
    expect(twelveBody.projectId).toBe(twelveProjects[0]?.id);
    expect(twelveBody.projects.map((project) => project.key)).toEqual(TWELVE_KEYS);
    const twelveRows = await scopeRowsOf(twelveBody.id);
    expect(twelveRows).toHaveLength(12);
    expect(twelveRows.map((row) => row.position)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(twelveRows.map((row) => row.key)).toEqual(TWELVE_KEYS);

    const empty = await createWorkspaceIntent(fixture.editor.headers, seedRequest([]));
    expect(empty.statusCode).toBe(201);
    const emptyBody = empty.json<Intent>();
    expect(emptyBody.projectId).toBeNull();
    expect(emptyBody.projects).toEqual([]);
    expect(await scopeRowsOf(emptyBody.id)).toEqual([]);

    expect(await intentCount()).toBe(2);
    expect(await scopeRowCount()).toBe(12);
  });

  it('serves an intent written before the re-backfill through the anchor fallback', async () => {
    const fixture = await seedScope();
    const [legacy] = await harness.db
      .insert(intents)
      .values({
        workspaceId: null,
        projectId: fixture.core.id,
        title: 'Legacy anchored intent',
        statement: 'Written before the workspace id backfill',
        priority: 'normal',
        createdBy: fixture.owner.user.id,
      })
      .returning();
    if (legacy === undefined) throw new Error('legacy intent insert returned no row');
    expect(legacy.workspaceId).toBeNull();

    const list = await harness.app.inject({
      method: 'GET',
      url: '/api/intents',
      headers: fixture.owner.headers,
    });
    expect(list.statusCode).toBe(200);
    const listed = list.json<IntentSummaryList>().items.find((item) => item.id === legacy.id);
    expect(listed).toBeDefined();
    expect(listed?.workspaceId).toBe(fixture.workspace.id);
    expect(listed?.workspaceKey).toBe('demo-ws');
    expect(listed?.projects.map((project) => project.key)).toEqual(['core']);

    const started = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${legacy.id}/start`,
      headers: fixture.owner.headers,
    });
    expect(started.statusCode).toBe(200);
    expect(started.json<Intent>().id).toBe(legacy.id);

    expect(await scopeRowsOf(legacy.id)).toEqual([]);
    expect(await scopeRowCount()).toBe(0);
  });
});
