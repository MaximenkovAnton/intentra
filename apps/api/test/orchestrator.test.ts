import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { WebSocket } from 'ws';
import { JobPayloadSchema, type IntentCard, type IntentPriority, type JobPayload, type Plan } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  connectRunner as connectHarnessRunner,
  createHarness,
  createMockRunner as createHarnessMockRunner,
  hasDatabase,
  registerRunner as registerHarnessRunner,
  resetDatabase,
  RUNNER_HELLO as HELLO,
  seedProject,
  seedSession,
  seedUser,
  seedWorkspace,
  sha256,
  type Harness,
  type MockRunner,
  type WsMessage,
} from './harness.js';
import { INTENT_CARD, VALID_SPEC } from './fixtures.js';
import {
  artifacts,
  auditLog,
  decisions,
  dodRows,
  escalations,
  findings,
  intentMessages,
  intents,
  jobs,
  memoryClaims,
  notifications,
  projectRunners,
  projects,
  requirements,
  runners,
  specs,
  stages,
  taskRuns,
  verdicts,
  workspaceMembers,
  type IntentRow,
  type JobRow,
  type NotificationRow,
  type ProjectRow,
  type StageRow,
  type UserRow,
} from '../src/db/schema.js';
import { writeArtifact } from '../src/intents/artifacts.js';
import { resolveDecision } from '../src/intents/decisions.js';
import { ClaimService } from '../src/memory/claims.js';
import { type DecisionRecord, type EpisodeRecord } from '../src/memory/episodes.js';
import type { MemoryApi } from '../src/memory/index.js';
import { notifyRunnerOffline } from '../src/notifications/service.js';
import { onJobResult, startBuild } from '../src/orchestrator/flow.js';
import {
  claimJob,
  jobPayloadOf,
  nextQueuedJob,
  requeueJob,
  type OrchestratorDeps,
} from '../src/orchestrator/jobs.js';
import type { Database } from '../src/db/client.js';
import { createLogger } from '../src/logger.js';

const isRecord = (value: unknown): value is WsMessage =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (message: WsMessage, key: string): string => {
  const value = message[key];
  if (typeof value !== 'string') throw new Error(`message has no string ${key}`);
  return value;
};

const PLAN: Plan = {
  tasks: [
    {
      id: 'orchestrator-api',
      title: 'Orchestrator API',
      spec: 'Implement the orchestrator services.',
      paths: ['apps/api/src/orchestrator', 'apps/api/test/intents-api.test.ts'],
      acceptance: ['AC-1', 'AC-2'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
    },
  ],
};

const PLAN_TWO: Plan = {
  tasks: [
    {
      id: 'orchestrator-jobs',
      title: 'Job queue',
      spec: 'Implement the job queue.',
      paths: ['apps/api/src/orchestrator/jobs.ts', 'apps/api/test/intents-api.test.ts'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
    },
    {
      id: 'orchestrator-flow',
      title: 'Stage machine',
      spec: 'Implement the stage machine.',
      paths: ['apps/api/src/orchestrator/flow.ts'],
      acceptance: ['AC-2'],
      dependsOn: [],
      reviewLens: 'test-reviewer',
    },
  ],
};

const CONCURRENT_VERIFY_PLAN: Plan = {
  tasks: [
    {
      id: 'verify-alpha',
      title: 'Alpha task',
      spec: 'Implement the alpha task.',
      paths: ['apps/api/src/alpha'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'feature-delivery',
    },
    {
      id: 'verify-beta',
      title: 'Beta task',
      spec: 'Implement the beta task.',
      paths: ['apps/api/src/beta'],
      acceptance: ['AC-2'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'feature-delivery',
    },
    {
      id: 'verify-gamma',
      title: 'Gamma task',
      spec: 'Implement the gamma task after alpha.',
      paths: ['apps/api/src/gamma'],
      acceptance: ['AC-3'],
      dependsOn: ['verify-alpha'],
      reviewLens: 'code-reviewer',
      workflow: 'feature-delivery',
    },
  ],
};

const MIXED_PLAN: Plan = {
  tasks: [
    {
      id: 'mixed-feature',
      title: 'Feature delivery',
      spec: 'Implement the feature through the full build prompt.',
      paths: ['apps/api/src/feature', 'apps/api/test/intents-api.test.ts'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'feature-delivery',
    },
    {
      id: 'mixed-quickfix',
      title: 'Quick fix',
      spec: 'Make the smallest change.',
      paths: ['apps/api/src/quickfix', 'apps/api/test/intents-api.test.ts'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'quick-fix',
    },
    {
      id: 'mixed-bugfix',
      title: 'Bugfix',
      spec: 'Reproduce the bug, then fix it.',
      paths: ['apps/api/src/bugfix', 'apps/api/test/intents-api.test.ts'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'bugfix',
    },
    {
      id: 'mixed-tests',
      title: 'Test authoring',
      spec: 'Write the missing tests.',
      paths: ['apps/api/test'],
      acceptance: ['AC-2'],
      dependsOn: [],
      reviewLens: 'test-reviewer',
      workflow: 'test-authoring',
    },
    {
      id: 'mixed-research',
      title: 'Research',
      spec: 'Answer the question and write the report.',
      paths: ['docs/research'],
      acceptance: ['AC-2'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'research',
    },
    {
      id: 'mixed-docs',
      title: 'Docs',
      spec: 'Document the change.',
      paths: ['docs'],
      acceptance: ['AC-2'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'docs',
    },
  ],
};

const DEPENDENT_PLAN: Plan = {
  tasks: [
    {
      id: 'dep-feature',
      title: 'Dependency',
      spec: 'Land the dependency first.',
      paths: ['apps/api/src/dependency'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'feature-delivery',
    },
    {
      id: 'dep-docs',
      title: 'Dependent docs',
      spec: 'Document the dependency.',
      paths: ['docs'],
      acceptance: ['AC-2'],
      dependsOn: ['dep-feature'],
      reviewLens: 'code-reviewer',
      workflow: 'docs',
    },
  ],
};

const DEPENDENT_FIRST_PLAN: Plan = {
  tasks: [
    {
      id: 'dep-docs',
      title: 'Dependent docs',
      spec: 'Document the dependency.',
      paths: ['docs'],
      acceptance: ['AC-2'],
      dependsOn: ['dep-feature'],
      reviewLens: 'code-reviewer',
      workflow: 'docs',
    },
    {
      id: 'dep-feature',
      title: 'Dependency',
      spec: 'Land the dependency first.',
      paths: ['apps/api/src/dependency'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
      workflow: 'feature-delivery',
    },
  ],
};

const SINGLE_TASK_PLAN = (task: Plan['tasks'][number]): Plan => ({ tasks: [task] });

const RESEARCH_CARD: IntentCard = { ...INTENT_CARD, kind: 'research' };
const QUICK_FIX_CARD: IntentCard = { ...INTENT_CARD, kind: 'quick-fix' };
const BUGFIX_CARD: IntentCard = { ...INTENT_CARD, kind: 'bugfix' };
const PROJECT_SETUP_CARD: IntentCard = { ...INTENT_CARD, kind: 'project-setup' };

const INTENT_ROUTES: { kind: IntentCard['kind']; workflow: string; nextStage: string }[] = [
  { kind: 'feature', workflow: 'delivery', nextStage: 'spec' },
  { kind: 'quick-fix', workflow: 'quick-fix', nextStage: 'spec' },
  { kind: 'bugfix', workflow: 'bugfix', nextStage: 'reproduce' },
  { kind: 'project-setup', workflow: 'project-setup', nextStage: 'research' },
  { kind: 'research', workflow: 'research', nextStage: 'research' },
];

const memorySpy: { episodes: EpisodeRecord[]; decisions: DecisionRecord[] } = {
  episodes: [],
  decisions: [],
};

const INTERNAL_MEMORY_TOKEN = 'test-internal-token-0123456789';
let claimService: ClaimService | null = null;
const requireClaims = (): ClaimService => {
  if (claimService === null) throw new Error('claim service is not ready');
  return claimService;
};

const fakeMemory = (): MemoryApi => ({
  degraded: {
    snapshot: () => ({
      degraded: false,
      services: {
        falkordb: { ok: true, since: '2026-11-26T00:00:00.000Z', error: null },
        qdrant: { ok: true, since: '2026-11-26T00:00:00.000Z', error: null },
        ollama: { ok: true, since: '2026-11-26T00:00:00.000Z', error: null },
      },
    }),
  },
  graph: { snapshot: async () => ({ nodes: [], edges: [] }) },
  claims: {
    create: (input) => requireClaims().create(input),
    validate: (projectId, claimId, input) => requireClaims().validate(projectId, claimId, input),
    get: (projectId, claimId) => requireClaims().get(projectId, claimId),
    list: (projectId, filter) => requireClaims().list(projectId, filter),
    listAll: (projectId, options) => requireClaims().listAll(projectId, options),
    contradictedIds: (projectId) => requireClaims().contradictedIds(projectId),
  },
  search: { search: async () => ({ items: [], degraded: false }) },
  buildContextPack: async () => ({ text: '', bytes: 0, degraded: false, version: 1 }),
  recordEpisode: async (input) => {
    memorySpy.episodes.push(input);
  },
  recordDecision: async (input) => {
    memorySpy.decisions.push(input);
  },
  deleteProjects: async () => undefined,
});

describe.skipIf(!hasDatabase)('orchestrator', () => {
  let harness: Harness;
  let port = 0;
  let clock: Date | null = null;
  const mocks: MockRunner[] = [];

  beforeAll(async () => {
    harness = await createHarness(
      { MEMORY_INTERNAL_TOKEN: INTERNAL_MEMORY_TOKEN },
      {
        memory: fakeMemory(),
        now: () => clock ?? new Date(),
        studyClaims: () => ({
          create: (input) => requireClaims().create(input),
          markStale: ({ projectId, claimId, runRef }) =>
            requireClaims().validate(projectId, claimId, {
              projectId,
              outcome: 'stale',
              verifiedBy: 'study',
              commit: runRef,
            }),
        }),
      },
    );
    claimService = new ClaimService({
      db: harness.db,
      repository: { upsertClaim: async () => '' },
      now: harness.now,
    });
    await harness.app.listen({ host: '127.0.0.1', port: 0 });
    const address = harness.app.server.address();
    if (typeof address !== 'object' || address === null) throw new Error('app is not listening');
    port = address.port;
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    clock = null;
    await resetDatabase(harness.db);
    memorySpy.episodes.length = 0;
    memorySpy.decisions.length = 0;
  });
  afterEach(async () => {
    for (const mock of mocks) {
      if (mock.ws.readyState === WebSocket.OPEN) mock.close();
    }
    for (const mock of mocks) {
      await expect.poll(() => harness.app.orchestrator.hub.online(mock.runnerId), { timeout: 3000 }).toBe(false);
    }
    mocks.length = 0;
  });

  const describeJobs = async (runnerId: string): Promise<string> => {
    const rows = await harness.db
      .select({ id: jobs.id, status: jobs.status, runnerId: jobs.runnerId, intentId: jobs.intentId })
      .from(jobs)
      .where(eq(jobs.runnerId, runnerId));
    return `runner ${runnerId} jobs: ${rows.map((row) => `${row.status}:${row.intentId}`).join(', ') || 'none'}`;
  };

  const createMockRunner = async (runnerId: string, token: string): Promise<MockRunner> => {
    const mock = await createHarnessMockRunner(port, runnerId, token, () => describeJobs(runnerId));
    mocks.push(mock);
    return mock;
  };

  const setupProject = async (): Promise<{ owner: UserRow; project: ProjectRow; cookie: Record<string, string> }> => {
    const owner = await seedUser(harness.db, { isAdmin: true, name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    const cookie = authCookie(await seedSession(harness.db, owner.id));
    return { owner, project, cookie };
  };

  const registerRunner = (
    cookie: Record<string, string>,
    name = 'dsh-laptop',
    projectKey = 'acme',
  ): Promise<{ runnerId: string; token: string }> =>
    registerHarnessRunner(harness.app, cookie, name, projectKey);

  const connectRunner = async (
    cookie: Record<string, string>,
    name?: string,
    hello: WsMessage = HELLO,
  ): Promise<MockRunner> => {
    const mock = await connectHarnessRunner(harness.app, harness.db, port, cookie, name, hello);
    mocks.push(mock);
    return mock;
  };

  const createDraftThroughApi = async (cookie: Record<string, string>): Promise<string> => {
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/projects/acme/intents',
      headers: cookie,
      payload: { title: 'Orchestrate the flow', statement: 'Drive stages and jobs through a runner' },
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ id: string }>().id;
  };

  const startIntentThroughApi = async (
    cookie: Record<string, string>,
    intentId: string,
  ): Promise<void> => {
    const started = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/start`,
      headers: cookie,
    });
    expect(started.statusCode).toBe(200);
  };

  const createIntentThroughApi = async (cookie: Record<string, string>): Promise<string> => {
    const intentId = await createDraftThroughApi(cookie);
    await startIntentThroughApi(cookie, intentId);
    return intentId;
  };

  const postUserMessage = async (
    cookie: Record<string, string>,
    intentId: string,
    body: string,
  ): Promise<string> => {
    const posted = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/messages`,
      headers: cookie,
      payload: { body },
    });
    expect(posted.statusCode).toBe(201);
    return posted.json<{ id: string }>().id;
  };

  const nextOffer = async (mock: MockRunner): Promise<{ jobId: string; stage: string }> => {
    for (;;) {
      // A requeued or cancelled job may leave a job.cancel on the wire before the next offer.
      const message = await mock.next();
      const type = text(message, 'type');
      if (type === 'job.cancel') continue;
      expect(type).toBe('job.offer');
      const jobId = text(message, 'jobId');
      const [row] = await harness.db
        .select({ status: jobs.status })
        .from(jobs)
        .where(eq(jobs.id, jobId));
      // Starting an intent cancels the opening discussion; its already-sent offer carries the
      // cancelled job id and is not work the runner may accept.
      if (row?.status === 'cancelled') continue;
      return { jobId, stage: text(message, 'stage') };
    }
  };

  const offerFor = async (mock: MockRunner, stage: string): Promise<string> => {
    const offer = await nextOffer(mock);
    expect(offer.stage).toBe(stage);
    mock.send({ type: 'job.accept', jobId: offer.jobId });
    return offer.jobId;
  };

  // The intent verify runs once after the review on the merged branch. Most tests only need it
  // to pass; the tests that judge the intent verify build its job explicitly.
  const passIntentVerify = async (
    mock: MockRunner,
    result: Record<string, unknown> = { gates: [], claims: [], dodRows: [] },
  ): Promise<string> => {
    const jobId = await offerFor(mock, 'verify');
    const payload = jobPayloadOf(await currentJob(jobId));
    if (payload.taskId !== undefined) throw new Error('expected the intent verify, got a task verify');
    mock.send({ type: 'job.result', seq: 1, jobId, status: 'succeeded', result });
    return jobId;
  };

  const depsAroundTransactions = (
    before: () => Promise<void>,
    after: () => Promise<void>,
  ): OrchestratorDeps => {
    const db = new Proxy(harness.db, {
      get(target, property, receiver) {
        if (property !== 'transaction') return Reflect.get(target, property, receiver);
        return async (callback: Parameters<Database['transaction']>[0]) => {
          await before();
          const result = await target.transaction(callback);
          await after();
          return result;
        };
      },
    });
    return { db, events: harness.events, memory: harness.memory, now: harness.now, logger: createLogger('silent') };
  };

  const seedBlockedSpecCritic = async (
    project: ProjectRow,
    createdBy: string,
    card: typeof INTENT_CARD = INTENT_CARD,
  ): Promise<string> => {
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Blocked spec',
        statement: 'A spec the critic rejected twice',
        status: 'specified',
        createdBy,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'intent_card', meta: card });
    await harness.db.insert(specs).values({
      intentId: intent.id,
      version: 1,
      bodyMd: VALID_SPEC,
      status: 'in_review',
      sha256: sha256(VALID_SPEC),
    });
    await harness.db.insert(findings).values({
      intentId: intent.id,
      role: 'spec-critic',
      class: 'ambiguous',
      severity: 'blocking',
      requirement: 'AC-1 is ambiguous',
      evidence: 'AC-1: do it properly',
      requiredChange: 'Name the observable behaviour',
      round: 2,
      status: 'open',
    });
    const firstRound = new Date(Date.now() - 120_000);
    const secondRound = new Date(Date.now() - 60_000);
    await harness.db.insert(stages).values([
      {
        intentId: intent.id,
        kind: 'spec_critic',
        status: 'failed',
        startedAt: firstRound,
        finishedAt: new Date(firstRound.getTime() + 1_000),
        error: 'spec_critic requested changes',
      },
      {
        intentId: intent.id,
        kind: 'spec_critic',
        status: 'blocked',
        startedAt: new Date(secondRound.getTime() - 1_000),
        finishedAt: secondRound,
        error: 'spec_critic round limit reached',
      },
    ]);
    return intent.id;
  };

  const seedAwaitingIntent = async (project: ProjectRow, createdBy: string): Promise<IntentRow> => {
    const [row] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Awaiting acceptance',
        statement: 'A verified intent',
        status: 'awaiting_acceptance',
        createdBy,
      })
      .returning();
    if (!row) throw new Error('intent insert returned no row');
    return row;
  };

  const seedPlannedIntent = async (
    project: ProjectRow,
    createdBy: string,
    plan: Plan,
  ): Promise<IntentRow> => {
    const [row] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Planned intent',
        statement: 'Drive the plan through its task workflows',
        status: 'planned',
        createdBy,
      })
      .returning();
    if (!row) throw new Error('intent insert returned no row');
    await seedSpecRow(row.id);
    await writeArtifact(harness.db, { intentId: row.id, kind: 'plan', meta: { ...plan } });
    return row;
  };

  const seedFailedBuildPass = async (intent: IntentRow): Promise<StageRow> => {
    const [stage] = await harness.db
      .insert(stages)
      .values({
        intentId: intent.id,
        kind: 'build',
        status: 'failed',
        startedAt: new Date(Date.now() - 120_000),
        finishedAt: new Date(Date.now() - 119_000),
        error: 'verify of task orchestrator-api failed: gate tests failed',
      })
      .returning();
    if (stage === undefined) throw new Error('stage insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: stage.id,
        runtime: 'test',
        status: 'failed',
        attempt: 2,
        payload: {
          kind: 'build',
          prompt: 'seed',
          context: '',
          limits: { timeoutSeconds: 3600 },
          taskId: 'orchestrator-api',
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (job === undefined) throw new Error('job insert returned no row');
    const run = (stageKind: 'build' | 'verify', attempt: number): typeof taskRuns.$inferInsert => ({
      intentId: intent.id,
      taskId: 'orchestrator-api',
      workflowId: 'feature-delivery',
      stageKind,
      ordinal: stageKind === 'build' ? 0 : 1,
      attempt,
      status: stageKind === 'build' ? 'succeeded' : 'failed',
      jobId: job.id,
      createdAt: new Date(
        Date.now() - 120_000 + (attempt * 2 + (stageKind === 'verify' ? 1 : 0)) * 1_000,
      ),
    });
    await harness.db.insert(taskRuns).values([
      run('build', 0),
      run('verify', 0),
      run('build', 1),
      run('verify', 1),
      run('build', 2),
      run('verify', 2),
    ]);
    return stage;
  };

  const seedVerifyJob = async (
    intentId: string,
    status: 'succeeded' | 'failed',
    result: Record<string, unknown>,
  ): Promise<void> => {
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId, kind: 'verify', status, startedAt: new Date() })
      .returning();
    if (!stage) throw new Error('stage insert returned no row');
    await harness.db.insert(jobs).values({
      intentId,
      stageId: stage.id,
      runtime: 'test',
      status,
      result,
      attempt: 1,
    });
  };

  const seedRunningJob = async (
    intentId: string,
    runnerId: string,
    kind: 'review' | 'spec_critic',
    taskId?: string,
  ): Promise<{ stage: StageRow; job: JobRow }> => {
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId, kind, status: 'running', startedAt: new Date() })
      .returning();
    if (!stage) throw new Error('stage insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId,
        stageId: stage.id,
        runnerId,
        runtime: 'test',
        status: 'running',
        attempt: 1,
        payload: {
          kind,
          prompt: 'test',
          context: '',
          limits: { timeoutSeconds: 3600 },
          ...(taskId === undefined ? {} : { taskId }),
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (!job) throw new Error('job insert returned no row');
    return { stage, job };
  };

  const seedReviewStage = async (
    intentId: string,
    runnerId: string,
    taskIds: readonly string[],
    status: 'running' | 'failed' = 'running',
  ): Promise<{ stage: StageRow; jobRows: readonly JobRow[] }> => {
    const [stage] = await harness.db
      .insert(stages)
      .values({
        intentId,
        kind: 'review',
        status,
        startedAt: new Date(),
        ...(status === 'failed' ? { finishedAt: new Date() } : {}),
      })
      .returning();
    if (!stage) throw new Error('stage insert returned no row');
    const jobRows: JobRow[] = [];
    for (const taskId of taskIds) {
      const [job] = await harness.db
        .insert(jobs)
        .values({
          intentId,
          stageId: stage.id,
          runnerId,
          runtime: 'test',
          status: status === 'failed' ? 'failed' : 'running',
          attempt: 1,
          payload: {
            kind: 'review',
            prompt: 'test',
            context: '',
            limits: { timeoutSeconds: 3600 },
            taskId,
            dependsOn: [],
            gateCriteria: [],
          },
        })
        .returning();
      if (!job) throw new Error('job insert returned no row');
      jobRows.push(job);
      await writeArtifact(harness.db, { intentId, kind: `diff_summary:${taskId}`, meta: { files: [] } });
    }
    return { stage, jobRows };
  };

  const seedSpecRow = async (intentId: string): Promise<void> => {
    await harness.db.insert(specs).values({
      intentId,
      version: 1,
      bodyMd: VALID_SPEC,
      status: 'approved',
      sha256: sha256(VALID_SPEC),
    });
  };

  const stageKindsOf = async (intentId: string): Promise<string[]> => {
    const rows = await harness.db
      .select({ kind: stages.kind, startedAt: stages.startedAt })
      .from(stages)
      .where(eq(stages.intentId, intentId));
    return rows
      .sort((left, right) => (left.startedAt?.getTime() ?? 0) - (right.startedAt?.getTime() ?? 0))
      .map((row) => row.kind);
  };

  const requeueImmediately = async (jobId: string): Promise<void> => {
    await harness.db
      .update(jobs)
      .set({ nextAttemptAt: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, jobId));
    await harness.app.orchestrator.dispatch();
  };

  const writeResearchArtifact = async (
    intentId: string,
    summary = 'The catalog routes intents by card kind.',
  ): Promise<void> => {
    await writeArtifact(harness.db, {
      intentId,
      kind: 'research',
      meta: {
        summary,
        reportPath: 'docs/research/2026-12-04-intent-pipelines.md',
        files: ['docs/research/2026-12-04-intent-pipelines.md'],
        branch: null,
        commit: null,
        prUrl: null,
      },
    });
  };

  const seedBlockedResearch = async (
    project: ProjectRow,
    createdBy: string,
    withResearchStage: boolean,
  ): Promise<string> => {
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Research review',
        statement: 'A report the review rejected',
        status: 'clarifying',
        workflowId: 'research',
        createdBy,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'intent_card', meta: RESEARCH_CARD });
    await writeResearchArtifact(intent.id);
    if (withResearchStage) {
      await harness.db.insert(stages).values({
        intentId: intent.id,
        kind: 'research',
        status: 'succeeded',
        startedAt: new Date(Date.now() - 120_000),
        finishedAt: new Date(Date.now() - 60_000),
      });
    }
    await harness.db.insert(stages).values({
      intentId: intent.id,
      kind: 'review',
      status: 'blocked',
      startedAt: new Date(Date.now() - 30_000),
      finishedAt: new Date(Date.now() - 10_000),
      error: 'review round limit reached',
    });
    return intent.id;
  };

  const currentJob = async (jobId: string): Promise<JobRow> => {
    const [row] = await harness.db.select().from(jobs).where(eq(jobs.id, jobId));
    if (!row) throw new Error(`job ${jobId} not found`);
    return row;
  };

  const studyIntentOf = async (projectId: string): Promise<IntentRow> => {
    const [row] = await harness.db
      .select()
      .from(intents)
      .where(and(eq(intents.projectId, projectId), eq(intents.workflowId, 'study')));
    if (!row) throw new Error('study intent missing');
    return row;
  };

  it('stores the hello max concurrency and cpu cores', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    mock.send({ ...HELLO, maxConcurrentJobs: 4, cpuCores: 8 });

    await expect
      .poll(async () => {
        const detail = await harness.app.inject({
          method: 'GET',
          url: `/api/runners/${mock.runnerId}`,
          headers: cookie,
        });
        return detail.json<{ runner: { maxConcurrentJobs: number | null; cpuCores: number | null } }>()
          .runner;
      })
      .toMatchObject({ maxConcurrentJobs: 4, cpuCores: 8 });
  });

  it('stores the adapter labels the hello reports', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    mock.send({ ...HELLO, adapters: [{ id: 'cli', label: 'CLI (codex)' }] });

    await expect
      .poll(async () => {
        const detail = await harness.app.inject({
          method: 'GET',
          url: `/api/runners/${mock.runnerId}`,
          headers: cookie,
        });
        return detail.json<{
          runner: { adapters: unknown; capabilities: unknown };
        }>().runner;
      })
      .toMatchObject({
        adapters: [{ id: 'cli', label: 'CLI (codex)' }],
        capabilities: ['cli'],
      });
  });

  it('stores the heartbeat telemetry and clears each omitted field', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const detail = async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: `/api/runners/${mock.runnerId}`,
        headers: cookie,
      });
      return response.json<{
        runner: {
          cpuLoadPercent: number | null;
          memoryUsedBytes: number | null;
          memoryTotalBytes: number | null;
        };
      }>().runner;
    };
    const heartbeat = (extra: WsMessage): WsMessage => ({
      type: 'heartbeat',
      activeJobs: 0,
      lastSeenAt: new Date().toISOString(),
      ...extra,
    });

    mock.send(
      heartbeat({
        cpuLoadPercent: 42,
        memoryUsedBytes: 8589934592,
        memoryTotalBytes: 17179869184,
      }),
    );
    await expect.poll(detail).toMatchObject({
      cpuLoadPercent: 42,
      memoryUsedBytes: 8589934592,
      memoryTotalBytes: 17179869184,
    });

    mock.send(heartbeat({ cpuLoadPercent: 7 }));
    await expect
      .poll(detail)
      .toMatchObject({ cpuLoadPercent: 7, memoryUsedBytes: null, memoryTotalBytes: null });

    mock.send(heartbeat({ cpuLoadPercent: 0 }));
    await expect.poll(detail).toMatchObject({ cpuLoadPercent: 0 });

    mock.send(heartbeat({}));
    await expect
      .poll(detail)
      .toMatchObject({ cpuLoadPercent: null, memoryUsedBytes: null, memoryTotalBytes: null });
  });

  it('stops offering jobs to a live runner after its owner is demoted', async () => {
    const { owner, project, cookie } = await setupProject();
    const secondOwner = await seedUser(harness.db, { name: 'Second Owner' });
    await addWorkspaceMember(harness.db, project.workspaceId, secondOwner.id, 'owner');
    const secondHeaders = authCookie(await seedSession(harness.db, secondOwner.id));
    const mock = await connectRunner(cookie, 'dsh-bound');

    const bindingCount = async (): Promise<number> => {
      const rows = await harness.db
        .select({ projectId: projectRunners.projectId })
        .from(projectRunners)
        .where(eq(projectRunners.runnerId, mock.runnerId));
      return rows.length;
    };
    await expect.poll(bindingCount).toBe(1);

    const seedQueuedJob = async (title: string): Promise<string> => {
      const [intent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          workspaceId: project.workspaceId,
          title,
          statement: title,
          status: 'building',
          createdBy: owner.id,
        })
        .returning();
      if (!intent) throw new Error('intent insert returned no row');
      const [job] = await harness.db
        .insert(jobs)
        .values({
          intentId: intent.id,
          stageId: null,
          runtime: 'test',
          status: 'queued',
          payload: {
            kind: 'build',
            prompt: 'demotion offer test',
            context: '',
            limits: { timeoutSeconds: 3600 },
            dependsOn: [],
            gateCriteria: [],
          },
          nextAttemptAt: new Date(Date.now() - 1_000),
        })
        .returning();
      if (!job) throw new Error('job insert returned no row');
      return job.id;
    };

    const firstJob = await seedQueuedJob('Live offer before demotion');
    await harness.app.orchestrator.dispatch();
    const offer = await nextOffer(mock);
    expect(offer.stage).toBe('build');
    expect(offer.jobId).toBe(firstJob);
    await expect(mock.next(400)).rejects.toThrow(/timeout/);

    mock.send({ type: 'job.accept', jobId: firstJob });
    mock.send({ type: 'job.result', seq: 1, jobId: firstJob, status: 'succeeded', result: {} });
    await expect
      .poll(async () => {
        const [row] = await harness.db
          .select({ runnerSeq: jobs.runnerSeq })
          .from(jobs)
          .where(eq(jobs.id, firstJob));
        return row?.runnerSeq;
      })
      .toBe(1);

    await seedQueuedJob('Queued job after demotion');
    const demoted = await harness.app.inject({
      method: 'PATCH',
      url: `/api/workspaces/acme/members/${owner.id}`,
      headers: secondHeaders,
      payload: { role: 'viewer' },
    });
    expect(demoted.statusCode).toBe(200);
    expect(demoted.json<{ role: string }>().role).toBe('viewer');
    const [member] = await harness.db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, project.workspaceId),
          eq(workspaceMembers.userId, owner.id),
        ),
      );
    expect(member?.role).toBe('viewer');
    await expect.poll(bindingCount).toBe(0);

    await harness.app.orchestrator.dispatch();
    await expect(mock.next(600)).rejects.toThrow(/timeout/);
  }, 30_000);

  it(
    'drives intent, spec, critic, plan, build, review, verify and accept through a mock runner',
    async () => {
      const { cookie } = await setupProject();
      const seen: { type: string; data?: Record<string, unknown> }[] = [];
      const unsubscribe = harness.events.subscribe((event) => seen.push({ type: event.type, data: event.data }));
      const mock = await connectRunner(cookie);

      const intentId = await createIntentThroughApi(cookie);

      const intakeJob = await offerFor(mock, 'intake');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: intakeJob,
        status: 'succeeded',
        result: { card: INTENT_CARD },
      });

      const specJob = await offerFor(mock, 'spec');
      mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
      mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });

      const criticJob = await offerFor(mock, 'spec_critic');
      const spec = await harness.app.inject({
        method: 'GET',
        url: `/api/intents/${intentId}/spec`,
        headers: cookie,
      });
      expect(spec.statusCode).toBe(200);
      mock.send({
        type: 'job.verdict',
        seq: 1,
        jobId: criticJob,
        role: 'spec_critic',
        decision: 'approve',
      });
      mock.send({ type: 'job.result', seq: 2, jobId: criticJob, status: 'succeeded' });

      const planJob = await offerFor(mock, 'plan');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: planJob,
        status: 'succeeded',
        result: { plan: PLAN },
      });

      const buildJob = await offerFor(mock, 'build');
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: buildJob,
        files: [{ path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 42, deletions: 3 }],
      });
      mock.send({
        type: 'job.link',
        seq: 2,
        jobId: buildJob,
        branch: 'intentra/orchestrator',
        commit: 'abc1234',
      });
      mock.send({
        type: 'job.result',
        seq: 3,
        jobId: buildJob,
        status: 'succeeded',
        result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 12, exitCode: 0 }] },
      });

      // The task pipeline runs the verify on its own branch before the intent-level review, so
      // the report of this task is what lets the task merge and reach review.
      const verifyJob = await offerFor(mock, 'verify');
      const verifyPromptText = jobPayloadOf(await currentJob(verifyJob)).prompt;
      expect(verifyPromptText).toContain('Verify task orchestrator-api ("Orchestrator API")');
      expect(verifyPromptText).toContain('Run only the light checks');
      expect(verifyPromptText).toContain('## Changed files (path and line counts)');
      expect(verifyPromptText).toContain('apps/api/src/orchestrator/jobs.ts');
      expect(verifyPromptText).toContain('## Build links');
      expect(verifyPromptText).toContain('commit abc1234');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: verifyJob,
        status: 'succeeded',
        result: {
          gates: [
            { criterion: 'build', status: 'pass', durationMs: 5, exitCode: 0 },
            { criterion: 'tests', status: 'pass', durationMs: 50, exitCode: 0 },
          ],
          claims: [{ statement: 'the orchestrator route exists', status: 'fresh' }],
        },
      });

      const reviewJob = await offerFor(mock, 'review');
      mock.send({ type: 'job.verdict', seq: 1, jobId: reviewJob, role: 'code-reviewer', decision: 'approve' });
      mock.send({ type: 'job.result', seq: 2, jobId: reviewJob, status: 'succeeded' });
      await passIntentVerify(mock);

      await expect
        .poll(async () => {
          const detail = await harness.app.inject({
            method: 'GET',
            url: `/api/intents/${intentId}`,
            headers: cookie,
          });
          return detail.json<{ intent: { status: string } }>().intent.status;
        })
        .toBe('awaiting_acceptance');

      const accepted = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intentId}/accept`,
        headers: cookie,
      });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json<{ status: string }>().status).toBe('accepted');
      expect(memorySpy.episodes).toEqual([
        expect.objectContaining({
          intentId,
          summary: expect.stringContaining('Orchestrate the flow'),
        }),
      ]);

      const evidence = await harness.app.inject({
        method: 'GET',
        url: `/api/intents/${intentId}/evidence`,
        headers: cookie,
      });
      expect(evidence.statusCode).toBe(200);
      const pack = evidence.json<{
        stages: { kind: string }[];
        jobs: { id: string; status: string; payload: { kind: string } }[];
        gates: { status: string }[];
        metrics: { attempts: number; gates: { pass: number } };
      }>();
      expect(pack.stages.map((stage) => stage.kind)).toEqual([
        'intake',
        'spec',
        'spec_critic',
        'plan',
        'build',
        'review',
        'verify',
      ]);
      expect(pack.gates.length).toBeGreaterThanOrEqual(2);
      expect(pack.metrics.gates.pass).toBeGreaterThanOrEqual(2);
      expect(pack.jobs.some((job) => job.status === 'succeeded')).toBe(true);
      // A clean verify is the verdict of the task: the job succeeds and no rework build follows.
      expect(pack.jobs.find((job) => job.id === verifyJob)?.status).toBe('succeeded');
      expect(pack.jobs.filter((job) => job.payload.kind === 'build')).toHaveLength(1);

      const intakeEvents = seen
        .filter((event) => event.type === 'job.updated' && event.data?.id === intakeJob)
        .map((event) => (event.data as { status: string }).status);
      expect(intakeEvents).toEqual(['queued', 'offered', 'running', 'succeeded']);

      const audits = await harness.db
        .select({ action: auditLog.action })
        .from(auditLog)
        .where(eq(auditLog.target, intentId));
      expect(audits.map((row) => row.action)).toEqual(
        expect.arrayContaining([
          'intent.accept',
          'intent.spec.submit',
          'intent.plan.submit',
          'intent.verdict.submit',
        ]),
      );

      const verdictRoles = await harness.db
        .select({ role: verdicts.role })
        .from(verdicts)
        .innerJoin(jobs, eq(verdicts.jobId, jobs.id))
        .where(eq(jobs.intentId, intentId));
      expect(verdictRoles.map((row) => row.role).sort()).toEqual(['review', 'spec-critic']);
      unsubscribe();
    },
    40_000,
  );

  it(
    'runs a mixed plan through each task workflow in ordinal order',
    async () => {
      const { cookie } = await setupProject();
      const mock = await connectRunner(cookie);
      const intentId = await createIntentThroughApi(cookie);

      const intakeJob = await offerFor(mock, 'intake');
      mock.send({ type: 'job.result', seq: 1, jobId: intakeJob, status: 'succeeded', result: { card: INTENT_CARD } });

      const specJob = await offerFor(mock, 'spec');
      mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
      mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });

      const criticJob = await offerFor(mock, 'spec_critic');
      mock.send({ type: 'job.verdict', seq: 1, jobId: criticJob, role: 'spec_critic', decision: 'approve' });
      mock.send({ type: 'job.result', seq: 2, jobId: criticJob, status: 'succeeded' });

      const planJob = await offerFor(mock, 'plan');
      mock.send({ type: 'job.result', seq: 1, jobId: planJob, status: 'succeeded', result: { plan: MIXED_PLAN } });

      const offeredStages: string[] = [];
      const stagePrompts = new Map<string, string>();
      const reviewFilesByTask: Record<string, readonly string[]> = {
        'mixed-feature': ['apps/api/src/feature/change.ts'],
        'mixed-quickfix': ['apps/api/src/quickfix/change.ts'],
        'mixed-bugfix': ['apps/api/src/bugfix/change.ts', 'apps/api/test/repro.test.ts'],
        'mixed-tests': ['apps/api/test/mixed-tests.test.ts'],
        'mixed-research': ['docs/research/2026-12-04-task-workflows.md'],
        'mixed-docs': ['docs/mixed-docs.md'],
      };
      for (let index = 0; index < 11; index += 1) {
        const offer = await nextOffer(mock);
        offeredStages.push(offer.stage);
        mock.send({ type: 'job.accept', jobId: offer.jobId });
        const payload = jobPayloadOf(await currentJob(offer.jobId));
        if (payload.taskId !== undefined) stagePrompts.set(`${payload.taskId}:${payload.kind}`, payload.prompt);
        if (payload.kind === 'verify') {
          mock.send({
            type: 'job.result',
            seq: 1,
            jobId: offer.jobId,
            status: 'succeeded',
            result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
          });
        } else if (payload.kind === 'research') {
          mock.send({
            type: 'job.diff_summary',
            seq: 1,
            jobId: offer.jobId,
            files: [
              {
                path: 'docs/research/2026-12-04-task-workflows.md',
                status: 'added',
                additions: 40,
                deletions: 0,
              },
            ],
          });
          mock.send({
            type: 'job.result',
            seq: 2,
            jobId: offer.jobId,
            status: 'succeeded',
            result: { summary: 'the task workflows answer' },
          });
        } else if (payload.kind === 'reproduce') {
          mock.send({
            type: 'job.diff_summary',
            seq: 1,
            jobId: offer.jobId,
            files: [{ path: 'apps/api/test/repro.test.ts', status: 'added', additions: 8, deletions: 0 }],
          });
          mock.send({
            type: 'job.result',
            seq: 2,
            jobId: offer.jobId,
            status: 'succeeded',
            result: { summary: 'reproduced the bug' },
          });
        } else {
          const ownFiles = reviewFilesByTask[payload.taskId ?? ''] ?? [];
          const path = ownFiles[0] ?? 'apps/api/src/orchestrator/flow.ts';
          const files = [{ path, status: 'modified', additions: 5, deletions: 1 }];
          if (payload.taskId === 'mixed-bugfix' && payload.kind === 'build') {
            files.push({
              path: 'apps/api/test/repro.test.ts',
              status: 'added',
              additions: 8,
              deletions: 0,
            });
          }
          mock.send({
            type: 'job.diff_summary',
            seq: 1,
            jobId: offer.jobId,
            files,
          });
          mock.send({ type: 'job.result', seq: 2, jobId: offer.jobId, status: 'succeeded', result: {} });
        }
        if (index < 10) {
          const reviews = await harness.db
            .select()
            .from(stages)
            .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')));
          expect(reviews).toHaveLength(0);
        }
      }
      expect(offeredStages.sort()).toEqual([
        'build',
        'build',
        'build',
        'docs',
        'reproduce',
        'research',
        'tests',
        'verify',
        'verify',
        'verify',
        'verify',
      ]);
      expect(stagePrompts.get('mixed-quickfix:build')).toContain(
        'Make the smallest change that satisfies the task; do not refactor or extend beyond it.',
      );
      expect(stagePrompts.get('mixed-feature:build')).toContain(
        'Implement the task in the repository worktree',
      );

      await expect
        .poll(
          async () => {
            const rows = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intentId));
            return rows.length === 11 && rows.every((run) => run.status === 'succeeded');
          },
          { timeout: 5000 },
        )
        .toBe(true);
      await expect
        .poll(
          async () => {
            const rows = await harness.db
              .select({ id: jobs.id })
              .from(jobs)
              .innerJoin(stages, eq(jobs.stageId, stages.id))
              .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')));
            return rows.length;
          },
          { timeout: 5000 },
        )
        .toBe(6);
      const reviewStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')));
      const reviewStage = reviewStages[0];
      if (reviewStage === undefined) throw new Error('review stage is missing');
      const reviewJobs = await harness.db.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.stageId, reviewStage.id));
      expect(reviewJobs).toHaveLength(6);
      const reviewTaskIds = reviewJobs.map((row) => JobPayloadSchema.parse(row.payload).taskId).sort();
      expect(reviewTaskIds).toEqual(MIXED_PLAN.tasks.map((task) => task.id).sort());

      const prompts = new Map<string, string>();
      for (let index = 0; index < 6; index += 1) {
        const reviewJobId = await offerFor(mock, 'review');
        const payload = jobPayloadOf(await currentJob(reviewJobId));
        if (payload.taskId === undefined) throw new Error('review job has no taskId');
        prompts.set(payload.taskId, payload.prompt);
        mock.send({ type: 'job.verdict', seq: 1, jobId: reviewJobId, role: 'review', decision: 'approve' });
        mock.send({ type: 'job.result', seq: 2, jobId: reviewJobId, status: 'succeeded' });
      }
      for (const taskId of ['mixed-research', 'mixed-docs']) {
        expect(prompts.get(taskId)).toContain('Review the committed document against the task and its AC.');
      }
      expect(prompts.get('mixed-tests')).toContain('Review the committed tests against the task and its AC.');
      for (const taskId of ['mixed-feature', 'mixed-quickfix', 'mixed-bugfix']) {
        expect(prompts.get(taskId)).toContain('Review the change against the task and its AC.');
      }
      for (const [taskId, ownFiles] of Object.entries(reviewFilesByTask)) {
        const prompt = prompts.get(taskId) ?? '';
        for (const file of ownFiles) expect(prompt).toContain(file);
        for (const [otherTask, otherFiles] of Object.entries(reviewFilesByTask)) {
          if (otherTask === taskId) continue;
          for (const file of otherFiles) expect(prompt).not.toContain(file);
        }
      }
      await passIntentVerify(mock);

      await expect
        .poll(async () => {
          const detail = await harness.app.inject({ method: 'GET', url: `/api/intents/${intentId}`, headers: cookie });
          return detail.json<{ intent: { status: string } }>().intent.status;
        })
        .toBe('awaiting_acceptance');
      const accepted = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intentId}/accept`,
        headers: cookie,
      });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json<{ status: string }>().status).toBe('accepted');

      const runs = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intentId));
      const stagesOf = (taskId: string): string[] =>
        runs
          .filter((run) => run.taskId === taskId)
          .sort((left, right) => left.ordinal - right.ordinal)
          .map((run) => `${run.stageKind}:${run.ordinal}`);
      expect(stagesOf('mixed-bugfix')).toEqual(['reproduce:0', 'build:1', 'verify:2']);
      expect(stagesOf('mixed-tests')).toEqual(['tests:0', 'verify:1']);
      expect(stagesOf('mixed-research')).toEqual(['research:0']);
      expect(stagesOf('mixed-docs')).toEqual(['docs:0']);
      expect(stagesOf('mixed-feature')).toEqual(['build:0', 'verify:1']);
      expect(stagesOf('mixed-quickfix')).toEqual(['build:0', 'verify:1']);
      expect(runs.every((run) => run.status === 'succeeded' && run.attempt === 0)).toBe(true);

      const buildJobRows = await harness.db
        .select({ payload: jobs.payload })
        .from(jobs)
        .innerJoin(stages, eq(jobs.stageId, stages.id))
        .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'build')))
        .orderBy(asc(jobs.createdAt), asc(jobs.id));
      const kindsByTask = new Map<string, string[]>();
      for (const row of buildJobRows) {
        const payload = JobPayloadSchema.parse(row.payload);
        if (payload.taskId === undefined) continue;
        const kinds = kindsByTask.get(payload.taskId) ?? [];
        kinds.push(payload.kind);
        kindsByTask.set(payload.taskId, kinds);
      }
      expect(kindsByTask.get('mixed-feature')).toEqual(['build', 'verify']);
      expect(kindsByTask.get('mixed-quickfix')).toEqual(['build', 'verify']);
      expect(kindsByTask.get('mixed-bugfix')).toEqual(['reproduce', 'build', 'verify']);
      expect(kindsByTask.get('mixed-tests')).toEqual(['tests', 'verify']);
      expect(kindsByTask.get('mixed-research')).toEqual(['research']);
      expect(kindsByTask.get('mixed-docs')).toEqual(['docs']);

      const artifactRows = await harness.db
        .select({ kind: artifacts.kind, meta: artifacts.meta })
        .from(artifacts)
        .where(eq(artifacts.intentId, intentId));
      expect(artifactRows.filter((row) => row.kind === 'research')).toHaveLength(0);
      const researchSummary = artifactRows.find((row) => row.kind === 'diff_summary:mixed-research');
      expect(JSON.stringify(researchSummary?.meta)).toContain('docs/research/2026-12-04-task-workflows.md');

      const verifyStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'verify')));
      expect(verifyStages).toHaveLength(1);
      const finalReviewStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')));
      expect(finalReviewStages).toHaveLength(1);
    },
    60_000,
  );

  it(
    "waits for a dependency's last pre-review stage before offering the dependent task",
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, DEPENDENT_PLAN);
      const mock = await connectRunner(cookie);
      await harness.app.orchestrator.startBuild(intent);
      await offerFor(mock, 'build');

      const mockSecond = await connectRunner(cookie, 'dsh-second');
      await harness.app.orchestrator.dispatch();

      const buildStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      const buildStage = buildStages[0];
      if (buildStage === undefined) throw new Error('build stage is missing');
      const jobRows = await harness.db.select().from(jobs).where(eq(jobs.stageId, buildStage.id));
      const docsJob = jobRows.find((job) => JobPayloadSchema.parse(job.payload).taskId === 'dep-docs');
      if (docsJob === undefined) throw new Error('dependent docs job is missing');
      expect(docsJob.status).toBe('queued');
      const runs = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intent.id));
      expect(runs.find((run) => run.taskId === 'dep-docs')?.status).toBe('running');
      await expect(mockSecond.next(500)).rejects.toThrow(/timeout/);

      const buildJob = jobRows.find((job) => JobPayloadSchema.parse(job.payload).taskId === 'dep-feature');
      if (buildJob === undefined) throw new Error('dependency build job is missing');
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: buildJob.id,
        files: [{ path: 'apps/api/src/dependency.ts', status: 'added', additions: 3, deletions: 0 }],
      });
      mock.send({ type: 'job.result', seq: 2, jobId: buildJob.id, status: 'succeeded', result: {} });
      // The dependency's pipeline is not done at build: its verify still has to pass before the
      // dependent task may start, exactly as the build stage promised.
      const verifyJob = await offerFor(mock, 'verify');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: verifyJob,
        status: 'succeeded',
        result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
      });
      await offerFor(mock, 'docs');
    },
    30_000,
  );

  it(
    'reworks only the task whose verify failed and keeps its branch for the retry',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      const mock = await connectRunner(cookie);
      await harness.app.orchestrator.startBuild(intent);

      const firstBuild = await offerFor(mock, 'build');
      const firstTask = jobPayloadOf(await currentJob(firstBuild)).taskId;
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: firstBuild,
        files: [{ path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 3, deletions: 1 }],
      });
      mock.send({ type: 'job.result', seq: 2, jobId: firstBuild, status: 'succeeded', result: {} });
      const secondBuild = await offerFor(mock, 'build');
      const secondTask = jobPayloadOf(await currentJob(secondBuild)).taskId;
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: secondBuild,
        files: [{ path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 2, deletions: 1 }],
      });
      mock.send({ type: 'job.result', seq: 2, jobId: secondBuild, status: 'succeeded', result: {} });
      expect(new Set([firstTask, secondTask]).size).toBe(2);

      const failingVerify = await offerFor(mock, 'verify');
      const failedTask = jobPayloadOf(await currentJob(failingVerify)).taskId;
      if (failedTask === undefined) throw new Error('verify job has no task id');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: failingVerify,
        status: 'succeeded',
        result: { gates: [{ criterion: 'tests', status: 'fail', durationMs: 5 }] },
      });

      // The other task's verify was already queued, so it runs before the rework build.
      const otherVerify = await offerFor(mock, 'verify');
      expect(jobPayloadOf(await currentJob(otherVerify)).taskId).not.toBe(failedTask);
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: otherVerify,
        status: 'succeeded',
        result: { gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }] },
      });

      const reworkBuild = await offerFor(mock, 'build');
      const reworkPayload = jobPayloadOf(await currentJob(reworkBuild));
      expect(reworkPayload.taskId).toBe(failedTask);
      expect(reworkPayload.worktreeMode).toBe('resume');
      expect(reworkPayload.mergeOnSuccess).toBe(false);
      expect(reworkPayload.prompt).toContain('The previous verify failed for the entries above');
      mock.send({ type: 'job.result', seq: 1, jobId: reworkBuild, status: 'succeeded', result: {} });

      const reworkVerify = await offerFor(mock, 'verify');
      const reworkVerifyPayload = jobPayloadOf(await currentJob(reworkVerify));
      expect(reworkVerifyPayload.taskId).toBe(failedTask);
      expect(reworkVerifyPayload.worktreeMode).toBe('resume');
      expect(reworkVerifyPayload.mergeOnSuccess).toBe(true);
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: reworkVerify,
        status: 'succeeded',
        result: { gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }] },
      });

      for (let index = 0; index < 2; index += 1) {
        const reviewJob = await offerFor(mock, 'review');
        mock.send({ type: 'job.verdict', seq: 1, jobId: reviewJob, role: 'review', decision: 'approve' });
        mock.send({ type: 'job.result', seq: 2, jobId: reviewJob, status: 'succeeded' });
      }
      await passIntentVerify(mock);
      await expect
        .poll(async () => {
          const detail = await harness.app.inject({
            method: 'GET',
            url: `/api/intents/${intent.id}`,
            headers: cookie,
          });
          return detail.json<{ intent: { status: string } }>().intent.status;
        })
        .toBe('awaiting_acceptance');

      const runs = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intent.id));
      const failedTaskRuns = runs
        .filter((run) => run.taskId === failedTask)
        .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
      expect(failedTaskRuns.map((run) => `${run.stageKind}:${run.attempt}:${run.status}`)).toEqual([
        'build:0:succeeded',
        'verify:0:failed',
        'build:1:succeeded',
        'verify:1:succeeded',
      ]);
      const otherRuns = runs.filter((run) => run.taskId !== failedTask);
      expect(otherRuns.every((run) => run.attempt === 0 && run.status === 'succeeded')).toBe(true);
    },
    40_000,
  );

  it(
    'returns a failed test-authoring verify to its tests stage on the same branch',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const base = PLAN.tasks[0];
      if (base === undefined) throw new Error('PLAN has no task');
      const intent = await seedPlannedIntent(
        project,
        owner.id,
        SINGLE_TASK_PLAN({
          ...base,
          id: 'orchestrator-tests',
          title: 'Orchestrator tests',
          workflow: 'test-authoring',
          acceptance: ['AC-1'],
        }),
      );
      const mock = await connectRunner(cookie);
      await harness.app.orchestrator.startBuild(intent);

      const testsJob = await offerFor(mock, 'tests');
      mock.send({ type: 'job.result', seq: 1, jobId: testsJob, status: 'succeeded', result: {} });

      const verifyJob = await offerFor(mock, 'verify');
      expect(jobPayloadOf(await currentJob(verifyJob)).prompt).toContain('Run only the light checks');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: verifyJob,
        status: 'succeeded',
        result: { gates: [{ criterion: 'tests', status: 'fail', durationMs: 5, exitCode: 1 }] },
      });

      const rework = await offerFor(mock, 'tests');
      const payload = jobPayloadOf(await currentJob(rework));
      expect(payload.taskId).toBe('orchestrator-tests');
      expect(payload.worktreeMode).toBe('resume');
      expect(payload.prompt).toContain('## Previous verify');
      expect(payload.prompt).toContain('- gate tests: fail');
    },
    40_000,
  );

  it(
    'runs the intent verify after review and reworks only the task whose DoD row failed',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      const [spec] = await harness.db.select().from(specs).where(eq(specs.intentId, intent.id));
      if (spec === undefined) throw new Error('intent has no spec');
      const [requirementOne] = await harness.db
        .insert(requirements)
        .values({ specId: spec.id, acId: 'AC-1', text: 'The job queue works', kind: 'functional', status: 'open' })
        .returning();
      const [requirementTwo] = await harness.db
        .insert(requirements)
        .values({ specId: spec.id, acId: 'AC-2', text: 'The stage machine works', kind: 'functional', status: 'open' })
        .returning();
      if (requirementOne === undefined || requirementTwo === undefined) {
        throw new Error('requirement insert returned no row');
      }
      const [dodOne] = await harness.db
        .insert(dodRows)
        .values({ requirementId: requirementOne.id, testRef: 'job queue test', probe: null, status: 'pending' })
        .returning();
      const [dodTwo] = await harness.db
        .insert(dodRows)
        .values({ requirementId: requirementTwo.id, testRef: 'stage machine test', probe: null, status: 'pending' })
        .returning();
      if (dodOne === undefined || dodTwo === undefined) throw new Error('dod row insert returned no row');

      const mock = await connectRunner(cookie, 'dsh-parallel', {
        ...HELLO,
        parallelJobs: true,
        maxConcurrentJobs: 3,
      });
      await harness.app.orchestrator.startBuild(intent);

      const buildOne = await offerFor(mock, 'build');
      const buildTwo = await offerFor(mock, 'build');
      const buildFiles = [
        { path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 3, deletions: 1 },
        { path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 2, deletions: 1 },
      ];
      const buildIds = [buildOne, buildTwo];
      for (const [index, jobId] of buildIds.entries()) {
        mock.send({
          type: 'job.diff_summary',
          seq: 1,
          jobId,
          files: [buildFiles[index] ?? buildFiles[0]],
        });
        mock.send({ type: 'job.result', seq: 2, jobId, status: 'succeeded', result: {} });
      }
      const verifyOne = await offerFor(mock, 'verify');
      const verifyTwo = await offerFor(mock, 'verify');
      for (const jobId of [verifyOne, verifyTwo]) {
        mock.send({
          type: 'job.result',
          seq: 1,
          jobId,
          status: 'succeeded',
          result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
        });
      }
      const reviewOne = await offerFor(mock, 'review');
      const reviewTwo = await offerFor(mock, 'review');
      for (const jobId of [reviewOne, reviewTwo]) {
        mock.send({ type: 'job.verdict', seq: 1, jobId, role: 'review', decision: 'approve' });
        mock.send({ type: 'job.result', seq: 2, jobId, status: 'succeeded' });
      }

      const intentVerify = await offerFor(mock, 'verify');
      const intentPayload = jobPayloadOf(await currentJob(intentVerify));
      expect(intentPayload.taskId).toBeUndefined();
      expect(intentPayload.syncBase).toBe(true);
      expect(intentPayload.limits.timeoutSeconds).toBe(7200);
      expect(intentPayload.gateCriteria).toEqual(
        expect.arrayContaining(['e2e', 'architecture']),
      );
      expect(intentPayload.prompt).toContain('Verify the whole intent');
      expect(intentPayload.prompt).toContain('## Plan tasks');
      expect(intentPayload.prompt).toContain('- orchestrator-jobs: Job queue (acceptance: AC-1)');
      expect(intentPayload.prompt).toContain('- orchestrator-flow: Stage machine (acceptance: AC-2)');

      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: intentVerify,
        status: 'succeeded',
        result: { gates: [], claims: [], dodRows: [{ dodRowId: dodOne.id, status: 'fail' }] },
      });

      const reworkBuild = await offerFor(mock, 'build');
      const reworkPayload = jobPayloadOf(await currentJob(reworkBuild));
      expect(reworkPayload.taskId).toBe('orchestrator-jobs');
      expect(reworkPayload.prompt).toContain('## Previous verify');
      expect(reworkPayload.prompt).toContain(dodOne.id);

      const [reworkJob] = await harness.db.select().from(jobs).where(eq(jobs.id, reworkBuild));
      if (reworkJob === undefined || reworkJob.stageId === null) throw new Error('rework job is missing');
      const stageJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, reworkJob.stageId));
      expect(stageJobs.map((job) => jobPayloadOf(job).taskId)).toEqual(['orchestrator-jobs']);
      const [intentVerifyRow] = await harness.db.select().from(jobs).where(eq(jobs.id, intentVerify));
      expect(intentVerifyRow?.status).toBe('failed');
      const [otherDod] = await harness.db.select().from(dodRows).where(eq(dodRows.id, dodTwo.id));
      expect(otherDod?.status).toBe('pending');
    },
    60_000,
  );

  it(
    'routes a rejected verify edit to the owning task or the whole plan when no task owns it',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const seedDods = async (intent: IntentRow): Promise<void> => {
        const [spec] = await harness.db.select().from(specs).where(eq(specs.intentId, intent.id));
        if (spec === undefined) throw new Error('intent has no spec');
        const [requirementOne] = await harness.db
          .insert(requirements)
          .values({ specId: spec.id, acId: 'AC-1', text: 'The job queue works', kind: 'functional', status: 'open' })
          .returning();
        const [requirementTwo] = await harness.db
          .insert(requirements)
          .values({ specId: spec.id, acId: 'AC-2', text: 'The stage machine works', kind: 'functional', status: 'open' })
          .returning();
        if (requirementOne === undefined || requirementTwo === undefined) {
          throw new Error('requirement insert returned no row');
        }
        await harness.db.insert(dodRows).values([
          {
            requirementId: requirementOne.id,
            testRef: 'apps/api/src/orchestrator/jobs.ts::job queue test',
            probe: null,
            status: 'pending',
          },
          {
            requirementId: requirementTwo.id,
            testRef:
              'apps/api/test/orchestrator.test.ts::routes a rejected verify edit to the owning task or the whole plan when no task owns it',
            probe: null,
            status: 'pending',
          },
        ]);
      };
      const runToIntentVerify = async (
        intent: IntentRow,
        runnerName: string,
      ): Promise<{ mock: MockRunner; jobId: string }> => {
        await seedDods(intent);
        const mock = await connectRunner(cookie, runnerName, {
          ...HELLO,
          parallelJobs: true,
          maxConcurrentJobs: 3,
        });
        await harness.app.orchestrator.startBuild(intent);
        const buildOne = await offerFor(mock, 'build');
        const buildTwo = await offerFor(mock, 'build');
        const buildFiles = [
          { path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 3, deletions: 1 },
          { path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 2, deletions: 1 },
        ];
        for (const [index, jobId] of [buildOne, buildTwo].entries()) {
          mock.send({
            type: 'job.diff_summary',
            seq: 1,
            jobId,
            files: [buildFiles[index] ?? buildFiles[0]],
          });
          mock.send({ type: 'job.result', seq: 2, jobId, status: 'succeeded', result: {} });
        }
        const verifyOne = await offerFor(mock, 'verify');
        const verifyTwo = await offerFor(mock, 'verify');
        for (const jobId of [verifyOne, verifyTwo]) {
          mock.send({
            type: 'job.result',
            seq: 1,
            jobId,
            status: 'succeeded',
            result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
          });
        }
        const reviewOne = await offerFor(mock, 'review');
        const reviewTwo = await offerFor(mock, 'review');
        for (const jobId of [reviewOne, reviewTwo]) {
          mock.send({ type: 'job.verdict', seq: 1, jobId, role: 'review', decision: 'approve' });
          mock.send({ type: 'job.result', seq: 2, jobId, status: 'succeeded' });
        }
        const intentVerify = await offerFor(mock, 'verify');
        const intentVerifyPayload = jobPayloadOf(await currentJob(intentVerify));
        expect(intentVerifyPayload.taskId).toBeUndefined();
        expect(intentVerifyPayload.planTasks).toEqual(
          PLAN_TWO.tasks.map((task) => ({ id: task.id, paths: task.paths })),
        );
        return { mock, jobId: intentVerify };
      };

      // A rejected edit owned through the task paths or a DoD test file goes back to that task.
      const ownedIntent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      const owned = await runToIntentVerify(ownedIntent, 'dsh-reject-owned');
      const rejectedPaths = ['apps/api/src/orchestrator/flow.ts', 'apps/api/test/orchestrator.test.ts'];
      owned.mock.send({
        type: 'job.result',
        seq: 1,
        jobId: owned.jobId,
        status: 'failed',
        error: 'the intent verify changed files outside the mechanical whitelist',
        result: {
          rejection: {
            rejectedPaths,
            reason: 'intent verify changed files outside the mechanical whitelist',
          },
          report: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }], claims: [], dodRows: [] },
        },
      });
      const reworkBuild = await offerFor(owned.mock, 'build');
      const reworkPayload = jobPayloadOf(await currentJob(reworkBuild));
      expect(reworkPayload.taskId).toBe('orchestrator-flow');
      expect(reworkPayload.prompt).toContain('apps/api/src/orchestrator/flow.ts');
      expect(reworkPayload.prompt).toContain('apps/api/test/orchestrator.test.ts');
      const [reworkJob] = await harness.db.select().from(jobs).where(eq(jobs.id, reworkBuild));
      if (reworkJob === undefined || reworkJob.stageId === null) throw new Error('rework job is missing');
      const reworkStageJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, reworkJob.stageId));
      expect(reworkStageJobs.map((job) => jobPayloadOf(job).taskId)).toEqual(['orchestrator-flow']);
      const [ownedVerify] = await harness.db.select().from(jobs).where(eq(jobs.id, owned.jobId));
      expect(ownedVerify?.status).toBe('failed');
      const [ownedVerifyStage] = await harness.db
        .select()
        .from(stages)
        .where(eq(stages.id, ownedVerify?.stageId ?? ''));
      expect(ownedVerifyStage?.status).toBe('failed');
      expect(ownedVerifyStage?.error).toContain('apps/api/test/orchestrator.test.ts');
      const ownedFindings = await harness.db
        .select()
        .from(findings)
        .where(eq(findings.intentId, ownedIntent.id));
      expect(ownedFindings).toHaveLength(1);
      expect(ownedFindings[0]).toMatchObject({
        role: 'verify',
        acId: 'AC-2',
        severity: 'blocking',
        class: 'scope',
        status: 'open',
        jobId: owned.jobId,
      });
      expect(ownedFindings[0]?.evidence).toContain('apps/api/src/orchestrator/flow.ts');
      const [ownedIntentRow] = await harness.db.select().from(intents).where(eq(intents.id, ownedIntent.id));
      expect(ownedIntentRow?.status).toBe('building');
      const cancelled = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${ownedIntent.id}/cancel`,
        headers: cookie,
      });
      expect(cancelled.statusCode).toBe(200);
      owned.mock.close();
      await expect
        .poll(() => harness.app.orchestrator.hub.online(owned.mock.runnerId), { timeout: 3000 })
        .toBe(false);

      // A rejected edit no plan task owns has no task routing and returns the whole plan.
      const unownedIntent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      const unowned = await runToIntentVerify(unownedIntent, 'dsh-reject-unowned');
      unowned.mock.send({
        type: 'job.result',
        seq: 1,
        jobId: unowned.jobId,
        status: 'failed',
        error: 'the intent verify changed files outside the mechanical whitelist',
        result: {
          rejectedPaths: ['unowned/change.txt'],
          summary: 'intent verify rejected non-mechanical edits: unowned/change.txt',
        },
      });
      const wholePlanBuilds = [await offerFor(unowned.mock, 'build'), await offerFor(unowned.mock, 'build')];
      const wholePlanTaskIds = await Promise.all(
        wholePlanBuilds.map(async (jobId) => jobPayloadOf(await currentJob(jobId)).taskId),
      );
      expect(wholePlanTaskIds.sort()).toEqual(['orchestrator-flow', 'orchestrator-jobs']);
      const [unownedVerify] = await harness.db.select().from(jobs).where(eq(jobs.id, unowned.jobId));
      expect(unownedVerify?.status).toBe('failed');
      if (unownedVerify?.stageId === null || unownedVerify?.stageId === undefined) {
        throw new Error('verify job has no stage');
      }
      const [unownedVerifyStage] = await harness.db
        .select()
        .from(stages)
        .where(eq(stages.id, unownedVerify.stageId));
      expect(unownedVerifyStage?.status).toBe('failed');
      expect(unownedVerifyStage?.error).toContain('unowned/change.txt');
      const unownedFindings = await harness.db
        .select()
        .from(findings)
        .where(eq(findings.intentId, unownedIntent.id));
      expect(unownedFindings).toHaveLength(1);
      expect(unownedFindings[0]).toMatchObject({
        role: 'verify',
        acId: null,
        severity: 'blocking',
        class: 'scope',
        status: 'open',
      });
      expect(unownedFindings[0]?.requirement).toContain('unowned/change.txt');
      expect(unownedFindings[0]?.evidence).toBe('unowned/change.txt');
      const [wholePlanBuild] = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.id, wholePlanBuilds[0] ?? ''));
      if (wholePlanBuild?.stageId === null || wholePlanBuild?.stageId === undefined) {
        throw new Error('whole-plan rework has no stage');
      }
      const wholePlanStageJobs = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.stageId, wholePlanBuild.stageId));
      expect(wholePlanStageJobs.map((job) => jobPayloadOf(job).taskId).sort()).toEqual([
        'orchestrator-flow',
        'orchestrator-jobs',
      ]);
      const unownedCancelled = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${unownedIntent.id}/cancel`,
        headers: cookie,
      });
      expect(unownedCancelled.statusCode).toBe(200);
    },
    60_000,
  );

  it(
    'fails the verify job when the report has a problem',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN);
      const [spec] = await harness.db.select().from(specs).where(eq(specs.intentId, intent.id));
      if (spec === undefined) throw new Error('intent has no spec');
      const [requirement] = await harness.db
        .insert(requirements)
        .values({
          specId: spec.id,
          acId: 'AC-1',
          text: 'The verify job status is the verdict',
          kind: 'functional',
          status: 'met',
        })
        .returning();
      if (requirement === undefined) throw new Error('requirement insert returned no row');
      const [dodRow] = await harness.db
        .insert(dodRows)
        .values({
          requirementId: requirement.id,
          testRef: 'apps/api/test/orchestrator.test.ts::fails the verify job when the report has a problem',
          probe: null,
          status: 'pass',
        })
        .returning();
      if (dodRow === undefined) throw new Error('dod row insert returned no row');
      const claim = 'the verify job status is the verdict';

      const mock = await connectRunner(cookie);
      await harness.app.orchestrator.startBuild(intent);
      const buildJob = await offerFor(mock, 'build');
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: buildJob,
        files: [{ path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 6, deletions: 2 }],
      });
      mock.send({ type: 'job.result', seq: 2, jobId: buildJob, status: 'succeeded', result: {} });

      const verifyJob = await offerFor(mock, 'verify');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: verifyJob,
        status: 'succeeded',
        result: {
          report: {
            gates: [{ criterion: 'build', status: 'pass', durationMs: 5, exitCode: 0 }],
            claims: [{ statement: claim, status: 'contradicted' }],
            dodRows: [{ dodRowId: dodRow.id, status: 'fail' }],
          },
        },
      });

      const reworkBuild = await offerFor(mock, 'build');
      const reworkPayload = jobPayloadOf(await currentJob(reworkBuild));
      expect(reworkPayload.prompt).toContain(`claim contradicted: ${claim}`);
      expect(reworkPayload.prompt).toContain(`DoD ${dodRow.id}`);

      const [verifyRow] = await harness.db.select().from(jobs).where(eq(jobs.id, verifyJob));
      expect(verifyRow?.status).toBe('failed');
      const verifyRuns = await harness.db
        .select()
        .from(taskRuns)
        .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.stageKind, 'verify')));
      expect(verifyRuns.map((run) => `${run.taskId}:${run.status}`)).toEqual(['orchestrator-api:failed']);

      const [failedDod] = await harness.db.select().from(dodRows).where(eq(dodRows.id, dodRow.id));
      expect(failedDod?.status).toBe('fail');
      const [openedRequirement] = await harness.db
        .select()
        .from(requirements)
        .where(eq(requirements.id, requirement.id));
      expect(openedRequirement?.status).toBe('open');

      const evidence = await harness.app.inject({
        method: 'GET',
        url: `/api/intents/${intent.id}/evidence`,
        headers: cookie,
      });
      expect(evidence.statusCode).toBe(200);
      const pack = evidence.json<{
        jobs: {
          id: string;
          status: string;
          result: { report?: { claims?: { statement: string; status: string }[] } } | null;
        }[];
      }>();
      const failedVerify = pack.jobs.find((job) => job.id === verifyJob);
      expect(failedVerify?.status).toBe('failed');
      expect(failedVerify?.result?.report?.claims).toEqual(
        expect.arrayContaining([expect.objectContaining({ statement: claim, status: 'contradicted' })]),
      );
    },
    40_000,
  );

  it(
    'reworks the task when the verify job fails without a report',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN);
      const mock = await connectRunner(cookie);
      await harness.app.orchestrator.startBuild(intent);

      const buildJob = await offerFor(mock, 'build');
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: buildJob,
        files: [{ path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 4, deletions: 1 }],
      });
      mock.send({ type: 'job.result', seq: 2, jobId: buildJob, status: 'succeeded', result: {} });

      const verifyJob = await offerFor(mock, 'verify');
      mock.send({ type: 'job.result', seq: 1, jobId: verifyJob, status: 'failed', error: 'agent crashed' });

      const reworkBuild = await offerFor(mock, 'build');
      const reworkPayload = jobPayloadOf(await currentJob(reworkBuild));
      expect(reworkPayload.taskId).toBe('orchestrator-api');
      expect(reworkPayload.worktreeMode).toBe('resume');
      expect(reworkPayload.prompt).toContain('the verify job failed: agent crashed');

      const [verifyRow] = await harness.db.select().from(jobs).where(eq(jobs.id, verifyJob));
      expect(verifyRow?.status).toBe('failed');
      const verifyRuns = await harness.db
        .select()
        .from(taskRuns)
        .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.jobId, verifyJob)));
      expect(verifyRuns.map((run) => run.status)).toEqual(['failed']);
    },
    40_000,
  );

  it(
    'reworks a task on the first failed verify of a retried build pass',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN);
      await seedFailedBuildPass(intent);
      const mock = await connectRunner(cookie);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const buildJob = await offerFor(mock, 'build');
      const [buildRun] = await harness.db.select().from(taskRuns).where(eq(taskRuns.jobId, buildJob));
      expect(buildRun?.attempt).toBe(3);
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: buildJob,
        files: [{ path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 4, deletions: 1 }],
      });
      mock.send({ type: 'job.result', seq: 2, jobId: buildJob, status: 'succeeded', result: {} });

      const verifyJob = await offerFor(mock, 'verify');
      const claim = 'the rework budget is the journal attempt';
      const result = {
        report: { gates: [], claims: [{ statement: claim, status: 'contradicted' }], dodRows: [] },
      };
      mock.send({ type: 'job.result', seq: 1, jobId: verifyJob, status: 'succeeded', result });

      const reworkBuild = await offerFor(mock, 'build');
      const reworkPayload = jobPayloadOf(await currentJob(reworkBuild));
      expect(reworkPayload.taskId).toBe('orchestrator-api');
      expect(reworkPayload.worktreeMode).toBe('resume');

      const [verifyRow] = await harness.db.select().from(jobs).where(eq(jobs.id, verifyJob));
      expect(verifyRow?.status).toBe('failed');
      expect(verifyRow?.result).toMatchObject(result);

      const buildStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      const running = buildStages.filter((row) => row.status === 'running');
      expect(running).toHaveLength(1);
      expect(running[0]?.error).toBeNull();

      const runs = await harness.db
        .select()
        .from(taskRuns)
        .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.taskId, 'orchestrator-api')));
      const reworkRun = runs.find((run) => run.jobId === reworkBuild);
      expect(reworkRun?.stageKind).toBe('build');
      const journalMax = Math.max(
        ...runs.filter((run) => run.jobId !== reworkBuild).map((run) => run.attempt),
      );
      expect(reworkRun?.attempt).toBeGreaterThan(journalMax);
    },
    40_000,
  );

  it(
    'fails the stage only when the verify rounds in the pass reach the limit',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN);
      const oldStage = await seedFailedBuildPass(intent);
      const mock = await connectRunner(cookie);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const claim = 'the rework budget counts the pass';
      for (let round = 1; round <= 3; round += 1) {
        const buildJob = await offerFor(mock, 'build');
        mock.send({
          type: 'job.diff_summary',
          seq: 1,
          jobId: buildJob,
          files: [{ path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 2, deletions: 1 }],
        });
        mock.send({ type: 'job.result', seq: 2, jobId: buildJob, status: 'succeeded', result: {} });
        const verifyJob = await offerFor(mock, 'verify');
        mock.send({
          type: 'job.result',
          seq: 1,
          jobId: verifyJob,
          status: 'succeeded',
          result: { report: { gates: [], claims: [{ statement: claim, status: 'contradicted' }], dodRows: [] } },
        });
      }

      await expect(mock.next(500)).rejects.toThrow(/timeout/);

      const buildStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      const failed = buildStages.filter((row) => row.status === 'failed' && row.id !== oldStage.id);
      expect(failed).toHaveLength(1);
      const failedStage = failed[0];
      if (failedStage === undefined) throw new Error('failed build stage is missing');
      expect(failedStage.error).toContain(`verify of task orchestrator-api failed: claim contradicted: ${claim}`);

      const stageJobs = await harness.db
        .select()
        .from(jobs)
        .where(eq(jobs.stageId, failedStage.id))
        .orderBy(asc(jobs.createdAt));
      expect(stageJobs.map((job) => JobPayloadSchema.parse(job.payload).kind)).toEqual([
        'build',
        'verify',
        'build',
        'verify',
        'build',
        'verify',
      ]);
    },
    40_000,
  );

  it(
    'reworks a retried pass when the verify job fails without a result',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN);
      await seedFailedBuildPass(intent);
      const mock = await connectRunner(cookie);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const buildJob = await offerFor(mock, 'build');
      mock.send({ type: 'job.result', seq: 1, jobId: buildJob, status: 'succeeded', result: {} });
      const verifyJob = await offerFor(mock, 'verify');
      mock.send({ type: 'job.result', seq: 1, jobId: verifyJob, status: 'failed', error: 'agent crashed' });

      const reworkBuild = await offerFor(mock, 'build');
      const reworkPayload = jobPayloadOf(await currentJob(reworkBuild));
      expect(reworkPayload.taskId).toBe('orchestrator-api');
      expect(reworkPayload.worktreeMode).toBe('resume');
      expect(reworkPayload.prompt).toContain('the verify job failed: agent crashed');

      const buildStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      expect(buildStages.filter((row) => row.status === 'running')).toHaveLength(1);
    },
    40_000,
  );

  it(
    'runs one review job per reviewer lens of a task',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const base = PLAN.tasks[0];
      if (base === undefined) throw new Error('PLAN has no task');
      const intent = await seedPlannedIntent(
        project,
        owner.id,
        SINGLE_TASK_PLAN({
          ...base,
          reviewers: ['code-reviewer', 'test-reviewer'],
        }),
      );
      const mock = await connectRunner(cookie);
      await harness.app.orchestrator.startBuild(intent);

      const buildJob = await offerFor(mock, 'build');
      const buildPayload = jobPayloadOf(await currentJob(buildJob));
      expect(buildPayload.mergeOnSuccess).toBe(false);
      expect(buildPayload.worktreeMode).toBe('fresh');
      expect(buildPayload.prompt).toContain('## Review lenses');
      expect(buildPayload.prompt).toContain('- code-reviewer');
      expect(buildPayload.prompt).toContain('- test-reviewer');
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: buildJob,
        files: [{ path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 4, deletions: 2 }],
      });
      mock.send({ type: 'job.result', seq: 2, jobId: buildJob, status: 'succeeded', result: {} });

      const verifyJob = await offerFor(mock, 'verify');
      const verifyPayload = jobPayloadOf(await currentJob(verifyJob));
      expect(verifyPayload.mergeOnSuccess).toBe(true);
      expect(verifyPayload.worktreeMode).toBe('resume');
      expect(verifyPayload.gateCriteria).toEqual(['build', 'tests', 'lint', 'format']);
      expect(verifyPayload.prompt).toContain('Verify task orchestrator-api ("Orchestrator API")');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: verifyJob,
        status: 'succeeded',
        result: { gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }] },
      });

      const reviewPayloads: JobPayload[] = [];
      for (let index = 0; index < 2; index += 1) {
        const reviewJob = await offerFor(mock, 'review');
        reviewPayloads.push(jobPayloadOf(await currentJob(reviewJob)));
        mock.send({ type: 'job.verdict', seq: 1, jobId: reviewJob, role: 'review', decision: 'approve' });
        mock.send({ type: 'job.result', seq: 2, jobId: reviewJob, status: 'succeeded' });
      }
      expect(reviewPayloads.map((payload) => payload.taskId)).toEqual([base.id, base.id]);
      expect(new Set(reviewPayloads.map((payload) => payload.taskLabel)).size).toBe(2);
      expect(reviewPayloads.map((payload) => payload.prompt)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('You are the review lens "code-reviewer"'),
          expect.stringContaining('You are the review lens "test-reviewer"'),
        ]),
      );
      await passIntentVerify(mock);
      await expect
        .poll(async () => {
          const detail = await harness.app.inject({
            method: 'GET',
            url: `/api/intents/${intent.id}`,
            headers: cookie,
          });
          return detail.json<{ intent: { status: string } }>().intent.status;
        })
        .toBe('awaiting_acceptance');
      const accepted = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/accept`,
        headers: cookie,
      });
      expect(accepted.statusCode).toBe(200);
    },
    40_000,
  );

  it(
    'offers every independent build task at once to a runner that isolates jobs',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      const mock = await connectRunner(cookie, 'dsh-parallel', {
        ...HELLO,
        parallelJobs: true,
        maxConcurrentJobs: 3,
      });
      await harness.app.orchestrator.startBuild(intent);

      const first = await mock.next();
      const second = await mock.next();
      expect(text(first, 'type')).toBe('job.offer');
      expect(text(second, 'type')).toBe('job.offer');
      expect(text(first, 'stage')).toBe('build');
      expect(text(second, 'stage')).toBe('build');
      expect(new Set([text(first, 'jobId'), text(second, 'jobId')]).size).toBe(2);
      const payloads = [first.payload, second.payload].map((payload) => JobPayloadSchema.parse(payload));
      expect(payloads.map((payload) => payload.isolation)).toEqual(['task', 'task']);
      const sessions = harness.app.orchestrator.hub.sessions();
      expect(sessions[0]?.capacity).toBe(3);
      expect(sessions[0]?.activeJobs).toHaveLength(2);
      // Both tasks are in flight, so the queue has nothing else to hand out.
      await expect(mock.next(300)).rejects.toThrow(/timeout/);
    },
    30_000,
  );

  // The runner-core config test proves that the default hello capacity is 3. This test connects
  // with that advertised capacity to prove the centre keeps two batch slots and one reserve slot.
  it(
    'runs two independent task verify jobs at once with default concurrency three',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, CONCURRENT_VERIFY_PLAN);
      const mock = await connectRunner(cookie, 'dsh-default-three', {
        ...HELLO,
        parallelJobs: true,
        maxConcurrentJobs: 3,
      });
      expect(harness.app.orchestrator.hub.sessions()[0]?.capacity).toBe(3);
      await harness.app.orchestrator.startBuild(intent);

      const firstBuild = await nextOffer(mock);
      const secondBuild = await nextOffer(mock);
      expect(firstBuild.stage).toBe('build');
      expect(secondBuild.stage).toBe('build');
      const firstBuildTask = jobPayloadOf(await currentJob(firstBuild.jobId)).taskId;
      const secondBuildTask = jobPayloadOf(await currentJob(secondBuild.jobId)).taskId;
      expect(new Set([firstBuildTask, secondBuildTask])).toEqual(
        new Set(['verify-alpha', 'verify-beta']),
      );
      mock.send({ type: 'job.accept', jobId: firstBuild.jobId });
      mock.send({ type: 'job.accept', jobId: secondBuild.jobId });

      const jobRows = async (): Promise<readonly JobRow[]> =>
        harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id));
      const rowsWhileBuilding = await jobRows();
      const gammaBuild = rowsWhileBuilding.find(
        (row) => JobPayloadSchema.parse(row.payload).taskId === 'verify-gamma',
      );
      if (gammaBuild === undefined) throw new Error('dependent build job is missing');
      expect(JobPayloadSchema.parse(gammaBuild.payload).dependsOn).toEqual(['verify-alpha']);
      expect(gammaBuild.status).toBe('queued');
      const verifyJobsFor = async (taskId: string): Promise<readonly JobRow[]> =>
        (await jobRows()).filter((row) => {
          const payload = JobPayloadSchema.parse(row.payload);
          return payload.kind === 'verify' && payload.taskId === taskId;
        });
      expect(await verifyJobsFor('verify-gamma')).toHaveLength(0);
      await expect(mock.next(300)).rejects.toThrow(/timeout/);

      const completeBuild = async (
        offer: { readonly jobId: string },
        taskId: string | undefined,
      ): Promise<{ readonly jobId: string; readonly stage: string }> => {
        if (taskId === undefined) throw new Error('build job has no task id');
        mock.send({
          type: 'job.diff_summary',
          seq: 1,
          jobId: offer.jobId,
          files: [{ path: `apps/api/src/${taskId.replace('verify-', '')}.ts`, status: 'modified', additions: 1, deletions: 0 }],
        });
        mock.send({ type: 'job.result', seq: 2, jobId: offer.jobId, status: 'succeeded', result: {} });
        const verify = await nextOffer(mock);
        expect(verify.stage).toBe('verify');
        expect(jobPayloadOf(await currentJob(verify.jobId)).taskId).toBe(taskId);
        mock.send({ type: 'job.accept', jobId: verify.jobId });
        return verify;
      };
      const firstVerify = await completeBuild(firstBuild, firstBuildTask);
      const secondVerify = await completeBuild(secondBuild, secondBuildTask);

      const verifyRows = await Promise.all(
        [firstVerify.jobId, secondVerify.jobId].map(async (jobId) => currentJob(jobId)),
      );
      const verifyPayloads = verifyRows.map((row) => jobPayloadOf(row));
      expect(verifyPayloads.map((payload) => payload.kind)).toEqual(['verify', 'verify']);
      expect(new Set(verifyPayloads.map((payload) => payload.taskId))).toEqual(
        new Set(['verify-alpha', 'verify-beta']),
      );
      expect(new Set([firstVerify.jobId, secondVerify.jobId]).size).toBe(2);
      await expect
        .poll(() => harness.app.orchestrator.hub.sessions()[0]?.activeJobs.length)
        .toBe(2);
      expect(harness.app.orchestrator.hub.sessions()[0]?.capacity).toBe(3);
      expect(await verifyJobsFor('verify-gamma')).toHaveLength(0);
      await expect(mock.next(300)).rejects.toThrow(/timeout/);

      const [interactiveIntent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          workspaceId: project.workspaceId,
          title: 'Interactive reserve',
          statement: 'A discussion keeps the interactive slot free from batch work',
          status: 'clarifying',
          createdBy: owner.id,
        })
        .returning();
      if (interactiveIntent === undefined) throw new Error('interactive intent insert returned no row');
      const [interactiveJob] = await harness.db
        .insert(jobs)
        .values({
          intentId: interactiveIntent.id,
          stageId: null,
          runtime: 'test',
          lane: 'interactive',
          status: 'queued',
          payload: {
            kind: 'discuss',
            prompt: 'Answer while two batch verifies run',
            context: '',
            limits: { timeoutSeconds: 3600 },
            dependsOn: [],
            gateCriteria: [],
          },
          nextAttemptAt: new Date(Date.now() - 1_000),
        })
        .returning();
      if (interactiveJob === undefined) throw new Error('interactive job insert returned no row');
      await harness.app.orchestrator.dispatch();
      const interactiveOffer = await nextOffer(mock);
      expect(interactiveOffer.jobId).toBe(interactiveJob.id);
      expect(interactiveOffer.stage).toBe('discuss');
      await expect
        .poll(() => harness.app.orchestrator.hub.sessions()[0]?.activeJobs.length)
        .toBe(3);
      mock.send({ type: 'job.accept', jobId: interactiveOffer.jobId });
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: interactiveOffer.jobId,
        status: 'succeeded',
        result: { summary: 'used the interactive reserve slot' },
      });
      await expect.poll(async () => (await currentJob(interactiveJob.id)).status).toBe('succeeded');
      await expect
        .poll(() => harness.app.orchestrator.hub.sessions()[0]?.activeJobs.length)
        .toBe(2);

      const alphaVerify = verifyRows.find(
        (row) => jobPayloadOf(row).taskId === 'verify-alpha',
      );
      if (alphaVerify === undefined) throw new Error('alpha verify job is missing');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: alphaVerify.id,
        status: 'succeeded',
        result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
      });
      const gammaBuildOffer = await nextOffer(mock);
      expect(gammaBuildOffer.stage).toBe('build');
      expect(jobPayloadOf(await currentJob(gammaBuildOffer.jobId)).taskId).toBe('verify-gamma');
      mock.send({ type: 'job.accept', jobId: gammaBuildOffer.jobId });
      expect(await verifyJobsFor('verify-gamma')).toHaveLength(0);
      await expect(mock.next(300)).rejects.toThrow(/timeout/);

      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: gammaBuildOffer.jobId,
        files: [{ path: 'apps/api/src/gamma.ts', status: 'modified', additions: 1, deletions: 0 }],
      });
      mock.send({
        type: 'job.result',
        seq: 2,
        jobId: gammaBuildOffer.jobId,
        status: 'succeeded',
        result: {},
      });
      const gammaVerifyOffer = await nextOffer(mock);
      expect(gammaVerifyOffer.stage).toBe('verify');
      const gammaVerifyPayload = jobPayloadOf(await currentJob(gammaVerifyOffer.jobId));
      expect(gammaVerifyPayload.taskId).toBe('verify-gamma');
      expect(gammaVerifyPayload.dependsOn).toEqual(['verify-alpha']);
      mock.send({ type: 'job.accept', jobId: gammaVerifyOffer.jobId });
      const cancelled = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/cancel`,
        headers: cookie,
      });
      expect(cancelled.statusCode).toBe(200);
    },
    40_000,
  );

  it(
    'keeps a runner without the isolation capability to one job at a time',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      const mock = await connectRunner(cookie);
      await harness.app.orchestrator.startBuild(intent);
      const offer = await nextOffer(mock);
      expect(offer.stage).toBe('build');

      const sessions = harness.app.orchestrator.hub.sessions();
      expect(sessions[0]?.capacity).toBe(1);
      expect(sessions[0]?.activeJobs).toHaveLength(1);
      const queued = await harness.db
        .select({ job: jobs })
        .from(jobs)
        .innerJoin(stages, eq(jobs.stageId, stages.id))
        .where(and(eq(stages.intentId, intent.id), eq(jobs.status, 'queued')));
      expect(queued).toHaveLength(1);
      await expect(mock.next(300)).rejects.toThrow(/timeout/);
    },
    30_000,
  );

  it(
    'does not run a shared job and an isolated job of one intent at the same time',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      const mock = await connectRunner(cookie, 'dsh-parallel', {
        ...HELLO,
        parallelJobs: true,
        maxConcurrentJobs: 2,
      });
      const [stage] = await harness.db
        .insert(stages)
        .values({ intentId: intent.id, kind: 'build', status: 'running', startedAt: new Date() })
        .returning();
      if (stage === undefined) throw new Error('build stage insert returned no row');
      const base = {
        intentId: intent.id,
        stageId: stage.id,
        runtime: 'test',
        status: 'queued' as const,
        payload: {
          kind: 'build' as const,
          prompt: 'test',
          context: '',
          limits: { timeoutSeconds: 3600 },
          dependsOn: [],
          gateCriteria: [],
        },
      };
      const [shared] = await harness.db
        .insert(jobs)
        .values({ ...base, createdAt: new Date(Date.now() - 2_000) })
        .returning();
      const [isolated] = await harness.db
        .insert(jobs)
        .values({
          ...base,
          payload: { ...base.payload, isolation: 'task' as const, taskLabel: 'orchestrator-flow' },
        })
        .returning();
      if (shared === undefined || isolated === undefined) throw new Error('build jobs were not seeded');

      await harness.app.orchestrator.dispatch();
      const offer = await nextOffer(mock);
      expect(offer.jobId).toBe(shared.id);
      const sessions = harness.app.orchestrator.hub.sessions();
      expect(sessions[0]?.activeJobs.map((active) => active.isolation)).toEqual(['shared']);
      expect((await currentJob(isolated.id)).status).toBe('queued');
      await expect(mock.next(300)).rejects.toThrow(/timeout/);

      mock.send({ type: 'job.accept', jobId: shared.id });
      mock.send({ type: 'job.result', seq: 1, jobId: shared.id, status: 'succeeded' });
      const next = await nextOffer(mock);
      expect(next.jobId).toBe(isolated.id);
    },
    30_000,
  );

  it(
    'creates the whole build pass in one commit so a dispatch never offers a dependent before its dependency exists',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, DEPENDENT_FIRST_PLAN);
      const mock = await connectRunner(cookie);
      const deps = depsAroundTransactions(
        async () => {},
        async () => {
          await harness.app.orchestrator.dispatch();
        },
      );
      await startBuild(deps, intent);

      const offer = await nextOffer(mock);
      expect(offer.stage).toBe('build');
      const offered = jobPayloadOf(await currentJob(offer.jobId));
      expect(offered.taskId).toBe('dep-feature');

      const buildStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      expect(buildStages).toHaveLength(1);
      const buildStage = buildStages[0];
      if (buildStage === undefined) throw new Error('build stage is missing');
      const jobRows = await harness.db.select().from(jobs).where(eq(jobs.stageId, buildStage.id));
      const docsJob = jobRows.find((job) => JobPayloadSchema.parse(job.payload).taskId === 'dep-docs');
      if (docsJob === undefined) throw new Error('dependent docs job is missing');
      expect(docsJob.status).toBe('queued');
      const runs = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intent.id));
      expect(runs.map((run) => `${run.taskId}:${run.status}`).sort()).toEqual([
        'dep-docs:running',
        'dep-feature:running',
      ]);
    },
    30_000,
  );

  it(
    'creates one build pass when two starts run at the same time',
    async () => {
      const { owner, project } = await setupProject();
      const intent = await seedPlannedIntent(
        project,
        owner.id,
        SINGLE_TASK_PLAN({
          id: 'concurrent-feature',
          title: 'Concurrent feature',
          spec: 'Land one build pass.',
          paths: ['apps/api/src/concurrent'],
          acceptance: ['AC-1'],
          dependsOn: [],
          reviewLens: 'code-reviewer',
        }),
      );
      let arrived = 0;
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const deps = (): OrchestratorDeps =>
        depsAroundTransactions(
          async () => {
            arrived += 1;
            if (arrived === 2) release();
            await gate;
          },
          async () => {},
        );

      const [left, right] = await Promise.all([startBuild(deps(), intent), startBuild(deps(), intent)]);

      expect(left.id).toBe(right.id);
      const buildStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      expect(buildStages).toHaveLength(1);
      const runs = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intent.id));
      expect(runs).toHaveLength(1);
    },
    30_000,
  );

  it('does not lose a job when the runner reconnects', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const first = await nextOffer(mock);
    expect(first.stage).toBe('intake');
    mock.send({ type: 'job.status', seq: 1, jobId: first.jobId, status: 'running' });
    await expect.poll(async () => (await currentJob(first.jobId)).runnerSeq).toBe(1);

    mock.close();
    await expect.poll(async () => (await currentJob(first.jobId)).status).toBe('queued');
    expect((await currentJob(first.jobId)).runnerSeq).toBeNull();

    const reconnected = await connectRunner(cookie, 'dsh-laptop-2');
    const second = await nextOffer(reconnected);
    expect(second.jobId).toBe(first.jobId);

    reconnected.send({ type: 'job.accept', jobId: second.jobId });
    reconnected.send({
      type: 'job.result',
      seq: 1,
      jobId: second.jobId,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    const resumedAs = await nextOffer(reconnected);
    expect(resumedAs.stage).toBe('spec');

    const done = await currentJob(first.jobId);
    expect(done.attempt).toBe(2);
    expect(done.status).toBe('succeeded');
    expect(intentId.length).toBeGreaterThan(0);
  }, 20_000);

  it('retries the spec writer with the mechanical critic required change', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    const specJob = await offerFor(mock, 'spec');
    await harness.db.insert(specs).values({
      intentId,
      version: 1,
      bodyMd: VALID_SPEC,
      status: 'draft',
      sha256: sha256(VALID_SPEC),
      jobId: specJob,
    });
    await harness.db.insert(findings).values({
      intentId,
      role: 'spec-critic',
      class: 'ambiguous',
      severity: 'blocking',
      requirement: 'Acceptance criterion "AC-1" has an unknown type',
      evidence: 'contract',
      requiredChange: 'Use functional or nonfunctional',
      round: 1,
      status: 'open',
    });
    mock.send({ type: 'job.result', seq: 1, jobId: specJob, status: 'succeeded' });

    await expect
      .poll(async () => jobPayloadOf(await currentJob(specJob)).prompt)
      .toContain('has an unknown type');
    const prompt = jobPayloadOf(await currentJob(specJob)).prompt;
    expect(prompt).toContain('has an unknown type');
    expect(prompt).toContain('(evidence: contract)');
    expect(prompt).toContain('-> fix: Use functional or nonfunctional');
    expect(prompt).toContain('Type is exactly functional or nonfunctional');
    // The rewrite must start from the rejected spec, not from the card alone: a regeneration
    // changes every untouched criterion and gives the critic a new set of findings each round.
    expect(prompt).toContain('copy it and change only the clauses the findings name');
    expect(prompt).toContain('## Previous spec');
    expect(prompt).toContain('Deliver a control plane that turns an intent into a mechanically reviewed spec.');
  }, 20_000);

  it('retries the planner with the plan findings against the plan it submitted', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    await createIntentThroughApi(cookie);

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    const specJob = await offerFor(mock, 'spec');
    mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });
    const criticJob = await offerFor(mock, 'spec_critic');
    mock.send({ type: 'job.verdict', seq: 1, jobId: criticJob, role: 'spec_critic', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: criticJob, status: 'succeeded' });

    const planJob = await offerFor(mock, 'plan');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: planJob,
      status: 'succeeded',
      result: {
        plan: {
          tasks: [
            {
              id: 'api',
              title: 'API',
              spec: 'Build the API.',
              paths: ['apps/api/src'],
              acceptance: ['AC-1'],
              dependsOn: [],
              reviewLens: 'code-reviewer',
            },
          ],
        },
      },
    });

    await expect.poll(async () => (await currentJob(planJob)).status).toBe('queued');
    const prompt = jobPayloadOf(await currentJob(planJob)).prompt;
    expect(prompt).toContain('## Plan findings');
    expect(prompt).toContain('Acceptance criterion "AC-2" is not covered');
    expect(prompt).toContain('## Previous plan');
    expect(prompt).toContain('"id": "api"');
    expect(prompt).toContain('## Previous attempt');
  }, 20_000);

  it('carries a provisional decision from an expired escalation into the spec writer prompt', async () => {
    const { project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const intakeJob = await offerFor(mock, 'intake');

    // A timed-out escalation records its default as a provisional decision. The writer and the
    // critic must both see it, otherwise the question is answered on paper and re-litigated in
    // every following round.
    await resolveDecision(
      { db: harness.db, now: () => new Date() },
      {
        projectId: project.id,
        intentId,
        question: 'Which docs source wins for this diff?',
        answer: 'Keep docs/ for this diff',
        status: 'provisional',
        authorKind: 'system',
        authorId: 'system:escalation-expiry',
      },
    );

    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    const specJob = await offerFor(mock, 'spec');
    const prompt = jobPayloadOf(await currentJob(specJob)).prompt;
    expect(prompt).toContain('Keep docs/ for this diff');
    expect(prompt).toContain('(assumption: the user did not answer in time, the default was applied)');
    expect(prompt).toContain('Which docs source wins for this diff? -> Keep docs/ for this diff');
  }, 20_000);

  it('retries a spec job that finishes without submitting a spec', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });

    const firstSpec = await offerFor(mock, 'spec');
    mock.send({ type: 'job.spec', seq: 1, jobId: firstSpec, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', seq: 2, jobId: firstSpec, status: 'succeeded' });

    const criticJob = await offerFor(mock, 'spec_critic');
    mock.send({ type: 'job.verdict', seq: 1, jobId: criticJob, role: 'spec_critic', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 2, jobId: criticJob, status: 'succeeded' });

    const secondSpec = await offerFor(mock, 'spec');
    // The writer returned without calling submit_spec: the stage must retry the job, not hand the
    // previous spec to the critic again.
    mock.send({ type: 'job.result', seq: 1, jobId: secondSpec, status: 'succeeded' });

    await expect.poll(async () => (await currentJob(secondSpec)).status).toBe('queued');
    const stageRows = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(stageRows.filter((row) => row.kind === 'spec_critic')).toHaveLength(1);
    const specRows = await harness.db.select().from(specs).where(eq(specs.intentId, intentId));
    expect(specRows).toHaveLength(1);
  }, 20_000);

  it('reopens the spec writer for a blocked spec_critic stage', async () => {
    const { owner, project, cookie } = await setupProject();
    const intentId = await seedBlockedSpecCritic(project, owner.id);
    const mock = await connectRunner(cookie);

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/stages/resume`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    // Re-running the critic on the same bytes would only repeat the verdict: the resume gives the
    // stage its next real input, a revised spec.
    const specJob = await offerFor(mock, 'spec');
    const running = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.status, 'running')));
    expect(running.map((row) => row.kind)).toEqual(['spec']);
    const audit = await harness.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'intent.stage.resume'), eq(auditLog.target, intentId)));
    expect(audit).toHaveLength(1);

    mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });
    const criticJob = await offerFor(mock, 'spec_critic');
    mock.send({ type: 'job.verdict', seq: 1, jobId: criticJob, role: 'spec_critic', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 2, jobId: criticJob, status: 'succeeded' });
    const next = await nextOffer(mock);
    expect(next.stage).toBe('spec');
  }, 20_000);

  it('reopens the grill when a blocked spec_critic card still has open questions', async () => {
    const { owner, project, cookie } = await setupProject();
    const intentId = await seedBlockedSpecCritic(project, owner.id, {
      ...INTENT_CARD,
      openQuestions: ['Which documentation source is the truth after docs/ is deleted?'],
    });
    const mock = await connectRunner(cookie);

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/stages/resume`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    const intakeJob = await offerFor(mock, 'intake');
    const [job] = await harness.db.select().from(jobs).where(eq(jobs.id, intakeJob));
    const prompt = job === undefined ? '' : jobPayloadOf(job).prompt;
    expect(prompt).toContain('Which documentation source is the truth after docs/ is deleted?');
    expect(prompt).toContain('Grill the user until the intent is decidable');
  }, 20_000);

  it('sends an intake card with open questions back to the grill and blocks after three attempts', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const card = { ...INTENT_CARD, openQuestions: ['Which documentation source wins?'] };

    let offer = await offerFor(mock, 'intake');
    mock.send({ type: 'job.result', seq: 1, jobId: offer, status: 'succeeded', result: { card } });

    await expect.poll(async () => (await currentJob(offer)).status).toBe('queued');
    const retry = await currentJob(offer);
    const retried = jobPayloadOf(retry).prompt;
    expect(retried).toContain('Which documentation source wins?');
    expect(retried).toContain('Ask the questions the resolved section does not already answer');

    const [cardArtifact] = await harness.db
      .select()
      .from(artifacts)
      .where(and(eq(artifacts.intentId, intentId), eq(artifacts.kind, 'intent_card')));
    expect(cardArtifact?.meta).toMatchObject({ openQuestions: ['Which documentation source wins?'] });

    await harness.db
      .update(jobs)
      .set({ nextAttemptAt: new Date(Date.now() - 1_000) })
      .where(eq(jobs.id, offer));
    await harness.app.orchestrator.dispatch();
    offer = await offerFor(mock, 'intake');
    mock.send({ type: 'job.result', seq: 1, jobId: offer, status: 'succeeded', result: { card } });
    await expect.poll(async () => (await currentJob(offer)).status).toBe('queued');
    await harness.db
      .update(jobs)
      .set({ nextAttemptAt: new Date(Date.now() - 1_000) })
      .where(eq(jobs.id, offer));
    await harness.app.orchestrator.dispatch();
    offer = await offerFor(mock, 'intake');
    mock.send({ type: 'job.result', seq: 1, jobId: offer, status: 'succeeded', result: { card } });

    await expect
      .poll(async () => {
        const rows = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
        return rows.map((row) => row.status);
      })
      .toContain('blocked');
    const [stage] = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(stage?.error).toContain('open questions');
  }, 30_000);

  it('accepts a blocked spec as written and continues to the plan', async () => {
    const { owner, project, cookie } = await setupProject();
    const intentId = await seedBlockedSpecCritic(project, owner.id);
    const mock = await connectRunner(cookie);

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/spec/accept`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ status: string }>().status).toBe('critiqued');

    const [intentRow] = await harness.db.select().from(intents).where(eq(intents.id, intentId));
    expect(intentRow?.status).toBe('critiqued');
    const specRows = await harness.db.select().from(specs).where(eq(specs.intentId, intentId));
    expect(specRows.map((row) => row.status)).toEqual(['approved']);
    const findingRows = await harness.db.select().from(findings).where(eq(findings.intentId, intentId));
    expect(findingRows.map((row) => row.status)).toEqual(['waived']);

    const offer = await nextOffer(mock);
    expect(offer.stage).toBe('plan');
  }, 20_000);

  it('expires an offered lease, backs off and finally expires the job and its stage', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    await createIntentThroughApi(cookie);
    const offer = await nextOffer(mock);

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      await harness.db
        .update(jobs)
        .set({ leaseUntil: new Date(Date.now() - 1000) })
        .where(eq(jobs.id, offer.jobId));
      const requeued = await harness.app.orchestrator.sweep();
      expect(requeued).toBe(1);
      const [job] = await harness.db.select().from(jobs).where(eq(jobs.id, offer.jobId));
      expect(job?.status).toBe('queued');
      expect(job?.attempt).toBe(attempt);
      expect(job?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
      await harness.db
        .update(jobs)
        .set({ nextAttemptAt: new Date(Date.now() - 1000) })
        .where(eq(jobs.id, offer.jobId));
      await harness.app.orchestrator.dispatch();
      const reoffered = await nextOffer(mock);
      expect(reoffered.jobId).toBe(offer.jobId);
    }

    await harness.db
      .update(jobs)
      .set({ leaseUntil: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, offer.jobId));
    await harness.app.orchestrator.sweep();
    const [expired] = await harness.db.select().from(jobs).where(eq(jobs.id, offer.jobId));
    expect(expired?.status).toBe('expired');
    if (!expired || expired.stageId === null) throw new Error('expired job lost its stage');
    const [stage] = await harness.db.select().from(stages).where(eq(stages.id, expired.stageId));
    expect(stage?.status).toBe('failed');
    const cancelled = await mock.next();
    expect(text(cancelled, 'type')).toBe('job.cancel');
    expect(text(cancelled, 'jobId')).toBe(offer.jobId);
    expect(text(cancelled, 'reason')).toBe('lease expired');
  }, 20_000);

  it('renews the lease of a job a live runner still holds instead of requeueing it', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    await createIntentThroughApi(cookie);
    const offer = await nextOffer(mock);
    mock.send({ type: 'job.accept', jobId: offer.jobId });
    await expect.poll(async () => (await currentJob(offer.jobId)).status).toBe('running');
    const before = (await currentJob(offer.jobId)).leaseUntil?.getTime() ?? 0;

    await harness.db
      .update(jobs)
      .set({ leaseUntil: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, offer.jobId));
    const requeued = await harness.app.orchestrator.sweep();

    expect(requeued).toBe(0);
    const renewed = await currentJob(offer.jobId);
    expect(renewed.status).toBe('running');
    expect(renewed.leaseUntil?.getTime() ?? 0).toBeGreaterThan(before);

    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: offer.jobId,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    expect((await nextOffer(mock)).stage).toBe('spec');
  }, 20_000);

  it('frees a connection that still claims a job the centre has requeued, then re-offers it', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    await createIntentThroughApi(cookie);
    const offer = await nextOffer(mock);
    mock.send({ type: 'job.accept', jobId: offer.jobId });
    await expect.poll(async () => (await currentJob(offer.jobId)).status).toBe('running');

    // A claim left behind by a requeue that bypassed the hub (an older control-plane process).
    await harness.db
      .update(jobs)
      .set({ status: 'queued', runnerId: null, leaseUntil: null, nextAttemptAt: new Date(0) })
      .where(eq(jobs.id, offer.jobId));
    const requeued = await harness.app.orchestrator.sweep();
    expect(requeued).toBe(0);

    const cancel = await mock.next();
    expect(text(cancel, 'type')).toBe('job.cancel');
    expect(text(cancel, 'jobId')).toBe(offer.jobId);
    const reoffered = await nextOffer(mock);
    expect(reoffered.jobId).toBe(offer.jobId);

    mock.send({ type: 'job.accept', jobId: reoffered.jobId });
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: reoffered.jobId,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    expect((await nextOffer(mock)).stage).toBe('spec');
  }, 20_000);

  it('stops a runner reporting on a job it no longer owns and keeps the connection usable', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const firstIntent = await createIntentThroughApi(cookie);
    const offer = await nextOffer(mock);
    mock.send({ type: 'job.accept', jobId: offer.jobId });
    await expect.poll(async () => (await currentJob(offer.jobId)).status).toBe('running');

    // The centre forgot the job without telling the connection, as a lost requeue did.
    await harness.db
      .update(jobs)
      .set({ status: 'cancelled', finishedAt: new Date() })
      .where(eq(jobs.id, offer.jobId));
    mock.send({ type: 'job.event', seq: 1, jobId: offer.jobId, event: { type: 'usage', inputTokens: 5 } });

    const cancel = await mock.next();
    expect(text(cancel, 'type')).toBe('job.cancel');
    expect(text(cancel, 'jobId')).toBe(offer.jobId);

    await createIntentThroughApi(cookie);
    const next = await nextOffer(mock);
    expect(next.stage).toBe('intake');
    expect(next.jobId).not.toBe(offer.jobId);
    expect(firstIntent.length).toBeGreaterThan(0);
  }, 20_000);

  it('ignores a duplicate seq instead of replaying the message', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const intakeJob = await offerFor(mock, 'intake');
    mock.send({ type: 'job.event', seq: 1, jobId: intakeJob, event: { type: 'usage', inputTokens: 10 } });
    mock.send({ type: 'job.event', seq: 1, jobId: intakeJob, event: { type: 'usage', inputTokens: 10 } });
    mock.send({
      type: 'job.result',
      seq: 2,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    const specJob = await offerFor(mock, 'spec');
    mock.send({
      type: 'job.result',
      seq: 2,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });
    await offerFor(mock, 'spec_critic');

    const intake = await currentJob(intakeJob);
    expect(intake.result?.inputTokens).toBe(10);
    const intentJobs = await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId));
    expect(intentJobs.map((job) => jobPayloadOf(job).kind).sort()).toEqual([
      'discuss',
      'intake',
      'spec',
      'spec_critic',
    ]);
    const intentStages = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(intentStages.map((stage) => stage.kind).sort()).toEqual(['intake', 'spec', 'spec_critic']);
  }, 20_000);

  it('accepts a seq-less terminal result after runner events numbered per job', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    const specJob = await offerFor(mock, 'spec');
    mock.send({ type: 'job.event', seq: 1, jobId: specJob, event: { type: 'tool', name: 'read', status: 'started' } });
    mock.send({ type: 'job.event', seq: 2, jobId: specJob, event: { type: 'tool', name: 'read', status: 'finished' } });
    mock.send({ type: 'job.spec', seq: 3, jobId: specJob, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', jobId: specJob, status: 'succeeded' });
    await offerFor(mock, 'spec_critic');

    const spec = await currentJob(specJob);
    expect(spec.status).toBe('succeeded');
    expect(spec.runnerSeq).toBe(3);
    const intentJobs = await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId));
    expect(intentJobs.map((job) => jobPayloadOf(job).kind).sort()).toEqual([
      'discuss',
      'intake',
      'spec',
      'spec_critic',
    ]);
  }, 20_000);

  it('refuses accept while a blocking finding or a failed gate is open', async () => {
    const { owner, project, cookie } = await setupProject();
    const intent = await seedAwaitingIntent(project, owner.id);
    await harness.db.insert(findings).values({
      intentId: intent.id,
      role: 'review',
      acId: 'AC-1',
      class: 'ambiguous',
      severity: 'blocking',
      requirement: 'AC-1 has no observable result',
      evidence: 'the criterion says it works',
      status: 'open',
      round: 1,
    });

    const blocked = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/accept`,
      headers: cookie,
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json<{ code: string; details?: { findingIds?: string[] } }>().details?.findingIds).toHaveLength(1);

    await harness.db.update(findings).set({ status: 'closed' }).where(eq(findings.intentId, intent.id));
    await seedVerifyJob(intent.id, 'failed', {
      gates: [{ criterion: 'tests', status: 'fail', durationMs: 30, exitCode: 1 }],
    });

    const failedGate = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/accept`,
      headers: cookie,
    });
    expect(failedGate.statusCode).toBe(409);
    expect(failedGate.json<{ details?: { gates?: string[] } }>().details?.gates).toEqual(['tests']);

    await harness.db.update(jobs).set({ status: 'succeeded' }).where(eq(jobs.intentId, intent.id));
    await harness.db
      .update(jobs)
      .set({ result: { gates: [{ criterion: 'tests', status: 'pass', durationMs: 20, exitCode: 0 }] } })
      .where(eq(jobs.intentId, intent.id));

    const accepted = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/accept`,
      headers: cookie,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json<{ status: string }>().status).toBe('accepted');
  }, 20_000);

  it('keeps history and reopens build or plan on rework', async () => {
    const { owner, project, cookie } = await setupProject();
    const intent = await seedAwaitingIntent(project, owner.id);
    const [priorStage] = await harness.db
      .insert(stages)
      .values({ intentId: intent.id, kind: 'build', status: 'succeeded', startedAt: new Date(), finishedAt: new Date() })
      .returning();
    if (!priorStage) throw new Error('stage insert returned no row');
    const [priorJob] = await harness.db
      .insert(jobs)
      .values({ intentId: intent.id, stageId: priorStage.id, runtime: 'test', status: 'succeeded', attempt: 1 })
      .returning();
    if (!priorJob) throw new Error('job insert returned no row');
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN } });
    await harness.db.insert(findings).values({
      intentId: intent.id,
      role: 'review',
      class: 'missing-evidence',
      severity: 'blocking',
      requirement: 'No test proves the lease expiry',
      evidence: 'the diff summary has no test file',
      status: 'open',
      round: 1,
    });

    const reworked = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/rework`,
      headers: cookie,
      payload: { reason: 'Add the lease expiry test', target: 'build' },
    });
    expect(reworked.statusCode).toBe(200);
    expect(reworked.json<{ status: string }>().status).toBe('building');

    const carried = await harness.db.select().from(findings).where(eq(findings.intentId, intent.id));
    expect(carried.every((row) => row.status === 'carried')).toBe(true);

    const keptStage = await harness.db.select().from(stages).where(eq(stages.id, priorStage.id));
    expect(keptStage.map((row) => row.status)).toEqual(['succeeded']);
    const keptJob = await harness.db.select().from(jobs).where(eq(jobs.id, priorJob.id));
    expect(keptJob.map((row) => row.status)).toEqual(['succeeded']);
    const reworkJobs = (await harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id))).filter(
      (job) => job.id !== priorJob.id,
    );
    expect(reworkJobs.map((job) => jobPayloadOf(job).kind)).toEqual(['build']);
    expect(reworkJobs[0]?.attempt).toBe(0);

    const planIntent = await seedAwaitingIntent(project, owner.id);
    await harness.db.insert(specs).values({
      intentId: planIntent.id,
      version: 1,
      bodyMd: VALID_SPEC,
      status: 'approved',
      sha256: sha256(VALID_SPEC),
    });
    await writeArtifact(harness.db, { intentId: planIntent.id, kind: 'plan', meta: { ...PLAN } });
    const replanned = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${planIntent.id}/rework`,
      headers: cookie,
      payload: { reason: 'The plan misses a task', target: 'plan' },
    });
    expect(replanned.statusCode).toBe(200);
    expect(replanned.json<{ status: string }>().status).toBe('planned');
    const planJobs = await harness.db.select().from(jobs).where(eq(jobs.intentId, planIntent.id));
    expect(planJobs.map((job) => jobPayloadOf(job).kind)).toEqual(['plan']);

    const audits = await harness.db
      .select({ action: auditLog.action, meta: auditLog.meta })
      .from(auditLog)
      .where(eq(auditLog.target, intent.id));
    expect(audits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'intent.rework',
          meta: expect.objectContaining({ reason: 'Add the lease expiry test', target: 'build' }),
        }),
      ]),
    );
  }, 20_000);

  it.each([
    { role: 'viewer', action: 'accept', expected: 403 },
    { role: 'viewer', action: 'rework', expected: 403 },
    { role: 'editor', action: 'accept', expected: 403 },
    { role: 'editor', action: 'rework', expected: 403 },
  ] as const)('refuses $action to a $role', async ({ role, action, expected }) => {
    const { owner, project } = await setupProject();
    const member = await seedUser(harness.db);
    await addWorkspaceMember(harness.db, project.workspaceId, member.id, role);
    const cookie = authCookie(await seedSession(harness.db, member.id));
    const intent = await seedAwaitingIntent(project, owner.id);
    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/${action}`,
      headers: cookie,
      ...(action === 'rework' ? { payload: { reason: 'No' } } : {}),
    });
    expect(response.statusCode).toBe(expected);
  }, 20_000);

  it('cancels queued jobs and stages when the intent is cancelled', async () => {
    const { cookie } = await setupProject();
    const intentId = await createIntentThroughApi(cookie);
    const jobsBefore = await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId));
    expect(
      jobsBefore.map((job) => `${jobPayloadOf(job).kind}:${job.status}`).sort(),
    ).toEqual(['discuss:cancelled', 'intake:queued']);

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/cancel`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ status: string }>().status).toBe('cancelled');

    const cancelledJobs = await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId));
    expect(
      cancelledJobs.map((job) => `${jobPayloadOf(job).kind}:${job.status}`).sort(),
    ).toEqual(['discuss:cancelled', 'intake:cancelled']);
    const cancelledStages = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(cancelledStages.map((stage) => stage.status)).toEqual(['cancelled']);
  }, 20_000);

  it('cancels a running job, sends job.cancel and ignores a late result', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const intakeJob = await offerFor(mock, 'intake');

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/cancel`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    const frame = await mock.next();
    expect(text(frame, 'type')).toBe('job.cancel');
    expect(text(frame, 'jobId')).toBe(intakeJob);
    expect(text(frame, 'reason')).toBe('intent cancelled');
    expect((await currentJob(intakeJob)).status).toBe('cancelled');

    const [stage] = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(stage?.status).toBe('cancelled');

    const barrierAt = Date.now();
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    mock.send({ type: 'heartbeat', activeJobs: 0, lastSeenAt: new Date().toISOString() });
    await expect
      .poll(async () => {
        const [runner] = await harness.db.select().from(runners).where(eq(runners.id, mock.runnerId));
        return runner?.lastSeenAt?.getTime() ?? 0;
      })
      .toBeGreaterThanOrEqual(barrierAt);

    expect((await currentJob(intakeJob)).status).toBe('cancelled');
    const intentJobs = await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId));
    expect(intentJobs.map((job) => jobPayloadOf(job).kind)).toEqual(['discuss', 'intake']);
    const intentStages = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(intentStages.map((row) => row.status)).toEqual(['cancelled']);
  }, 20_000);

  it('cancels a running job on drop and sends job.cancel', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const intakeJob = await offerFor(mock, 'intake');

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/drop`,
      headers: cookie,
      payload: { reason: 'No budget this quarter' },
    });
    expect(response.statusCode).toBe(200);

    const frame = await mock.next();
    expect(text(frame, 'type')).toBe('job.cancel');
    expect(text(frame, 'jobId')).toBe(intakeJob);
    expect(text(frame, 'reason')).toBe('intent dropped');
    expect((await currentJob(intakeJob)).status).toBe('cancelled');
    const [stage] = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(stage?.status).toBe('cancelled');
  }, 20_000);

  it('ignores a job result for a dropped intent', async () => {
    const { owner, project } = await setupProject();
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Dropped intent',
        statement: 'The intent was dropped before the result arrived',
        status: 'dropped',
        createdBy: owner.id,
      })
      .returning();
    if (intent === undefined) throw new Error('intent insert returned no row');
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId: intent.id, kind: 'intake', status: 'pending' })
      .returning();
    if (stage === undefined) throw new Error('stage insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: stage.id,
        runtime: 'dsh',
        status: 'offered',
        payload: {
          kind: 'intake',
          prompt: '',
          context: '',
          limits: { timeoutSeconds: 3600 },
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (job === undefined) throw new Error('job insert returned no row');

    await onJobResult(
      {
        db: harness.db,
        events: harness.events,
        memory: harness.memory,
        now: () => new Date(),
        logger: createLogger('silent'),
      },
      job,
      'succeeded',
      { card: INTENT_CARD },
    );

    const [stored] = await harness.db.select().from(intents).where(eq(intents.id, intent.id));
    expect(stored?.status).toBe('dropped');
    expect((await currentJob(job.id)).status).toBe('offered');
    const [storedStage] = await harness.db.select().from(stages).where(eq(stages.id, stage.id));
    expect(storedStage?.status).toBe('pending');
    const cardRows = await harness.db.select().from(artifacts).where(eq(artifacts.intentId, intent.id));
    expect(cardRows).toEqual([]);
  });

  it('refuses to cancel a dropped intent before touching its jobs or offering a next step', async () => {
    const { owner, project, cookie } = await setupProject();
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Dropped intent',
        statement: 'A dropped intent cannot be cancelled again',
        status: 'dropped',
        createdBy: owner.id,
      })
      .returning();
    if (intent === undefined) throw new Error('intent insert returned no row');
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId: intent.id, kind: 'intake', status: 'pending' })
      .returning();
    if (stage === undefined) throw new Error('stage insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: stage.id,
        runtime: 'dsh',
        status: 'offered',
        payload: {
          kind: 'intake',
          prompt: '',
          context: '',
          limits: { timeoutSeconds: 3600 },
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (job === undefined) throw new Error('job insert returned no row');

    const cancelled = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/cancel`,
      headers: cookie,
    });
    expect(cancelled.statusCode).toBe(409);
    expect(cancelled.json<{ code: string }>().code).toBe('CONFLICT');

    const [storedJob] = await harness.db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(storedJob?.status).toBe('offered');
    const [storedStage] = await harness.db.select().from(stages).where(eq(stages.id, stage.id));
    expect(storedStage?.status).toBe('pending');

    const overview = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}/overview`,
      headers: cookie,
    });
    expect(overview.statusCode).toBe(200);
    expect(overview.json<{ next: { kind: string } | null }>().next).toBeNull();
  });

  it('renews the lease on job.heartbeat and refuses a job owned by another runner', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const offer = await nextOffer(mock);
    mock.send({ type: 'job.accept', jobId: offer.jobId });
    await expect.poll(async () => (await currentJob(offer.jobId)).status).toBe('running');

    await harness.db
      .update(jobs)
      .set({ leaseUntil: new Date(Date.now() + 1000) })
      .where(eq(jobs.id, offer.jobId));
    const leaseBefore = (await currentJob(offer.jobId)).leaseUntil?.getTime() ?? 0;
    mock.send({ type: 'job.heartbeat', jobId: offer.jobId });
    await expect
      .poll(async () => (await currentJob(offer.jobId)).leaseUntil?.getTime() ?? 0)
      .toBeGreaterThan(leaseBefore);

    const other = await registerRunner(cookie, 'other-runner');
    const [otherJob] = await harness.db
      .insert(jobs)
      .values({
        intentId,
        stageId: null,
        runnerId: other.runnerId,
        runtime: 'test',
        status: 'running',
        attempt: 1,
        leaseUntil: new Date(Date.now() + 60_000),
        nextAttemptAt: new Date(),
      })
      .returning();
    if (!otherJob) throw new Error('job insert returned no row');
    const otherLease = otherJob.leaseUntil?.getTime() ?? 0;

    const barrierAt = Date.now();
    mock.send({ type: 'job.heartbeat', jobId: otherJob.id });
    mock.send({ type: 'heartbeat', activeJobs: 0, lastSeenAt: new Date().toISOString() });
    await expect
      .poll(async () => {
        const [runner] = await harness.db.select().from(runners).where(eq(runners.id, mock.runnerId));
        return runner?.lastSeenAt?.getTime() ?? 0;
      })
      .toBeGreaterThanOrEqual(barrierAt);
    expect((await currentJob(otherJob.id)).leaseUntil?.getTime()).toBe(otherLease);
  }, 20_000);

  it('backs off and expires a job whose results keep failing', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    await createIntentThroughApi(cookie);
    const offer = await nextOffer(mock);

    for (const attempt of [1, 2]) {
      mock.send({ type: 'job.accept', jobId: offer.jobId });
      mock.send({ type: 'job.result', seq: 1, jobId: offer.jobId, status: 'failed' });
      await expect.poll(async () => (await currentJob(offer.jobId)).status).toBe('queued');
      const requeued = await currentJob(offer.jobId);
      expect(requeued.attempt).toBe(attempt);
      expect(requeued.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
      await harness.db
        .update(jobs)
        .set({ nextAttemptAt: new Date(Date.now() - 1000) })
        .where(eq(jobs.id, offer.jobId));
      await harness.app.orchestrator.dispatch();
      const reoffered = await nextOffer(mock);
      expect(reoffered.jobId).toBe(offer.jobId);
    }

    mock.send({ type: 'job.accept', jobId: offer.jobId });
    mock.send({ type: 'job.result', seq: 1, jobId: offer.jobId, status: 'failed' });
    await expect.poll(async () => (await currentJob(offer.jobId)).status).toBe('expired');
    const expired = await currentJob(offer.jobId);
    if (expired.stageId === null) throw new Error('expired job lost its stage');
    const [stage] = await harness.db.select().from(stages).where(eq(stages.id, expired.stageId));
    expect(stage?.status).toBe('failed');
  }, 20_000);

  it('ingests runner findings and questions through the hub', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: job.id,
      role: 'code-reviewer',
      findings: [
        {
          acId: 'AC-1',
          class: 'ambiguous',
          severity: 'blocking',
          requirement: 'AC-1 is vague',
          evidence: 'no observable result',
        },
      ],
    });
    await expect
      .poll(async () => (await harness.db.select().from(findings).where(eq(findings.intentId, intent.id))).length)
      .toBe(1);
    const [finding] = await harness.db.select().from(findings).where(eq(findings.intentId, intent.id));
    if (!finding) throw new Error('finding was not ingested');
    expect(finding.role).toBe('review');

    const blocked = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/accept`,
      headers: cookie,
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json<{ details?: { findingIds?: string[] } }>().details?.findingIds).toEqual([finding.id]);

    mock.send({
      type: 'job.question',
      seq: 2,
      jobId: job.id,
      question: {
        stage: 'review',
        question: 'Which store should back the queue?',
        context: 'Both options fit the budget.',
        trigger: 'E2',
        options: [
          { id: 'a', label: 'Postgres' },
          { id: 'b', label: 'SQLite' },
        ],
        defaultOption: 'a',
      },
    });
    await expect
      .poll(async () => (await harness.db.select().from(escalations).where(eq(escalations.intentId, intent.id))).length)
      .toBe(1);
    const [escalation] = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intent.id));
    expect(escalation?.status).toBe('open');
    expect(escalation?.question).toBe('Which store should back the queue?');
    if (escalation === undefined) throw new Error('escalation was not stored');

    const escalationNotifications = async (): Promise<readonly NotificationRow[]> =>
      harness.db
        .select()
        .from(notifications)
        .where(and(eq(notifications.kind, 'escalation'), eq(notifications.sourceId, escalation.id)));
    await expect.poll(async () => (await escalationNotifications()).length).toBe(1);
    const [questionNotification] = await escalationNotifications();
    expect(questionNotification).toMatchObject({
      userId: owner.id,
      projectId: project.id,
      intentId: intent.id,
      title: intent.title,
      readAt: null,
      resolvedAt: null,
    });

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: escalation.id, optionId: 'b' },
    });
    expect(answered.statusCode).toBe(200);
    const answeredBody = answered.json<{
      escalation: { status: string };
      decision: { id: string; answer: string };
    }>();
    expect(answeredBody.escalation.status).toBe('answered');
    await expect
      .poll(async () => (await escalationNotifications())[0]?.resolvedAt?.getTime() ?? 0)
      .toBeGreaterThan(0);
    expect(memorySpy.decisions).toEqual([
      expect.objectContaining({ decisionId: answeredBody.decision.id, answer: 'SQLite' }),
    ]);
    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    expect(text(answer, 'jobId')).toBe(job.id);
    expect(answer.answer).toEqual({
      escalationId: escalation.id,
      optionId: 'b',
      label: 'SQLite',
    });

    mock.send({
      type: 'job.question',
      seq: 3,
      jobId: job.id,
      question: {
        stage: 'review',
        question: 'Which naming should the queue use?',
        context: 'Both names fit.',
        trigger: 'E2',
        options: [
          { id: 'a', label: 'jobs' },
          { id: 'b', label: 'tasks' },
        ],
        defaultOption: 'a',
      },
    });
    const refused = await mock.next();
    expect(text(refused, 'type')).toBe('job.answer');
    expect(refused.answer).toEqual({ cancelled: true });
  }, 20_000);

  it('forwards a custom answer to the runner as the custom label', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');

    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: {
        stage: 'review',
        question: 'Which store?',
        context: 'Both options fit the budget.',
        trigger: 'E2',
        options: [
          { id: 'a', label: 'Postgres' },
          { id: 'b', label: 'SQLite' },
        ],
        defaultOption: 'a',
      },
    });
    await expect
      .poll(async () => (await harness.db.select().from(escalations).where(eq(escalations.intentId, intent.id))).length)
      .toBe(1);
    const [escalation] = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intent.id));
    if (escalation === undefined) throw new Error('escalation was not stored');
    expect(escalation.batchId).toBe(escalation.id);
    expect(escalation.kind).toBe('decision');
    expect(escalation.position).toBe(0);

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: escalation.id, customAnswer: 'SQLite с WAL' },
    });
    expect(answered.statusCode).toBe(200);

    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    expect(text(answer, 'jobId')).toBe(job.id);
    expect(answer.answer).toEqual({
      escalationId: escalation.id,
      optionId: 'custom',
      label: 'SQLite с WAL',
    });
  }, 20_000);

  it('reads a custom answer as its text in the agent prompt', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);

    const specPromptWith = async (
      answerCustom: string | null,
      decisionAnswer: string,
    ): Promise<{ readonly prompt: string; readonly intentId: string }> => {
      const intentId = await createIntentThroughApi(cookie);
      const intakeJob = await offerFor(mock, 'intake');
      const [decision] = await harness.db
        .insert(decisions)
        .values({
          projectId: project.id,
          intentId,
          question: 'Which store?',
          answer: decisionAnswer,
          status: 'accepted',
          authorKind: 'user',
          authorId: owner.id,
        })
        .returning();
      if (!decision) throw new Error('decision insert returned no row');
      await harness.db.insert(escalations).values({
        intentId,
        stage: 'intake',
        question: 'Which store?',
        context: 'Both options fit the budget.',
        options: [
          { id: 'a', label: 'Postgres' },
          { id: 'b', label: 'SQLite' },
        ],
        defaultOption: 'a',
        status: 'answered',
        answerOption: 'custom',
        answerCustom,
        answeredBy: owner.id,
        answeredAt: new Date(),
        decisionId: decision.id,
      });
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: intakeJob,
        status: 'succeeded',
        result: { card: INTENT_CARD },
      });
      const specJob = await offerFor(mock, 'spec');
      return { prompt: jobPayloadOf(await currentJob(specJob)).prompt, intentId };
    };

    // Only one job runs per runner, so the first intent is cancelled before the second case.
    const stored = await specPromptWith('SQLite с WAL', 'SQLite с WAL');
    expect(stored.prompt).toContain('- Which store? -> SQLite с WAL');
    expect(stored.prompt).not.toContain('- Which store? -> custom');
    const firstCancelled = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${stored.intentId}/cancel`,
      headers: cookie,
    });
    expect(firstCancelled.statusCode).toBe(200);

    // A row that survived a down + re-apply has answer_custom = NULL and only the decision's answer.
    const fromDecision = await specPromptWith(null, 'SQLite с WAL');
    expect(fromDecision.prompt).toContain('- Which store? -> SQLite с WAL');
    expect(fromDecision.prompt).not.toContain('- Which store? -> custom');
  }, 30_000);

  it('sends a changed spec_critic verdict back to the spec writer and blocks at the round cap', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await harness.db.update(intents).set({ status: 'specified' }).where(eq(intents.id, intent.id));
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'intent_card', meta: INTENT_CARD });
    const { stage, job } = await seedRunningJob(intent.id, mock.runnerId, 'spec_critic');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: job.id,
      role: 'spec-critic',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no DoD row',
          evidence: 'the DoD table names no AC-1 row',
          requiredChange: 'Add one DoD row for AC-1',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: job.id, role: 'spec-critic', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: job.id, status: 'succeeded' });

    const specJob = await offerFor(mock, 'spec');
    expect((await currentJob(job.id)).status).toBe('failed');
    expect((await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status).toBe('failed');

    mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });
    const criticJob = await offerFor(mock, 'spec_critic');
    // The second critic round must see the finding the first round filed, not review blind.
    expect(jobPayloadOf(await currentJob(criticJob)).prompt).toContain('AC-1 has no DoD row');
    expect(jobPayloadOf(await currentJob(criticJob)).prompt).toContain('## Previous findings');
    mock.send({ type: 'job.verdict', seq: 1, jobId: criticJob, role: 'spec-critic', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 2, jobId: criticJob, status: 'succeeded' });

    await expect
      .poll(async () => {
        const rows = await harness.db
          .select()
          .from(stages)
          .where(
            and(
              eq(stages.intentId, intent.id),
              eq(stages.kind, 'spec_critic'),
              eq(stages.status, 'blocked'),
            ),
          );
        return rows.length;
      })
      .toBe(1);
    expect((await currentJob(criticJob)).status).toBe('failed');
  }, 20_000);

  it('keeps the runner failure message in the stage error when a job expires', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { stage, job } = await seedRunningJob(intent.id, mock.runnerId, 'spec_critic');
    await harness.db.update(jobs).set({ attempt: 3 }).where(eq(jobs.id, job.id));

    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: job.id,
      status: 'failed',
      error: 'dsh turn failed: boom',
    });

    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    const [row] = await harness.db.select().from(stages).where(eq(stages.id, stage.id));
    expect(row?.error).toBe('dsh turn failed: boom');
    expect((await currentJob(job.id)).status).toBe('expired');
  }, 20_000);

  it('blocks the review stage when the pass is at the round cap', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    await seedReviewStage(intent.id, mock.runnerId, ['orchestrator-api'], 'failed');
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, ['orchestrator-api']);
    const job = jobRows[0];
    if (job === undefined) throw new Error('review job was not seeded');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: job.id,
      role: 'review',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no test',
          evidence: 'no test names AC-1',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: job.id, role: 'review', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: job.id, status: 'succeeded' });
    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('blocked');
    expect((await currentJob(job.id)).status).toBe('failed');
    // The block must carry its findings: an open blocking finding can neither be approved nor
    // closed on resume, so it would hold the intent hostage forever.
    const rows = await harness.db.select().from(findings).where(eq(findings.intentId, intent.id));
    expect(rows.map((row) => row.status)).toEqual(['carried']);
  }, 20_000);

  it('waits for every lens of a pass and reworks only the tasks its findings cover', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN_TWO } });
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, [
      'orchestrator-jobs',
      'orchestrator-flow',
    ]);
    const first = jobRows[0];
    const sibling = jobRows[1];
    if (first === undefined || sibling === undefined) throw new Error('review jobs were not seeded');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: first.id,
      role: 'code-reviewer',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no stage branch',
          evidence: 'the stage machine has no review branch',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: first.id, role: 'code-reviewer', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: first.id, status: 'succeeded' });

    await expect.poll(async () => (await currentJob(first.id)).status).toBe('failed');
    // One changes verdict must not cancel the pass: the other lens still has to vote, so one
    // rework sees every blocking finding instead of discovering them one per build cycle.
    expect((await currentJob(sibling.id)).status).toBe('running');
    expect((await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status).toBe('running');

    mock.send({ type: 'job.verdict', seq: 1, jobId: sibling.id, role: 'review', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: sibling.id, status: 'succeeded' });

    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    expect((await currentJob(sibling.id)).status).toBe('succeeded');

    await expect
      .poll(async () => {
        const rows = await harness.db.select().from(findings).where(eq(findings.intentId, intent.id));
        return rows.map((row) => row.status);
      })
      .toEqual(['carried']);
    await expect
      .poll(async () => {
        const rows = await harness.db
          .select({ job: jobs })
          .from(jobs)
          .innerJoin(stages, eq(jobs.stageId, stages.id))
          .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
        return rows.length;
      })
      .toBe(1);
    const buildJobs = await harness.db
      .select({ job: jobs })
      .from(jobs)
      .innerJoin(stages, eq(jobs.stageId, stages.id))
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    // Only the task whose acceptance covers AC-1 is reworked; the other task already landed.
    expect(buildJobs.map((row) => jobPayloadOf(row.job).taskId)).toEqual(['orchestrator-jobs']);
    const buildJob = buildJobs[0];
    if (buildJob === undefined) throw new Error('no build job was created');
    // The build must receive the review finding: a blind rebuild repeats the rejected change.
    expect(jobPayloadOf(buildJob.job).prompt).toContain('AC-1 has no stage branch');
    expect(jobPayloadOf(buildJob.job).prompt).toContain('## Review findings');
    await expect
      .poll(async () => (await harness.db.select().from(intents).where(eq(intents.id, intent.id)))[0]?.status)
      .toBe('building');
  }, 20_000);

  it('re-reviews only the tasks a changes verdict reopened', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN_TWO } });
    const priorBuildRows = await harness.db
      .insert(stages)
      .values({
        intentId: intent.id,
        kind: 'build',
        status: 'succeeded',
        startedAt: new Date(Date.now() - 120_000),
        finishedAt: new Date(Date.now() - 110_000),
      })
      .returning();
    const priorBuild = priorBuildRows[0];
    if (priorBuild === undefined) throw new Error('prior build stage insert returned no row');
    for (const task of PLAN_TWO.tasks) {
      const jobRows = await harness.db
        .insert(jobs)
        .values({
          intentId: intent.id,
          stageId: priorBuild.id,
          runtime: 'test',
          status: 'succeeded',
          attempt: 1,
          payload: {
            kind: 'build',
            prompt: 'test',
            context: '',
            limits: { timeoutSeconds: 3600 },
            taskId: task.id,
            dependsOn: [],
            gateCriteria: [],
          },
        })
        .returning();
      const job = jobRows[0];
      if (job === undefined) throw new Error('prior build job insert returned no row');
      await harness.db.insert(taskRuns).values({
        intentId: intent.id,
        taskId: task.id,
        workflowId: 'feature-delivery',
        stageKind: 'build',
        ordinal: 0,
        attempt: 0,
        status: 'succeeded',
        jobId: job.id,
        finishedAt: new Date(),
      });
    }
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, [
      'orchestrator-jobs',
      'orchestrator-flow',
    ]);
    const first = jobRows[0];
    const sibling = jobRows[1];
    if (first === undefined || sibling === undefined) throw new Error('review jobs were not seeded');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: first.id,
      role: 'code-reviewer',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no stage branch',
          evidence: 'the stage machine has no review branch',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: first.id, role: 'code-reviewer', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: first.id, status: 'succeeded' });
    await expect.poll(async () => (await currentJob(first.id)).status).toBe('failed');
    mock.send({ type: 'job.verdict', seq: 1, jobId: sibling.id, role: 'review', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: sibling.id, status: 'succeeded' });
    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    await expect
      .poll(
        async () =>
          (
            await harness.db
              .select()
              .from(stages)
              .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')))
          ).length,
      )
      .toBe(2);
    await expect
      .poll(async () => (await harness.db.select().from(intents).where(eq(intents.id, intent.id)))[0]?.status)
      .toBe('building');

    const allBuildStages = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    const reworkStage = allBuildStages.find((row) => row.id !== priorBuild.id);
    if (reworkStage === undefined) throw new Error('rework build stage is missing');
    const reworkJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, reworkStage.id));
    expect(reworkJobs).toHaveLength(1);
    const reworkJob = reworkJobs[0];
    if (reworkJob === undefined) throw new Error('rework build job is missing');
    expect(JobPayloadSchema.parse(reworkJob.payload).taskId).toBe('orchestrator-jobs');

    const buildJobId = await offerFor(mock, 'build');
    expect(jobPayloadOf(await currentJob(buildJobId)).taskId).toBe('orchestrator-jobs');
    mock.send({
      type: 'job.diff_summary',
      seq: 1,
      jobId: buildJobId,
      files: [{ path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 2, deletions: 0 }],
    });
    mock.send({ type: 'job.result', seq: 2, jobId: buildJobId, status: 'succeeded', result: {} });
    const reworkVerify = await offerFor(mock, 'verify');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: reworkVerify,
      status: 'succeeded',
      result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
    });

    const reviewJobId = await offerFor(mock, 'review');
    expect(jobPayloadOf(await currentJob(reviewJobId)).taskId).toBe('orchestrator-jobs');
    const allReviewStages = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'review')));
    expect(allReviewStages).toHaveLength(2);
    const reReview = allReviewStages.find((row) => row.id !== stage.id);
    if (reReview === undefined) throw new Error('re-review stage is missing');
    const reReviewJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, reReview.id));
    expect(reReviewJobs).toHaveLength(1);

    const buildJobRows = await harness.db
      .select({ payload: jobs.payload })
      .from(jobs)
      .innerJoin(stages, eq(jobs.stageId, stages.id))
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    const flowBuildJobs = buildJobRows
      .map((row) => JobPayloadSchema.parse(row.payload))
      .filter((payload) => payload.taskId === 'orchestrator-flow');
    expect(flowBuildJobs).toHaveLength(1);
    const flowAttemptRows = await harness.db
      .select()
      .from(taskRuns)
      .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.taskId, 'orchestrator-flow'), eq(taskRuns.attempt, 1)));
    expect(flowAttemptRows).toHaveLength(0);

    const reviewJobRows = await harness.db
      .select({ payload: jobs.payload })
      .from(jobs)
      .innerJoin(stages, eq(jobs.stageId, stages.id))
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'review')));
    const flowReviewJobs = reviewJobRows
      .map((row) => JobPayloadSchema.parse(row.payload))
      .filter((payload) => payload.taskId === 'orchestrator-flow');
    expect(flowReviewJobs).toHaveLength(1);
  }, 30_000);

  it('collects the findings of every lens before one rework', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN_TWO } });
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, [
      'orchestrator-jobs',
      'orchestrator-flow',
    ]);
    const first = jobRows[0];
    const second = jobRows[1];
    if (first === undefined || second === undefined) throw new Error('review jobs were not seeded');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: first.id,
      role: 'code-reviewer',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no test',
          evidence: 'no test names AC-1',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: first.id, role: 'code-reviewer', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: first.id, status: 'succeeded' });
    await expect.poll(async () => (await currentJob(first.id)).status).toBe('failed');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: second.id,
      role: 'test-reviewer',
      findings: [
        {
          acId: 'AC-2',
          class: 'contradiction',
          severity: 'blocking',
          requirement: 'AC-2 loses the verdict',
          evidence: 'the verdict is dropped',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: second.id, role: 'test-reviewer', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: second.id, status: 'succeeded' });

    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    const carried = await harness.db.select().from(findings).where(eq(findings.intentId, intent.id));
    expect(carried.map((row) => row.status)).toEqual(['carried', 'carried']);

    await expect
      .poll(async () => {
        const rows = await harness.db
          .select({ job: jobs })
          .from(jobs)
          .innerJoin(stages, eq(jobs.stageId, stages.id))
          .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
        return rows.length;
      })
      .toBe(2);
    const buildJobs = await harness.db
      .select({ job: jobs })
      .from(jobs)
      .innerJoin(stages, eq(jobs.stageId, stages.id))
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    // Both ACs are blocked, so both tasks are named; one pass, one rework.
    expect(buildJobs.map((row) => jobPayloadOf(row.job).taskId).sort()).toEqual([
      'orchestrator-flow',
      'orchestrator-jobs',
    ]);
    for (const buildJob of buildJobs) {
      const payload = jobPayloadOf(buildJob.job);
      if (payload.taskId === 'orchestrator-jobs') {
        expect(payload.prompt).toContain('AC-1 has no test');
        expect(payload.prompt).not.toContain('AC-2 loses the verdict');
      } else {
        expect(payload.taskId).toBe('orchestrator-flow');
        expect(payload.prompt).toContain('AC-2 loses the verdict');
        expect(payload.prompt).not.toContain('AC-1 has no test');
      }
    }
  }, 20_000);

  it('merges the same finding from two lenses into one blocking record', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN_TWO } });
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, [
      'orchestrator-jobs',
      'orchestrator-flow',
    ]);
    const first = jobRows[0];
    const second = jobRows[1];
    if (first === undefined || second === undefined) throw new Error('review jobs were not seeded');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: first.id,
      role: 'code-reviewer',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'nit',
          requirement: 'AC-1 needs one test',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: first.id, role: 'code-reviewer', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: first.id, status: 'succeeded' });
    await expect.poll(async () => (await currentJob(first.id)).status).toBe('failed');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: second.id,
      role: 'test-reviewer',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 still has no test',
          evidence: 'no test names AC-1',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: second.id, role: 'test-reviewer', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: second.id, status: 'succeeded' });

    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    const rows = await harness.db.select().from(findings).where(eq(findings.intentId, intent.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      acId: 'AC-1',
      class: 'missing-evidence',
      severity: 'blocking',
      requirement: 'AC-1 needs one test',
      evidence: 'no test names AC-1',
      status: 'carried',
    });
    await expect
      .poll(async () => {
        const buildJobs = await harness.db
          .select({ job: jobs })
          .from(jobs)
          .innerJoin(stages, eq(jobs.stageId, stages.id))
          .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
        return buildJobs.map((row) => jobPayloadOf(row.job).taskId);
      })
      .toEqual(['orchestrator-jobs']);
    const [buildJob] = await harness.db
      .select({ job: jobs })
      .from(jobs)
      .innerJoin(stages, eq(jobs.stageId, stages.id))
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    expect(buildJob === undefined ? '' : jobPayloadOf(buildJob.job).prompt).toContain('AC-1 needs one test');
  }, 20_000);

  it('keeps the task diff when a review job reports its own diff', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { jobRows } = await seedReviewStage(intent.id, mock.runnerId, ['orchestrator-jobs']);
    const job = jobRows[0];
    if (job === undefined) throw new Error('review job was not seeded');
    await writeArtifact(harness.db, {
      intentId: intent.id,
      kind: 'diff_summary:orchestrator-jobs',
      meta: {
        files: [
          {
            path: 'apps/api/src/orchestrator/jobs.ts',
            status: 'modified',
            additions: 5,
            deletions: 1,
          },
        ],
      },
    });

    mock.send({ type: 'job.diff_summary', seq: 1, jobId: job.id, files: [] });
    await expect
      .poll(async () => {
        const [artifact] = await harness.db
          .select({ meta: artifacts.meta })
          .from(artifacts)
          .where(and(eq(artifacts.intentId, intent.id), eq(artifacts.kind, `diff_summary:${job.id}`)));
        return artifact?.meta;
      })
      .toBeDefined();
    const [taskDiff] = await harness.db
      .select({ meta: artifacts.meta })
      .from(artifacts)
      .where(and(eq(artifacts.intentId, intent.id), eq(artifacts.kind, 'diff_summary:orchestrator-jobs')));
    expect(taskDiff?.meta).toMatchObject({
      files: [
        {
          path: 'apps/api/src/orchestrator/jobs.ts',
          additions: 5,
          deletions: 1,
        },
      ],
    });
  }, 20_000);

  it('records an approve from one lens while another lens has a blocking finding open', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, [
      'orchestrator-jobs',
      'orchestrator-flow',
    ]);
    const first = jobRows[0];
    const second = jobRows[1];
    if (first === undefined || second === undefined) throw new Error('review jobs were not seeded');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: first.id,
      role: 'code-reviewer',
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no test',
          evidence: 'no test names AC-1',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 1, jobId: second.id, role: 'review', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: second.id, status: 'succeeded' });

    await expect.poll(async () => (await currentJob(second.id)).status).toBe('succeeded');
    // A lens approving is normal while another lens files a blocker: the stage decision refuses
    // the pass, but the approve itself must not be dropped (a dropped verdict re-runs the lens).
    const verdictRows = await harness.db.select().from(verdicts).where(eq(verdicts.jobId, second.id));
    expect(verdictRows.map((row) => row.decision)).toEqual(['approve']);
    expect((await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status).toBe('running');
  }, 20_000);

  it('reopens build with the review findings when a blocked review is resumed', async () => {
    const { owner, project, cookie } = await setupProject();
    const intent = await seedAwaitingIntent(project, owner.id);
    await harness.db.update(intents).set({ status: 'building' }).where(eq(intents.id, intent.id));
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN_TWO } });
    const earlier = new Date(Date.now() - 120_000);
    const blockedAt = new Date(Date.now() - 60_000);
    const [older] = await harness.db
      .insert(stages)
      .values({
        intentId: intent.id,
        kind: 'review',
        status: 'failed',
        startedAt: earlier,
        finishedAt: new Date(earlier.getTime() + 1_000),
        error: 'review requested changes; reworking build',
      })
      .returning();
    if (older === undefined) throw new Error('older stage insert returned no row');
    const [olderJob] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: older.id,
        runtime: 'test',
        status: 'failed',
        attempt: 1,
        payload: {
          kind: 'review',
          prompt: 'test',
          context: '',
          limits: { timeoutSeconds: 3600 },
          taskId: 'orchestrator-jobs',
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (olderJob === undefined) throw new Error('older job insert returned no row');
    await harness.db.insert(findings).values({
      intentId: intent.id,
      jobId: olderJob.id,
      role: 'review',
      acId: 'AC-1',
      class: 'missing-evidence',
      severity: 'blocking',
      requirement: 'AC-1 was already answered in the earlier pass',
      evidence: 'the earlier pass accepted the fix',
      status: 'carried',
      round: 1,
    });
    const [blocked] = await harness.db
      .insert(stages)
      .values({
        intentId: intent.id,
        kind: 'review',
        status: 'blocked',
        startedAt: new Date(blockedAt.getTime() - 1_000),
        finishedAt: blockedAt,
        error: 'review round limit reached',
      })
      .returning();
    if (blocked === undefined) throw new Error('blocked stage insert returned no row');
    const [blockedJob] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: blocked.id,
        runtime: 'test',
        status: 'failed',
        attempt: 1,
        payload: {
          kind: 'review',
          prompt: 'test',
          context: '',
          limits: { timeoutSeconds: 3600 },
          taskId: 'orchestrator-flow',
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (blockedJob === undefined) throw new Error('blocked job insert returned no row');
    const [finding] = await harness.db
      .insert(findings)
      .values({
        intentId: intent.id,
        jobId: blockedJob.id,
        role: 'review',
        acId: 'AC-2',
        class: 'contradiction',
        severity: 'blocking',
        requirement: 'AC-2 loses the verdict',
        evidence: 'the verdict is dropped',
        requiredChange: 'Keep the verdict',
        status: 'open',
        round: 2,
      })
      .returning();
    if (finding === undefined) throw new Error('finding insert returned no row');

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/stages/resume`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    const stagesAfter = await harness.db.select().from(stages).where(eq(stages.intentId, intent.id));
    const blockedAfter = stagesAfter.find((row) => row.id === blocked.id);
    expect(blockedAfter?.status).toBe('failed');
    const build = stagesAfter.find((row) => row.kind === 'build');
    expect(build?.status).toBe('running');
    const buildJobs = await harness.db
      .select({ job: jobs })
      .from(jobs)
      .innerJoin(stages, eq(jobs.stageId, stages.id))
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    expect(buildJobs.map((row) => jobPayloadOf(row.job).taskId)).toEqual(['orchestrator-flow']);
    const buildPrompt = buildJobs[0] === undefined ? '' : jobPayloadOf(buildJobs[0].job).prompt;
    expect(buildPrompt).toContain('AC-2 loses the verdict');
    expect(buildPrompt).not.toContain('AC-1 was already answered in the earlier pass');

    const [carried] = await harness.db.select().from(findings).where(eq(findings.id, finding.id));
    expect(carried?.status).toBe('carried');
    const [audit] = await harness.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'intent.stage.resume'), eq(auditLog.target, intent.id)));
    expect(audit?.meta).toMatchObject({ kind: 'review', reopened: 'build' });
    // The blocked stage closes before the resume audit, so its failure does not count against the
    // fresh round budget.
    expect((blockedAfter?.finishedAt?.getTime() ?? 0) <= (audit?.at.getTime() ?? 0)).toBe(true);
  }, 20_000);

  it('re-runs the reviewers in a fresh stage when a blocked review has no blocking finding', async () => {
    const { owner, project, cookie } = await setupProject();
    const intent = await seedAwaitingIntent(project, owner.id);
    await harness.db.update(intents).set({ status: 'building' }).where(eq(intents.id, intent.id));
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN_TWO } });
    const earlier = new Date(Date.now() - 120_000);
    const blockedAt = new Date(Date.now() - 60_000);
    await harness.db.insert(stages).values({
      intentId: intent.id,
      kind: 'review',
      status: 'failed',
      startedAt: earlier,
      finishedAt: new Date(earlier.getTime() + 1_000),
    });
    const [blocked] = await harness.db
      .insert(stages)
      .values({
        intentId: intent.id,
        kind: 'review',
        status: 'blocked',
        startedAt: new Date(blockedAt.getTime() - 1_000),
        finishedAt: blockedAt,
        error: 'review round limit reached',
      })
      .returning();
    if (blocked === undefined) throw new Error('blocked stage insert returned no row');
    await harness.db.insert(findings).values({
      intentId: intent.id,
      role: 'review',
      acId: 'AC-1',
      class: 'ambiguous',
      severity: 'nit',
      requirement: 'Prefer a named constant',
      status: 'open',
      round: 2,
    });

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/stages/resume`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    const stagesAfter = await harness.db.select().from(stages).where(eq(stages.intentId, intent.id));
    expect(stagesAfter.find((row) => row.id === blocked.id)?.status).toBe('failed');
    const reviewStages = stagesAfter.filter((row) => row.kind === 'review');
    // A fresh stage: the old failed jobs must not pollute the new pass's consensus.
    expect(reviewStages.filter((row) => row.status === 'running')).toHaveLength(1);
    const running = reviewStages.find((row) => row.status === 'running');
    if (running === undefined) throw new Error('no running review stage');
    const reviewJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, running.id));
    expect(reviewJobs.map((row) => jobPayloadOf(row).taskId).sort()).toEqual([
      'orchestrator-flow',
      'orchestrator-jobs',
    ]);
    const [audit] = await harness.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'intent.stage.resume'), eq(auditLog.target, intent.id)));
    expect(audit?.meta).toMatchObject({ kind: 'review', reopened: 'review' });
  }, 20_000);

  it('falls back to every build task when a finding names no criterion', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN_TWO } });
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, ['orchestrator-jobs']);
    const job = jobRows[0];
    if (job === undefined) throw new Error('review job was not seeded');

    mock.send({
      type: 'job.findings',
      seq: 1,
      jobId: job.id,
      role: 'code-reviewer',
      findings: [
        {
          class: 'contradiction',
          severity: 'blocking',
          requirement: 'The queue drops a late result',
          evidence: 'a late result is dropped',
        },
      ],
    });
    mock.send({ type: 'job.verdict', seq: 2, jobId: job.id, role: 'code-reviewer', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 3, jobId: job.id, status: 'succeeded' });

    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    await expect
      .poll(async () => {
        const rows = await harness.db
          .select({ job: jobs })
          .from(jobs)
          .innerJoin(stages, eq(jobs.stageId, stages.id))
          .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
        return rows.length;
      })
      .toBe(2);
    const buildJobs = await harness.db
      .select({ job: jobs })
      .from(jobs)
      .innerJoin(stages, eq(jobs.stageId, stages.id))
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    expect(buildJobs.map((row) => jobPayloadOf(row.job).taskId).sort()).toEqual([
      'orchestrator-flow',
      'orchestrator-jobs',
    ]);
  }, 20_000);

  it('counts two review verdicts of one pass as one round', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await seedSpecRow(intent.id);
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'plan', meta: { ...PLAN } });
    const { stage, jobRows } = await seedReviewStage(intent.id, mock.runnerId, [
      'orchestrator-api',
      'orchestrator-flow',
    ]);
    const first = jobRows[0];
    const second = jobRows[1];
    if (first === undefined || second === undefined) throw new Error('review jobs were not seeded');

    mock.send({ type: 'job.verdict', seq: 1, jobId: first.id, role: 'review', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: first.id, status: 'succeeded' });
    await expect.poll(async () => (await currentJob(first.id)).status).toBe('succeeded');

    mock.send({ type: 'job.verdict', seq: 1, jobId: second.id, role: 'review', decision: 'changes' });
    mock.send({ type: 'job.result', seq: 2, jobId: second.id, status: 'succeeded' });

    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    expect((await currentJob(second.id)).status).toBe('failed');
    await expect
      .poll(
        async () =>
          (await harness.db.select().from(stages).where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build'))))
            .length,
      )
      .toBe(1);
  }, 20_000);

  it('retries a review result without a verdict and fails the stage at the attempt cap', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { stage, job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');

    mock.send({ type: 'job.result', seq: 1, jobId: job.id, status: 'succeeded' });
    await expect.poll(async () => (await currentJob(job.id)).status).toBe('queued');

    for (const attempt of [2, 3] as const) {
      await harness.db.update(jobs).set({ nextAttemptAt: new Date(0) }).where(eq(jobs.id, job.id));
      await harness.app.orchestrator.dispatch();
      expect(await offerFor(mock, 'review')).toBe(job.id);
      mock.send({ type: 'job.result', seq: 1, jobId: job.id, status: 'succeeded' });
      await expect
        .poll(async () => (await currentJob(job.id)).status)
        .toBe(attempt === 2 ? 'queued' : 'expired');
    }
    const stageRow = await harness.db.select().from(stages).where(eq(stages.id, stage.id));
    expect(stageRow.map((row) => row.status)).toEqual(['failed']);
  }, 20_000);

  it('waits for every review task and binds each verdict to its own artifact', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: INTENT_CARD },
    });
    const specJob = await offerFor(mock, 'spec');
    mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });
    const criticJob = await offerFor(mock, 'spec_critic');
    mock.send({ type: 'job.verdict', seq: 1, jobId: criticJob, role: 'spec-critic', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: criticJob, status: 'succeeded' });
    const planJob = await offerFor(mock, 'plan');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: planJob,
      status: 'succeeded',
      result: { plan: PLAN_TWO },
    });

    const buildOne = await offerFor(mock, 'build');
    mock.send({
      type: 'job.diff_summary',
      seq: 1,
      jobId: buildOne,
      files: [{ path: 'apps/api/src/orchestrator/jobs.ts', status: 'modified', additions: 5, deletions: 1 }],
    });
    mock.send({ type: 'job.result', seq: 2, jobId: buildOne, status: 'succeeded', result: {} });
    // The second build was queued before the first verify, so it is offered first; both verifies
    // follow and the review stage starts only after both passed.
    const buildTwo = await offerFor(mock, 'build');
    mock.send({
      type: 'job.diff_summary',
      seq: 1,
      jobId: buildTwo,
      files: [{ path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 3, deletions: 2 }],
    });
    mock.send({ type: 'job.result', seq: 2, jobId: buildTwo, status: 'succeeded', result: {} });
    const verifyOne = await offerFor(mock, 'verify');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: verifyOne,
      status: 'succeeded',
      result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
    });
    const verifyTwo = await offerFor(mock, 'verify');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: verifyTwo,
      status: 'succeeded',
      result: { gates: [{ criterion: 'build', status: 'pass', durationMs: 5 }] },
    });

    const reviewOne = await offerFor(mock, 'review');
    mock.send({ type: 'job.verdict', seq: 1, jobId: reviewOne, role: 'review', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: reviewOne, status: 'succeeded' });
    const reviewTwo = await offerFor(mock, 'review');

    const reviewStages = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')));
    expect(reviewStages.map((row) => row.status)).toEqual(['running']);
    const verifyStagesBefore = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'verify')));
    expect(verifyStagesBefore).toHaveLength(0);

    mock.send({ type: 'job.verdict', seq: 1, jobId: reviewTwo, role: 'review', decision: 'approve' });
    mock.send({ type: 'job.result', seq: 2, jobId: reviewTwo, status: 'succeeded' });
    await passIntentVerify(mock);
    await expect
      .poll(async () => {
        const detail = await harness.app.inject({ method: 'GET', url: `/api/intents/${intentId}`, headers: cookie });
        return detail.json<{ intent: { status: string } }>().intent.status;
      })
      .toBe('awaiting_acceptance');

    const reviewStagesAfter = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')));
    expect(reviewStagesAfter.map((row) => row.status)).toEqual(['succeeded']);

    const verdictRows = await harness.db
      .select({ verdict: verdicts, payload: jobs.payload })
      .from(verdicts)
      .innerJoin(jobs, eq(verdicts.jobId, jobs.id))
      .where(eq(jobs.intentId, intentId));
    const artifactRows = await harness.db
      .select({ kind: artifacts.kind, sha256: artifacts.sha256 })
      .from(artifacts)
      .where(eq(artifacts.intentId, intentId));
    const shaByKind = new Map(artifactRows.map((row) => [row.kind, row.sha256]));
    const reviewVerdicts = verdictRows.filter((row) => row.verdict.role === 'review');
    expect(reviewVerdicts).toHaveLength(2);
    for (const row of reviewVerdicts) {
      const payload = JobPayloadSchema.safeParse(row.payload);
      if (!payload.success) throw new Error('review job has an invalid payload');
      expect(row.verdict.artifactSha256).toBe(shaByKind.get(`diff_summary:${payload.data.taskId}`));
    }
  }, 40_000);

  it('serves Prometheus metrics', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    await createIntentThroughApi(cookie);
    await nextOffer(mock);

    const response = await harness.app.inject({ method: 'GET', url: '/metrics' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.body).toContain('intentra_jobs{status="cancelled"} 1');
    expect(response.body).toContain('intentra_jobs{status="offered"} 1');
    expect(response.body).toContain('intentra_runners_online 1');
    expect(response.body).toContain('intentra_job_attempts_total 2');
  }, 20_000);

  it('runner disconnect notifies its owner and attached project owners once per episode', async () => {
    const { owner, cookie } = await setupProject();
    const alpha = await seedProject(harness.db, owner.id, 'alpha');
    const otherOwner = await seedUser(harness.db, { name: 'Other Alpha Owner' });
    await addWorkspaceMember(harness.db, alpha.workspaceId, otherOwner.id, 'owner');
    const viewer = await seedUser(harness.db, { name: 'Alpha Viewer' });
    await addWorkspaceMember(harness.db, alpha.workspaceId, viewer.id, 'viewer');

    const runner = await registerRunner(cookie, 'build-box', 'alpha');
    const mock = await createMockRunner(runner.runnerId, runner.token);
    mock.send(HELLO);
    await expect
      .poll(async () => {
        const [row] = await harness.db.select().from(runners).where(eq(runners.id, runner.runnerId));
        return row?.status;
      })
      .toBe('online');

    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: alpha.id,
        title: 'Runner jobs',
        statement: 'Two jobs are attached to the runner',
        status: 'building',
        createdBy: owner.id,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    const [jobOne] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        runnerId: runner.runnerId,
        runtime: 'test',
        status: 'running',
        attempt: 1,
        startedAt: new Date(),
        leaseUntil: new Date(Date.now() + 60_000),
      })
      .returning();
    const [jobTwo] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        runnerId: runner.runnerId,
        runtime: 'test',
        status: 'offered',
        attempt: 1,
        leaseUntil: new Date(Date.now() + 60_000),
      })
      .returning();
    if (!jobOne || !jobTwo) throw new Error('job insert returned no row');

    const offlineRows = async (): Promise<readonly NotificationRow[]> =>
      harness.db.select().from(notifications).where(eq(notifications.kind, 'runner_offline'));

    mock.close();
    await expect.poll(async () => (await offlineRows()).length, { timeout: 5000 }).toBe(2);

    const episodeOne = await offlineRows();
    const episodeOneKey = episodeOne[0]?.episodeKey;
    if (episodeOneKey === undefined) throw new Error('episode key is missing');
    expect(new Set(episodeOne.map((row) => row.episodeKey))).toEqual(new Set([episodeOneKey]));
    const ownerEpisodeOne = episodeOne.filter((row) => row.userId === owner.id);
    expect(ownerEpisodeOne).toHaveLength(1);
    expect(ownerEpisodeOne[0]).toMatchObject({
      projectId: null,
      title: 'build-box',
      runnerId: runner.runnerId,
    });
    expect(episodeOne.every((row) => row.runnerId === runner.runnerId)).toBe(true);
    const otherEpisodeOne = episodeOne.filter((row) => row.userId === otherOwner.id);
    expect(otherEpisodeOne).toHaveLength(1);
    expect(otherEpisodeOne[0]).toMatchObject({ projectId: alpha.id, title: 'build-box' });
    expect(episodeOne.filter((row) => row.userId === viewer.id)).toHaveLength(0);
    const otherProjectId = otherEpisodeOne[0]?.projectId;
    if (otherProjectId === null || otherProjectId === undefined) {
      throw new Error('the attached-project row lost its project');
    }
    const [alphaRow] = await harness.db.select().from(projects).where(eq(projects.id, otherProjectId));
    expect(alphaRow?.key).toBe('alpha');

    const idle = await registerRunner(cookie, 'idle-box');
    const idleMock = await createMockRunner(idle.runnerId, idle.token);
    idleMock.close();
    await expect.poll(() => harness.app.orchestrator.hub.online(idle.runnerId), { timeout: 5000 }).toBe(false);
    expect(await offlineRows()).toHaveLength(2);
    expect((await offlineRows()).filter((row) => row.userId === owner.id)).toHaveLength(1);
    expect((await offlineRows()).filter((row) => row.userId === otherOwner.id)).toHaveLength(1);

    await harness.db
      .update(jobs)
      .set({
        status: 'running',
        runnerId: runner.runnerId,
        startedAt: new Date(),
        leaseUntil: new Date(Date.now() + 60_000),
      })
      .where(eq(jobs.id, jobOne.id));
    await new Promise((resolve) => setTimeout(resolve, 5));
    const later = await createMockRunner(runner.runnerId, runner.token);
    later.close();
    await expect.poll(async () => (await offlineRows()).length, { timeout: 5000 }).toBe(4);

    const bothEpisodes = await offlineRows();
    expect(bothEpisodes.filter((row) => row.userId === owner.id)).toHaveLength(2);
    expect(bothEpisodes.filter((row) => row.userId === otherOwner.id)).toHaveLength(2);
    expect(bothEpisodes.filter((row) => row.userId === viewer.id)).toHaveLength(0);
    expect(new Set(bothEpisodes.map((row) => row.episodeKey)).size).toBe(2);

    const episodeTwoKey = bothEpisodes.find((row) => row.episodeKey !== episodeOneKey)?.episodeKey;
    if (episodeTwoKey === undefined) throw new Error('the second episode key is missing');
    const redeliveredJob = await currentJob(jobOne.id);
    await notifyRunnerOffline(
      { db: harness.db, events: harness.events, now: harness.now },
      {
        runnerId: runner.runnerId,
        runnerName: 'build-box',
        runnerOwnerId: owner.id,
        jobs: [redeliveredJob],
        episodeAt: episodeTwoKey,
      },
    );
    expect(await offlineRows()).toHaveLength(4);
    expect((await offlineRows()).filter((row) => row.userId === owner.id)).toHaveLength(2);
  }, 30_000);

  it('runs the notification cleanup once per UTC day', async () => {
    let clock = new Date('2026-11-28T00:00:00.000Z');
    const cleanup = await createHarness({}, { memory: fakeMemory(), now: () => clock });
    try {
      const owner = await seedUser(cleanup.db, { name: 'Cleanup Owner' });
      const project = await seedProject(cleanup.db, owner.id, 'alpha');
      await cleanup.db.insert(notifications).values([
        {
          userId: owner.id,
          projectId: project.id,
          kind: 'escalation',
          sourceId: randomUUID(),
          title: 'From August 29',
          createdAt: new Date('2026-08-29T00:00:00.000Z'),
        },
        {
          userId: owner.id,
          projectId: project.id,
          kind: 'escalation',
          sourceId: randomUUID(),
          title: 'From August 30',
          createdAt: new Date('2026-08-30T00:00:00.000Z'),
        },
        {
          userId: owner.id,
          projectId: project.id,
          kind: 'escalation',
          sourceId: randomUUID(),
          title: 'From August 31',
          createdAt: new Date('2026-08-31T00:00:00.000Z'),
        },
      ]);
      const keptTitles = async (): Promise<readonly string[]> =>
        (
          await cleanup.db
            .select({ title: notifications.title })
            .from(notifications)
            .orderBy(notifications.createdAt)
        ).map((row) => row.title);

      await cleanup.app.orchestrator.sweep();
      expect(await keptTitles()).toEqual(['From August 30', 'From August 31']);

      const sameDay = await keptTitles();
      await cleanup.app.orchestrator.sweep();
      expect(await keptTitles()).toEqual(sameDay);

      clock = new Date('2026-11-29T00:00:00.000Z');
      await cleanup.app.orchestrator.sweep();
      expect(await keptTitles()).toEqual(['From August 31']);
    } finally {
      await cleanup.close();
    }
  }, 30_000);

  it('enqueues one stage-less discuss job for one message', async () => {
    const { cookie } = await setupProject();
    const intentId = await createDraftThroughApi(cookie);
    const messageId = await postUserMessage(cookie, intentId, 'Which queue do we use?');

    const rows = await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId));
    expect(rows).toHaveLength(1);
    const job = rows[0];
    if (job === undefined) throw new Error('discuss job is missing');
    expect(job.stageId).toBeNull();
    expect(job.status).toBe('queued');
    const payload = jobPayloadOf(job);
    expect(payload.kind).toBe('discuss');
    expect(payload.replyToMessageId).toBe(messageId);

    const [intentRow] = await harness.db.select().from(intents).where(eq(intents.id, intentId));
    expect(intentRow?.status).toBe('draft');
    const messages = await harness.db
      .select()
      .from(intentMessages)
      .where(eq(intentMessages.intentId, intentId));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ role: 'user', body: 'Which queue do we use?' });
  });

  it('stores the discuss summary as an assistant message', async () => {
    const { cookie } = await setupProject();
    const seen: { type: string; data?: Record<string, unknown> }[] = [];
    const unsubscribe = harness.events.subscribe((event) =>
      seen.push({ type: event.type, data: event.data }),
    );
    const mock = await connectRunner(cookie);
    const intentId = await createDraftThroughApi(cookie);
    await postUserMessage(cookie, intentId, 'Which scope?');
    const discussJob = await offerFor(mock, 'discuss');
    const summary = 'The scope covers the queue and the runner.';
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: discussJob,
      status: 'succeeded',
      result: { summary },
    });

    const messagesOf = async () =>
      harness.db
        .select()
        .from(intentMessages)
        .where(eq(intentMessages.intentId, intentId))
        .orderBy(intentMessages.createdAt);
    await expect.poll(async () => (await messagesOf()).length).toBe(2);
    const messages = await messagesOf();
    expect(messages[0]).toMatchObject({ role: 'user' });
    expect(messages[1]).toMatchObject({ role: 'assistant', body: summary, authorUserId: null });

    const job = await currentJob(discussJob);
    expect(job.status).toBe('succeeded');
    expect(job.result).toMatchObject({ summary });
    expect(
      seen.some((event) => event.type === 'intent.updated' && event.data?.id === intentId),
    ).toBe(true);
    unsubscribe();
  });

  it('drains a burst of three messages with one follow-up', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createDraftThroughApi(cookie);
    await postUserMessage(cookie, intentId, 'The first message.');
    const firstJob = await offerFor(mock, 'discuss');
    await postUserMessage(cookie, intentId, 'The second message.');
    const message3 = await postUserMessage(cookie, intentId, 'The third message.');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: firstJob,
      status: 'succeeded',
      result: { summary: 'First reply.' },
    });

    const secondJob = await offerFor(mock, 'discuss');
    expect(jobPayloadOf(await currentJob(secondJob)).replyToMessageId).toBe(message3);
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: secondJob,
      status: 'succeeded',
      result: { summary: 'The newest message is the price cap.' },
    });

    const assistantMessages = async () =>
      harness.db
        .select()
        .from(intentMessages)
        .where(and(eq(intentMessages.intentId, intentId), eq(intentMessages.role, 'assistant')))
        .orderBy(intentMessages.createdAt);
    await expect.poll(async () => (await assistantMessages()).length).toBe(2);
    const replies = await assistantMessages();
    expect(replies[1]?.body).toBe('The newest message is the price cap.');
    const discussJobs = await harness.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.intentId, intentId), isNull(jobs.stageId)));
    expect(discussJobs).toHaveLength(2);
  });

  it('keeps a running discuss reply when the intent starts', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createDraftThroughApi(cookie);
    await postUserMessage(cookie, intentId, 'Which queue?');
    const discussJob = await offerFor(mock, 'discuss');

    await startIntentThroughApi(cookie, intentId);
    expect((await currentJob(discussJob)).status).toBe('running');

    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: discussJob,
      status: 'succeeded',
      result: { summary: 'Keep the queue.' },
    });
    const assistantMessages = async () =>
      harness.db
        .select()
        .from(intentMessages)
        .where(and(eq(intentMessages.intentId, intentId), eq(intentMessages.role, 'assistant')));
    await expect.poll(async () => (await assistantMessages()).length).toBe(1);
    expect((await assistantMessages())[0]?.body).toBe('Keep the queue.');

    const stageRows = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(stageRows).toHaveLength(1);
    expect(stageRows[0]?.kind).toBe('intake');
    const discussJobs = await harness.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.intentId, intentId), isNull(jobs.stageId)));
    expect(discussJobs).toHaveLength(1);
    expect(discussJobs[0]?.status).toBe('succeeded');
  });

  it(
    'runs intake, research and a document review for a research intent, then accepts it',
    async () => {
      const { owner, project, cookie } = await setupProject();
      const mock = await connectRunner(cookie);
      const intentId = await createIntentThroughApi(cookie);

      const intakeJob = await offerFor(mock, 'intake');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: intakeJob,
        status: 'succeeded',
        result: { card: RESEARCH_CARD },
      });

      const researchJob = await offerFor(mock, 'research');
      await expect
        .poll(async () => {
          const [row] = await harness.db
            .select({ workflowId: intents.workflowId })
            .from(intents)
            .where(eq(intents.id, intentId));
          return row?.workflowId;
        })
        .toBe('research');

      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: researchJob,
        files: [
          {
            path: 'docs/research/2026-12-04-intent-pipelines.md',
            status: 'added',
            additions: 40,
            deletions: 0,
          },
        ],
      });
      mock.send({
        type: 'job.result',
        seq: 2,
        jobId: researchJob,
        status: 'succeeded',
        result: {
          summary: 'The catalog routes intents by card kind.',
          branch: 'intentra/orchestrator-pipelines',
          commit: 'abc1234',
          link: 'https://github.com/ship/intentra/pull/7',
        },
      });

      const reviewJob = await offerFor(mock, 'review');
      expect(jobPayloadOf(await currentJob(reviewJob)).prompt).toContain(
        'You are the document reviewer for Intentra.',
      );
      mock.send({ type: 'job.verdict', seq: 1, jobId: reviewJob, role: 'review', decision: 'approve' });
      mock.send({ type: 'job.result', seq: 2, jobId: reviewJob, status: 'succeeded' });

      await expect
        .poll(async () => {
          const detail = await harness.app.inject({
            method: 'GET',
            url: `/api/intents/${intentId}`,
            headers: cookie,
          });
          return detail.json<{ intent: { status: string } }>().intent.status;
        })
        .toBe('awaiting_acceptance');

      const evidence = await harness.app.inject({
        method: 'GET',
        url: `/api/intents/${intentId}/evidence`,
        headers: cookie,
      });
      expect(evidence.statusCode).toBe(200);
      const pack = evidence.json<{
        stages: { kind: string }[];
        research: Record<string, unknown> | null;
      }>();
      expect(pack.stages.map((stage) => stage.kind)).toEqual(['intake', 'research', 'review']);
      expect(pack.research).toEqual({
        summary: 'The catalog routes intents by card kind.',
        reportPath: 'docs/research/2026-12-04-intent-pipelines.md',
        files: ['docs/research/2026-12-04-intent-pipelines.md'],
        branch: 'intentra/orchestrator-pipelines',
        commit: 'abc1234',
        prUrl: 'https://github.com/ship/intentra/pull/7',
      });

      const jobKinds = (await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId))).map(
        (job) => jobPayloadOf(job).kind,
      );
      expect(jobKinds).not.toContain('verify');

      const notificationRows = await harness.db
        .select()
        .from(notifications)
        .where(eq(notifications.intentId, intentId));
      expect(notificationRows.map((row) => ({ kind: row.kind, userId: row.userId }))).toEqual([
        { kind: 'acceptance', userId: owner.id },
      ]);

      const [seededIntent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Research next stage',
          statement: 'A card already submitted',
          status: 'clarifying',
          workflowId: 'research',
          createdBy: owner.id,
        })
        .returning();
      if (seededIntent === undefined) throw new Error('intent insert returned no row');
      await harness.db.insert(stages).values({
        intentId: seededIntent.id,
        kind: 'intake',
        status: 'succeeded',
        startedAt: new Date(),
        finishedAt: new Date(),
      });
      const overview = await harness.app.inject({
        method: 'GET',
        url: `/api/intents/${seededIntent.id}/overview`,
        headers: cookie,
      });
      expect(overview.json<{ next: { kind: string } | null }>().next?.kind).toBe('research');

      const accepted = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intentId}/accept`,
        headers: cookie,
      });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json<{ status: string }>().status).toBe('accepted');
    },
    40_000,
  );

  it.each(INTENT_ROUTES)(
    'routes a $kind card to the $workflow intent pipeline and offers $nextStage after intake',
    async ({ kind, workflow, nextStage }) => {
      const { cookie } = await setupProject();
      const mock = await connectRunner(cookie);
      const intentId = await createIntentThroughApi(cookie);

      const intakeJob = await offerFor(mock, 'intake');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: intakeJob,
        status: 'succeeded',
        result: { card: { ...INTENT_CARD, kind } },
      });

      const offer = await nextOffer(mock);
      expect(offer.stage).toBe(nextStage);
      const [row] = await harness.db
        .select({ workflowId: intents.workflowId })
        .from(intents)
        .where(eq(intents.id, intentId));
      expect(row?.workflowId).toBe(workflow);
    },
    20_000,
  );

  it(
    'discusses a draft, starts on request, runs the research pipeline and accepts the dated report',
    async () => {
      const { cookie } = await setupProject();
      const intentId = await createDraftThroughApi(cookie);

      await postUserMessage(cookie, intentId, 'Why do we need a dated research report?');
      const mock = await connectRunner(cookie);
      expect(await harness.db.select().from(stages).where(eq(stages.intentId, intentId))).toHaveLength(0);

      const discussJob = await offerFor(mock, 'discuss');
      const reply = 'The report must stay in the repository with a dated name.';
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: discussJob,
        status: 'succeeded',
        result: { summary: reply },
      });
      const messagesOf = async (): Promise<{ role: string; body: string }[]> =>
        harness.db
          .select({ role: intentMessages.role, body: intentMessages.body })
          .from(intentMessages)
          .where(eq(intentMessages.intentId, intentId))
          .orderBy(intentMessages.createdAt);
      await expect.poll(async () => (await messagesOf()).length).toBe(2);
      expect((await messagesOf())[1]).toMatchObject({ role: 'assistant', body: reply });
      expect(await harness.db.select().from(stages).where(eq(stages.intentId, intentId))).toHaveLength(0);

      await startIntentThroughApi(cookie, intentId);
      const intakeJob = await offerFor(mock, 'intake');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: intakeJob,
        status: 'succeeded',
        result: { card: RESEARCH_CARD },
      });

      const researchJob = await offerFor(mock, 'research');
      expect(await stageKindsOf(intentId)).toEqual(['intake', 'research']);
      const summary = 'Pipelines route by card kind and keep the report in the repository.';
      const reportPath = 'docs/research/2026-12-05-research-pipeline.md';
      mock.send({
        type: 'job.diff_summary',
        seq: 1,
        jobId: researchJob,
        files: [{ path: reportPath, status: 'added', additions: 40, deletions: 0 }],
      });
      mock.send({
        type: 'job.result',
        seq: 2,
        jobId: researchJob,
        status: 'succeeded',
        result: {
          summary,
          branch: 'intentra/orchestrator-pipelines',
          commit: 'abc1234',
          link: 'https://github.com/ship/intentra/pull/8',
        },
      });

      const reviewJob = await offerFor(mock, 'review');
      expect(jobPayloadOf(await currentJob(reviewJob)).prompt).toContain(
        'You are the document reviewer for Intentra.',
      );
      mock.send({ type: 'job.verdict', seq: 1, jobId: reviewJob, role: 'review', decision: 'approve' });
      mock.send({ type: 'job.result', seq: 2, jobId: reviewJob, status: 'succeeded' });

      await expect
        .poll(async () => {
          const detail = await harness.app.inject({
            method: 'GET',
            url: `/api/intents/${intentId}`,
            headers: cookie,
          });
          return detail.json<{ intent: { status: string } }>().intent.status;
        })
        .toBe('awaiting_acceptance');

      const evidence = await harness.app.inject({
        method: 'GET',
        url: `/api/intents/${intentId}/evidence`,
        headers: cookie,
      });
      expect(evidence.statusCode).toBe(200);
      const pack = evidence.json<{
        stages: { kind: string }[];
        research: Record<string, unknown> | null;
      }>();
      expect(pack.stages.map((stage) => stage.kind)).toEqual(['intake', 'research', 'review']);
      expect(pack.research).toEqual({
        summary,
        reportPath,
        files: [reportPath],
        branch: 'intentra/orchestrator-pipelines',
        commit: 'abc1234',
        prUrl: 'https://github.com/ship/intentra/pull/8',
      });

      const jobKinds = (await harness.db.select().from(jobs).where(eq(jobs.intentId, intentId))).map(
        (job) => jobPayloadOf(job).kind,
      );
      expect(jobKinds.sort()).toEqual(['discuss', 'intake', 'research', 'review']);

      const accepted = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intentId}/accept`,
        headers: cookie,
      });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json<{ status: string }>().status).toBe('accepted');
    },
    40_000,
  );

  it('skips the spec critic for a quick-fix intent and plans after the spec', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => {
      if (event.type !== 'intent.updated' || !isRecord(event.data)) return;
      const { id, status } = event.data;
      if (id === intentId && typeof status === 'string') seen.push(status);
    });

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: QUICK_FIX_CARD },
    });

    const specJob = await offerFor(mock, 'spec');
    mock.send({ type: 'job.spec', seq: 1, jobId: specJob, bodyMd: VALID_SPEC });
    mock.send({ type: 'job.result', seq: 2, jobId: specJob, status: 'succeeded' });

    const planJob = await offerFor(mock, 'plan');
    expect(await stageKindsOf(intentId)).toEqual(['intake', 'spec', 'plan']);
    const spec = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intentId}/spec`,
      headers: cookie,
    });
    expect(spec.statusCode).toBe(200);
    expect(spec.json<{ spec: { status: string } }>().spec.status).toBe('approved');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: planJob,
      status: 'succeeded',
      result: { plan: PLAN },
    });

    await expect.poll(() => seen.includes('planned')).toBe(true);
    unsubscribe();
  }, 20_000);

  it('reproduces before the spec for a bugfix intent', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: BUGFIX_CARD },
    });

    const reproduceJob = await offerFor(mock, 'reproduce');
    mock.send({
      type: 'job.diff_summary',
      seq: 1,
      jobId: reproduceJob,
      files: [{ path: 'tests/repro.test.ts', status: 'added', additions: 5, deletions: 0 }],
    });
    mock.send({
      type: 'job.result',
      seq: 2,
      jobId: reproduceJob,
      status: 'succeeded',
      result: { summary: 'Reproduced on main at tests/repro.test.ts:12' },
    });

    const specJob = await offerFor(mock, 'spec');
    expect(await stageKindsOf(intentId)).toEqual(['intake', 'reproduce', 'spec']);
    const prompt = jobPayloadOf(await currentJob(specJob)).prompt;
    expect(prompt).toContain('## Previous investigation');
    expect(prompt).toContain('Reproduced on main at tests/repro.test.ts:12');
  }, 20_000);

  it('audits before the spec for a project-setup intent', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: PROJECT_SETUP_CARD },
    });

    const researchJob = await offerFor(mock, 'research');
    mock.send({
      type: 'job.diff_summary',
      seq: 1,
      jobId: researchJob,
      files: [
        {
          path: 'docs/research/2026-12-04-project-audit.md',
          status: 'added',
          additions: 30,
          deletions: 0,
        },
      ],
    });
    mock.send({
      type: 'job.result',
      seq: 2,
      jobId: researchJob,
      status: 'succeeded',
      result: { summary: 'The project has no lint gate' },
    });

    const specJob = await offerFor(mock, 'spec');
    expect(await stageKindsOf(intentId)).toEqual(['intake', 'research', 'spec']);
    const prompt = jobPayloadOf(await currentJob(specJob)).prompt;
    expect(prompt).toContain('## Previous investigation');
    expect(prompt).toContain('The project has no lint gate');
  }, 20_000);

  it('keeps the study queued while no runner bound to the project is online', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-wait-'));
    try {
      await writeFile(join(repo, 'README.md'), '# Acme\n');
      const owner = await seedUser(harness.db, { isAdmin: true, name: 'Owner' });
      const workspace = await seedWorkspace(harness.db, 'study-acme', 'Study Acme');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const cookie = authCookie(await seedSession(harness.db, owner.id));
      const other = await seedProject(harness.db, owner.id, 'other');
      const otherRunner = await registerRunner(cookie, 'other-runner', 'other');
      const otherMock = await createMockRunner(otherRunner.runnerId, otherRunner.token);
      otherMock.send(HELLO);
      await expect
        .poll(async () => {
          const [row] = await harness.db
            .select()
            .from(runners)
            .where(eq(runners.id, otherRunner.runnerId));
          return row?.status;
        })
        .toBe('online');

      const created = await harness.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: cookie,
        payload: { key: 'acme', name: 'Acme', repoUrl: repo },
      });
      expect(created.statusCode).toBe(201);
      const projectId = created.json<{ id: string }>().id;
      expect(projectId).not.toBe(other.id);
      const [study] = await harness.db
        .select()
        .from(intents)
        .where(and(eq(intents.projectId, projectId), eq(intents.workflowId, 'study')));
      if (study === undefined) throw new Error('study intent missing');
      const [job] = await harness.db.select().from(jobs).where(eq(jobs.intentId, study.id));
      if (job === undefined) throw new Error('study job missing');
      expect(job.status).toBe('queued');
      const [stage] = await harness.db.select().from(stages).where(eq(stages.intentId, study.id));
      expect(stage?.status).toBe('pending');

      await harness.app.orchestrator.dispatch();
      const [afterJob] = await harness.db.select().from(jobs).where(eq(jobs.id, job.id));
      expect(afterJob?.status).toBe('queued');
      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, projectId));
      expect(claims).toEqual([]);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('writes study claims with repository file references', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-'));
    try {
      await mkdir(join(repo, 'docs'));
      await writeFile(join(repo, 'README.md'), '# Acme\n');
      await writeFile(join(repo, 'docs', 'guide.md'), '# Guide\n');

      const owner = await seedUser(harness.db, { isAdmin: true, name: 'Owner' });
      const workspace = await seedWorkspace(harness.db, 'study-acme', 'Study Acme');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const cookie = authCookie(await seedSession(harness.db, owner.id));
      const created = await harness.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: cookie,
        payload: { key: 'acme', name: 'Acme', repoUrl: repo },
      });
      expect(created.statusCode).toBe(201);
      const projectId = created.json<{ id: string }>().id;
      const [project] = await harness.db
        .select()
        .from(projects)
        .where(eq(projects.id, projectId));
      if (project === undefined) throw new Error('project is missing');

      const mock = await connectRunner(cookie, 'study-runner');
      const jobId = await offerFor(mock, 'research');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId,
        status: 'succeeded',
        result: {
          summary: 'The repository has a README and a guide.',
          study: {
            summary: 'Read the README and docs/guide.md.',
            claims: [
              {
                key: 'readme-exists',
                statement: 'The repository has a README.',
                probe: { type: 'file-exists', spec: 'README.md' },
                expected: 'README.md exists',
                codeRef: { path: 'README.md', blobSha: 'sha-readme' },
              },
              {
                key: 'guide-exists',
                statement: 'The docs directory contains a guide.',
                probe: { type: 'file-exists', spec: 'docs/guide.md' },
                expected: 'docs/guide.md exists',
                codeRef: { path: 'docs/guide.md', blobSha: 'sha-guide' },
              },
            ],
            missingPaths: [],
          },
        },
      });

      const [study] = await harness.db
        .select()
        .from(intents)
        .where(and(eq(intents.projectId, project.id), eq(intents.workflowId, 'study')));
      if (study === undefined) throw new Error('study intent missing');
      await expect
        .poll(
          async () => {
            const rows = await harness.db
              .select({ key: memoryClaims.key })
              .from(memoryClaims)
              .where(eq(memoryClaims.projectId, project.id));
            const [row] = await harness.db
              .select({ status: intents.status })
              .from(intents)
              .where(eq(intents.id, study.id));
            return { keys: rows.map((claim) => claim.key).sort(), status: row?.status };
          },
          { timeout: 10_000 },
        )
        .toEqual({ keys: ['guide-exists', 'readme-exists'], status: 'awaiting_acceptance' });
      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, project.id));
      expect(claims.map((claim) => claim.key).sort()).toEqual(['guide-exists', 'readme-exists']);
      for (const claim of claims) {
        expect(claim.codeRef).not.toBeNull();
        const path = claim.codeRef?.path ?? '';
        const content = await readFile(join(repo, path), 'utf8');
        expect(content.length).toBeGreaterThan(0);
      }
      expect(
        claims.some((claim) => {
          const path = claim.codeRef?.path;
          return (
            path === 'README.md' ||
            path === 'AGENTS.md' ||
            path === 'CLAUDE.md' ||
            (path !== undefined && path.startsWith('docs/'))
          );
        }),
      ).toBe(true);
      const studyStages = await harness.db
        .select()
        .from(stages)
        .where(eq(stages.intentId, study.id));
      expect(studyStages.map((row) => row.kind).sort()).toEqual(['research', 'review']);
      expect(studyStages.every((row) => row.status === 'succeeded')).toBe(true);
      const studyArtifact = await harness.db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.intentId, study.id), eq(artifacts.kind, 'study')));
      expect(studyArtifact).toHaveLength(1);
      expect(studyArtifact[0]?.meta).toMatchObject({
        summary: 'Read the README and docs/guide.md.',
        writtenKeys: ['readme-exists', 'guide-exists'],
        skippedProtectedKeys: [],
        staleKeys: [],
        sources: { mode: 'whole', paths: [] },
      });
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('fails the study research stage without retry when the study job fails', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-fail-'));
    try {
      await writeFile(join(repo, 'README.md'), '# Fail\n');
      const owner = await seedUser(harness.db, { isAdmin: true, name: 'Owner' });
      const workspace = await seedWorkspace(harness.db, 'study-acme', 'Study Acme');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const cookie = authCookie(await seedSession(harness.db, owner.id));
      const created = await harness.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: cookie,
        payload: { key: 'acme', name: 'Acme', repoUrl: repo },
      });
      expect(created.statusCode).toBe(201);
      const projectId = created.json<{ id: string }>().id;
      const mock = await connectRunner(cookie, 'study-fail-runner');
      const jobId = await offerFor(mock, 'research');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId,
        status: 'failed',
        error: 'the study agent stopped',
      });
      await expect
        .poll(async () => {
          const [stage] = await harness.db
            .select()
            .from(stages)
            .where(and(eq(stages.intentId, (await studyIntentOf(projectId)).id), eq(stages.kind, 'research')));
          return stage?.status;
        })
        .toBe('failed');
      const [stage] = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, (await studyIntentOf(projectId)).id), eq(stages.kind, 'research')));
      expect(stage?.error).toBe('the study agent stopped');
      expect((await currentJob(jobId)).status).toBe('failed');
      const claims = await harness.db
        .select()
        .from(memoryClaims)
        .where(eq(memoryClaims.projectId, projectId));
      expect(claims).toEqual([]);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('fails the study research stage when a study job is requeued', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-requeue-'));
    try {
      await writeFile(join(repo, 'README.md'), '# Requeue\n');
      const owner = await seedUser(harness.db, { isAdmin: true, name: 'Owner' });
      const workspace = await seedWorkspace(harness.db, 'study-acme', 'Study Acme');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const cookie = authCookie(await seedSession(harness.db, owner.id));
      const created = await harness.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: cookie,
        payload: { key: 'acme', name: 'Acme', repoUrl: repo },
      });
      expect(created.statusCode).toBe(201);
      const projectId = created.json<{ id: string }>().id;
      const mock = await connectRunner(cookie, 'study-requeue-runner');
      const jobId = await offerFor(mock, 'research');
      mock.close();
      await expect
        .poll(async () => {
          const [stage] = await harness.db
            .select()
            .from(stages)
            .where(and(eq(stages.intentId, (await studyIntentOf(projectId)).id), eq(stages.kind, 'research')));
          return stage?.status;
        })
        .toBe('failed');
      const [stage] = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, (await studyIntentOf(projectId)).id), eq(stages.kind, 'research')));
      expect(stage?.error).toBe('runner disconnected');
      expect((await currentJob(jobId)).status).toBe('failed');
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('does not fail the research stage when a terminal succeeded study job is requeued', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'intentra-study-requeue-race-'));
    try {
      await writeFile(join(repo, 'README.md'), '# Race\n');
      const owner = await seedUser(harness.db, { isAdmin: true, name: 'Owner' });
      const workspace = await seedWorkspace(harness.db, 'study-acme', 'Study Acme');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const cookie = authCookie(await seedSession(harness.db, owner.id));
      const created = await harness.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: cookie,
        payload: { key: 'acme', name: 'Acme', repoUrl: repo },
      });
      expect(created.statusCode).toBe(201);
      const projectId = created.json<{ id: string }>().id;
      const mock = await connectRunner(cookie, 'study-race-runner');
      const jobId = await offerFor(mock, 'research');
      const study = await studyIntentOf(projectId);
      const [stage] = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, study.id), eq(stages.kind, 'research')));
      if (stage === undefined) throw new Error('study research stage missing');

      const locker = await harness.pool.connect();
      try {
        await locker.query('begin');
        await locker.query('select id from stages where id = $1 for update', [stage.id]);
        mock.send({
          type: 'job.result',
          seq: 1,
          jobId,
          status: 'succeeded',
          result: {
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
          },
        });
        await expect
          .poll(async () => (await currentJob(jobId)).status, { timeout: 10_000 })
          .toBe('succeeded');
        const finished = await currentJob(jobId);
        const outcome = await requeueJob(
          {
            db: harness.db,
            events: harness.events,
            memory: harness.memory,
            now: harness.now,
            logger: createLogger('silent'),
          },
          finished,
          harness.now(),
          'runner disconnected',
        );
        expect(outcome).toBe('expired');
        const [lockedStage] = await harness.db
          .select()
          .from(stages)
          .where(eq(stages.id, stage.id));
        expect(lockedStage?.status).toBe('pending');
        await locker.query('commit');
      } finally {
        await locker.query('rollback').catch(() => undefined);
        locker.release();
      }

      await expect
        .poll(
          async () => {
            const [row] = await harness.db
              .select({ status: intents.status })
              .from(intents)
              .where(eq(intents.id, study.id));
            return row?.status;
          },
          { timeout: 10_000 },
        )
        .toBe('awaiting_acceptance');
      const finalStages = await harness.db
        .select()
        .from(stages)
        .where(eq(stages.intentId, study.id));
      expect(finalStages.map((row) => row.kind).sort()).toEqual(['research', 'review']);
      expect(finalStages.every((row) => row.status === 'succeeded')).toBe(true);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  }, 30_000);

  it('retries a research result without a dated report and blocks the stage at the attempt cap', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: RESEARCH_CARD },
    });

    let researchJob = await offerFor(mock, 'research');
    const invalidResult = { summary: 'A summary without a dated report.' };
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: researchJob,
      status: 'succeeded',
      result: invalidResult,
    });
    await expect.poll(async () => (await currentJob(researchJob)).status).toBe('queued');
    expect(jobPayloadOf(await currentJob(researchJob)).prompt).toContain(
      'the research result names no docs/research/YYYY-MM-DD-<slug>.md report',
    );

    for (const attempt of [2, 3]) {
      await requeueImmediately(researchJob);
      researchJob = await offerFor(mock, 'research');
      expect((await currentJob(researchJob)).attempt).toBe(attempt);
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: researchJob,
        status: 'succeeded',
        result: invalidResult,
      });
      if (attempt < 3) {
        await expect.poll(async () => (await currentJob(researchJob)).status).toBe('queued');
      }
    }

    await expect
      .poll(async () => {
        const [stage] = await harness.db
          .select()
          .from(stages)
          .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'research')));
        return stage?.status;
      })
      .toBe('blocked');
    const [stage] = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'research')));
    expect(stage?.error).toBe('the research result names no docs/research/YYYY-MM-DD-<slug>.md report');
  }, 40_000);

  it('retries a reproduce result that changed no file and blocks the stage at the attempt cap', async () => {
    const { cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await createIntentThroughApi(cookie);

    const intakeJob = await offerFor(mock, 'intake');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: intakeJob,
      status: 'succeeded',
      result: { card: BUGFIX_CARD },
    });

    let reproduceJob = await offerFor(mock, 'reproduce');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: reproduceJob,
      status: 'succeeded',
      result: {},
    });
    await expect.poll(async () => (await currentJob(reproduceJob)).status).toBe('queued');
    expect(jobPayloadOf(await currentJob(reproduceJob)).prompt).toContain(
      'the reproduce result changed no file and has no summary',
    );

    for (const attempt of [2, 3]) {
      await requeueImmediately(reproduceJob);
      reproduceJob = await offerFor(mock, 'reproduce');
      expect((await currentJob(reproduceJob)).attempt).toBe(attempt);
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: reproduceJob,
        status: 'succeeded',
        result: {},
      });
      if (attempt < 3) {
        await expect.poll(async () => (await currentJob(reproduceJob)).status).toBe('queued');
      }
    }

    await expect
      .poll(async () => {
        const [stage] = await harness.db
          .select()
          .from(stages)
          .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'reproduce')));
        return stage?.status;
      })
      .toBe('blocked');
    const [stage] = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'reproduce')));
    expect(stage?.error).toBe('the reproduce result changed no file and has no summary');
  }, 40_000);

  it('retries a task research result without a dated report and fails the build stage', async () => {
    const { owner, project, cookie } = await setupProject();
    const intent = await seedPlannedIntent(
      project,
      owner.id,
      SINGLE_TASK_PLAN({
        id: 'retry-research',
        title: 'Retry research',
        spec: 'Answer the question and write the report.',
        paths: ['docs/research'],
        acceptance: ['AC-1'],
        dependsOn: [],
        reviewLens: 'code-reviewer',
        workflow: 'research',
      }),
    );
    const mock = await connectRunner(cookie);
    await harness.app.orchestrator.startBuild(intent);

    const researchJobId = await offerFor(mock, 'research');
    const invalidResult = { summary: 'a report without a dated path' };
    mock.send({
      type: 'job.diff_summary',
      seq: 1,
      jobId: researchJobId,
      files: [{ path: 'apps/api/src/orchestrator/flow.ts', status: 'modified', additions: 1, deletions: 0 }],
    });
    mock.send({ type: 'job.result', seq: 2, jobId: researchJobId, status: 'succeeded', result: invalidResult });
    await expect.poll(async () => (await currentJob(researchJobId)).status).toBe('queued');
    expect(jobPayloadOf(await currentJob(researchJobId)).prompt).toContain(
      'the research result names no docs/research/YYYY-MM-DD-<slug>.md report',
    );

    for (let attempt = 2; attempt <= 3; attempt += 1) {
      await requeueImmediately(researchJobId);
      await offerFor(mock, 'research');
      mock.send({ type: 'job.diff_summary', seq: 1, jobId: researchJobId, files: [] });
      mock.send({ type: 'job.result', seq: 2, jobId: researchJobId, status: 'succeeded', result: invalidResult });
      if (attempt === 2) {
        await expect.poll(async () => (await currentJob(researchJobId)).status).toBe('queued');
      }
    }

    const buildStages = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
    const stage = buildStages[0];
    if (stage === undefined) throw new Error('build stage is missing');
    await expect
      .poll(async () => (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0]?.status)
      .toBe('failed');
    const failedStage = (await harness.db.select().from(stages).where(eq(stages.id, stage.id)))[0];
    expect(failedStage?.error).toContain(
      'the research result names no docs/research/YYYY-MM-DD-<slug>.md report',
    );
    const runs = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intent.id));
    expect(runs.map((run) => run.status)).toEqual(['failed']);
  }, 30_000);

  it('retries a task reproduce result that changed no file', async () => {
    const { owner, project, cookie } = await setupProject();
    const intent = await seedPlannedIntent(
      project,
      owner.id,
      SINGLE_TASK_PLAN({
        id: 'retry-reproduce',
        title: 'Retry reproduce',
        spec: 'Reproduce the bug before the fix.',
        paths: ['apps/api/test'],
        acceptance: ['AC-1'],
        dependsOn: [],
        reviewLens: 'code-reviewer',
        workflow: 'bugfix',
      }),
    );
    const mock = await connectRunner(cookie);
    await harness.app.orchestrator.startBuild(intent);

    const reproduceJobId = await offerFor(mock, 'reproduce');
    mock.send({
      type: 'job.result',
      seq: 1,
      jobId: reproduceJobId,
      status: 'succeeded',
      result: { summary: 'no file yet' },
    });
    await expect.poll(async () => (await currentJob(reproduceJobId)).status).toBe('queued');
    await requeueImmediately(reproduceJobId);
    await offerFor(mock, 'reproduce');
    mock.send({ type: 'job.result', seq: 1, jobId: reproduceJobId, status: 'succeeded', result: {} });

    await expect.poll(async () => (await currentJob(reproduceJobId)).status).toBe('queued');
    const queued = await currentJob(reproduceJobId);
    expect(queued.attempt).toBe(2);
    expect(jobPayloadOf(queued).prompt).toContain(
      'the reproduce result changed no file and has no summary',
    );
    const runs = await harness.db.select().from(taskRuns).where(eq(taskRuns.intentId, intent.id));
    expect(runs.map((run) => run.status)).toEqual(['running']);
  }, 30_000);

  it('resumes a blocked research stage', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Blocked research',
        statement: 'The report never named a dated path',
        status: 'clarifying',
        workflowId: 'research',
        createdBy: owner.id,
      })
      .returning();
    if (intent === undefined) throw new Error('intent insert returned no row');
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'intent_card', meta: RESEARCH_CARD });
    await harness.db.insert(stages).values({
      intentId: intent.id,
      kind: 'research',
      status: 'blocked',
      startedAt: new Date(Date.now() - 10_000),
      finishedAt: new Date(),
      error: 'the research result names no docs/research/YYYY-MM-DD-<slug>.md report',
    });

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/stages/resume`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    const researchJob = await offerFor(mock, 'research');
    expect(jobPayloadOf(await currentJob(researchJob)).kind).toBe('research');
    const running = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intent.id), eq(stages.status, 'running')));
    expect(running.map((row) => row.kind)).toEqual(['research']);
    const audit = await harness.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'intent.stage.resume'), eq(auditLog.target, intent.id)));
    expect(audit).toHaveLength(1);
  }, 20_000);

  it('reopens research when a blocked research review is resumed', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await seedBlockedResearch(project, owner.id, false);
    const [reviewStage] = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')))
      .limit(1);
    if (reviewStage === undefined) throw new Error('blocked review stage is missing');
    const [reviewJob] = await harness.db
      .insert(jobs)
      .values({
        intentId,
        stageId: reviewStage.id,
        runtime: 'test',
        status: 'failed',
        attempt: 1,
        payload: {
          kind: 'review',
          prompt: 'test',
          context: '',
          limits: { timeoutSeconds: 3600 },
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (reviewJob === undefined) throw new Error('review job insert returned no row');
    await harness.db.insert(findings).values({
      intentId,
      jobId: reviewJob.id,
      role: 'review',
      class: 'missing-evidence',
      severity: 'blocking',
      requirement: 'Name the missing date in the report.',
      evidence: 'the report has no dated path',
      round: 1,
      status: 'open',
    });

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/stages/resume`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    const researchJob = await offerFor(mock, 'research');
    expect(jobPayloadOf(await currentJob(researchJob)).prompt).toContain(
      'Name the missing date in the report.',
    );
    expect(await stageKindsOf(intentId)).toEqual(['review', 'research']);
    const closed = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.status, 'failed')));
    expect(closed[0]?.error).toBe('resumed: reworking research with the review findings');
  }, 20_000);

  it('re-runs the document review when a blocked research review has no blocking finding', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intentId = await seedBlockedResearch(project, owner.id, true);
    await harness.db.insert(findings).values({
      intentId,
      role: 'review',
      class: 'ambiguous',
      severity: 'nit',
      requirement: 'Tighten the summary.',
      round: 1,
      status: 'open',
    });

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/stages/resume`,
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);

    await offerFor(mock, 'review');
    const closed = await harness.db
      .select()
      .from(stages)
      .where(and(eq(stages.intentId, intentId), eq(stages.status, 'failed')));
    expect(closed[0]?.error).toBe('resumed: re-running the review');
    expect((await stageKindsOf(intentId)).filter((kind) => kind === 'research')).toHaveLength(1);
  }, 20_000);

  it('reopens research when a research intent is reworked', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Research rework',
        statement: 'The report misses the alternatives',
        status: 'awaiting_acceptance',
        workflowId: 'research',
        createdBy: owner.id,
      })
      .returning();
    if (intent === undefined) throw new Error('intent insert returned no row');
    await writeArtifact(harness.db, { intentId: intent.id, kind: 'intent_card', meta: RESEARCH_CARD });

    const planRework = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/rework`,
      headers: cookie,
      payload: { reason: 'the report misses the alternatives', target: 'plan' },
    });
    expect(planRework.statusCode).toBe(409);

    const rework = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/rework`,
      headers: cookie,
      payload: { reason: 'the report misses the alternatives', target: 'build' },
    });
    expect(rework.statusCode).toBe(200);
    expect(rework.json<{ status: string }>().status).toBe('clarifying');

    const researchJob = await offerFor(mock, 'research');
    const prompt = jobPayloadOf(await currentJob(researchJob)).prompt;
    expect(prompt).toContain('Human rework request');
    expect(prompt).toContain('the report misses the alternatives');
  }, 20_000);

  describe('intent priority through the runner queue', () => {
    const at = (seconds: number): Date => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));

    const seedPriorityIntent = async (
      project: ProjectRow,
      createdBy: string,
      priority: IntentPriority,
      createdAt: Date,
      title: string,
    ): Promise<string> => {
      const [row] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title,
          statement: `${title} statement`,
          priority,
          createdBy,
          createdAt,
        })
        .returning();
      if (!row) throw new Error('intent insert returned no row');
      return row.id;
    };

    const seedQueuedJob = async (
      intentId: string,
      createdAt: Date,
      kind: 'build' | 'discuss' = 'build',
    ): Promise<JobRow> => {
      const [row] = await harness.db
        .insert(jobs)
        .values({
          intentId,
          stageId: null,
          runtime: 'test',
          status: 'queued',
          payload: { kind, prompt: 'Do the task', dependsOn: [] },
          nextAttemptAt: at(0),
          createdAt,
        })
        .returning();
      if (!row) throw new Error('job insert returned no row');
      return row;
    };

    it(
      'offers the urgent intent before an older normal one',
      async () => {
        const { owner, project, cookie } = await setupProject();
        const normalIntent = await seedPriorityIntent(project, owner.id, 'normal', at(0), 'Old normal');
        const normalJob = await seedQueuedJob(normalIntent, at(0));
        const urgentIntent = await seedPriorityIntent(project, owner.id, 'urgent', at(1), 'New urgent');
        const urgentJob = await seedQueuedJob(urgentIntent, at(1));

        const first = await connectRunner(cookie, 'dsh-first');
        expect((await nextOffer(first)).jobId).toBe(urgentJob.id);

        const second = await connectRunner(cookie, 'dsh-second');
        expect((await nextOffer(second)).jobId).toBe(normalJob.id);
      },
      20_000,
    );

    it(
      'keeps FIFO when equal priorities compete for the offer',
      async () => {
        const { owner, project, cookie } = await setupProject();
        const olderIntent = await seedPriorityIntent(project, owner.id, 'normal', at(0), 'Older normal');
        const olderJob = await seedQueuedJob(olderIntent, at(0));
        const newerIntent = await seedPriorityIntent(project, owner.id, 'normal', at(1), 'Newer normal');
        const newerJob = await seedQueuedJob(newerIntent, at(1));

        const first = await connectRunner(cookie, 'dsh-first');
        expect((await nextOffer(first)).jobId).toBe(olderJob.id);

        const second = await connectRunner(cookie, 'dsh-second');
        expect((await nextOffer(second)).jobId).toBe(newerJob.id);
      },
      20_000,
    );

    it(
      'offers a stage-less discuss job by its urgent intent priority',
      async () => {
        const { owner, project, cookie } = await setupProject();
        const normalIntent = await seedPriorityIntent(project, owner.id, 'normal', at(0), 'Normal build');
        const normalJob = await seedQueuedJob(normalIntent, at(0));
        const chatIntent = await seedPriorityIntent(project, owner.id, 'urgent', at(1), 'Urgent chat');
        const discussJob = await seedQueuedJob(chatIntent, at(1), 'discuss');

        const mock = await connectRunner(cookie);
        const offer = await nextOffer(mock);
        expect(offer.jobId).toBe(discussJob.id);
        expect(offer.stage).toBe('discuss');
        const served = await currentJob(offer.jobId);
        expect(served.stageId).toBeNull();
        expect(served.intentId).toBe(chatIntent);
        expect(normalJob.id).not.toBe(offer.jobId);
      },
      20_000,
    );
  });

  describe('intent pause and retry', () => {
    const at = (seconds: number): Date => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));

    const queueDeps = (): OrchestratorDeps => ({
      db: harness.db,
      events: harness.events,
      memory: harness.memory,
      now: () => at(10),
      logger: createLogger('silent'),
    });

    const seedStoppedBuildPass = async (
      intent: IntentRow,
      entries: readonly {
        readonly taskId: string;
        readonly kind: 'build' | 'verify';
        readonly status: 'succeeded' | 'failed' | 'cancelled';
        readonly report?: Record<string, unknown>;
      }[],
      ageSeconds = 120,
    ): Promise<StageRow> => {
      const stamp = Date.now() - ageSeconds * 1_000;
      const [stage] = await harness.db
        .insert(stages)
        .values({
          intentId: intent.id,
          kind: 'build',
          status: 'failed',
          startedAt: new Date(stamp),
          finishedAt: new Date(stamp + 1_000),
          error: 'the build was interrupted',
        })
        .returning();
      if (stage === undefined) throw new Error('stage insert returned no row');
      for (const [index, entry] of entries.entries()) {
        const [job] = await harness.db
          .insert(jobs)
          .values({
            intentId: intent.id,
            stageId: stage.id,
            runtime: 'test',
            status: entry.status,
            attempt: 1,
            payload: {
              kind: entry.kind,
              prompt: 'seed',
              context: '',
              limits: { timeoutSeconds: 3600 },
              taskId: entry.taskId,
              taskLabel: entry.taskId,
              dependsOn: [],
              gateCriteria: [],
              worktreeMode: entry.kind === 'build' ? 'fresh' : 'resume',
              mergeOnSuccess: entry.kind === 'verify',
            },
            ...(entry.report === undefined ? {} : { result: { report: entry.report } }),
            createdAt: new Date(stamp + index),
            finishedAt: new Date(stamp + 1_000),
          })
          .returning();
        if (job === undefined) throw new Error('job insert returned no row');
        await harness.db.insert(taskRuns).values({
          intentId: intent.id,
          taskId: entry.taskId,
          workflowId: 'feature-delivery',
          stageKind: entry.kind,
          ordinal: entry.kind === 'build' ? 0 : 1,
          attempt: 0,
          status: entry.status,
          jobId: job.id,
          createdAt: new Date(stamp + index),
        });
      }
      return stage;
    };

    const reviewedTaskIds = async (intentId: string): Promise<string[]> => {
      const reviewRows = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intentId), eq(stages.kind, 'review')));
      const review = reviewRows[0];
      if (reviewRows.length !== 1 || review === undefined) return [];
      const rows = await harness.db.select().from(jobs).where(eq(jobs.stageId, review.id));
      return rows
        .flatMap((job) => {
          const taskId = jobPayloadOf(job).taskId;
          return taskId === undefined ? [] : [taskId];
        })
        .sort();
    };

    it('offers no queued job of a paused intent and claims none, then offers it after continue', async () => {
      const { owner, project, cookie } = await setupProject();
      const runner = await registerRunner(cookie, 'dsh-claim');
      const [intent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Paused work',
          statement: 'A pause brakes the dispatcher',
          priority: 'normal',
          createdBy: owner.id,
          pausedAt: at(0),
        })
        .returning();
      if (intent === undefined) throw new Error('intent insert returned no row');
      const [job] = await harness.db
        .insert(jobs)
        .values({
          intentId: intent.id,
          stageId: null,
          runtime: 'test',
          status: 'queued',
          payload: { kind: 'build', prompt: 'Do the task', dependsOn: [] },
          nextAttemptAt: at(0),
          createdAt: at(0),
        })
        .returning();
      if (job === undefined) throw new Error('job insert returned no row');
      const projectIds = new Set([project.id]);

      expect(
        await nextQueuedJob(queueDeps(), { runnerId: runner.runnerId, projectIds }, at(10)),
      ).toBeNull();
      expect(await claimJob(queueDeps(), job, runner.runnerId, 'dsh', at(10))).toBeNull();
      expect((await currentJob(job.id)).status).toBe('queued');

      await harness.db.update(intents).set({ pausedAt: null }).where(eq(intents.id, intent.id));
      expect(
        (await nextQueuedJob(queueDeps(), { runnerId: runner.runnerId, projectIds }, at(10)))?.job.id,
      ).toBe(job.id);
      const claimed = await claimJob(queueDeps(), job, runner.runnerId, 'dsh', at(10));
      expect(claimed?.id).toBe(job.id);
      expect(claimed?.status).toBe('offered');
    });

    it('pauses and continues an intent through the API without cancelling its queued job', async () => {
      const { owner, project, cookie } = await setupProject();
      const [intent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Running intake',
          statement: 'A stage keeps running while the queue waits',
          status: 'clarifying',
          createdBy: owner.id,
        })
        .returning();
      if (intent === undefined) throw new Error('intent insert returned no row');
      await harness.db
        .insert(stages)
        .values({ intentId: intent.id, kind: 'intake', status: 'running', startedAt: new Date() });
      const [queued] = await harness.db
        .insert(jobs)
        .values({
          intentId: intent.id,
          stageId: null,
          runtime: 'test',
          status: 'queued',
          payload: { kind: 'intake', prompt: 'Continue the grill', dependsOn: [] },
          nextAttemptAt: at(0),
        })
        .returning();
      if (queued === undefined) throw new Error('job insert returned no row');

      const paused = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/pause`,
        headers: cookie,
      });
      expect(paused.statusCode).toBe(200);
      expect(paused.json<{ pausedAt: string | null }>().pausedAt).not.toBeNull();
      // The pause leaves the queue alone: the job waits, unoffered.
      expect((await currentJob(queued.id)).status).toBe('queued');

      const resumed = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/resume`,
        headers: cookie,
      });
      expect(resumed.statusCode).toBe(200);
      expect(resumed.json<{ pausedAt: string | null }>().pausedAt).toBeNull();
    });

    it('offers the waiting job once a paused intent is continued', async () => {
      const { owner, project, cookie } = await setupProject();
      const mock = await connectRunner(cookie);
      const [intent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Paused then continued',
          statement: 'The queue waits for the human',
          priority: 'normal',
          createdBy: owner.id,
          pausedAt: at(0),
        })
        .returning();
      if (intent === undefined) throw new Error('intent insert returned no row');
      const [job] = await harness.db
        .insert(jobs)
        .values({
          intentId: intent.id,
          stageId: null,
          runtime: 'test',
          status: 'queued',
          payload: { kind: 'build', prompt: 'Do the task', dependsOn: [] },
          nextAttemptAt: at(0),
        })
        .returning();
      if (job === undefined) throw new Error('job insert returned no row');

      const resumed = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/resume`,
        headers: cookie,
      });
      expect(resumed.statusCode).toBe(200);

      const offer = await nextOffer(mock);
      expect(offer.jobId).toBe(job.id);
      expect(offer.stage).toBe('build');
    }, 20_000);

    it('retries the latest failed stage and gives it a fresh round budget', async () => {
      const { owner, project, cookie } = await setupProject();
      const mock = await connectRunner(cookie);
      const intent = await seedAwaitingIntent(project, owner.id);
      await harness.db.update(intents).set({ status: 'specified' }).where(eq(intents.id, intent.id));
      await seedSpecRow(intent.id);
      await writeArtifact(harness.db, { intentId: intent.id, kind: 'intent_card', meta: INTENT_CARD });
      const now = Date.now();
      await harness.db.insert(stages).values([
        {
          intentId: intent.id,
          kind: 'spec_critic',
          status: 'failed',
          startedAt: new Date(now - 240_000),
          finishedAt: new Date(now - 239_000),
          error: 'spec_critic requested changes',
        },
        {
          intentId: intent.id,
          kind: 'spec_critic',
          status: 'failed',
          startedAt: new Date(now - 120_000),
          finishedAt: new Date(now - 119_000),
          error: 'spec_critic requested changes',
        },
      ]);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const critic = await offerFor(mock, 'spec_critic');
      const criticJob = await currentJob(critic);
      mock.send({ type: 'job.verdict', seq: 1, jobId: criticJob.id, role: 'spec-critic', decision: 'changes' });
      mock.send({ type: 'job.result', seq: 2, jobId: criticJob.id, status: 'succeeded' });

      // Two failed rounds already exist. Without the retry reset the third round would hit the cap
      // and block; a fresh budget sends the finding back to the spec writer instead.
      const spec = await offerFor(mock, 'spec');
      expect(spec).toBeTruthy();
      const stageRows = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'spec_critic')));
      const newest = stageRows
        .slice()
        .sort((left, right) => (right.startedAt?.getTime() ?? 0) - (left.startedAt?.getTime() ?? 0))[0];
      expect(newest?.status).toBe('failed');
      expect(stageRows.some((row) => row.status === 'blocked')).toBe(false);
    }, 20_000);

    it('retries a failed build stage as a new build pass and audits it once', async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN);
      const now = Date.now();
      const [failed] = await harness.db
        .insert(stages)
        .values({
          intentId: intent.id,
          kind: 'build',
          status: 'failed',
          startedAt: new Date(now - 60_000),
          finishedAt: new Date(now - 59_000),
          error: 'the verify job failed',
        })
        .returning();
      if (failed === undefined) throw new Error('stage insert returned no row');

      const response = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json<{ status: string }>().status).toBe('building');

      const stageRows = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      expect(stageRows.filter((row) => row.status === 'failed')).toHaveLength(1);
      const running = stageRows.filter((row) => row.status === 'running');
      expect(running).toHaveLength(1);
      const queued = await harness.db
        .select()
        .from(jobs)
        .where(and(eq(jobs.intentId, intent.id), eq(jobs.status, 'queued')));
      expect(queued).toHaveLength(PLAN.tasks.length);
      expect(queued.every((job) => job.stageId === running[0]?.id)).toBe(true);

      const audits = await harness.db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, 'intent.retry'), eq(auditLog.target, intent.id)));
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ meta: { stageId: failed.id, kind: 'build' } });
    }, 20_000);

    it('retries a failed build stage above the task run attempts of the failed pass', async () => {
      const { owner, project, cookie } = await setupProject();
      const intent = await seedPlannedIntent(project, owner.id, PLAN);
      const task = PLAN.tasks[0];
      if (task === undefined) throw new Error('PLAN has no task');
      await harness.db.insert(stages).values({
        intentId: intent.id,
        kind: 'build',
        status: 'failed',
        startedAt: new Date(Date.now() - 60_000),
        finishedAt: new Date(Date.now() - 59_000),
        error: 'the verify job failed',
      });
      // The failed pass reworked this task after a failed verify: its journal already owns attempt 1
      // of the same task and stage kind, and the unique index is per (task, kind, attempt).
      await harness.db.insert(taskRuns).values({
        intentId: intent.id,
        taskId: task.id,
        workflowId: 'feature-delivery',
        stageKind: 'build',
        ordinal: 0,
        attempt: 1,
        status: 'failed',
      });

      const response = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(response.statusCode).toBe(200);

      const runs = await harness.db
        .select()
        .from(taskRuns)
        .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.taskId, task.id)));
      const buildAttempts = runs
        .filter((run) => run.stageKind === 'build')
        .map((run) => run.attempt)
        .sort((left, right) => left - right);
      // The new pass takes the next free number instead of reusing attempt 1.
      expect(buildAttempts).toEqual([1, 2]);
    }, 20_000);

    it('continues a failed build pass at the next stage of each task and skips a landed task', async () => {
      const { owner, project, cookie } = await setupProject();
      const [jobsTask, flowTask] = PLAN_TWO.tasks;
      if (jobsTask === undefined || flowTask === undefined) throw new Error('PLAN_TWO is incomplete');
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      await seedStoppedBuildPass(intent, [
        { taskId: jobsTask.id, kind: 'verify', status: 'succeeded' },
        { taskId: flowTask.id, kind: 'build', status: 'succeeded' },
      ]);
      const mock = await connectRunner(cookie);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const [running] = await harness.db
        .select()
        .from(stages)
        .where(
          and(
            eq(stages.intentId, intent.id),
            eq(stages.kind, 'build'),
            eq(stages.status, 'running'),
          ),
        );
      if (running === undefined) throw new Error('the continued build stage is missing');
      const stageJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, running.id));
      expect(stageJobs).toHaveLength(1);
      const stageJob = stageJobs[0];
      if (stageJob === undefined) throw new Error('the continued job is missing');
      expect(jobPayloadOf(stageJob)).toMatchObject({
        kind: 'verify',
        taskId: flowTask.id,
        worktreeMode: 'resume',
        mergeOnSuccess: true,
      });

      // The task whose verify already succeeded in the failed pass gets a fresh run only at the
      // review that follows, not another build or verify job.
      const landedRuns = await harness.db
        .select()
        .from(taskRuns)
        .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.taskId, jobsTask.id)));
      expect(landedRuns).toHaveLength(1);

      const verifyJob = await offerFor(mock, 'verify');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: verifyJob,
        status: 'succeeded',
        result: {
          report: {
            gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }],
            claims: [],
            dodRows: [],
          },
        },
      });

      await expect.poll(async () => reviewedTaskIds(intent.id)).toEqual([jobsTask.id, flowTask.id].sort());

      const flowRuns = await harness.db
        .select()
        .from(taskRuns)
        .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.taskId, flowTask.id)));
      const continued = flowRuns.find((run) => run.jobId === verifyJob);
      expect(continued).toMatchObject({ stageKind: 'verify', status: 'succeeded' });
      expect(continued?.attempt).toBeGreaterThan(0);
    }, 40_000);

    it('reviews every task of a failed pass after several retries', async () => {
      const { owner, project, cookie } = await setupProject();
      const [jobsTask, flowTask] = PLAN_TWO.tasks;
      if (jobsTask === undefined || flowTask === undefined) throw new Error('PLAN_TWO is incomplete');
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      // The first pass failed after landing one task and building the other; a retry of that pass
      // failed before the verify of the second task ran. Another retry continues only that verify.
      await seedStoppedBuildPass(
        intent,
        [
          { taskId: jobsTask.id, kind: 'verify', status: 'succeeded' },
          { taskId: flowTask.id, kind: 'build', status: 'succeeded' },
        ],
        240,
      );
      await seedStoppedBuildPass(intent, [{ taskId: flowTask.id, kind: 'verify', status: 'cancelled' }], 120);
      const mock = await connectRunner(cookie);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const [running] = await harness.db
        .select()
        .from(stages)
        .where(
          and(
            eq(stages.intentId, intent.id),
            eq(stages.kind, 'build'),
            eq(stages.status, 'running'),
          ),
        );
      if (running === undefined) throw new Error('the continued build stage is missing');
      const stageJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, running.id));
      expect(stageJobs).toHaveLength(1);
      const stageJob = stageJobs[0];
      if (stageJob === undefined) throw new Error('the continued job is missing');
      expect(jobPayloadOf(stageJob)).toMatchObject({
        kind: 'verify',
        taskId: flowTask.id,
      });

      const verifyJob = await offerFor(mock, 'verify');
      mock.send({
        type: 'job.result',
        seq: 1,
        jobId: verifyJob,
        status: 'succeeded',
        result: {
          report: {
            gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }],
            claims: [],
            dodRows: [],
          },
        },
      });

      await expect.poll(async () => reviewedTaskIds(intent.id)).toEqual([jobsTask.id, flowTask.id].sort());
    }, 40_000);

    it('reworks only the task whose verify failed in a continued build pass', async () => {
      const { owner, project, cookie } = await setupProject();
      const [jobsTask, flowTask] = PLAN_TWO.tasks;
      if (jobsTask === undefined || flowTask === undefined) throw new Error('PLAN_TWO is incomplete');
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      await seedStoppedBuildPass(intent, [
        { taskId: jobsTask.id, kind: 'verify', status: 'succeeded' },
        {
          taskId: flowTask.id,
          kind: 'verify',
          status: 'failed',
          report: {
            gates: [{ criterion: 'tests', status: 'fail', durationMs: 5 }],
            claims: [],
            dodRows: [],
          },
        },
      ]);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const [running] = await harness.db
        .select()
        .from(stages)
        .where(
          and(
            eq(stages.intentId, intent.id),
            eq(stages.kind, 'build'),
            eq(stages.status, 'running'),
          ),
        );
      if (running === undefined) throw new Error('the continued build stage is missing');
      const stageJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, running.id));
      expect(stageJobs).toHaveLength(1);
      const stageJob = stageJobs[0];
      if (stageJob === undefined) throw new Error('the continued job is missing');
      const rework = jobPayloadOf(stageJob);
      expect(rework).toMatchObject({
        kind: 'build',
        taskId: flowTask.id,
        worktreeMode: 'resume',
        mergeOnSuccess: false,
      });
      expect(rework.prompt).toContain('gate tests: fail');

      const newRuns = await harness.db
        .select()
        .from(taskRuns)
        .where(and(eq(taskRuns.intentId, intent.id), eq(taskRuns.taskId, flowTask.id)));
      const reworkRun = newRuns.find((run) => run.jobId === stageJob.id);
      expect(reworkRun).toMatchObject({ stageKind: 'build', ordinal: 0, status: 'running' });
    }, 20_000);

    it('moves a failed build pass whose tasks all landed straight to review', async () => {
      const { owner, project, cookie } = await setupProject();
      const [jobsTask, flowTask] = PLAN_TWO.tasks;
      if (jobsTask === undefined || flowTask === undefined) throw new Error('PLAN_TWO is incomplete');
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      await seedStoppedBuildPass(intent, [
        { taskId: jobsTask.id, kind: 'verify', status: 'succeeded' },
        { taskId: flowTask.id, kind: 'verify', status: 'succeeded' },
      ]);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);
      expect(retried.json<{ status: string }>().status).toBe('building');

      const buildStages = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'build')));
      expect(buildStages.filter((row) => row.status === 'running')).toHaveLength(0);
      const [reviewStage] = await harness.db
        .select()
        .from(stages)
        .where(and(eq(stages.intentId, intent.id), eq(stages.kind, 'review')));
      if (reviewStage === undefined) throw new Error('the review stage is missing');
      expect(reviewStage.status).toBe('running');
      const reviewJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, reviewStage.id));
      const reviewed = reviewJobs.map((job) => jobPayloadOf(job).taskId).sort();
      expect(reviewed).toEqual([jobsTask.id, flowTask.id].sort());
    }, 20_000);

    it('resumes a crashed or cancelled task stage on the same task branch', async () => {
      const { owner, project, cookie } = await setupProject();
      const [jobsTask, flowTask] = PLAN_TWO.tasks;
      if (jobsTask === undefined || flowTask === undefined) throw new Error('PLAN_TWO is incomplete');
      const intent = await seedPlannedIntent(project, owner.id, PLAN_TWO);
      await seedStoppedBuildPass(intent, [
        { taskId: jobsTask.id, kind: 'verify', status: 'cancelled' },
        { taskId: flowTask.id, kind: 'build', status: 'failed' },
      ]);

      const retried = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(retried.statusCode).toBe(200);

      const [running] = await harness.db
        .select()
        .from(stages)
        .where(
          and(
            eq(stages.intentId, intent.id),
            eq(stages.kind, 'build'),
            eq(stages.status, 'running'),
          ),
        );
      if (running === undefined) throw new Error('the continued build stage is missing');
      const stageJobs = await harness.db.select().from(jobs).where(eq(jobs.stageId, running.id));
      const byTask = new Map(stageJobs.map((job) => [jobPayloadOf(job).taskId, jobPayloadOf(job)]));
      expect(byTask.size).toBe(2);
      expect(byTask.get(jobsTask.id)).toMatchObject({
        kind: 'verify',
        worktreeMode: 'resume',
        mergeOnSuccess: true,
      });
      expect(byTask.get(flowTask.id)).toMatchObject({
        kind: 'build',
        worktreeMode: 'resume',
        mergeOnSuccess: false,
      });
    }, 20_000);

    it('writes no retry audit when a failed build stage cannot restart', async () => {
      const { owner, project, cookie } = await setupProject();
      const [intent] = await harness.db
        .insert(intents)
        .values({
          projectId: project.id,
          title: 'Broken build',
          statement: 'A failed build whose plan is gone',
          status: 'planned',
          createdBy: owner.id,
        })
        .returning();
      if (intent === undefined) throw new Error('intent insert returned no row');
      await harness.db.insert(stages).values({
        intentId: intent.id,
        kind: 'build',
        status: 'failed',
        startedAt: new Date(Date.now() - 60_000),
        finishedAt: new Date(Date.now() - 59_000),
        error: 'the verify job failed',
      });

      const response = await harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/retry`,
        headers: cookie,
      });
      expect(response.statusCode).toBe(409);
      const audits = await harness.db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, 'intent.retry'), eq(auditLog.target, intent.id)));
      expect(audits).toHaveLength(0);
      const [row] = await harness.db.select().from(intents).where(eq(intents.id, intent.id));
      expect(row?.status).toBe('planned');
    }, 20_000);
  });

  const batchQuestions = (questions: readonly Record<string, unknown>[], batchId: string) => ({
    batchId,
    questions,
  });

  const batchDecision = (
    id: string,
    question: string,
    first: string,
    second: string,
    defaultOption = 'b',
  ): Record<string, unknown> => ({
    id,
    kind: 'decision',
    stage: 'review',
    question,
    context: 'Both options fit the budget.',
    trigger: 'E2',
    options: [
      { id: 'a', label: first },
      { id: 'b', label: second },
    ],
    defaultOption,
  });

  const batchRowsOf = async (intentId: string) =>
    harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intentId))
      .orderBy(asc(escalations.position));

  const backdateOpenQuestions = async (intentId: string, at: Date): Promise<void> => {
    await harness.db
      .update(escalations)
      .set({ createdAt: new Date(at.getTime() - 31 * 60_000) })
      .where(and(eq(escalations.intentId, intentId), eq(escalations.status, 'open')));
  };

  it('expires a whole batch, applies every default and answers the waiting runner once', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');
    const base = new Date();
    clock = base;
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchQuestions(
        [
          batchDecision('q1', 'Which store backs the queue?', 'Postgres', 'SQLite'),
          batchDecision('q2', 'Which store backs the cache?', 'Redis', 'Postgres', 'a'),
        ],
        'batch-expiry',
      ),
    });
    await expect.poll(async () => (await batchRowsOf(intent.id)).length).toBe(2);
    await backdateOpenQuestions(intent.id, base);
    const seen: { type: string; data?: Record<string, unknown> }[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event));

    await harness.app.orchestrator.expireDue(intent);

    const rows = await batchRowsOf(intent.id);
    expect(rows.map((row) => row.status)).toEqual(['expired', 'expired']);
    const stored = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.intentId, intent.id));
    expect(stored).toHaveLength(2);
    expect(stored.map((row) => row.status)).toEqual(['provisional', 'provisional']);
    expect(stored.map((row) => row.rationale)).toEqual([
      'Escalation timed out; the default option was applied',
      'Escalation timed out; the default option was applied',
    ]);
    const events = seen.filter((event) => event.type === 'question.batch_answered');
    expect(events).toHaveLength(1);
    expect(events[0]?.data).toMatchObject({ batchId: 'batch-expiry', status: 'expired' });
    expect((events[0]?.data?.['questionIds'] as string[]).length).toBe(2);

    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    expect(answer.answer).toMatchObject({
      batchId: 'batch-expiry',
      answers: [{ label: 'SQLite' }, { label: 'Redis' }],
    });
    expect((answer.answer as { answers: unknown[] }).answers).toHaveLength(2);
    unsubscribe();
  }, 20_000);

  it('a viewer GET expires a due batch and answers the waiting runner once', async () => {
    const { owner, project, cookie } = await setupProject();
    const viewer = await seedUser(harness.db, { name: 'Viewer' });
    await addWorkspaceMember(harness.db, project.workspaceId, viewer.id, 'viewer');
    const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');
    const base = new Date();
    clock = base;
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchQuestions(
        [batchDecision('q1', 'Which store backs the queue?', 'Postgres', 'SQLite')],
        'batch-viewer',
      ),
    });
    await expect.poll(async () => (await batchRowsOf(intent.id)).length).toBe(1);
    await backdateOpenQuestions(intent.id, base);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));

    const response = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}`,
      headers: viewerHeaders,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ openEscalations: unknown[] }>().openEscalations).toHaveLength(0);
    const rows = await batchRowsOf(intent.id);
    expect(rows.map((row) => row.status)).toEqual(['expired']);
    expect(
      await harness.db.select().from(decisions).where(eq(decisions.intentId, intent.id)),
    ).toHaveLength(1);
    expect(seen.filter((type) => type === 'question.batch_answered')).toHaveLength(1);
    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    expect((answer.answer as { answers: unknown[] }).answers).toHaveLength(1);
    unsubscribe();
  }, 20_000);

  it('expires only the open questions of a partially answered batch', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');
    const base = new Date();
    clock = base;
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchQuestions(
        [
          batchDecision('q1', 'Which store backs the queue?', 'Postgres', 'SQLite'),
          batchDecision('q2', 'Which store backs the cache?', 'Redis', 'Postgres', 'a'),
        ],
        'batch-partial',
      ),
    });
    await expect.poll(async () => (await batchRowsOf(intent.id)).length).toBe(2);
    const [firstRow, secondRow] = await batchRowsOf(intent.id);
    if (firstRow === undefined || secondRow === undefined) throw new Error('batch was not stored');
    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: firstRow.id, optionId: 'b' },
    });
    expect(answered.statusCode).toBe(200);
    await backdateOpenQuestions(intent.id, base);

    await harness.app.orchestrator.expireDue(intent);

    const rows = await batchRowsOf(intent.id);
    expect(rows.map((row) => row.status)).toEqual(['answered', 'expired']);
    const stored = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.intentId, intent.id));
    expect(stored.map((row) => row.status)).toEqual(['accepted', 'provisional']);
    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    expect(answer.answer).toMatchObject({
      batchId: 'batch-partial',
      answers: [{ optionId: 'b', label: 'SQLite' }, { label: 'Redis' }],
    });
    expect((answer.answer as { answers: unknown[] }).answers).toHaveLength(2);
  }, 20_000);

  it('two expiry passes apply the defaults once', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');
    const base = new Date();
    clock = base;
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchQuestions(
        [
          batchDecision('q1', 'Which store backs the queue?', 'Postgres', 'SQLite'),
          batchDecision('q2', 'Which store backs the cache?', 'Redis', 'Postgres', 'a'),
        ],
        'batch-twice',
      ),
    });
    await expect.poll(async () => (await batchRowsOf(intent.id)).length).toBe(2);
    await backdateOpenQuestions(intent.id, base);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));

    await Promise.all([
      harness.app.orchestrator.expireDue(intent),
      harness.app.orchestrator.expireDue(intent),
    ]);

    expect(
      await harness.db.select().from(decisions).where(eq(decisions.intentId, intent.id)),
    ).toHaveLength(2);
    expect(seen.filter((type) => type === 'question.batch_answered')).toHaveLength(1);
    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    expect((answer.answer as { answers: unknown[] }).answers).toHaveLength(2);
    await expect(mock.next(500)).rejects.toThrow();
    unsubscribe();
  }, 20_000);

  it("answers a mock runner's question batch in one job.answer", async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    await harness.db
      .update(intents)
      .set({ workspaceId: project.workspaceId })
      .where(eq(intents.id, intent.id));
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchQuestions(
        [
          {
            id: 'q1',
            kind: 'scope',
            stage: 'review',
            question: 'Какие проекты затронуть?',
            context: 'The scope question comes first.',
            trigger: 'E5',
            options: [
              { id: 'o1', label: 'Acme', projectKeys: ['acme'] },
              { id: 'o2', label: 'None', projectKeys: [] },
            ],
            defaultOption: 'o1',
          },
          batchDecision('q2', 'Which store backs the queue?', 'Postgres', 'SQLite'),
        ],
        'batch-runner',
      ),
    });
    await expect.poll(async () => (await batchRowsOf(intent.id)).length).toBe(2);
    const [scopeRow, decisionRow] = await batchRowsOf(intent.id);
    if (scopeRow === undefined || decisionRow === undefined) throw new Error('batch was not stored');

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'batch-runner',
        answers: [
          { escalationId: scopeRow.id, optionId: 'o1' },
          { escalationId: decisionRow.id, customAnswer: 'SQLite' },
        ],
      },
    });
    expect(answered.statusCode).toBe(200);
    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    const payload = answer.answer as {
      batchId: string;
      answers: { optionId?: string; label: string }[];
    };
    expect(payload.batchId).toBe('batch-runner');
    expect(payload.answers).toHaveLength(2);
    expect(payload.answers[0]?.optionId).toBe('o1');
    expect(payload.answers[1]?.label).toBe('SQLite');
    await expect(mock.next(500)).rejects.toThrow();
  }, 20_000);

  it('sends the legacy frame to a released runner answered through the batch route', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connectRunner(cookie);
    const intent = await seedAwaitingIntent(project, owner.id);
    const { job } = await seedRunningJob(intent.id, mock.runnerId, 'review', 'orchestrator-api');
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: {
        stage: 'review',
        question: 'Which store backs the queue?',
        context: 'A released runner asks one question.',
        trigger: 'E2',
        options: [
          { id: 'a', label: 'Postgres' },
          { id: 'b', label: 'SQLite' },
        ],
        defaultOption: 'a',
      },
    });
    await expect.poll(async () => (await batchRowsOf(intent.id)).length).toBe(1);
    const [row] = await batchRowsOf(intent.id);
    if (row === undefined) throw new Error('the legacy question was not stored');
    expect(row.batchId).toBe(row.id);
    expect(row.kind).toBe('decision');
    expect(row.position).toBe(0);

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers: cookie,
      payload: {
        batchId: row.id,
        answers: [{ escalationId: row.id, optionId: 'b' }],
      },
    });
    expect(answered.statusCode).toBe(200);
    const answer = await mock.next();
    expect(text(answer, 'type')).toBe('job.answer');
    expect(answer.answer).toEqual({ escalationId: row.id, optionId: 'b', label: 'SQLite' });
    expect(answer.answer).not.toHaveProperty('answers');
  }, 20_000);
});
