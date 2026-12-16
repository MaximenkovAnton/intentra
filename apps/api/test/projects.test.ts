import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, desc, eq, sql } from 'drizzle-orm';
import { IntentCardSchema, JobPayloadSchema } from '@intentra/contracts';
import { authCookie, createHarness, hasDatabase, resetDatabase, seedSession, seedUser, type Harness } from './harness.js';
import {
  agents,
  artifacts,
  auditLog,
  escalations,
  intents,
  jobs,
  memoryClaims,
  projectMembers,
  projects,
  stages,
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

  const sessionFor = async (isAdmin = false) => {
    const user = await seedUser(harness.db, { isAdmin });
    return { user, cookie: authCookie(await seedSession(harness.db, user.id)) };
  };

  const intentDeps = (): IntentDeps => ({
    db: harness.db,
    events: harness.events,
    memory: harness.memory,
    now: harness.now,
  });

  const createProject = async (
    cookie: Record<string, string>,
    payload: Record<string, unknown>,
  ): Promise<{ id: string }> => {
    const response = await harness.app.inject({ method: 'POST', url: '/api/projects', headers: cookie, payload });
    expect(response.statusCode).toBe(201);
    return response.json<{ id: string }>();
  };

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
    const project = await createProject(cookie, {
      key: 'intentra',
      name: 'Intentra',
      repoUrl: 'https://example.com/intentra.git',
    });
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
    const project = await createProject(cookie, {
      key: 'intentra',
      name: 'Intentra',
      repoUrl: 'https://example.com/intentra.git',
    });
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
    const project = await createProject(cookie, {
      key: 'intentra',
      name: 'Intentra',
      repoUrl: 'https://example.com/intentra.git',
    });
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
    const project = await createProject(cookie, { key: 'plain', name: 'Plain' });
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

  it('creates a project, makes the creator owner and audits it', async () => {
    const { user, cookie } = await sessionFor();
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: cookie,
      payload: { key: 'intentra', name: 'Intentra', description: 'Control plane' },
    });
    expect(response.statusCode).toBe(201);
    const project = response.json<{ key: string; name: string; createdBy: string; archivedAt: null }>();
    expect(project).toMatchObject({ key: 'intentra', name: 'Intentra', createdBy: user.id, archivedAt: null });

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'project.create'))
      .orderBy(desc(auditLog.at));
    expect(audits).toHaveLength(1);
    expect(audits[0]?.actorId).toBe(user.id);
    expect(audits[0]?.target).toBe('intentra');
  });

  it('rejects a duplicate key with CONFLICT', async () => {
    const { cookie } = await sessionFor();
    await harness.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: cookie,
      payload: { key: 'intentra', name: 'Intentra' },
    });
    const duplicate = await harness.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: cookie,
      payload: { key: 'intentra', name: 'Other' },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ code: 'CONFLICT' });
  });

  it('lists projects page by page with a cursor', async () => {
    const { cookie } = await sessionFor();
    for (const key of ['alpha', 'bravo', 'charlie']) {
      await harness.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: cookie,
        payload: { key, name: key },
      });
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
    const { user, cookie } = await sessionFor();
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
          createdAt: sql`${createdAt}::timestamptz`,
        })
        .returning();
      if (!row) throw new Error(`project ${key}: insert returned no row`);
      createdIds.push(row.id);
    }
    await harness.db
      .insert(projectMembers)
      .values(createdIds.map((projectId) => ({ projectId, userId: user.id, role: 'owner' as const })));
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
      url: '/api/projects/acme/memory/sources',
      headers: cookie,
    });
    expect(whole.statusCode).toBe(200);
    expect(whole.json()).toEqual({ mode: 'whole', paths: [] });

    const saved = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/memory/sources',
      headers: cookie,
      payload: { paths: ['src', 'docs/'] },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ mode: 'paths', paths: ['docs', 'src'] });

    const [row] = await harness.db.select().from(projects).where(eq(projects.key, 'acme'));
    expect(row?.sourcePaths).toEqual(['docs', 'src']);

    const reread = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/acme/memory/sources',
      headers: cookie,
    });
    expect(reread.json()).toEqual({ mode: 'paths', paths: ['docs', 'src'] });

    const reset = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/memory/sources',
      headers: cookie,
      payload: { paths: null },
    });
    expect(reset.json()).toEqual({ mode: 'whole', paths: [] });

    const invalid = await harness.app.inject({
      method: 'PUT',
      url: '/api/projects/acme/memory/sources',
      headers: cookie,
      payload: { paths: ['/etc'] },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: 'VALIDATION' });
  });

  it('archives instead of deleting and hides the project from the list', async () => {
    const { cookie } = await sessionFor();
    await harness.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: cookie,
      payload: { key: 'intentra', name: 'Intentra' },
    });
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
    const owner = await seedUser(harness.db);
    const ownerCookie = authCookie(await seedSession(harness.db, owner.id));
    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: ownerCookie,
      payload: { key: 'acme', name: 'Acme' },
    });
    expect(created.statusCode).toBe(201);
    const { user: admin, cookie: adminCookie } = await sessionFor(true);
    const emptyList = await harness.app.inject({ method: 'GET', url: '/api/projects', headers: adminCookie });
    expect(emptyList.json<{ items: unknown[] }>().items).toEqual([]);

    await harness.db.insert(projectMembers).values({ projectId: created.json<{ id: string }>().id, userId: admin.id, role: 'viewer' });
    const memberList = await harness.app.inject({ method: 'GET', url: '/api/projects', headers: adminCookie });
    expect(memberList.json<{ items: { key: string }[] }>().items.map((item) => item.key)).toEqual(['acme']);
  });
});
