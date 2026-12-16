import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MemoryBundle, MemoryHealth, MemorySearchResult } from '@intentra/contracts';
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
import { captureQueries } from './query-count.js';
import { decisions, intents, memoryClaims, projects } from '../src/db/schema.js';

const INTERNAL_TOKEN = 'test-internal-token-0123456789';
const auth = { authorization: `Bearer ${INTERNAL_TOKEN}` };
const CLAIM_CODES = {
  probe: { type: 'test' as const, spec: 'test/memory-read.test.ts' },
  expected: 'the probe passes',
  codeRef: { path: 'apps/api/src/memory/search.ts', symbol: 'search', blobSha: 'sha-fresh' },
};

const claimRow = (input: {
  id?: string;
  projectId: string;
  key: string;
  statement: string;
  status: 'fresh' | 'stale' | 'contradicted' | 'unverified';
  updatedAt: string;
  createdAt?: string;
  intentId?: string | null;
}) => ({
  id: input.id ?? randomUUID(),
  projectId: input.projectId,
  intentId: input.intentId ?? null,
  key: input.key,
  statement: input.statement,
  probe: CLAIM_CODES.probe,
  expected: CLAIM_CODES.expected,
  status: input.status,
  codeRef: input.key === 'contradicted-claim' ? null : CLAIM_CODES.codeRef,
  verifiedBy: input.status === 'unverified' ? null : 'runner-1',
  verifiedAt: input.status === 'unverified' ? null : new Date(input.updatedAt),
  commit: input.status === 'unverified' ? null : 'commit-a',
  blobSha: input.key === 'contradicted-claim' ? null : 'sha-fresh',
  createdAt: new Date(input.createdAt ?? input.updatedAt),
  updatedAt: new Date(input.updatedAt),
});

describe.skipIf(!hasDatabase)('memory read API', () => {
  let harness: Harness;
  let memberId: string;
  let memberCookie: { cookie: string; origin: string };
  let strangerCookie: { cookie: string; origin: string };
  let alphaWorkspaceId: string;
  let projectId: string;
  let otherProjectId: string;
  let intentAId: string;
  let otherIntentId: string;

  beforeAll(async () => {
    harness = await createHarness(
      {
        MEMORY_INTERNAL_TOKEN: INTERNAL_TOKEN,
        FALKORDB_URL: 'redis://127.0.0.1:1',
        OLLAMA_URL: 'http://127.0.0.1:1',
        QDRANT_URL: 'http://127.0.0.1:1',
      },
      { now: () => new Date('2026-11-26T10:00:00.000Z') },
    );
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await resetDatabase(harness.db);
    const member = await seedUser(harness.db, { name: 'Member' });
    const stranger = await seedUser(harness.db, { name: 'Stranger' });
    memberId = member.id;
    const alphaWorkspace = await seedWorkspace(harness.db, 'memory', 'Memory');
    const betaWorkspace = await seedWorkspace(harness.db, 'other', 'Other');
    alphaWorkspaceId = alphaWorkspace.id;
    const [alpha] = await harness.db
      .insert(projects)
      .values({ key: 'memory', name: 'Memory', createdBy: member.id, workspaceId: alphaWorkspace.id })
      .returning();
    const [beta] = await harness.db
      .insert(projects)
      .values({ key: 'other', name: 'Other', createdBy: member.id, workspaceId: betaWorkspace.id })
      .returning();
    if (!alpha || !beta) throw new Error('seed project failed');
    projectId = alpha.id;
    otherProjectId = beta.id;
    await addWorkspaceMember(harness.db, alphaWorkspace.id, member.id, 'owner');
    await addWorkspaceMember(harness.db, betaWorkspace.id, member.id, 'owner');
    memberCookie = authCookie(await seedSession(harness.db, member.id));
    strangerCookie = authCookie(await seedSession(harness.db, stranger.id));

    const [intentA] = await harness.db
      .insert(intents)
      .values({ projectId, title: 'Store', statement: 'Store the runbook', createdBy: member.id })
      .returning();
    const [intentB] = await harness.db
      .insert(intents)
      .values({ projectId: otherProjectId, title: 'Other', statement: 'Other work', createdBy: member.id })
      .returning();
    if (!intentA || !intentB) throw new Error('seed intent failed');
    intentAId = intentA.id;
    otherIntentId = intentB.id;

    await harness.db.insert(memoryClaims).values([
      claimRow({
        projectId,
        key: 'bundle-newer',
        statement: 'The runbook names bubblewrap',
        status: 'fresh',
        updatedAt: '2026-11-26T10:05:00.000Z',
        createdAt: '2026-11-26T10:00:00.000Z',
      }),
      claimRow({
        projectId,
        key: 'bundle-older',
        statement: 'The cache returns a hit',
        status: 'fresh',
        updatedAt: '2026-11-26T10:00:00.000Z',
        createdAt: '2026-11-26T09:50:00.000Z',
      }),
      claimRow({
        projectId,
        key: 'contradicted-claim',
        statement: 'The old runbook is wrong',
        status: 'contradicted',
        updatedAt: '2026-11-26T09:00:00.000Z',
      }),
      claimRow({
        projectId,
        key: 'intent-claim',
        statement: 'Which store?',
        status: 'unverified',
        updatedAt: '2026-11-26T10:01:00.000Z',
        intentId: intentAId,
      }),
      claimRow({
        projectId: otherProjectId,
        key: 'foreign-claim',
        statement: 'Foreign project claim',
        status: 'fresh',
        updatedAt: '2026-11-26T10:06:00.000Z',
      }),
    ]);
    await harness.db.insert(decisions).values([
      {
        workspaceId: alphaWorkspace.id,
        projectId,
        intentId: intentAId,
        question: 'Which store?',
        answer: 'Postgres cache',
        status: 'accepted',
        authorKind: 'human',
        authorId: member.id,
        createdAt: new Date('2026-11-26T10:02:00.000Z'),
      },
      {
        workspaceId: alphaWorkspace.id,
        projectId,
        intentId: intentAId,
        question: 'Older choice',
        answer: 'Trigram',
        status: 'accepted',
        authorKind: 'human',
        authorId: member.id,
        createdAt: new Date('2026-11-26T09:30:00.000Z'),
      },
      {
        workspaceId: betaWorkspace.id,
        projectId: otherProjectId,
        intentId: otherIntentId,
        question: 'Foreign choice',
        answer: 'Other cache',
        status: 'accepted',
        authorKind: 'human',
        authorId: member.id,
        createdAt: new Date('2026-11-26T10:03:00.000Z'),
      },
    ]);
  });

  const get = (headers: { cookie: string; origin: string } | undefined, url: string) =>
    harness.app.inject({ method: 'GET', url, ...(headers === undefined ? {} : { headers }) });

  it('bundles claims and recent decisions for one project', async () => {
    const capture = await captureQueries(harness.pool, () =>
      get(memberCookie, `/api/projects/memory/memory/bundle?status=fresh`),
    );
    const response = capture.result;
    expect(response.statusCode).toBe(200);
    // 7: the shared scope-key loader adds one batched query (+1, not per row).
    expect(capture.count).toBeLessThanOrEqual(7);
    const bundle = response.json<MemoryBundle>();
    expect(bundle.claims.map((claim) => claim.key)).toEqual(['bundle-newer', 'bundle-older']);
    expect(bundle.claims.some((claim) => claim.key === 'foreign-claim')).toBe(false);
    expect(bundle.decisions).toHaveLength(2);
    expect(bundle.decisions[0]?.question).toBe('Which store?');
    expect(bundle.decisions[0]?.answer).toBe('Postgres cache');

    const all = (await get(memberCookie, `/api/projects/memory/memory/bundle`)).json<MemoryBundle>();
    expect(all.claims.map((claim) => claim.key)).toContain('contradicted-claim');
    expect(all.claims.find((claim) => claim.key === 'contradicted-claim')?.status).toBe('contradicted');
    expect(all.claims.map((claim) => claim.key)).not.toContain('foreign-claim');

    expect((await get(undefined, `/api/projects/memory/memory/bundle`)).statusCode).toBe(401);
  });

  it('bundles claims and recent decisions for the workspace projects only', async () => {
    const [second] = await harness.db
      .insert(projects)
      .values({ key: 'second', name: 'Second', createdBy: memberId, workspaceId: alphaWorkspaceId })
      .returning();
    if (!second) throw new Error('seed second project failed');
    await harness.db.insert(memoryClaims).values(
      claimRow({
        projectId: second.id,
        key: 'second-project-claim',
        statement: 'The second project names bubblewrap',
        status: 'fresh',
        updatedAt: '2026-11-26T10:07:00.000Z',
      }),
    );

    const response = await get(memberCookie, `/api/workspaces/memory/memory`);
    expect(response.statusCode).toBe(200);
    const bundle = response.json<MemoryBundle>();
    expect(bundle.claims.map((claim) => claim.key)).toContain('second-project-claim');
    expect(bundle.claims.map((claim) => claim.key)).toContain('bundle-newer');
    expect(bundle.claims.map((claim) => claim.key)).not.toContain('foreign-claim');
    expect(bundle.claims[0]?.key).toBe('second-project-claim');
    expect(bundle.decisions).toHaveLength(2);
    expect(bundle.decisions.map((decision) => decision.question)).not.toContain('Foreign choice');

    const fresh = (
      await get(memberCookie, `/api/workspaces/memory/memory?status=fresh`)
    ).json<MemoryBundle>();
    expect(fresh.claims.map((claim) => claim.key)).toEqual([
      'second-project-claim',
      'bundle-newer',
      'bundle-older',
    ]);
    expect(fresh.claims.every((claim) => claim.status === 'fresh')).toBe(true);

    expect((await get(strangerCookie, `/api/workspaces/memory/memory`)).statusCode).toBe(403);
    expect((await get(undefined, `/api/workspaces/memory/memory`)).statusCode).toBe(401);
  });

  it('breaks claim order ties by id desc', async () => {
    await harness.db.insert(memoryClaims).values([
      claimRow({
        id: '00000000-0000-4000-8000-00000000000a',
        projectId,
        key: 'tie-a',
        statement: 'Tie older id',
        status: 'stale',
        updatedAt: '2026-11-26T09:10:00.000Z',
      }),
      claimRow({
        id: '00000000-0000-4000-8000-00000000000b',
        projectId,
        key: 'tie-b',
        statement: 'Tie newer id',
        status: 'stale',
        updatedAt: '2026-11-26T09:10:00.000Z',
      }),
    ]);

    const bundle = (
      await get(memberCookie, `/api/projects/memory/memory/bundle?status=stale`)
    ).json<MemoryBundle>();
    expect(bundle.claims.map((claim) => claim.key)).toEqual(['tie-b', 'tie-a']);
  });

  it('caps the bundle decisions at the newest twenty', async () => {
    await harness.db.insert(decisions).values(
      Array.from({ length: 21 }, (_, index) => ({
        projectId,
        intentId: intentAId,
        question: `cap-${index}`,
        answer: 'yes',
        status: 'accepted' as const,
        authorKind: 'human' as const,
        authorId: memberId,
        createdAt: new Date(Date.UTC(2026, 10, 26, 11, 0, index)),
      })),
    );

    const bundle = (
      await get(memberCookie, `/api/projects/memory/memory/bundle`)
    ).json<MemoryBundle>();
    expect(bundle.decisions).toHaveLength(20);
    expect(bundle.decisions[0]?.question).toBe('cap-20');
    expect(bundle.decisions.map((decision) => decision.question)).not.toContain('cap-0');
    expect(bundle.decisions.map((decision) => decision.question)).not.toContain('Which store?');
  });

  it('scopes the bundle to one intent', async () => {
    const scoped = (
      await get(memberCookie, `/api/projects/memory/memory/bundle?intent=${intentAId}`)
    ).json<MemoryBundle>();
    expect(scoped.claims).toHaveLength(1);
    expect(scoped.claims.every((claim) => claim.intentId === intentAId)).toBe(true);
    expect(scoped.decisions).toHaveLength(2);
    expect(scoped.decisions.every((decision) => decision.intentId === intentAId)).toBe(true);

    const foreign = (
      await get(memberCookie, `/api/projects/memory/memory/bundle?intent=${otherIntentId}`)
    ).json<MemoryBundle>();
    expect(foreign.claims).toHaveLength(0);
    expect(foreign.decisions).toHaveLength(0);
  });

  it('serves intent memory with intent RBAC', async () => {
    const response = await get(memberCookie, `/api/intents/${intentAId}/memory`);
    expect(response.statusCode).toBe(200);
    const bundle = response.json<MemoryBundle>();
    expect(bundle.claims.map((claim) => claim.key)).toContain('intent-claim');
    expect(bundle.decisions.map((decision) => decision.question)).toContain('Which store?');

    expect((await get(strangerCookie, `/api/intents/${intentAId}/memory`)).statusCode).toBe(403);
  });

  it('reports per-service degraded state', async () => {
    const clean = (await get(memberCookie, `/api/memory/health`)).json<MemoryHealth>();
    expect(clean.degraded).toBe(false);
    expect(clean.services.map((service) => service.service)).toEqual(['falkordb', 'qdrant', 'ollama']);
    expect(clean.services.every((service) => service.ok)).toBe(true);

    const search = await get(
      memberCookie,
      `/api/projects/memory/memory/search?q=bubblewrap`,
    );
    expect(search.statusCode).toBe(200);
    expect(search.json<MemorySearchResult>().items.length).toBeGreaterThan(0);

    const degraded = (await get(memberCookie, `/api/memory/health`)).json<MemoryHealth>();
    expect(degraded.degraded).toBe(true);
    const down = degraded.services.filter((service) => !service.ok);
    expect(down.length).toBeGreaterThan(0);
    for (const service of down) {
      expect(service.error).not.toBeNull();
      expect(Number.isNaN(Date.parse(service.since))).toBe(false);
      expect(new Date(service.since).toISOString()).toBe(service.since);
    }

    expect((await get(undefined, `/api/memory/health`)).statusCode).toBe(401);
  });

  it('searches workspace claims as facts and labels their project', async () => {
    const response = await get(
      memberCookie,
      `/api/workspaces/memory/memory/search?q=bubblewrap&kind=fact`,
    );
    expect(response.statusCode).toBe(200);
    const result = response.json<MemorySearchResult>();
    const fact = result.items.find((item) => item.text.includes('bubblewrap'));
    expect(fact).toMatchObject({ kind: 'fact', projectId });
    expect(fact?.meta?.source).toBe('trigram');

    const rule = (
      await get(memberCookie, `/api/workspaces/memory/memory/search?q=bubblewrap&kind=rule`)
    ).json<MemorySearchResult>();
    expect(rule.items).toHaveLength(0);

    const foreign = (
      await get(memberCookie, `/api/workspaces/memory/memory/search?q=foreign`)
    ).json<MemorySearchResult>();
    expect(foreign.items.some((item) => item.text.includes('Foreign project claim'))).toBe(false);

    expect(
      (
        await get(
          strangerCookie,
          `/api/workspaces/memory/memory/search?q=bubblewrap`,
        )
      ).statusCode,
    ).toBe(403);
  });

  it('publishes memory.updated on claim create and validate', async () => {
    const events: { type: string; projectId: string | null; data?: Record<string, unknown> }[] = [];
    const unsubscribe = harness.events.subscribe((event) => {
      if (event.type === 'memory.updated') events.push(event);
    });
    try {
      const created = await harness.app.inject({
        method: 'POST',
        url: '/api/internal/memory/claims',
        headers: auth,
        payload: {
          projectId,
          key: 'sse-claim',
          statement: 'The runner version is 0.1.0',
          ...CLAIM_CODES,
        },
      });
      expect(created.statusCode).toBe(201);
      const claim = created.json<{ id: string }>();
      expect(events).toHaveLength(1);

      const validated = await harness.app.inject({
        method: 'POST',
        url: `/api/internal/memory/claims/${claim.id}/validate`,
        headers: auth,
        payload: {
          projectId,
          outcome: 'passed',
          verifiedBy: 'runner-1',
          commit: 'commit-a',
        },
      });
      expect(validated.statusCode).toBe(200);
      expect(events).toHaveLength(2);
    } finally {
      unsubscribe();
    }
    expect(events).toHaveLength(2);
    for (const event of events) {
      expect(event.projectId).toBe(projectId);
      expect(typeof event.data?.claimId).toBe('string');
    }
  });

  it('returns the claim date and source in degraded search', async () => {
    const response = await get(memberCookie, `/api/projects/memory/memory/search?q=bubblewrap`);
    expect(response.statusCode).toBe(200);
    const hit = response
      .json<MemorySearchResult>()
      .items.find((item) => item.kind === 'fact' && item.text.includes('bubblewrap'));
    expect(hit).toBeDefined();
    expect(hit?.meta?.source).toBe('trigram');
    expect(hit?.meta?.createdAt).toBe('2026-11-26T10:00:00.000Z');
  });
});
