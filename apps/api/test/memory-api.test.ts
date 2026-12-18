import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import type { MemoryStage } from '@intentra/contracts';
import {
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  type Harness,
} from './harness.js';
import {
  artifacts,
  decisions,
  intents,
  jobs,
  memoryClaims,
  outbox,
  projectMembers,
  projectRunners,
  projects,
  requirements,
  runners,
  specs,
  stages,
} from '../src/db/schema.js';
import { buildContextPack } from '../src/memory/context-pack.js';
import { DegradedRegistry } from '../src/memory/degraded.js';
import { memoryId } from '../src/memory/id.js';
import { DbOutboxStore, OutboxWorker } from '../src/memory/outbox.js';
import type { GraphNodeView, GraphWriter } from '../src/memory/types.js';
import { ClaimService } from '../src/memory/claims.js';
import type { Database } from '../src/db/client.js';
import { createLogger } from '../src/logger.js';
import { onJobResult } from '../src/orchestrator/flow.js';
import type { OrchestratorDeps } from '../src/orchestrator/jobs.js';
import type { StudyClaimsClient } from '../src/study/claims-client.js';
import { resolveProjectSources, sourceContains } from '../src/study/sources.js';
import { HttpError } from '../src/errors.js';
import { requeueJob } from '../src/orchestrator/jobs.js';

const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const INTENT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SPEC_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SPEC2_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccd';
const REQUIREMENT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const REQUIREMENT2_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddc';
const DECISION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const EXCLUDED_DECISION_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const INTERNAL_TOKEN = 'test-internal-token-0123456789';

const conflictSkipped = (error: unknown): boolean =>
  error instanceof HttpError && error.code === 'CONFLICT';

const studyClaimWriter = (db: Database, now: () => Date): StudyClaimsClient => {
  const claims = new ClaimService({
    db,
    repository: { upsertClaim: async () => '' },
    now,
  });
  return {
    create: async (input) => {
      try {
        return await claims.create(input);
      } catch (error: unknown) {
        if (conflictSkipped(error)) return null;
        throw error;
      }
    },
    markStale: async ({ projectId, claimId, runRef }) => {
      try {
        return await claims.validate(projectId, claimId, {
          projectId,
          outcome: 'stale',
          verifiedBy: 'study',
          commit: runRef,
        });
      } catch (error: unknown) {
        if (conflictSkipped(error)) return null;
        throw error;
      }
    },
  };
};
const FIXED_NOW = (): Date => new Date('2026-11-26T00:00:00.000Z');
const logger = createLogger('silent');

const auth = { authorization: `Bearer ${INTERNAL_TOKEN}` };

class FakeGraph implements GraphWriter {
  constructor(private readonly views: Partial<Record<string, readonly GraphNodeView[]>> = {}) {}

  async upsertNode(): Promise<void> {}
  async upsertEdge(): Promise<void> {}

  async readNode(): Promise<GraphNodeView | null> {
    return null;
  }

  async listByKind(_projectId: string, kind: GraphNodeView['kind'], _limit: number): Promise<readonly GraphNodeView[]> {
    return this.views[kind] ?? [];
  }

  async snapshot(): Promise<{ nodes: readonly GraphNodeView[]; edges: readonly [] }> {
    return { nodes: [], edges: [] };
  }

  async textSearch(): Promise<readonly GraphNodeView[]> {
    return [];
  }
}

const view = (id: string, kind: GraphNodeView['kind'], text: string): GraphNodeView => ({
  id,
  kind,
  projectId: PROJECT_ID,
  props: { text },
});

describe.skipIf(!hasDatabase)('memory API', () => {
  let harness: Harness;
  let cookie: { cookie: string; origin: string };

  beforeAll(async () => {
    harness = await createHarness(
      {
        MEMORY_INTERNAL_TOKEN: INTERNAL_TOKEN,
        FALKORDB_URL: 'redis://127.0.0.1:1',
        OLLAMA_URL: 'http://127.0.0.1:1',
        QDRANT_URL: 'http://127.0.0.1:1',
      },
      {
        studyClaims: (db, _memory, now) => studyClaimWriter(db, now),
      },
    );
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await resetDatabase(harness.db);
  });

  const studyDeps = (
    studyClaims: StudyClaimsClient = studyClaimWriter(harness.db, harness.now),
  ): OrchestratorDeps => ({
    db: harness.db,
    events: harness.events,
    memory: harness.memory,
    now: harness.now,
    logger,
    studyClaims,
  });

  const seedStudyRun = async (projectId: string, userId: string, title: string) => {
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId,
        title,
        statement: `Run ${title}`,
        status: 'clarifying',
        workflowId: 'study',
        createdBy: userId,
      })
      .returning();
    if (intent === undefined) throw new Error('study intent insert returned no row');
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId: intent.id, kind: 'research', status: 'pending' })
      .returning();
    if (stage === undefined) throw new Error('study stage insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: stage.id,
        runtime: 'dsh',
        status: 'running',
        attempt: 1,
        startedAt: harness.now(),
        payload: {
          kind: 'research',
          prompt: 'Study the repository',
          context: '',
          limits: { timeoutSeconds: 3600 },
          isolation: 'shared',
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (job === undefined) throw new Error('study job insert returned no row');
    return { intent, stage, job };
  };

  const seed = async () => {
    const user = await seedUser(harness.db);
    await harness.db.insert(projects).values({
      id: PROJECT_ID,
      key: 'memory',
      name: 'Memory',
      description: null,
      repoUrl: null,
      defaultBranch: 'main',
      createdBy: user.id,
    });
    await harness.db.insert(projectMembers).values({ projectId: PROJECT_ID, userId: user.id, role: 'owner' });
    cookie = authCookie(await seedSession(harness.db, user.id));
    return user;
  };

  const createClaim = async (key: string, statement: string) =>
    harness.app.inject({
      method: 'POST',
      url: '/api/internal/memory/claims',
      headers: auth,
      payload: {
        projectId: PROJECT_ID,
        key,
        statement,
        probe: { type: 'test', spec: 'test/memory.test.ts' },
        expected: 'the probe passes',
        codeRef: { path: 'apps/api/src/memory/search.ts', symbol: 'search', blobSha: 'sha-fresh' },
      },
    });

  it('guards the internal memory API with the orchestrator token', async () => {
    await seed();
    const denied = await harness.app.inject({
      method: 'GET',
      url: `/api/internal/memory/context-pack?projectId=${PROJECT_ID}`,
    });
    expect(denied.statusCode).toBe(401);
    expect(denied.json()).toMatchObject({ code: 'AUTH_REQUIRED' });

    const allowed = await harness.app.inject({
      method: 'GET',
      url: `/api/internal/memory/context-pack?projectId=${PROJECT_ID}`,
      headers: auth,
    });
    expect(allowed.statusCode).toBe(200);
  });

  it('rejects a claim without a probe with a validation error', async () => {
    await seed();
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/internal/memory/claims',
      headers: auth,
      payload: {
        projectId: PROJECT_ID,
        key: 'no-probe',
        statement: 'a claim without a probe',
        expected: 'rejected',
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'VALIDATION' });
  });

  it('moves a claim fresh -> stale and contradicts it on a different result', async () => {
    await seed();
    const created = await createClaim('cache-hit', 'The embedding cache returns a hit for the same text');
    expect(created.statusCode).toBe(201);
    const claim = created.json();
    expect(claim.status).toBe('unverified');
    expect(claim.id).toBe(memoryId(PROJECT_ID, 'claim', 'cache-hit'));

    const validated = await harness.app.inject({
      method: 'POST',
      url: `/api/internal/memory/claims/${claim.id}/validate`,
      headers: auth,
      payload: {
        projectId: PROJECT_ID,
        outcome: 'passed',
        verifiedBy: 'runner-1',
        commit: 'commit-a',
        blobSha: 'sha-fresh',
      },
    });
    expect(validated.statusCode).toBe(200);
    expect(validated.json()).toMatchObject({ status: 'fresh', verifiedBy: 'runner-1', commit: 'commit-a' });

    const stale = await harness.app.inject({
      method: 'POST',
      url: `/api/internal/memory/claims/${claim.id}/validate`,
      headers: auth,
      payload: {
        projectId: PROJECT_ID,
        outcome: 'stale',
        verifiedBy: 'runner-1',
        commit: 'commit-b',
        blobSha: 'sha-changed',
      },
    });
    expect(stale.statusCode).toBe(200);
    expect(stale.json()).toMatchObject({
      status: 'stale',
      blobSha: 'sha-changed',
      commit: 'commit-b',
      codeRef: { path: 'apps/api/src/memory/search.ts', blobSha: 'sha-fresh' },
    });

    const contradicted = await harness.app.inject({
      method: 'POST',
      url: `/api/internal/memory/claims/${claim.id}/validate`,
      headers: auth,
      payload: {
        projectId: PROJECT_ID,
        outcome: 'failed',
        verifiedBy: 'runner-1',
        commit: 'commit-b',
      },
    });
    expect(contradicted.statusCode).toBe(200);
    expect(contradicted.json()).toMatchObject({ status: 'contradicted' });

    const listed = await harness.app.inject({
      method: 'GET',
      url: `/api/internal/memory/claims?projectId=${PROJECT_ID}&status=contradicted`,
      headers: auth,
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().items).toHaveLength(1);
  });

  it('queues graph and vector writes in the outbox while the services are down', async () => {
    await seed();
    await createClaim('outbox', 'A claim written while FalkorDB is down');

    const rows = await harness.db.select({ kind: outbox.kind, payload: outbox.payload }).from(outbox);
    const kinds = rows.map((row) => row.kind).sort();
    expect(kinds).toContain('graph.node');
    expect(kinds).toContain('qdrant.point');
    const node = rows.find((row) => row.kind === 'graph.node');
    expect(node?.payload).toMatchObject({ type: 'graph.node', node: { kind: 'claim', key: 'outbox' } });
  });

  it('drains a queued write through the real outbox store and backs off a failing one', async () => {
    await seed();
    await createClaim('catch-up', 'A claim queued while the memory services are down');

    const queued = await harness.db.select({ kind: outbox.kind }).from(outbox);
    expect(queued.map((row) => row.kind)).toEqual(
      expect.arrayContaining(['graph.node', 'qdrant.point']),
    );

    const store = new DbOutboxStore(harness.db, () => new Date());
    const written: string[] = [];
    const worker = new OutboxWorker({
      store,
      handler: async (payload) => {
        if (payload.type === 'qdrant.point') throw new Error('ollama is still down');
        written.push(payload.type === 'graph.node' ? payload.node.key : payload.edge.relation);
      },
      logger,
      now: () => new Date(),
      intervalMs: 60_000,
    });

    expect(await worker.tick()).toBeGreaterThanOrEqual(1);
    expect(written).toContain('catch-up');
    const failed = await harness.db
      .select({ kind: outbox.kind, attempts: outbox.attempts, nextAttemptAt: outbox.nextAttemptAt })
      .from(outbox);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ kind: 'qdrant.point', attempts: 1 });
    expect(failed[0]?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 500);

    const drain = new OutboxWorker({
      store,
      handler: async () => {},
      logger,
      now: () => new Date(Date.now() + 60_000),
      intervalMs: 60_000,
    });
    expect(await drain.tick()).toBe(1);
    expect(await harness.db.select({ id: outbox.id }).from(outbox)).toEqual([]);
  });

  it('serves the project graph from the postgres cache when FalkorDB is down', async () => {
    await seed();
    const claim = (await createClaim('graph-cache', 'Cached claim')).json();
    await harness.db.insert(decisions).values({
      id: DECISION_ID,
      projectId: PROJECT_ID,
      intentId: null,
      question: 'Which store?',
      answer: 'Postgres cache',
      rationale: null,
      status: 'accepted',
      authorKind: 'user',
      authorId: 'system',
      evidence: null,
    });

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/memory/memory/graph',
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.degraded).toBe(true);
    const ids = body.nodes.map((node: { id: string }) => node.id);
    expect(ids).toContain(DECISION_ID);
    expect(ids).toContain(claim.id);
    expect(body.edges).toEqual([]);
    expect(new Date(body.updatedAt).toString()).not.toBe('Invalid Date');
  });

  it('falls back to trigram search when vectors are unavailable', async () => {
    const user = await seed();
    await harness.db.insert(intents).values({
      id: INTENT_ID,
      projectId: PROJECT_ID,
      title: 'Memory graph',
      statement: 'The intent stores decisions in FalkorDB and vectors in Qdrant',
      status: 'draft',
      createdBy: user.id,
    });

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/memory/memory/search?q=Qdrant',
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.degraded).toBe(true);
    expect(body.items).toEqual([
      expect.objectContaining({
        id: INTENT_ID,
        kind: 'intent',
        meta: expect.objectContaining({ source: 'trigram' }),
      }),
    ]);

    const filtered = await harness.app.inject({
      method: 'GET',
      url: '/api/projects/memory/memory/search?q=Qdrant&kind=decision',
      headers: cookie,
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().items).toEqual([]);
  });

  it('denies project memory to a non-member admin', async () => {
    const member = await seed();
    const memberHeaders = cookie;
    const admin = await seedUser(harness.db, { isAdmin: true, name: 'Admin' });
    const adminHeaders = authCookie(await seedSession(harness.db, admin.id));
    const urls = [
      '/api/projects/memory/memory/bundle',
      '/api/projects/memory/memory/search?q=Qdrant',
      '/api/projects/memory/memory/graph',
    ];
    for (const url of urls) {
      const denied = await harness.app.inject({ method: 'GET', url, headers: adminHeaders });
      expect(denied.statusCode).toBe(403);
      expect(denied.json()).toMatchObject({ code: 'FORBIDDEN' });
    }
    for (const url of urls) {
      const allowed = await harness.app.inject({ method: 'GET', url, headers: memberHeaders });
      expect(allowed.statusCode).toBe(200);
    }
    expect(member.id).toBeTruthy();
  });

  it('builds a deterministic context pack within the byte budget', async () => {
    const user = await seed();
    await harness.db.insert(intents).values({
      id: INTENT_ID,
      projectId: PROJECT_ID,
      title: 'Memory core',
      statement: 'Store knowledge in FalkorDB and Qdrant with a deterministic context pack',
      status: 'clarifying',
      createdBy: user.id,
    });
    await harness.db.insert(specs).values({
      id: SPEC_ID,
      intentId: INTENT_ID,
      version: 1,
      bodyMd: '# spec',
      status: 'approved',
      sha256: 'spec-sha',
    });
    await harness.db.insert(requirements).values({
      id: REQUIREMENT_ID,
      specId: SPEC_ID,
      acId: 'AC-1',
      text: 'The context pack never exceeds 3072 bytes',
      kind: 'functional',
      status: 'open',
    });

    const contradicted = (await createClaim('bad', 'The cache never misses')).json();
    await harness.app.inject({
      method: 'POST',
      url: `/api/internal/memory/claims/${contradicted.id}/validate`,
      headers: auth,
      payload: { projectId: PROJECT_ID, outcome: 'failed', verifiedBy: 'runner-1', commit: 'commit-a' },
    });
    const fresh = (await createClaim('good', 'The embedding cache is keyed by content sha256')).json();
    await harness.app.inject({
      method: 'POST',
      url: `/api/internal/memory/claims/${fresh.id}/validate`,
      headers: auth,
      payload: { projectId: PROJECT_ID, outcome: 'passed', verifiedBy: 'runner-1', commit: 'commit-a' },
    });

    await harness.db.insert(decisions).values([
      {
        id: DECISION_ID,
        projectId: PROJECT_ID,
        intentId: INTENT_ID,
        question: 'Which vector store?',
        answer: 'Qdrant',
        rationale: 'Hybrid search support',
        status: 'accepted',
        authorKind: 'user',
        authorId: 'system',
        evidence: null,
      },
      {
        id: EXCLUDED_DECISION_ID,
        projectId: PROJECT_ID,
        intentId: INTENT_ID,
        question: 'Trust the contradicted claim?',
        answer: 'EXCLUDED-DECISION',
        rationale: null,
        status: 'accepted',
        authorKind: 'user',
        authorId: 'system',
        evidence: contradicted.id,
      },
    ]);

    const graph = new FakeGraph({
      capability: [view('11111111-1111-4111-8111-111111111111', 'capability', 'Memory: graph + vectors')],
      episode: [view('22222222-2222-4222-8222-222222222222', 'episode', 'Accepted memory core')],
      trap: [view('33333333-3333-4333-8333-333333333333', 'trap', 'Qdrant payloads never carry source code')],
    });
    const degraded = new DegradedRegistry(FIXED_NOW, logger);
    const pack = await buildContextPack(
      { db: harness.db, graph, claims: harness.memory.claims, degraded },
      { projectId: PROJECT_ID, intentId: INTENT_ID, stage: 'build' },
    );

    expect(pack.bytes).toBeLessThanOrEqual(3_072);
    expect(pack.bytes).toBe(Buffer.byteLength(pack.text, 'utf8'));
    expect(pack.version).toBe(1);
    expect(pack.text).toContain('AC-1: The context pack never exceeds 3072 bytes');
    expect(pack.text).toContain(fresh.id);
    expect(pack.text).not.toContain(contradicted.id);
    expect(pack.text).not.toContain('EXCLUDED-DECISION');
    expect(pack.text).toContain('Memory: graph + vectors');
    expect(pack.text).toContain('Accepted memory core');
    expect(pack.text).toContain('Qdrant payloads never carry source code');
    expect(pack.text).toMatchSnapshot();
  });

  it('runs the saved source set and stops the refresh intent at acceptance', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-source-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      await mkdir(join(repo, 'src'));
      await writeFile(join(repo, 'src', 'app.ts'), 'export const app = true;\n');

      const user = await seedUser(harness.db, { name: 'Study Owner' });
      const studyCookie = authCookie(await seedSession(harness.db, user.id));
      const created = await harness.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: studyCookie,
        payload: { key: 'study-repo', name: 'Study Repo', repoUrl: repo },
      });
      expect(created.statusCode).toBe(201);
      const projectId = created.json<{ id: string }>().id;
      const [initial] = await harness.db
        .select()
        .from(intents)
        .where(and(eq(intents.projectId, projectId), eq(intents.workflowId, 'study')));
      if (initial === undefined) throw new Error('initial study intent missing');
      await harness.db
        .update(intents)
        .set({ status: 'accepted', acceptedAt: harness.now() })
        .where(eq(intents.id, initial.id));
      await harness.db
        .update(jobs)
        .set({ status: 'succeeded', finishedAt: harness.now() })
        .where(eq(jobs.intentId, initial.id));
      await harness.db
        .update(stages)
        .set({ status: 'succeeded', startedAt: harness.now(), finishedAt: harness.now() })
        .where(eq(stages.intentId, initial.id));

      const [runner] = await harness.db
        .insert(runners)
        .values({
          name: 'study-runner',
          ownerUserId: user.id,
          tokenHash: 'study-runner-token-hash',
          os: 'linux',
          arch: 'x86_64',
          version: '0.1.0',
          capabilities: ['dsh'],
          status: 'online',
        })
        .returning();
      if (runner === undefined) throw new Error('runner insert returned no row');
      await harness.db
        .insert(projectRunners)
        .values({ projectId, runnerId: runner.id });

      const saved = await harness.app.inject({
        method: 'PUT',
        url: '/api/projects/study-repo/sources',
        headers: studyCookie,
        payload: { paths: ['docs'] },
      });
      expect(saved.statusCode).toBe(200);
      expect(saved.json()).toEqual({ mode: 'paths', paths: ['docs'] });

      const refreshed = await harness.app.inject({
        method: 'POST',
        url: '/api/projects/study-repo/study/refresh',
        headers: studyCookie,
      });
      expect(refreshed.statusCode).toBe(201);
      const body = refreshed.json<{
        intent: { id: string; workflowId: string; status: string };
      }>();
      expect(body.intent.id).not.toBe(initial.id);
      expect(body.intent.workflowId).toBe('study');
      expect(body.intent.status).toBe('clarifying');

      const [researchJob] = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.intentId, body.intent.id));
      if (researchJob === undefined) throw new Error('refresh study job missing');
      const prompt = (researchJob.payload as { prompt?: string }).prompt ?? '';
      expect(prompt).toContain('- docs');

      await harness.db
        .update(jobs)
        .set({
          status: 'running',
          runnerId: runner.id,
          attempt: 1,
          startedAt: harness.now(),
        })
        .where(eq(jobs.id, researchJob.id));
      const [runningResearch] = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.id, researchJob.id));
      if (runningResearch === undefined) throw new Error('refreshed research job missing');
      await onJobResult(studyDeps(), runningResearch, 'succeeded', {
        summary: 'Read docs/guide.md.',
        study: {
          summary: 'Read docs/guide.md.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The documentation has a guide.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
          ],
          missingPaths: [],
        },
      });

      const [project] = await harness.db
        .select()
        .from(projects)
        .where(eq(projects.id, projectId));
      if (project === undefined) throw new Error('study project missing');
      const sources = resolveProjectSources(project);
      expect(sources).toEqual({ mode: 'paths', paths: ['docs'] });
      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, projectId));
      expect(claims).toHaveLength(1);
      expect(claims[0]?.key).toBe('guide-exists');
      for (const claim of claims) {
        expect(claim.codeRef).not.toBeNull();
        expect(sourceContains(sources, claim.codeRef?.path ?? '')).toBe(true);
      }

      const [after] = await harness.db
        .select()
        .from(intents)
        .where(eq(intents.id, body.intent.id));
      expect(after?.status).toBe('awaiting_acceptance');
      expect(after?.acceptedAt).toBeNull();
      const overview = await harness.app.inject({
        method: 'GET',
        url: '/api/projects/study-repo/study',
        headers: studyCookie,
      });
      expect(overview.statusCode).toBe(200);
      expect(overview.json()).toMatchObject({
        run: {
          intentId: body.intent.id,
          state: 'awaiting_acceptance',
          stage: { kind: 'review', status: 'succeeded' },
          reason: null,
        },
      });
      const stageRows = await harness.db
        .select()
        .from(stages)
        .where(eq(stages.intentId, body.intent.id));
      expect(stageRows.map((row) => row.kind).sort()).toEqual(['research', 'review']);
      expect(stageRows.every((row) => row.status === 'succeeded')).toBe(true);
      const intentJobs = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.intentId, body.intent.id));
      expect(intentJobs).toHaveLength(1);
      expect(intentJobs[0]?.status).toBe('succeeded');
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, body.intent.id), eq(artifacts.kind, 'study')));
      expect(artifact?.meta).toMatchObject({
        summary: 'Read docs/guide.md.',
        writtenKeys: ['guide-exists'],
        skippedProtectedKeys: [],
        staleKeys: [],
        sources: { mode: 'paths', paths: ['docs'] },
        commit: null,
        branch: null,
      });
      const overviewAfterArtifact = await harness.app.inject({
        method: 'GET',
        url: '/api/projects/study-repo/study',
        headers: studyCookie,
      });
      expect(overviewAfterArtifact.statusCode).toBe(200);
      expect(overviewAfterArtifact.json()).toMatchObject({
        run: {
          intentId: body.intent.id,
          state: 'awaiting_acceptance',
          stage: { kind: 'review', status: 'succeeded' },
        },
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('keeps the saved source set when the project source set changes before the study result', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-snapshot-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      await mkdir(join(repo, 'src'));
      await writeFile(join(repo, 'src', 'app.ts'), 'export const app = true;\n');
      const user = await seedUser(harness.db, { name: 'Snapshot Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'snapshot-study',
          name: 'Snapshot Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      await harness.db
        .insert(projectMembers)
        .values({ projectId: project.id, userId: user.id, role: 'owner' });
      const cookie = authCookie(await seedSession(harness.db, user.id));

      const refreshed = await harness.app.inject({
        method: 'POST',
        url: '/api/projects/snapshot-study/study/refresh',
        headers: cookie,
      });
      expect(refreshed.statusCode).toBe(201);
      const body = refreshed.json<{ intent: { id: string } }>();
      const [researchJob] = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.intentId, body.intent.id));
      if (researchJob === undefined) throw new Error('refresh study job missing');

      const changed = await harness.app.inject({
        method: 'PUT',
        url: '/api/projects/snapshot-study/sources',
        headers: cookie,
        payload: { paths: ['src'] },
      });
      expect(changed.statusCode).toBe(200);
      expect(changed.json()).toEqual({ mode: 'paths', paths: ['src'] });

      await harness.db
        .update(jobs)
        .set({ status: 'running', attempt: 1, startedAt: harness.now() })
        .where(eq(jobs.id, researchJob.id));
      const [running] = await harness.db.select().from(jobs).where(eq(jobs.id, researchJob.id));
      if (running === undefined) throw new Error('running study job missing');
      await onJobResult(studyDeps(), running, 'succeeded', {
        summary: 'Read docs/guide.md.',
        study: {
          summary: 'Read docs/guide.md.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The documentation has a guide.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
          ],
          missingPaths: [],
        },
      });

      const [intent] = await harness.db
        .select()
        .from(intents)
        .where(eq(intents.id, body.intent.id));
      expect(intent?.status).toBe('awaiting_acceptance');
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, body.intent.id), eq(artifacts.kind, 'study')));
      expect(artifact?.meta).toMatchObject({ sources: { mode: 'paths', paths: ['docs'] } });
      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      expect(claims.map((claim) => claim.key)).toEqual(['guide-exists']);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('protects and marks stale claims outside the newest 50', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-over-50-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      const user = await seedUser(harness.db, { name: 'Large Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'over-50-study',
          name: 'Over 50 Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      const [previousStudy] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Previous study',
          statement: 'Study the repository',
          status: 'accepted',
          workflowId: 'study',
          createdBy: user.id,
        })
        .returning();
      if (previousStudy === undefined) throw new Error('previous study insert returned no row');

      const claimsService = new ClaimService({
        db: harness.db,
        repository: { upsertClaim: async () => '' },
        now: harness.now,
      });
      const protectedOld = await claimsService.create({
        projectId: project.id,
        key: 'manual-old',
        statement: 'A human claim kept.',
        probe: { type: 'file-exists', spec: 'docs/guide.md' },
        expected: 'docs/guide.md exists',
        codeRef: { path: 'docs/guide.md', blobSha: 'manual' },
      });
      await claimsService.validate(project.id, protectedOld.id, {
        projectId: project.id,
        outcome: 'passed',
        verifiedBy: 'human',
        commit: 'human-commit',
        blobSha: 'manual',
      });
      const goneOld = await claimsService.create({
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'gone-old',
        statement: 'An old missing source.',
        probe: { type: 'file-exists', spec: 'docs/gone.md' },
        expected: 'docs/gone.md exists',
        codeRef: { path: 'docs/gone.md', blobSha: 'gone' },
      });
      await harness.db.insert(memoryClaims).values(
        Array.from({ length: 55 }, (_, index) => ({
          id: memoryId(project.id, 'claim', `filler-${index}`),
          projectId: project.id,
          intentId: previousStudy.id,
          key: `filler-${String(index).padStart(2, '0')}`,
          statement: `Filler claim ${index}`,
          probe: { type: 'file-exists' as const, spec: `docs/filler-${index}.md` },
          expected: `docs/filler-${index}.md exists`,
          status: 'unverified' as const,
          codeRef: { path: `docs/filler-${index}.md`, blobSha: `sha-${index}` },
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        })),
      );
      await harness.db
        .update(memoryClaims)
        .set({ updatedAt: new Date('2020-01-01T00:00:00.000Z') })
        .where(inArray(memoryClaims.id, [protectedOld.id, goneOld.id]));

      const run = await seedStudyRun(project.id, user.id, 'Large study');
      await onJobResult(studyDeps(), run.job, 'succeeded', {
        study: {
          summary: 'Refreshed the guide.',
          claims: [
            {
              key: 'manual-old',
              statement: 'The study tried to overwrite the old manual claim.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'study' },
            },
            {
              key: 'guide-exists',
              statement: 'The guide is present.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'guide' },
            },
          ],
          missingPaths: ['docs/gone.md'],
        },
      });

      const afterRows = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      const byId = new Map(afterRows.map((row) => [row.id, row]));
      expect(afterRows).toHaveLength(58);
      expect(byId.get(protectedOld.id)).toMatchObject({
        statement: 'A human claim kept.',
        status: 'fresh',
        verifiedBy: 'human',
      });
      expect(byId.get(goneOld.id)?.status).toBe('stale');
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, run.intent.id), eq(artifacts.kind, 'study')));
      expect(artifact?.meta).toMatchObject({
        skippedProtectedKeys: ['manual-old'],
        staleKeys: ['gone-old'],
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('skips a study write when a claim is verified between the snapshot and the write', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-atomic-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      const user = await seedUser(harness.db, { name: 'Atomic Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'atomic-study',
          name: 'Atomic Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      const [previousStudy] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Previous study',
          statement: 'Study the repository',
          status: 'accepted',
          workflowId: 'study',
          createdBy: user.id,
        })
        .returning();
      if (previousStudy === undefined) throw new Error('previous study insert returned no row');

      const claimsService = new ClaimService({
        db: harness.db,
        repository: { upsertClaim: async () => '' },
        now: harness.now,
      });
      const toProtect = await claimsService.create({
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'race-create',
        statement: 'The claim before the race.',
        probe: { type: 'file-exists', spec: 'docs/guide.md' },
        expected: 'docs/guide.md exists',
        codeRef: { path: 'docs/guide.md', blobSha: 'old' },
      });
      const toProtectStale = await claimsService.create({
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'race-stale',
        statement: 'The missing claim before the race.',
        probe: { type: 'file-exists', spec: 'docs/gone.md' },
        expected: 'docs/gone.md exists',
        codeRef: { path: 'docs/gone.md', blobSha: 'old-gone' },
      });

      const base = studyClaimWriter(harness.db, harness.now);
      const interleaved: StudyClaimsClient = {
        create: async (input) => {
          if (input.key === 'race-create') {
            const validated = await harness.app.inject({
              method: 'POST',
              url: `/api/internal/memory/claims/${toProtect.id}/validate`,
              headers: auth,
              payload: {
                projectId: project.id,
                outcome: 'passed',
                verifiedBy: 'human',
                commit: 'human-race',
                blobSha: 'human-race-sha',
              },
            });
            expect(validated.statusCode).toBe(200);
          }
          return base.create(input);
        },
        markStale: async (input) => {
          if (input.claimId === toProtectStale.id) {
            const validated = await harness.app.inject({
              method: 'POST',
              url: `/api/internal/memory/claims/${toProtectStale.id}/validate`,
              headers: auth,
              payload: {
                projectId: project.id,
                outcome: 'passed',
                verifiedBy: 'human',
                commit: 'human-race-stale',
                blobSha: 'human-race-stale-sha',
              },
            });
            expect(validated.statusCode).toBe(200);
          }
          return base.markStale(input);
        },
      };

      const run = await seedStudyRun(project.id, user.id, 'Race study');
      await onJobResult({ ...studyDeps(), studyClaims: interleaved }, run.job, 'succeeded', {
        study: {
          summary: 'Race.',
          claims: [
            {
              key: 'race-create',
              statement: 'The study overwrite.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'study' },
            },
          ],
          missingPaths: ['docs/gone.md'],
        },
      });

      const afterRows = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      const byId = new Map(afterRows.map((row) => [row.id, row]));
      expect(byId.get(toProtect.id)).toMatchObject({
        statement: 'The claim before the race.',
        status: 'fresh',
        verifiedBy: 'human',
        commit: 'human-race',
      });
      expect(byId.get(toProtectStale.id)).toMatchObject({
        statement: 'The missing claim before the race.',
        status: 'fresh',
        verifiedBy: 'human',
        commit: 'human-race-stale',
      });
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, run.intent.id), eq(artifacts.kind, 'study')));
      expect(artifact?.meta).toMatchObject({
        writtenKeys: [],
        skippedProtectedKeys: ['race-create'],
        staleKeys: [],
      });
      const [intentRow] = await harness.db
        .select()
        .from(intents)
        .where(eq(intents.id, run.intent.id));
      expect(intentRow?.status).toBe('awaiting_acceptance');
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('reports a failed review stage with the verification reason in the study overview', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-verify-fail-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      const user = await seedUser(harness.db, { name: 'Verify Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'verify-failure',
          name: 'Verify Failure',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      await harness.db
        .insert(projectMembers)
        .values({ projectId: project.id, userId: user.id, role: 'owner' });
      const cookie = authCookie(await seedSession(harness.db, user.id));

      const claimsService = new ClaimService({
        db: harness.db,
        repository: { upsertClaim: async () => '' },
        now: harness.now,
      });
      const manual = await claimsService.create({
        projectId: project.id,
        key: 'manual-verify',
        statement: 'A human claim.',
        probe: { type: 'file-exists', spec: 'docs/guide.md' },
        expected: 'docs/guide.md exists',
        codeRef: { path: 'docs/guide.md', blobSha: 'manual' },
      });
      await claimsService.validate(project.id, manual.id, {
        projectId: project.id,
        outcome: 'passed',
        verifiedBy: 'human',
        commit: 'human-1',
        blobSha: 'manual',
      });

      const base = studyClaimWriter(harness.db, harness.now);
      const mutating: StudyClaimsClient = {
        create: async (input) => {
          const validated = await harness.app.inject({
            method: 'POST',
            url: `/api/internal/memory/claims/${manual.id}/validate`,
            headers: auth,
            payload: {
              projectId: project.id,
              outcome: 'passed',
              verifiedBy: 'human-2',
              commit: 'human-2',
              blobSha: 'manual',
            },
          });
          expect(validated.statusCode).toBe(200);
          return base.create(input);
        },
        markStale: (input) => base.markStale(input),
      };

      const run = await seedStudyRun(project.id, user.id, 'Verify failure');
      await onJobResult({ ...studyDeps(), studyClaims: mutating }, run.job, 'succeeded', {
        study: {
          summary: 'Study.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The guide is present.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'guide' },
            },
          ],
          missingPaths: [],
        },
      });

      const overview = await harness.app.inject({
        method: 'GET',
        url: '/api/projects/verify-failure/study',
        headers: cookie,
      });
      expect(overview.statusCode).toBe(200);
      expect(overview.json()).toMatchObject({
        run: {
          intentId: run.intent.id,
          state: 'failed',
          stage: { kind: 'review', status: 'failed' },
          reason: expect.stringContaining('protected claim manual-verify changed during the study'),
        },
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('fails a refresh before writing any claim when a claim is outside the saved source set', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-outside-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      await mkdir(join(repo, 'src'));
      await writeFile(join(repo, 'src', 'app.ts'), 'export const app = true;\n');
      const user = await seedUser(harness.db, { name: 'Outside Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'outside-study',
          name: 'Outside Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      await harness.db
        .insert(projectMembers)
        .values({ projectId: project.id, userId: user.id, role: 'owner' });
      const ownerCookie = authCookie(await seedSession(harness.db, user.id));

      const refreshed = await harness.app.inject({
        method: 'POST',
        url: '/api/projects/outside-study/study/refresh',
        headers: ownerCookie,
      });
      expect(refreshed.statusCode).toBe(201);
      const body = refreshed.json<{ intent: { id: string } }>();
      const [researchJob] = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.intentId, body.intent.id));
      if (researchJob === undefined) throw new Error('refresh study job missing');
      await harness.db
        .update(jobs)
        .set({ status: 'running', attempt: 1, startedAt: harness.now() })
        .where(eq(jobs.id, researchJob.id));
      const [running] = await harness.db.select().from(jobs).where(eq(jobs.id, researchJob.id));
      if (running === undefined) throw new Error('running study job missing');

      await onJobResult(studyDeps(), running, 'succeeded', {
        summary: 'Read a path outside the source set.',
        study: {
          summary: 'Read a path outside the source set.',
          claims: [
            {
              key: 'inside-guide',
              statement: 'The documentation has a guide.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
            {
              key: 'outside-app',
              statement: 'The application exists.',
              probe: { type: 'file-exists', spec: 'src/app.ts' },
              expected: 'src/app.ts exists',
              codeRef: { path: 'src/app.ts', blobSha: 'sha-app' },
            },
          ],
          missingPaths: [],
        },
      });

      const [researchStage] = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, body.intent.id), eq(stages.kind, 'research')));
      expect(researchStage).toMatchObject({ status: 'failed' });
      expect(researchStage?.error).toContain('outside the source set');
      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      expect(claims).toEqual([]);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('adds no second claim for an existing key on a repeat study', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-repeat-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      await writeFile(join(repo, 'README.md'), '# Repeat\n');
      const user = await seedUser(harness.db, { name: 'Repeat Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'repeat-study',
          name: 'Repeat Study',
          repoUrl: repo,
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');

      const first = await seedStudyRun(project.id, user.id, 'First study');
      await onJobResult(studyDeps(), first.job, 'succeeded', {
        summary: 'First pass.',
        study: {
          summary: 'First pass.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The repository documents a guide.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-1' },
            },
          ],
          missingPaths: [],
        },
      });
      const afterFirst = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      expect(afterFirst).toHaveLength(1);
      const firstId = afterFirst[0]?.id;

      const second = await seedStudyRun(project.id, user.id, 'Second study');
      await onJobResult(studyDeps(), second.job, 'succeeded', {
        summary: 'Second pass.',
        study: {
          summary: 'Second pass.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The guide moved to a new location.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-2' },
            },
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

      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      expect(claims).toHaveLength(2);
      expect(claims.filter((claim) => claim.key === 'guide-exists')).toHaveLength(1);
      const guide = claims.find((claim) => claim.key === 'guide-exists');
      expect(guide?.id).toBe(firstId);
      expect(guide?.statement).toBe('The guide moved to a new location.');
      expect(guide?.intentId).toBe(second.intent.id);
      expect(claims.some((claim) => claim.key === 'readme-exists')).toBe(true);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('marks claims with missing sources stale and keeps protected claims unchanged', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-stale-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      await mkdir(join(repo, 'src'));
      await writeFile(join(repo, 'src', 'app.ts'), 'export const app = true;\n');
      const user = await seedUser(harness.db, { name: 'Stale Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'stale-study',
          name: 'Stale Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      const [previousStudy] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Previous study',
          statement: 'Study the repository',
          status: 'accepted',
          workflowId: 'study',
          createdBy: user.id,
        })
        .returning();
      if (previousStudy === undefined) throw new Error('previous study insert returned no row');
      const [researchIntent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Research intent',
          statement: 'Research the repository',
          status: 'accepted',
          workflowId: 'research',
          createdBy: user.id,
        })
        .returning();
      if (researchIntent === undefined) throw new Error('research intent insert returned no row');

      const claimsService = new ClaimService({
        db: harness.db,
        repository: { upsertClaim: async () => '' },
        now: harness.now,
      });
      const gone = await claimsService.create({
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'gone-guide',
        statement: 'The guide existed before.',
        probe: { type: 'file-exists', spec: 'docs/removed.md' },
        expected: 'docs/removed.md exists',
        codeRef: { path: 'docs/removed.md', blobSha: 'old' },
      });
      const outside = await claimsService.create({
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'outside-src',
        statement: 'The source entry point exists.',
        probe: { type: 'file-exists', spec: 'src/app.ts' },
        expected: 'src/app.ts exists',
        codeRef: { path: 'src/app.ts', blobSha: 'src' },
      });
      const manual = await claimsService.create({
        projectId: project.id,
        key: 'manual-readme',
        statement: 'A human wrote this claim.',
        probe: { type: 'file-exists', spec: 'README.md' },
        expected: 'README.md exists',
        codeRef: { path: 'README.md', blobSha: 'readme' },
      });
      const manualFresh = await claimsService.validate(project.id, manual.id, {
        projectId: project.id,
        outcome: 'passed',
        verifiedBy: 'human',
        commit: 'human-commit',
        blobSha: 'readme',
      });
      const researchClaim = await claimsService.create({
        projectId: project.id,
        intentId: researchIntent.id,
        key: 'research-claim',
        statement: 'A research intent wrote this claim.',
        probe: { type: 'file-exists', spec: 'docs/removed.md' },
        expected: 'docs/removed.md exists',
        codeRef: { path: 'docs/removed.md', blobSha: 'old' },
      });
      const alreadyStale = await claimsService.create({
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'already-stale',
        statement: 'A claim that is already stale.',
        probe: { type: 'file-exists', spec: 'other/old.md' },
        expected: 'other/old.md exists',
        codeRef: { path: 'other/old.md', blobSha: 'old' },
      });
      const staleBefore = await claimsService.validate(project.id, alreadyStale.id, {
        projectId: project.id,
        outcome: 'stale',
        verifiedBy: 'study',
        commit: 'old-run',
      });
      const beforeRows = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      const beforeManual = beforeRows.find((row) => row.id === manualFresh.id);

      const run = await seedStudyRun(project.id, user.id, 'Refresh docs');
      await onJobResult(studyDeps(), run.job, 'succeeded', {
        commit: 'run-commit',
        branch: 'main',
        study: {
          summary: 'Refreshed the guide.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The guide is present.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'guide' },
            },
            {
              key: 'manual-readme',
              statement: 'The study tried to overwrite this claim.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'guide' },
            },
          ],
          missingPaths: ['docs/removed.md'],
        },
      });

      const afterRows = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      const byId = new Map(afterRows.map((row) => [row.id, row]));
      for (const before of beforeRows) expect(byId.has(before.id)).toBe(true);
      const goneAfter = byId.get(gone.id);
      expect(goneAfter).toMatchObject({
        statement: 'The guide existed before.',
        status: 'stale',
        verifiedBy: 'study',
        commit: 'run-commit',
      });
      expect(goneAfter?.verifiedAt).not.toBeNull();
      const outsideAfter = byId.get(outside.id);
      expect(outsideAfter).toMatchObject({
        statement: 'The source entry point exists.',
        status: 'stale',
        verifiedBy: 'study',
        commit: 'run-commit',
      });
      const manualAfter = byId.get(manualFresh.id);
      expect(manualAfter).toMatchObject({
        statement: manualFresh.statement,
        status: manualFresh.status,
        verifiedBy: manualFresh.verifiedBy,
      });
      expect(manualAfter?.verifiedAt?.getTime()).toBe(beforeManual?.verifiedAt?.getTime());
      expect(byId.get(researchClaim.id)).toMatchObject({
        statement: researchClaim.statement,
        status: 'unverified',
        verifiedBy: null,
        verifiedAt: null,
      });
      const alreadyStaleAfter = byId.get(alreadyStale.id);
      expect(alreadyStaleAfter).toMatchObject({
        status: 'stale',
        verifiedBy: staleBefore.verifiedBy,
        commit: staleBefore.commit,
      });
      expect(alreadyStaleAfter?.verifiedAt?.getTime()).toBe(
        staleBefore.verifiedAt === null ? null : new Date(staleBefore.verifiedAt).getTime(),
      );
      const written = afterRows.find((row) => row.key === 'guide-exists');
      expect(written).toMatchObject({
        intentId: run.intent.id,
        statement: 'The guide is present.',
        status: 'unverified',
      });
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, run.intent.id), eq(artifacts.kind, 'study')));
      expect(artifact?.meta).toMatchObject({
        summary: 'Refreshed the guide.',
        writtenKeys: ['guide-exists'],
        skippedProtectedKeys: ['manual-readme'],
        sources: { mode: 'paths', paths: ['docs'] },
        commit: 'run-commit',
        branch: 'main',
      });
      expect(artifact?.meta?.staleKeys).toHaveLength(2);
      expect(artifact?.meta?.staleKeys).toEqual(
        expect.arrayContaining(['gone-guide', 'outside-src']),
      );
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('validates a refresh against the source set captured when it started', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-snapshot-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      await mkdir(join(repo, 'src'));
      await writeFile(join(repo, 'src', 'app.ts'), 'export const app = true;\n');
      const user = await seedUser(harness.db, { name: 'Snapshot Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'snapshot-study',
          name: 'Snapshot Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      await harness.db
        .insert(projectMembers)
        .values({ projectId: project.id, userId: user.id, role: 'owner' });
      const cookie = authCookie(await seedSession(harness.db, user.id));

      const refreshed = await harness.app.inject({
        method: 'POST',
        url: '/api/projects/snapshot-study/study/refresh',
        headers: cookie,
      });
      expect(refreshed.statusCode).toBe(201);
      const body = refreshed.json<{ intent: { id: string } }>();
      const changed = await harness.app.inject({
        method: 'PUT',
        url: '/api/projects/snapshot-study/sources',
        headers: cookie,
        payload: { paths: ['src'] },
      });
      expect(changed.statusCode).toBe(200);

      const [researchJob] = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.intentId, body.intent.id));
      if (researchJob === undefined) throw new Error('snapshot study job missing');
      await harness.db
        .update(jobs)
        .set({ status: 'running', attempt: 1, startedAt: harness.now() })
        .where(eq(jobs.id, researchJob.id));
      const [running] = await harness.db.select().from(jobs).where(eq(jobs.id, researchJob.id));
      if (running === undefined) throw new Error('running snapshot job missing');

      await onJobResult(studyDeps(), running, 'succeeded', {
        summary: 'Read docs/guide.md.',
        study: {
          summary: 'Read docs/guide.md.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The documentation has a guide.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
          ],
          missingPaths: [],
        },
      });

      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      expect(claims.map((claim) => claim.key)).toEqual(['guide-exists']);
      const [intent] = await harness.db
        .select()
        .from(intents)
        .where(eq(intents.id, body.intent.id));
      expect(intent?.status).toBe('awaiting_acceptance');
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(eq(artifacts.intentId, body.intent.id));
      const studyArtifact = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, body.intent.id), eq(artifacts.kind, 'study')));
      expect(studyArtifact[0]?.meta).toMatchObject({ sources: { mode: 'paths', paths: ['docs'] } });
      expect(artifact).toBeDefined();
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('protects and stales claims beyond the newest fifty and includes them in the prompt', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-bulk-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      const user = await seedUser(harness.db, { name: 'Bulk Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'bulk-study',
          name: 'Bulk Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      await harness.db
        .insert(projectMembers)
        .values({ projectId: project.id, userId: user.id, role: 'owner' });
      const cookie = authCookie(await seedSession(harness.db, user.id));
      const [previousStudy] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Previous study',
          statement: 'Study the repository',
          status: 'accepted',
          workflowId: 'study',
          createdBy: user.id,
        })
        .returning();
      if (previousStudy === undefined) throw new Error('previous study insert returned no row');

      const probe = { type: 'file-exists' as const, spec: 'docs/guide.md' };
      const recent = Array.from({ length: 58 }, (_, index) => ({
        id: memoryId(project.id, 'claim', `recent-${index}`),
        projectId: project.id,
        intentId: previousStudy.id,
        key: `recent-${index}`,
        statement: `Recent claim ${index}.`,
        probe,
        expected: 'docs/guide.md exists',
        status: 'unverified' as const,
        codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      }));
      const protectedOld = {
        id: memoryId(project.id, 'claim', 'protected-old'),
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'protected-old',
        statement: 'A human verified this claim.',
        probe,
        expected: 'docs/guide.md exists',
        status: 'fresh' as const,
        codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
        verifiedBy: 'human',
        verifiedAt: new Date('2026-01-01T00:00:00.000Z'),
        commit: 'human-commit',
        blobSha: 'sha-guide',
        updatedAt: new Date('2025-12-31T00:00:00.000Z'),
      };
      const missingOld = {
        id: memoryId(project.id, 'claim', 'missing-old'),
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'missing-old',
        statement: 'The old guide existed.',
        probe,
        expected: 'docs/guide.md exists',
        status: 'unverified' as const,
        codeRef: { path: 'docs/old.md', blobSha: 'sha-old' },
        updatedAt: new Date('2025-12-30T00:00:00.000Z'),
      };
      await harness.db.insert(memoryClaims).values([...recent, protectedOld, missingOld]);

      const refreshed = await harness.app.inject({
        method: 'POST',
        url: '/api/projects/bulk-study/study/refresh',
        headers: cookie,
      });
      expect(refreshed.statusCode).toBe(201);
      const body = refreshed.json<{ intent: { id: string } }>();
      const [researchJob] = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.intentId, body.intent.id));
      if (researchJob === undefined) throw new Error('bulk study job missing');
      const prompt = (researchJob.payload as { prompt?: string }).prompt ?? '';
      expect(prompt).toContain('- protected-old: docs/guide.md');
      expect(prompt).toContain('- missing-old: docs/old.md');

      await harness.db
        .update(jobs)
        .set({ status: 'running', attempt: 1, startedAt: harness.now() })
        .where(eq(jobs.id, researchJob.id));
      const [running] = await harness.db.select().from(jobs).where(eq(jobs.id, researchJob.id));
      if (running === undefined) throw new Error('running bulk job missing');

      await onJobResult(studyDeps(), running, 'succeeded', {
        summary: 'Refreshed the guide.',
        study: {
          summary: 'Refreshed the guide.',
          claims: [
            {
              key: 'protected-old',
              statement: 'The study tried to overwrite this claim.',
              probe,
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
            {
              key: 'new-claim',
              statement: 'A new claim.',
              probe,
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
          ],
          missingPaths: ['docs/old.md'],
        },
      });

      const after = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      const byId = new Map(after.map((row) => [row.id, row]));
      expect(byId.get(protectedOld.id)).toMatchObject({
        statement: 'A human verified this claim.',
        status: 'fresh',
        verifiedBy: 'human',
      });
      expect(byId.get(protectedOld.id)?.verifiedAt?.getTime()).toBe(
        protectedOld.verifiedAt.getTime(),
      );
      expect(byId.get(missingOld.id)).toMatchObject({ status: 'stale', verifiedBy: 'study' });
      expect(after.find((row) => row.key === 'new-claim')).toMatchObject({
        statement: 'A new claim.',
        status: 'unverified',
      });
      const [studyArtifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, body.intent.id), eq(artifacts.kind, 'study')));
      expect(studyArtifact?.meta).toMatchObject({
        skippedProtectedKeys: ['protected-old'],
        staleKeys: ['missing-old'],
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('does not overwrite or stale a claim protected during the run', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-race-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      await writeFile(join(repo, 'docs', 'old.md'), '# Old\n');
      const user = await seedUser(harness.db, { name: 'Race Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'race-study',
          name: 'Race Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      const [previousStudy] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Previous study',
          statement: 'Study the repository',
          status: 'accepted',
          workflowId: 'study',
          createdBy: user.id,
        })
        .returning();
      if (previousStudy === undefined) throw new Error('previous study insert returned no row');
      const probe = { type: 'file-exists' as const, spec: 'docs/guide.md' };
      const raceKey = {
        id: memoryId(project.id, 'claim', 'race-key'),
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'race-key',
        statement: 'Original race claim.',
        probe,
        expected: 'docs/guide.md exists',
        status: 'unverified' as const,
        codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
      };
      const staleRace = {
        id: memoryId(project.id, 'claim', 'stale-race'),
        projectId: project.id,
        intentId: previousStudy.id,
        key: 'stale-race',
        statement: 'Original stale candidate.',
        probe,
        expected: 'docs/guide.md exists',
        status: 'unverified' as const,
        codeRef: { path: 'docs/old.md', blobSha: 'sha-old' },
      };
      await harness.db.insert(memoryClaims).values([raceKey, staleRace]);

      const run = await seedStudyRun(project.id, user.id, 'Race');
      const base = studyClaimWriter(harness.db, harness.now);
      const service = new ClaimService({
        db: harness.db,
        repository: { upsertClaim: async () => '' },
        now: harness.now,
      });
      const racing: StudyClaimsClient = {
        create: async (input) => {
          if (input.key === 'race-key') {
            await service.validate(project.id, raceKey.id, {
              projectId: project.id,
              outcome: 'passed',
              verifiedBy: 'human',
              commit: 'human-create',
            });
          }
          return base.create(input);
        },
        markStale: async (input) => {
          if (input.claimId === staleRace.id) {
            await service.validate(project.id, staleRace.id, {
              projectId: project.id,
              outcome: 'passed',
              verifiedBy: 'human',
              commit: 'human-stale',
            });
          }
          return base.markStale(input);
        },
      };

      await onJobResult(studyDeps(racing), run.job, 'succeeded', {
        summary: 'Attempted refresh.',
        study: {
          summary: 'Attempted refresh.',
          claims: [
            {
              key: 'race-key',
              statement: 'The study tried to overwrite the race claim.',
              probe,
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
          ],
          missingPaths: ['docs/old.md'],
        },
      });

      const after = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      const byId = new Map(after.map((row) => [row.id, row]));
      expect(byId.get(raceKey.id)).toMatchObject({
        statement: 'Original race claim.',
        status: 'fresh',
        verifiedBy: 'human',
      });
      expect(byId.get(raceKey.id)?.verifiedAt).not.toBeNull();
      expect(byId.get(staleRace.id)).toMatchObject({
        statement: 'Original stale candidate.',
        status: 'fresh',
        verifiedBy: 'human',
      });
      expect(byId.get(staleRace.id)?.verifiedAt).not.toBeNull();
      const [intent] = await harness.db
        .select()
        .from(intents)
        .where(eq(intents.id, run.intent.id));
      expect(intent?.status).toBe('awaiting_acceptance');
      const [studyArtifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, run.intent.id), eq(artifacts.kind, 'study')));
      expect(studyArtifact?.meta).toMatchObject({
        skippedProtectedKeys: ['race-key'],
        staleKeys: [],
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('does not overwrite a claim inserted concurrently for a missing key', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-absent-race-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      const user = await seedUser(harness.db, { name: 'Absent Race Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'absent-race-study',
          name: 'Absent Race Study',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      const run = await seedStudyRun(project.id, user.id, 'Absent race');
      const externalKey = 'outside-absent';
      const externalId = memoryId(project.id, 'claim', externalKey);
      const verifiedAt = new Date('2026-01-04T00:00:00.000Z');
      const waitForStudyInsert = async (): Promise<void> => {
        for (let attempt = 0; attempt < 500; attempt += 1) {
          const result = await harness.pool.query<{ waiting: string }>(
            `SELECT count(*)::text AS waiting
               FROM pg_stat_activity
              WHERE datname = current_database()
                AND pid <> pg_backend_pid()
                AND wait_event_type = 'Lock'
                AND query ILIKE '%insert into%memory_claims%'`,
          );
          if ((result.rows[0]?.waiting ?? '0') !== '0') return;
          await new Promise<void>((resolve) => setTimeout(resolve, 10));
        }
        throw new Error('the study claim insert did not wait for the external claim');
      };
      const external = await harness.pool.connect();
      let studyPromise: Promise<void> | undefined;
      let committed = false;
      try {
        await external.query('BEGIN');
        await external.query(
          `INSERT INTO memory_claims
             (id, project_id, key, statement, probe, expected, status, code_ref,
              verified_by, verified_at, commit, blob_sha, updated_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9, $10, $11, $12, $13)`,
          [
            externalId,
            project.id,
            externalKey,
            'A claim inserted outside the study.',
            JSON.stringify({ type: 'file-exists', spec: 'docs/guide.md' }),
            'docs/guide.md exists',
            'fresh',
            JSON.stringify({ path: 'docs/guide.md', blobSha: 'human-sha' }),
            'human',
            verifiedAt,
            'human-commit',
            'human-sha',
            verifiedAt,
          ],
        );
        const write = onJobResult(studyDeps(), run.job, 'succeeded', {
          summary: 'Attempted refresh.',
          study: {
            summary: 'Attempted refresh.',
            claims: [
              {
                key: externalKey,
                statement: 'The study tried to overwrite the outside claim.',
                probe: { type: 'file-exists', spec: 'docs/guide.md' },
                expected: 'docs/guide.md exists',
                codeRef: { path: 'docs/guide.md', blobSha: 'study-sha' },
              },
            ],
            missingPaths: [],
          },
        });
        studyPromise = write;
        await waitForStudyInsert();
        await external.query('COMMIT');
        committed = true;
        await write;
      } finally {
        if (!committed) await external.query('ROLLBACK').catch(() => undefined);
        external.release();
        if (studyPromise !== undefined) await studyPromise.catch(() => undefined);
      }

      const rows = await harness.db
        .select()
        .from(memoryClaims)
        .where(and(eq(memoryClaims.projectId, project.id), eq(memoryClaims.key, externalKey)));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: externalId,
        statement: 'A claim inserted outside the study.',
        status: 'fresh',
        verifiedBy: 'human',
        intentId: null,
        commit: 'human-commit',
        blobSha: 'human-sha',
      });
      expect(rows[0]?.verifiedAt?.getTime()).toBe(verifiedAt.getTime());
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, run.intent.id), eq(artifacts.kind, 'study')));
      expect(artifact?.meta).toMatchObject({
        writtenKeys: [],
        skippedProtectedKeys: [externalKey],
      });
      const [intent] = await harness.db
        .select()
        .from(intents)
        .where(eq(intents.id, run.intent.id));
      expect(intent?.status).toBe('awaiting_acceptance');
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('does not overwrite a protected claim inserted concurrently for a missing key', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-absent-race-'));
    let releaseExternal = (): void => {};
    let externalTransaction: Promise<void> | null = null;
    let studyRun: Promise<void> | null = null;
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      const user = await seedUser(harness.db, { name: 'Absent Race Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'absent-race',
          name: 'Absent Race',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      const run = await seedStudyRun(project.id, user.id, 'Absent race');
      const key = 'absent-key';
      const verifiedAt = harness.now();
      let markInserted = (): void => {};
      const inserted = new Promise<void>((resolve) => {
        markInserted = resolve;
      });
      const hold = new Promise<void>((resolve) => {
        releaseExternal = resolve;
      });
      externalTransaction = harness.db.transaction(async (tx) => {
        await tx.insert(memoryClaims).values({
          id: memoryId(project.id, 'claim', key),
          projectId: project.id,
          intentId: null,
          key,
          statement: 'The outside claim.',
          probe: { type: 'file-exists', spec: 'docs/guide.md' },
          expected: 'docs/guide.md exists',
          status: 'fresh',
          codeRef: { path: 'docs/guide.md', blobSha: 'outside' },
          verifiedBy: 'human',
          verifiedAt,
          commit: 'human-outside',
        });
        markInserted();
        await hold;
      });
      await inserted;
      studyRun = onJobResult(studyDeps(), run.job, 'succeeded', {
        study: {
          summary: 'Attempted study.',
          claims: [
            {
              key,
              statement: 'The study overwrite.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'study' },
            },
          ],
          missingPaths: [],
        },
      });

      const observer = await harness.pool.connect();
      try {
        let blocked = false;
        const deadline = Date.now() + 5_000;
        while (Date.now() < deadline) {
          const result = await observer.query<{ count: string }>(
            `select count(*)::text as count from pg_stat_activity
             where wait_event_type = 'Lock' and query ilike '%memory_claims%'`,
          );
          if (Number(result.rows[0]?.count) > 0) {
            blocked = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        expect(blocked).toBe(true);
      } finally {
        observer.release();
      }

      releaseExternal();
      await externalTransaction;
      await studyRun;

      const [claim] = await harness.db
        .select()
        .from(memoryClaims)
        .where(and(eq(memoryClaims.projectId, project.id), eq(memoryClaims.key, key)));
      expect(claim).toMatchObject({
        statement: 'The outside claim.',
        status: 'fresh',
        verifiedBy: 'human',
        verifiedAt,
        intentId: null,
        commit: 'human-outside',
      });
      const [artifact] = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, run.intent.id), eq(artifacts.kind, 'study')));
      expect(artifact?.meta).toMatchObject({
        writtenKeys: [],
        skippedProtectedKeys: [key],
      });
      const [intent] = await harness.db.select().from(intents).where(eq(intents.id, run.intent.id));
      expect(intent?.status).toBe('awaiting_acceptance');
    } finally {
      releaseExternal();
      await externalTransaction?.catch(() => undefined);
      await studyRun?.catch(() => undefined);
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('leaves the research stage open when a finished study job is requeued', async () => {
    const user = await seedUser(harness.db, { name: 'Requeue Owner' });
    await harness.db.insert(projects).values({
      id: PROJECT_ID,
      key: 'requeue-study',
      name: 'Requeue Study',
      description: null,
      repoUrl: null,
      defaultBranch: 'main',
      createdBy: user.id,
    });
    await harness.db
      .insert(projectMembers)
      .values({ projectId: PROJECT_ID, userId: user.id, role: 'owner' });
    const [runner] = await harness.db
      .insert(runners)
      .values({
        name: 'requeue-runner',
        ownerUserId: user.id,
        tokenHash: 'requeue-runner-token-hash',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        capabilities: ['dsh'],
        status: 'online',
      })
      .returning();
    if (runner === undefined) throw new Error('runner insert returned no row');
    const run = await seedStudyRun(PROJECT_ID, user.id, 'Requeue');
    await harness.db
      .update(jobs)
      .set({ runnerId: runner.id })
      .where(eq(jobs.id, run.job.id));
    const [staleJob] = await harness.db.select().from(jobs).where(eq(jobs.id, run.job.id));
    if (staleJob === undefined) throw new Error('stale job missing');
    await harness.db
      .update(jobs)
      .set({ status: 'succeeded', finishedAt: harness.now() })
      .where(eq(jobs.id, run.job.id));

    const cancelled: string[] = [];
    const result = await requeueJob(
      {
        ...studyDeps(),
        cancelJob: (_runnerId, jobId) => {
          cancelled.push(jobId);
        },
      },
      staleJob,
      harness.now(),
      'runner disconnected',
    );
    expect(result).toBe('expired');
    const [jobAfter] = await harness.db.select().from(jobs).where(eq(jobs.id, run.job.id));
    expect(jobAfter?.status).toBe('succeeded');
    const [stageAfter] = await harness.db
      .select()
      .from(stages)
      .where(eq(stages.id, run.stage.id));
    expect(stageAfter?.status).toBe('pending');
    expect(cancelled).toEqual([]);
  });

  it('reports a failed deterministic review from the study overview', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-verify-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');
      const user = await seedUser(harness.db, { name: 'Verify Owner' });
      const [project] = await harness.db
        .insert(projects)
        .values({
          key: 'verify-fail',
          name: 'Verify Fail',
          repoUrl: repo,
          sourcePaths: ['docs'],
          defaultBranch: 'main',
          createdBy: user.id,
        })
        .returning();
      if (project === undefined) throw new Error('project insert returned no row');
      await harness.db
        .insert(projectMembers)
        .values({ projectId: project.id, userId: user.id, role: 'owner' });
      const cookie = authCookie(await seedSession(harness.db, user.id));
      const run = await seedStudyRun(project.id, user.id, 'Verify');
      const base = studyClaimWriter(harness.db, harness.now);
      const corrupting: StudyClaimsClient = {
        create: async (input) => {
          const created = await base.create(input);
          if (created !== null) {
            await harness.db
              .update(memoryClaims)
              .set({ statement: 'changed after write' })
              .where(eq(memoryClaims.id, created.id));
          }
          return created;
        },
        markStale: base.markStale,
      };

      await onJobResult(studyDeps(corrupting), run.job, 'succeeded', {
        summary: 'Read the guide.',
        study: {
          summary: 'Read the guide.',
          claims: [
            {
              key: 'guide-exists',
              statement: 'The documentation has a guide.',
              probe: { type: 'file-exists', spec: 'docs/guide.md' },
              expected: 'docs/guide.md exists',
              codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
            },
          ],
          missingPaths: [],
        },
      });

      const response = await harness.app.inject({
        method: 'GET',
        url: '/api/projects/verify-fail/study',
        headers: cookie,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        run: {
          intentId: run.intent.id,
          intentStatus: 'clarifying',
          state: 'failed',
          stage: { kind: 'review', status: 'failed' },
          reason: expect.stringContaining('was not saved as written'),
        },
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('selects the ACs of the spec current at the requested stage', async () => {
    const user = await seed();
    await harness.db.insert(intents).values({
      id: INTENT_ID,
      projectId: PROJECT_ID,
      title: 'Staged specs',
      statement: 'Each stage reads its own spec version',
      status: 'clarifying',
      createdBy: user.id,
    });
    await harness.db.insert(specs).values([
      {
        id: SPEC_ID,
        intentId: INTENT_ID,
        version: 1,
        bodyMd: '# approved',
        status: 'approved',
        sha256: 'sha-v1',
      },
      {
        id: SPEC2_ID,
        intentId: INTENT_ID,
        version: 2,
        bodyMd: '# draft',
        status: 'draft',
        sha256: 'sha-v2',
      },
    ]);
    await harness.db.insert(requirements).values([
      {
        id: REQUIREMENT_ID,
        specId: SPEC_ID,
        acId: 'AC-DONE',
        text: 'The approved AC',
        kind: 'functional',
        status: 'open',
      },
      {
        id: REQUIREMENT2_ID,
        specId: SPEC2_ID,
        acId: 'AC-DRAFT',
        text: 'The draft AC',
        kind: 'functional',
        status: 'open',
      },
    ]);

    const graph = new FakeGraph();
    const degraded = new DegradedRegistry(FIXED_NOW, logger);
    const pack = (stage?: MemoryStage) =>
      buildContextPack(
        { db: harness.db, graph, claims: harness.memory.claims, degraded },
        { projectId: PROJECT_ID, intentId: INTENT_ID, ...(stage === undefined ? {} : { stage }) },
      );

    const build = await pack('build');
    expect(build.text).toContain('AC-DONE');
    expect(build.text).not.toContain('AC-DRAFT');

    const critic = await pack('spec_critic');
    expect(critic.text).toContain('AC-DRAFT');
    expect(critic.text).not.toContain('AC-DONE');

    const intake = await pack('intake');
    expect(intake.text).not.toContain('AC-');

    const current = await pack();
    expect(current.text).toContain('AC-DRAFT');
    expect(current.text).not.toContain('AC-DONE');

    for (const stage of ['discuss', 'research', 'reproduce'] satisfies MemoryStage[]) {
      expect((await pack(stage)).text).not.toContain('AC-');
    }
    for (const stage of ['tests', 'docs'] satisfies MemoryStage[]) {
      const stagePack = await pack(stage);
      expect(stagePack.text).toContain('AC-DONE');
      expect(stagePack.text).not.toContain('AC-DRAFT');
    }
  });
});
