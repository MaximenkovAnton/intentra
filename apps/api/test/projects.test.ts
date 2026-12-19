import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  CreateProjectInputSchema,
  IntentCardSchema,
  JobPayloadSchema,
  type Project,
  type ProjectRole,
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
  type Harness,
} from './harness.js';
import {
  agents,
  artifacts,
  auditLog,
  escalations,
  intents,
  jobs,
  memoryClaims,
  projectRunners,
  projects,
  runners,
  stages,
  users,
} from '../src/db/schema.js';
import { INTENT_CARD } from './fixtures.js';
import { submitIntentCard, type IntentDeps } from '../src/intents/service.js';
import { encodeCursor } from '../src/pagination.js';
import { createLogger } from '../src/logger.js';
import { onJobResult } from '../src/orchestrator/flow.js';
import type { OrchestratorDeps } from '../src/orchestrator/jobs.js';
import { StudyClaimsError, type StudyClaimsClient } from '../src/study/claims-client.js';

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

  const intentDeps = (): IntentDeps => ({
    db: harness.db,
    events: harness.events,
    memory: harness.memory,
    now: harness.now,
  });

  const studyOf = async (projectId: string) => {
    const rows = await harness.db
      .select()
      .from(intents)
      .where(and(eq(intents.projectId, projectId), eq(intents.workflowId, 'study')));
    expect(rows).toHaveLength(1);
    const study = rows[0];
    if (!study) throw new Error('study intent missing');
    return study;
  };

  it('creates one study intent without intake and keeps intake on a hand-made research intent', async () => {
    const { user, cookie } = await sessionFor();
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));
    const created = await createProject(cookie, {
      key: 'intentra',
      name: 'Intentra',
      repoUrl: 'https://example.com/intentra.git',
    });
    expect(created.statusCode).toBe(201);
    const project = created.json<{ id: string }>();
    unsubscribe();

    const allIntents = await harness.db.select().from(intents).where(eq(intents.projectId, project.id));
    expect(allIntents).toHaveLength(1);
    const study = await studyOf(project.id);
    expect(study.status).toBe('clarifying');
    expect(study.createdBy).toBe(user.id);
    expect(study.title).toContain('Intentra');
    expect(study.statement).toContain('Intentra');

    const studyStages = await harness.db.select().from(stages).where(eq(stages.intentId, study.id));
    expect(studyStages.map((row) => row.kind)).toEqual(['research']);
    expect(studyStages[0]?.status).toBe('pending');

    const studyJobs = await harness.db.select().from(jobs).where(eq(jobs.intentId, study.id));
    expect(studyJobs).toHaveLength(1);
    const job = studyJobs[0];
    if (!job) throw new Error('study job missing');
    const payload = JobPayloadSchema.parse(job.payload);
    expect(payload.kind).toBe('research');
    expect(payload.isolation).toBe('shared');
    expect(payload.dependsOn).toEqual([]);
    expect(payload.gateCriteria).toEqual([]);
    expect(payload.limits.timeoutSeconds).toBe(3600);
    expect(payload.prompt).toContain('Intentra');
    expect(payload.prompt).toContain('https://example.com/intentra.git');
    expect(payload.prompt).toContain('submit_study');
    expect(seen).toEqual(expect.arrayContaining(['intent.updated', 'stage.updated', 'job.updated']));

    const studyEscalations = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, study.id));
    expect(studyEscalations).toEqual([]);
    expect(await harness.db.select().from(memoryClaims)).toEqual([]);
    const [audit] = await harness.db.select().from(auditLog).where(eq(auditLog.action, 'study.create'));
    expect(audit).toMatchObject({ actorId: user.id, target: 'intentra' });
    expect(audit?.meta).toMatchObject({ intentId: study.id });

    const handMade = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/intentra/intents',
      headers: cookie,
      payload: { title: 'Hand-made research', statement: 'A research intent a person creates' },
    });
    expect(handMade.statusCode).toBe(201);
    const handMadeId = handMade.json<{ id: string }>().id;
    const [handMadeRow] = await harness.db.select().from(intents).where(eq(intents.id, handMadeId));
    if (!handMadeRow) throw new Error('hand-made intent missing');
    await submitIntentCard(intentDeps(), { kind: 'user', id: user.id }, handMadeRow, {
      ...INTENT_CARD,
      kind: 'research',
    });
    const started = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${handMadeId}/start`,
      headers: cookie,
    });
    expect(started.statusCode).toBe(200);
    const handMadeStages = await harness.db.select().from(stages).where(eq(stages.intentId, handMadeId));
    expect(handMadeStages.map((row) => row.kind)).toEqual(['intake']);
  });

  it('attaches the resolved research agent to the study job', async () => {
    const { cookie } = await sessionFor();
    await harness.db.insert(agents).values({
      slug: 'study-agent',
      title: 'Study Agent',
      goal: 'Record source-linked claims.',
      stages: ['research'],
    });
    const created = await createProject(cookie, {
      key: 'intentra',
      name: 'Intentra',
      repoUrl: 'https://example.com/intentra.git',
    });
    expect(created.statusCode).toBe(201);
    const project = created.json<{ id: string }>();
    const study = await studyOf(project.id);
    const [job] = await harness.db.select().from(jobs).where(eq(jobs.intentId, study.id));
    if (!job) throw new Error('study job missing');
    const payload = JobPayloadSchema.parse(job.payload);
    expect(payload.agent).toEqual({ slug: 'study-agent', title: 'Study Agent' });
    expect(payload.prompt).toContain('You are Study Agent (study-agent)');
    expect(payload.prompt).toContain('Record source-linked claims.');
  });

  it('prefills the study card with kind research and no open questions', async () => {
    const { cookie } = await sessionFor();
    const created = await createProject(cookie, {
      key: 'intentra',
      name: 'Intentra',
      repoUrl: 'https://example.com/intentra.git',
    });
    expect(created.statusCode).toBe(201);
    const project = created.json<{ id: string }>();
    const study = await studyOf(project.id);
    const [artifact] = await harness.db
      .select()
      .from(artifacts)
      .where(and(eq(artifacts.intentId, study.id), eq(artifacts.kind, 'intent_card')));
    expect(artifact).toBeDefined();
    const card = IntentCardSchema.parse(artifact?.meta);
    expect(card.kind).toBe('research');
    expect(card.openQuestions).toEqual([]);
    expect(card.purpose.length).toBeGreaterThan(0);
    expect(card.expectedOutcome.length).toBeGreaterThan(0);
    expect(card.alternatives.length).toBeGreaterThan(0);
    expect(card.objective).toContain('Intentra');
    expect(card.objective).toContain('https://example.com/intentra.git');
    const studyStages = await harness.db.select().from(stages).where(eq(stages.intentId, study.id));
    expect(studyStages.map((row) => row.kind)).toEqual(['research']);
  });

  it('fails the study stage without a job when the project has no repository', async () => {
    const { cookie } = await sessionFor();
    const created = await createProject(cookie, { key: 'plain', name: 'Plain' });
    expect(created.statusCode).toBe(201);
    const project = created.json<{ id: string }>();
    const study = await studyOf(project.id);
    const [stage] = await harness.db.select().from(stages).where(eq(stages.intentId, study.id));
    expect(stage).toMatchObject({
      kind: 'research',
      status: 'failed',
      error: 'the project has no repository',
    });
    const studyJobs = await harness.db.select().from(jobs).where(eq(jobs.intentId, study.id));
    expect(studyJobs).toEqual([]);
    const [artifact] = await harness.db
      .select()
      .from(artifacts)
      .where(and(eq(artifacts.intentId, study.id), eq(artifacts.kind, 'intent_card')));
    const card = IntentCardSchema.parse(artifact?.meta);
    expect(card.objective).toContain('Plain');
    expect(card.objective).not.toContain('http');
  });

  it('creates the project and records a failed study when claim writes are rejected', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-reject-'));
    const rejecting: StudyClaimsClient = {
      create: async () => {
        throw new StudyClaimsError('the internal memory claims API rejected the memory token (401)');
      },
      markStale: async () => {
        throw new StudyClaimsError('the internal memory claims API rejected the memory token (401)');
      },
    };
    const isolated = await createHarness({}, { studyClaims: () => rejecting });
    try {
      await resetDatabase(isolated.db);
      await writeFile(join(repo, 'README.md'), '# Acme\n');
      const user = await seedUser(isolated.db, { name: 'Owner' });
      const workspace = await seedWorkspace(isolated.db, 'acme', 'Acme');
      await addWorkspaceMember(isolated.db, workspace.id, user.id, 'owner');
      await isolated.db
        .update(users)
        .set({ activeWorkspaceId: workspace.id })
        .where(eq(users.id, user.id));
      const cookie = authCookie(await seedSession(isolated.db, user.id));
      const created = await isolated.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: cookie,
        payload: { key: 'acme', name: 'Acme', repoUrl: repo },
      });
      expect(created.statusCode).toBe(201);
      const projectId = created.json<{ id: string }>().id;
      const list = await isolated.app.inject({
        method: 'GET',
        url: '/api/projects',
        headers: cookie,
      });
      expect(list.statusCode).toBe(200);
      expect(list.json<{ items: { key: string }[] }>().items.map((item) => item.key)).toContain('acme');

      const [study] = await isolated.db
        .select()
        .from(intents)
        .where(and(eq(intents.projectId, projectId), eq(intents.workflowId, 'study')));
      if (study === undefined) throw new Error('study intent missing');
      const [queued] = await isolated.db.select().from(jobs).where(eq(jobs.intentId, study.id));
      if (queued === undefined) throw new Error('study job missing');
      await isolated.db
        .update(jobs)
        .set({ status: 'running', attempt: 1, startedAt: isolated.now() })
        .where(eq(jobs.id, queued.id));
      const [running] = await isolated.db.select().from(jobs).where(eq(jobs.id, queued.id));
      if (running === undefined) throw new Error('running study job missing');

      const deps: OrchestratorDeps = {
        db: isolated.db,
        events: isolated.events,
        memory: isolated.memory,
        now: isolated.now,
        logger: createLogger('silent'),
        studyClaims: rejecting,
      };
      await onJobResult(deps, running, 'succeeded', {
        summary: 'Read the README.',
        study: {
          summary: 'Read the README.',
          claims: [
            {
              key: 'readme-exists',
              statement: 'The repository has a README.',
              probe: { type: 'file-exists', spec: 'README.md' },
              expected: 'README.md exists',
              codeRef: { path: 'README.md', blobSha: 'sha-readme' },
            },
          ],
          missingPaths: [],
        },
      });

      const [stage] = await isolated.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, study.id), eq(stages.kind, 'research')));
      expect(stage?.status).toBe('failed');
      expect(stage?.error).toContain('memory token');
      const [failedJob] = await isolated.db.select().from(jobs).where(eq(jobs.id, queued.id));
      expect(failedJob?.status).toBe('failed');
      const claims = await isolated.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, projectId));
      expect(claims).toEqual([]);
      const [stored] = await isolated.db.select().from(intents).where(eq(intents.id, study.id));
      expect(stored?.status).toBe('clarifying');
      const listAfter = await isolated.app.inject({
        method: 'GET',
        url: '/api/projects',
        headers: cookie,
      });
      expect(listAfter.statusCode).toBe(200);
      expect(listAfter.json<{ items: { key: string }[] }>().items.map((item) => item.key)).toContain(
        'acme',
      );
    } finally {
      await rm(repo, { recursive: true, force: true });
      await isolated.close();
    }
  }, 30_000);

  const createProject = async (
    cookie: { cookie: string; origin: string },
    payload: {
      key: string;
      name: string;
      description?: string;
      workspaceKey?: string;
      repoUrl?: string;
      defaultBranch?: string;
    },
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

  it('stores the project source set and resolves it for the memory page', async () => {
    const { cookie } = await sessionFor();
    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: cookie,
      payload: { key: 'acme', name: 'Acme', repoUrl: 'https://example.com/acme.git' },
    });
    expect(created.statusCode).toBe(201);

    const whole = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/sources',
      headers: cookie,
    });
    expect(whole.statusCode).toBe(200);
    expect(whole.json()).toEqual({ mode: 'whole', paths: [] });

    const saved = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/sources',
      headers: cookie,
      payload: { paths: ['src', 'docs/'] },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ mode: 'paths', paths: ['docs', 'src'] });

    const [row] = await harness.db.select().from(projects).where(eq(projects.key, 'acme'));
    expect(row?.sourcePaths).toEqual(['docs', 'src']);

    const reread = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/sources',
      headers: cookie,
    });
    expect(reread.json()).toEqual({ mode: 'paths', paths: ['docs', 'src'] });

    const reset = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/sources',
      headers: cookie,
      payload: { paths: null },
    });
    expect(reset.json()).toEqual({ mode: 'whole', paths: [] });

    const invalid = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/sources',
      headers: cookie,
      payload: { paths: ['/etc'] },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: 'VALIDATION' });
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

  it('exposes real project last activity and health in list, context and detail read models', async () => {
    const { user, cookie } = await sessionFor();
    const createdResponse = await createProject(cookie, { key: 'health', name: 'Health' });
    expect(createdResponse.statusCode).toBe(201);
    const created = createdResponse.json<Project>();
    expect(created.health).toEqual({
      state: 'missing_runner',
      onlineRunners: 0,
      totalRunners: 0,
      activeJobs: 0,
      failedChecks: 0,
    });
    expect(created.lastActivityAt).toBe(created.createdAt);

    const runner = await harness.db
      .insert(runners)
      .values({
        name: 'health-runner',
        ownerUserId: user.id,
        tokenHash: 'token-health-runner',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: new Date(Date.now() - 10 * 60_000),
      })
      .returning();
    const runnerRow = runner[0];
    if (runnerRow === undefined) throw new Error('runner insert returned no row');
    await harness.db
      .insert(projectRunners)
      .values({ projectId: created.id, runnerId: runnerRow.id });

    const offline = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/health',
      headers: cookie,
    });
    expect(offline.json<Project>().health).toMatchObject({
      state: 'runner_offline',
      onlineRunners: 0,
      totalRunners: 1,
    });

    await harness.db
      .update(runners)
      .set({ lastSeenAt: new Date() })
      .where(eq(runners.id, runnerRow.id));
    const ready = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/health',
      headers: cookie,
    });
    expect(ready.json<Project>().health).toMatchObject({
      state: 'ready',
      onlineRunners: 1,
      totalRunners: 1,
      activeJobs: 0,
      failedChecks: 0,
    });

    const activityAt = new Date(Date.now() + 60_000);
    const failedAt = new Date(activityAt.getTime() + 60_000);
    const [intent] = await harness.db
      .insert(intents)
      .values({
        workspaceId: created.workspaceId,
        projectId: created.id,
        title: 'Health intent',
        statement: 'Exercise the project run state',
        status: 'building',
        createdBy: user.id,
        createdAt: activityAt,
      })
      .returning();
    if (intent === undefined) throw new Error('intent insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        runnerId: runnerRow.id,
        runtime: 'test',
        status: 'running',
        payload: { kind: 'build' },
        startedAt: activityAt,
      })
      .returning();
    if (job === undefined) throw new Error('job insert returned no row');

    const [list, context, detail] = await Promise.all([
      harness.app.inject({ method: 'GET', url: '/api/projects', headers: cookie }),
      harness.app.inject({ method: 'GET', url: '/api/me/context', headers: cookie }),
      harness.app.inject({ method: 'GET', url: '/api/projects/health', headers: cookie }),
    ]);
    const listed = list.json<{ items: Project[] }>().items.find((entry) => entry.key === 'health');
    expect(listed?.health).toMatchObject({ state: 'building', activeJobs: 1 });
    expect(listed?.lastActivityAt).toBe(activityAt.toISOString());
    const contextual = context.json<{ projects: { key: string; health: { state: string; activeJobs: number }; lastActivityAt: string }[] }>()
      .projects.find((entry) => entry.key === 'health');
    expect(contextual?.health).toMatchObject({ state: 'building', activeJobs: 1 });
    expect(contextual?.lastActivityAt).toBe(activityAt.toISOString());
    expect(detail.json<Project>().health).toMatchObject({ state: 'building', activeJobs: 1 });
    expect(detail.json<Project>().lastActivityAt).toBe(activityAt.toISOString());

    await harness.db
      .update(jobs)
      .set({
        status: 'failed',
        payload: { kind: 'verify' },
        finishedAt: failedAt,
      })
      .where(eq(jobs.id, job.id));
    const attention = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/health',
      headers: cookie,
    });
    expect(attention.json<Project>().health).toMatchObject({
      state: 'attention',
      activeJobs: 0,
      failedChecks: 1,
    });
    expect(attention.json<Project>().lastActivityAt).toBe(failedAt.toISOString());
  });
});
