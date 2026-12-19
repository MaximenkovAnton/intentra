import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { INTENT_PRIORITY_RANK } from '@intentra/contracts';
import type { IntentPriority, StageKind } from '@intentra/contracts';
import { createHarness, hasDatabase, resetDatabase, seedProject, seedUser, type Harness } from './harness.js';
import { createLogger } from '../src/logger.js';
import { intents, jobs, stages, taskRuns } from '../src/db/schema.js';
import type { JobRow, ProjectRow, UserRow } from '../src/db/schema.js';
import { nextQueuedJob, type OrchestratorDeps } from '../src/orchestrator/jobs.js';
import { laneForKind } from '../src/orchestrator/queue-rules.js';

const BASE = Date.UTC(2026, 0, 1);
const NOW = new Date(Date.UTC(2026, 0, 2));
const at = (seconds: number): Date => new Date(BASE + seconds * 1_000);
const isIntentPriority = (value: string): value is IntentPriority =>
  Object.hasOwn(INTENT_PRIORITY_RANK, value);
const prioritiesByRank: readonly IntentPriority[] = Object.keys(INTENT_PRIORITY_RANK)
  .filter(isIntentPriority)
  .toSorted((left, right) => INTENT_PRIORITY_RANK[right] - INTENT_PRIORITY_RANK[left]);

describe.skipIf(!hasDatabase)('intent priority queue', () => {
  let harness: Harness;
  let user: UserRow;
  let project: ProjectRow;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
    user = await seedUser(harness.db);
    project = await seedProject(harness.db, user.id, 'acme');
  });

  const deps = (): OrchestratorDeps => ({
    db: harness.db,
    events: harness.events,
    memory: harness.memory,
    now: () => NOW,
    logger: createLogger('silent'),
  });

  const seedIntent = async (priority: IntentPriority, createdAt: Date, title = 'Intent'): Promise<string> => {
    const [row] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title,
        statement: `${title} statement`,
        priority,
        createdBy: user.id,
        createdAt,
      })
      .returning();
    if (!row) throw new Error('intent insert returned no row');
    return row.id;
  };

  interface JobSeed {
    readonly intentId: string;
    readonly createdAt: Date;
    readonly stageId?: string | null;
    readonly kind?: StageKind;
    readonly taskId?: string;
    readonly dependsOn?: readonly string[];
    readonly id?: string;
    readonly status?: 'queued' | 'offered' | 'running' | 'succeeded';
  }

  const seedJob = async (seed: JobSeed): Promise<JobRow> => {
    const [row] = await harness.db
      .insert(jobs)
      .values({
        ...(seed.id === undefined ? {} : { id: seed.id }),
        intentId: seed.intentId,
        stageId: seed.stageId ?? null,
        runtime: 'test',
        status: seed.status ?? 'queued',
        lane: laneForKind(seed.kind ?? 'build'),
        payload: {
          kind: seed.kind ?? 'build',
          prompt: 'Do the task',
          dependsOn: seed.dependsOn ?? [],
          ...(seed.taskId === undefined ? {} : { taskId: seed.taskId }),
        },
        nextAttemptAt: at(0),
        createdAt: seed.createdAt,
      })
      .returning();
    if (!row) throw new Error('job insert returned no row');
    return row;
  };

  const seedStage = async (intentId: string, startedAt: Date): Promise<string> => {
    const [row] = await harness.db
      .insert(stages)
      .values({ intentId, kind: 'build', status: 'running', startedAt })
      .returning();
    if (!row) throw new Error('stage insert returned no row');
    return row.id;
  };

  const drain = async (count: number): Promise<readonly JobRow[]> => {
    const drained: JobRow[] = [];
    for (let index = 0; index < count; index += 1) {
      const offer = await nextQueuedJob(
        deps(),
        { runnerId: 'test-runner', projectIds: new Set([project.id]) },
        NOW,
      );
      if (offer === null) throw new Error(`the queue returned no job at position ${index}`);
      drained.push(offer.job);
      await harness.db.update(jobs).set({ status: 'offered' }).where(eq(jobs.id, offer.job.id));
    }
    return drained;
  };

  it('serves the highest intent priority first and keeps FIFO for equal priorities', async () => {
    for (const [index, priority] of prioritiesByRank.toReversed().entries()) {
      const intentId = await seedIntent(priority, at(index), `${priority} intent`);
      await seedJob({ intentId, createdAt: at(index) });
    }
    const served = await drain(prioritiesByRank.length);
    const byId = new Map(
      (await harness.db.select().from(intents)).map((row) => [row.id, row.priority]),
    );
    expect(served.map((job) => byId.get(job.intentId))).toEqual(prioritiesByRank);

    const older = await seedIntent('normal', at(0), 'older equal');
    const newer = await seedIntent('normal', at(1), 'newer equal');
    const olderJob = await seedJob({ intentId: older, createdAt: at(10) });
    const newerJob = await seedJob({ intentId: newer, createdAt: at(11) });
    const samePriority = await drain(2);
    expect(samePriority.map((job) => job.id)).toEqual([olderJob.id, newerJob.id]);
  });

  it('two jobs with the same createdAt return the smaller id first', async () => {
    const intentId = await seedIntent('normal', at(0), 'Tie intent');
    const first = await seedJob({
      intentId,
      createdAt: at(5),
      id: '00000000-0000-4000-8000-00000000000a',
    });
    const second = await seedJob({
      intentId,
      createdAt: at(5),
      id: '00000000-0000-4000-8000-00000000000b',
    });
    const served = await drain(2);
    expect(served.map((job) => job.id)).toEqual([first.id, second.id]);
  });

  it('serves an urgent priority job created after the fifty-row window', async () => {
    const normalIntent = await seedIntent('normal', at(0), 'Normal backlog');
    const backlog = Array.from({ length: 50 }, (_, index) => ({
      intentId: normalIntent,
      stageId: null,
      runtime: 'test',
      status: 'queued' as const,
      payload: { kind: 'build' as const, prompt: 'Do the task', dependsOn: [] },
      nextAttemptAt: at(0),
      createdAt: at(index),
    }));
    await harness.db.insert(jobs).values(backlog);
    const urgentIntent = await seedIntent('urgent', at(100), 'Urgent intent');
    const urgentJob = await seedJob({ intentId: urgentIntent, createdAt: at(100) });

    const served = await nextQueuedJob(deps(), { runnerId: 'test-runner', projectIds: new Set([project.id]) }, NOW);
    expect(served?.job.id).toBe(urgentJob.id);
  });

  it('ranks an out-of-scale priority with the normal level', async () => {
    const seedOrder: readonly IntentPriority[] = ['urgent', 'high', 'normal', 'low', 'normal'];
    const intentIds: string[] = [];
    for (const [index, priority] of seedOrder.entries()) {
      const intentId = await seedIntent(priority, at(index), `${priority} intent ${String(index)}`);
      intentIds.push(intentId);
      await seedJob({ intentId, createdAt: at(index) });
    }
    const criticalId = intentIds[4];
    if (criticalId === undefined) throw new Error('critical intent is absent');
    await harness.db.execute(sql`update intents set priority = 'critical' where id = ${criticalId}`);

    const served = await drain(5);
    const byId = new Map(
      (await harness.db.select().from(intents)).map((row) => [row.id, row.priority]),
    );
    expect(served.map((job) => byId.get(job.intentId))).toEqual([
      'urgent',
      'high',
      'normal',
      'critical',
      'low',
    ]);
  });

  it('skips a blocked high priority job and serves a ready lower priority one', async () => {
    const highIntent = await seedIntent('high', at(0), 'Blocked high');
    const highStage = await seedStage(highIntent, at(0));
    const dependencyJob = await seedJob({
      intentId: highIntent,
      createdAt: at(0),
      stageId: highStage,
      status: 'succeeded',
    });
    const blockedJob = await seedJob({
      intentId: highIntent,
      createdAt: at(0),
      stageId: highStage,
      taskId: 'main',
      dependsOn: ['dep'],
    });
    await harness.db.insert(taskRuns).values({
      intentId: highIntent,
      taskId: 'dep',
      workflowId: 'feature-delivery',
      stageKind: 'build',
      ordinal: 0,
      attempt: 0,
      status: 'running',
      jobId: dependencyJob.id,
    });
    const lowIntent = await seedIntent('low', at(1), 'Ready low');
    const readyJob = await seedJob({ intentId: lowIntent, createdAt: at(1) });

    const served = await nextQueuedJob(deps(), { runnerId: 'test-runner', projectIds: new Set([project.id]) }, NOW);
    expect(served?.job.id).toBe(readyJob.id);
    const [stillQueued] = await harness.db.select().from(jobs).where(eq(jobs.id, blockedJob.id));
    expect(stillQueued?.status).toBe('queued');
  });

  it('offers a stage-less discuss job before an urgent intake job', async () => {
    const urgentIntent = await seedIntent('urgent', at(0), 'Urgent intake');
    const urgentStage = await seedStage(urgentIntent, at(0));
    const intakeJob = await seedJob({
      intentId: urgentIntent,
      createdAt: at(0),
      stageId: urgentStage,
      kind: 'intake',
    });
    const normalIntent = await seedIntent('normal', at(1), 'Normal chat');
    const discussJob = await seedJob({
      intentId: normalIntent,
      createdAt: at(1),
      kind: 'discuss',
    });

    const served = await nextQueuedJob(deps(), { runnerId: 'test-runner', projectIds: new Set([project.id]) }, NOW);
    expect(served?.job.id).toBe(discussJob.id);
    expect(served?.job.stageId).toBeNull();
    expect(served?.job.payload['kind']).toBe('discuss');
    expect(served?.job.intentId).toBe(normalIntent);
    expect(intakeJob.id).not.toBe(served?.job.id);
  });
});
