import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, asc, desc, eq } from 'drizzle-orm';
import { WebSocket } from 'ws';
import type {
  BatchQuestion,
  IntentBatchAnswerResult,
  IntentDetail,
  IntentStatus,
  QuestionBatch,
} from '@intentra/contracts';
import {
  connectRunner,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedProjectInWorkspace,
  seedSession,
  seedUser,
  authCookie,
  type Harness,
  type MockRunner,
} from './harness.js';
import {
  auditLog,
  decisions,
  escalations,
  intentProjects,
  intents,
  jobs,
  projects,
  stages,
  type IntentRow,
  type JobRow,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import { storeQuestionBatch, type Actor } from '../src/intents/service.js';

const scopeCard = (): BatchQuestion => ({
  id: 'q1',
  kind: 'scope',
  stage: 'intake',
  question: 'Какие проекты затронуть?',
  context: 'The scope question always comes first.',
  trigger: 'E5',
  options: [
    { id: 'o1', label: 'API and web', projectKeys: ['api', 'web'] },
    { id: 'o2', label: 'API only', projectKeys: ['api'] },
  ],
  recommendation: 'o1',
  defaultOption: 'o1',
});

const decisionCard = (question: string): BatchQuestion => ({
  id: 'q2',
  kind: 'decision',
  stage: 'intake',
  question,
  context: 'Both options fit the budget.',
  trigger: 'E2',
  options: [
    { id: 'a', label: 'Postgres' },
    { id: 'b', label: 'SQLite' },
  ],
  recommendation: 'a',
  defaultOption: 'a',
});

const batchOf = (batchId: string, questions: readonly BatchQuestion[]): QuestionBatch => ({
  batchId,
  questions: [...questions],
});

describe.skipIf(!hasDatabase)('question batches', () => {
  let harness: Harness;
  let port = 0;
  const mocks: MockRunner[] = [];

  beforeAll(async () => {
    harness = await createHarness();
    await harness.app.listen({ host: '127.0.0.1', port: 0 });
    const address = harness.app.server.address();
    if (typeof address !== 'object' || address === null) throw new Error('app is not listening');
    port = address.port;
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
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

  const setupProject = async (): Promise<{
    owner: UserRow;
    project: ProjectRow;
    cookie: Record<string, string>;
  }> => {
    const owner = await seedUser(harness.db, { isAdmin: true, name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    await seedProjectInWorkspace(harness.db, project.workspaceId, owner.id, 'api', 'API');
    await seedProjectInWorkspace(harness.db, project.workspaceId, owner.id, 'web', 'Web');
    const cookie = authCookie(await seedSession(harness.db, owner.id));
    return { owner, project, cookie };
  };

  const connect = async (cookie: Record<string, string>, name?: string): Promise<MockRunner> => {
    const mock = await connectRunner(harness.app, harness.db, port, cookie, name);
    mocks.push(mock);
    return mock;
  };

  const seedIntent = async (
    project: ProjectRow,
    owner: UserRow,
    status: IntentStatus = 'clarifying',
  ): Promise<IntentRow> => {
    const [row] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        workspaceId: project.workspaceId,
        title: 'Batched questions',
        statement: 'One intake round asks every material question at once.',
        status,
        createdBy: owner.id,
      })
      .returning();
    if (row === undefined) throw new Error('intent insert returned no row');
    return row;
  };

  const seedRunningJob = async (intentId: string, runnerId: string): Promise<JobRow> => {
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId, kind: 'intake', status: 'running', startedAt: new Date() })
      .returning();
    if (stage === undefined) throw new Error('stage insert returned no row');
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
          kind: 'intake',
          prompt: 'test',
          context: '',
          limits: { timeoutSeconds: 3600 },
          dependsOn: [],
          gateCriteria: [],
        },
      })
      .returning();
    if (job === undefined) throw new Error('job insert returned no row');
    return job;
  };

  const rowsOf = async (intentId: string) =>
    harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intentId))
      .orderBy(asc(escalations.position), asc(escalations.id));

  const currentJob = async (jobId: string): Promise<JobRow> => {
    const [row] = await harness.db.select().from(jobs).where(eq(jobs.id, jobId));
    if (row === undefined) throw new Error(`job ${jobId} not found`);
    return row;
  };

  const currentIntent = async (intentId: string): Promise<IntentRow> => {
    const [row] = await harness.db.select().from(intents).where(eq(intents.id, intentId));
    if (row === undefined) throw new Error(`intent ${intentId} not found`);
    return row;
  };

  const seedScopeRow = async (intentId: string, projectId: string): Promise<void> => {
    await harness.db
      .insert(intentProjects)
      .values({ intentId, projectId, position: 0 });
  };

  it('stores one runner batch and serves the scope question first', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    const seen: { type: string; data?: Record<string, unknown> }[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event));

    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    const rows = await rowsOf(intent.id);
    expect(rows.map((row) => row.batchId)).toEqual(['batch-1', 'batch-1']);
    expect(rows.map((row) => row.kind)).toEqual(['scope', 'decision']);
    expect(rows.map((row) => row.position)).toEqual([0, 1]);

    const detail = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}`,
      headers: cookie,
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json<IntentDetail>();
    expect(body.openEscalations.map((item) => item.kind)).toEqual(['scope', 'decision']);
    expect(body.openEscalations.map((item) => item.batchId)).toEqual(['batch-1', 'batch-1']);

    const created = seen.filter((event) => event.type === 'question.batch_created');
    expect(created).toHaveLength(1);
    expect(created[0]?.data).toMatchObject({ batchId: 'batch-1', intentId: intent.id });
    expect((created[0]?.data?.['questionIds'] as string[]).length).toBe(2);
    expect(seen.some((event) => event.type === 'escalation.created')).toBe(false);
    unsubscribe();
  });

  it('re-sending the same batch stores and publishes nothing', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));
    const batch = batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]);

    mock.send({ type: 'job.question', seq: 1, jobId: job.id, question: batch });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    mock.send({ type: 'job.question', seq: 2, jobId: job.id, question: batch });
    await expect.poll(async () => (await currentJob(job.id)).runnerSeq).toBe(2);

    const rows = await rowsOf(intent.id);
    expect(rows).toHaveLength(2);
    expect(seen.filter((type) => type === 'question.batch_created')).toHaveLength(1);
    unsubscribe();
  });

  it("a restarted runner's new batch for the same job stores", async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));

    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    mock.send({
      type: 'job.question',
      seq: 2,
      jobId: job.id,
      question: batchOf('batch-2', [scopeCard(), decisionCard('Which store?')]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(4);

    const rows = await rowsOf(intent.id);
    const batchIds = [...new Set(rows.map((row) => row.batchId))].sort();
    expect(batchIds).toEqual(['batch-1', 'batch-2']);
    expect(seen.filter((type) => type === 'question.batch_created')).toHaveLength(2);
    unsubscribe();
  });

  it('stores nothing for a batch that arrives after the intent was dropped', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    await harness.db.update(intents).set({ status: 'dropped' }).where(eq(intents.id, intent.id));
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));

    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]),
    });
    await expect.poll(async () => (await currentJob(job.id)).runnerSeq).toBe(1);

    expect(await rowsOf(intent.id)).toHaveLength(0);
    expect(seen.filter((type) => type === 'question.batch_created')).toHaveLength(0);
    const cancelled = await mock.next();
    expect(cancelled.type).toBe('job.answer');
    expect(cancelled.answer).toEqual({ cancelled: true });
    unsubscribe();
  });

  it('two identical batch frames store one batch and publish once', async () => {
    const { owner, project, cookie } = await setupProject();
    const first = await connect(cookie, 'dsh-first');
    const second = await connect(cookie, 'dsh-second');
    const intent = await seedIntent(project, owner);
    const firstJob = await seedRunningJob(intent.id, first.runnerId);
    const secondJob = await seedRunningJob(intent.id, second.runnerId);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));
    const batch = batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]);

    first.send({ type: 'job.question', seq: 1, jobId: firstJob.id, question: batch });
    second.send({ type: 'job.question', seq: 1, jobId: secondJob.id, question: batch });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    await expect.poll(async () => (await currentJob(firstJob.id)).runnerSeq).toBe(1);
    await expect.poll(async () => (await currentJob(secondJob.id)).runnerSeq).toBe(1);

    expect(await rowsOf(intent.id)).toHaveLength(2);
    expect(seen.filter((type) => type === 'question.batch_created')).toHaveLength(1);
    unsubscribe();
  });

  it('stores one decision per question, applies the scope and rejects a partial batch', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    const [scopeRow, decisionRow] = await rowsOf(intent.id);
    if (scopeRow === undefined || decisionRow === undefined) throw new Error('batch was not stored');

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'batch-1',
        answers: [
          { escalationId: scopeRow.id, projectKeys: ['api', 'web'] },
          { escalationId: decisionRow.id, optionId: 'b' },
        ],
      },
    });
    expect(answered.statusCode).toBe(200);
    const result = answered.json<IntentBatchAnswerResult>();
    expect(result.batchId).toBe('batch-1');
    expect(result.answers).toHaveLength(2);
    expect(result.answers[0]?.escalation.id).toBe(scopeRow.id);
    expect(result.answers[0]?.decision.answer).toBe('api, web');
    expect(result.answers[0]?.decision.projectKeys).toEqual(['api', 'web']);
    expect(result.answers[1]?.decision.answer).toBe('SQLite');
    const stored = await rowsOf(intent.id);
    expect(stored.map((row) => row.status)).toEqual(['answered', 'answered']);
    const scope = await harness.db
      .select({ key: projects.key, position: intentProjects.position })
      .from(intentProjects)
      .innerJoin(projects, eq(projects.id, intentProjects.projectId))
      .where(eq(intentProjects.intentId, intent.id))
      .orderBy(asc(intentProjects.position));
    expect(scope.map((row) => row.key)).toEqual(['api', 'web']);
    expect(scope.map((row) => row.position)).toEqual([0, 1]);
    expect(seen.filter((type) => type === 'question.batch_answered')).toHaveLength(1);

    const retried = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'batch-1',
        answers: [
          { escalationId: scopeRow.id, projectKeys: ['api', 'web'] },
          { escalationId: decisionRow.id, optionId: 'b' },
        ],
      },
    });
    expect(retried.statusCode).toBe(409);
    expect(retried.json<{ code: string }>().code).toBe('CONFLICT');

    const second = await seedIntent(project, owner);
    const secondBatch = batchOf('batch-2', [scopeCard(), decisionCard('Which queue?')]);
    const secondRows = await storeQuestionBatch(
      harness,
      { kind: 'agent', id: 'runner-partial' },
      second,
      secondBatch,
    );
    const [secondScope, secondDecision] = secondRows;
    if (secondScope === undefined || secondDecision === undefined) {
      throw new Error('the second batch was not stored');
    }
    const partial = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${second.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'batch-2',
        answers: [{ escalationId: secondScope.id, projectKeys: ['api'] }],
      },
    });
    expect(partial.statusCode).toBe(400);
    const partialBody = partial.json<{ code: string; details?: { missing?: string[] } }>();
    expect(partialBody.code).toBe('VALIDATION');
    expect(partialBody.details?.missing).toEqual([secondDecision.id]);
    expect(
      await harness.db.select().from(decisions).where(eq(decisions.intentId, second.id)),
    ).toHaveLength(0);
    expect((await rowsOf(second.id)).map((row) => row.status)).toEqual(['open', 'open']);
    unsubscribe();
  });

  it('rejects the answer when the intent was dropped after the load', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    await seedScopeRow(intent.id, project.id);
    const batch = batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]);
    mock.send({ type: 'job.question', seq: 1, jobId: job.id, question: batch });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    const [scopeRow, decisionRow] = await rowsOf(intent.id);
    if (scopeRow === undefined || decisionRow === undefined) throw new Error('batch was not stored');
    const stale = await currentIntent(intent.id);
    await harness.db.update(intents).set({ status: 'dropped' }).where(eq(intents.id, intent.id));
    await harness.db
      .update(escalations)
      .set({ createdAt: new Date(Date.now() - 31 * 60_000) })
      .where(eq(escalations.intentId, intent.id));
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));
    const actor: Actor = { kind: 'user', id: owner.id };

    await expect(
      harness.app.orchestrator.answerQuestionBatch(actor, stale, {
        batchId: 'batch-1',
        answers: [
          { escalationId: scopeRow.id, projectKeys: ['api', 'web'] },
          { escalationId: decisionRow.id, optionId: 'b' },
        ],
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await harness.app.orchestrator.expireDue(stale);

    expect(await harness.db.select().from(decisions).where(eq(decisions.intentId, intent.id))).toHaveLength(0);
    expect((await rowsOf(intent.id)).map((row) => row.status)).toEqual(['open', 'open']);
    const scope = await harness.db
      .select()
      .from(intentProjects)
      .where(eq(intentProjects.intentId, intent.id));
    expect(scope.map((row) => row.projectId)).toEqual([project.id]);
    expect(seen.filter((type) => type === 'question.batch_answered')).toHaveLength(0);
    await expect(mock.next(500)).rejects.toThrow();
    unsubscribe();
  });

  it('concurrent answers store one decision set', async () => {
    const { owner, project, cookie } = await setupProject();
    const intent = await seedIntent(project, owner);
    const rows = await storeQuestionBatch(
      harness,
      { kind: 'agent', id: 'runner-concurrent' },
      intent,
      batchOf('batch-1', [scopeCard(), decisionCard('Which store?')]),
    );
    const [scopeRow, decisionRow] = rows;
    if (scopeRow === undefined || decisionRow === undefined) throw new Error('batch was not stored');
    const payload = {
      batchId: 'batch-1',
      answers: [
        { escalationId: scopeRow.id, projectKeys: ['api', 'web'] },
        { escalationId: decisionRow.id, optionId: 'b' },
      ],
    };
    const responses = await Promise.all([
      harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/answers`,
        headers: cookie,
        payload,
      }),
      harness.app.inject({
        method: 'POST',
        url: `/api/intents/${intent.id}/answers`,
        headers: cookie,
        payload,
      }),
    ]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    expect(
      await harness.db.select().from(decisions).where(eq(decisions.intentId, intent.id)),
    ).toHaveLength(2);
    expect((await rowsOf(intent.id)).map((row) => row.status)).toEqual([
      'answered',
      'answered',
    ]);
  });

  it('keeps another intent with the same batch id untouched', async () => {
    const { owner, project, cookie } = await setupProject();
    const first = await seedIntent(project, owner);
    const second = await seedIntent(project, owner);
    await seedScopeRow(second.id, project.id);
    const firstRows = await storeQuestionBatch(
      harness,
      { kind: 'agent', id: 'runner-first' },
      first,
      batchOf('shared-batch', [scopeCard(), decisionCard('Which store?')]),
    );
    const secondRows = await storeQuestionBatch(
      harness,
      { kind: 'agent', id: 'runner-second' },
      second,
      batchOf('shared-batch', [scopeCard(), decisionCard('Which store?')]),
    );
    const [firstScope, firstDecision] = firstRows;
    if (firstScope === undefined || firstDecision === undefined) throw new Error('batch was not stored');
    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${first.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'shared-batch',
        answers: [
          { escalationId: firstScope.id, projectKeys: ['api'] },
          { escalationId: firstDecision.id, optionId: 'a' },
        ],
      },
    });
    expect(answered.statusCode).toBe(200);

    const otherRows = await rowsOf(second.id);
    expect(otherRows.map((row) => row.id)).toEqual(secondRows.map((row) => row.id));
    expect(otherRows.map((row) => row.status)).toEqual(['open', 'open']);
    expect(
      await harness.db.select().from(decisions).where(eq(decisions.intentId, second.id)),
    ).toHaveLength(0);
    const scope = await harness.db
      .select()
      .from(intentProjects)
      .where(eq(intentProjects.intentId, second.id));
    expect(scope.map((row) => row.projectId)).toEqual([project.id]);
  });

  it('answers a batch one row at a time through the deprecated route', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-1', [
        decisionCard('Which store?'),
        decisionCard('Which store backs the cache?'),
      ]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    const [firstRow, secondRow] = await rowsOf(intent.id);
    if (firstRow === undefined || secondRow === undefined) throw new Error('batch was not stored');

    const first = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: firstRow.id, optionId: 'a' },
    });
    expect(first.statusCode).toBe(200);
    expect((await rowsOf(intent.id)).map((row) => row.status)).toEqual(['answered', 'open']);
    await expect(mock.next(500)).rejects.toThrow();

    const second = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: secondRow.id, optionId: 'b' },
    });
    expect(second.statusCode).toBe(200);
    const frame = await mock.next();
    expect(frame.type).toBe('job.answer');
    expect(frame.answer).toMatchObject({
      batchId: 'batch-1',
      answers: [{ optionId: 'a', label: 'Postgres' }, { optionId: 'b', label: 'SQLite' }],
    });
    const answers = (frame.answer as { answers: unknown[] }).answers;
    expect(answers).toHaveLength(2);

    const [legacy] = await harness.db
      .insert(escalations)
      .values({
        intentId: intent.id,
        stage: 'review',
        question: 'Which store backs the audit log?',
        context: 'A previous API wrote this row without a batch.',
        options: [
          { id: 'a', label: 'Postgres' },
          { id: 'b', label: 'SQLite' },
        ],
        defaultOption: 'a',
      })
      .returning();
    if (legacy === undefined) throw new Error('the legacy row was not stored');
    expect(legacy.batchId).toBeNull();
    expect(legacy.kind).toBeNull();
    const legacyAnswer = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: legacy.id, optionId: 'b' },
    });
    expect(legacyAnswer.statusCode).toBe(200);
    const [storedLegacy] = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.id, legacy.id));
    expect(storedLegacy?.batchId).toBe(legacy.id);
    expect(storedLegacy?.kind).toBe('decision');
    expect(storedLegacy?.position).toBe(0);
    const legacyFrame = await mock.next();
    expect(legacyFrame.type).toBe('job.answer');
    expect(legacyFrame.answer).toEqual({
      escalationId: legacy.id,
      optionId: 'b',
      label: 'SQLite',
    });
  });

  it('writes the scope when a scope question is answered through the deprecated route', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-scope', [scopeCard(), decisionCard('Which store?')]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    const [scopeRow] = await rowsOf(intent.id);
    if (scopeRow === undefined) throw new Error('the scope row was not stored');

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: scopeRow.id, optionId: 'o1' },
    });
    expect(answered.statusCode).toBe(200);
    const scope = await harness.db
      .select({ key: projects.key, position: intentProjects.position })
      .from(intentProjects)
      .innerJoin(projects, eq(projects.id, intentProjects.projectId))
      .where(eq(intentProjects.intentId, intent.id))
      .orderBy(asc(intentProjects.position));
    expect(scope.map((row) => row.key)).toEqual(['api', 'web']);
    expect(scope.map((row) => row.position)).toEqual([0, 1]);
  });

  it('refuses a retried batch with an answered and an expired row', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-mixed', [
        decisionCard('Which store?'),
        decisionCard('Which store backs the cache?'),
      ]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(2);
    const [firstRow, secondRow] = await rowsOf(intent.id);
    if (firstRow === undefined || secondRow === undefined) throw new Error('batch was not stored');

    const first = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answer`,
      headers: cookie,
      payload: { escalationId: firstRow.id, optionId: 'a' },
    });
    expect(first.statusCode).toBe(200);
    await harness.db
      .update(escalations)
      .set({ createdAt: new Date(Date.now() - 31 * 60_000) })
      .where(and(eq(escalations.intentId, intent.id), eq(escalations.status, 'open')));
    const detail = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}`,
      headers: cookie,
    });
    expect(detail.statusCode).toBe(200);
    expect((await rowsOf(intent.id)).map((row) => row.status)).toEqual(['answered', 'expired']);

    const retried = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'batch-mixed',
        answers: [
          { escalationId: firstRow.id, optionId: 'a' },
          { escalationId: secondRow.id, optionId: 'b' },
        ],
      },
    });
    expect(retried.statusCode).toBe(409);
    expect(retried.json<{ code: string }>().code).toBe('CONFLICT');
  });

  it('records a runner single question through the escalation path', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));

    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: {
        stage: 'intake',
        question: 'Which store backs the queue?',
        context: 'Both options fit the budget.',
        trigger: 'E2',
        options: [
          { id: 'a', label: 'Postgres' },
          { id: 'b', label: 'SQLite' },
        ],
        defaultOption: 'a',
      },
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(1);
    const [stored] = await rowsOf(intent.id);
    if (stored === undefined) throw new Error('the question was not stored');
    expect(stored.batchId).toBe(stored.id);
    expect(stored.kind).toBe('decision');
    expect(stored.position).toBe(0);
    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.target, intent.id), eq(auditLog.action, 'intent.escalate')));
    expect(audits).toHaveLength(1);
    expect(seen).toContain('intent.updated');
    unsubscribe();
  });

  it('applies a custom answer, an unsure answer, a scope option and an empty scope', async () => {
    const { owner, project, cookie } = await setupProject();
    const mock = await connect(cookie);
    const intent = await seedIntent(project, owner);
    const job = await seedRunningJob(intent.id, mock.runnerId);
    const unsureCard: BatchQuestion = {
      id: 'q2',
      kind: 'decision',
      stage: 'intake',
      question: 'Which store backs the queue?',
      context: 'The recommendation is not a preselection.',
      trigger: 'E2',
      options: [
        { id: 'rec', label: 'SQLite' },
        { id: 'pg', label: 'Postgres' },
      ],
      recommendation: 'rec',
      defaultOption: 'pg',
    };
    const scopeOptionCard: BatchQuestion = {
      id: 'q3',
      kind: 'scope',
      stage: 'intake',
      question: 'Какие проекты затронуть?',
      context: 'The option carries the project keys.',
      trigger: 'E5',
      options: [
        { id: 'o1', label: 'API and web', projectKeys: ['api', 'web'] },
        { id: 'o2', label: 'API only', projectKeys: ['api'] },
      ],
      defaultOption: 'o2',
    };
    mock.send({
      type: 'job.question',
      seq: 1,
      jobId: job.id,
      question: batchOf('batch-15', [
        decisionCard('Which store?'),
        unsureCard,
        scopeOptionCard,
      ]),
    });
    await expect.poll(async () => (await rowsOf(intent.id)).length).toBe(3);
    const [customRow, unsureRow, scopeRow] = await rowsOf(intent.id);
    if (customRow === undefined || unsureRow === undefined || scopeRow === undefined) {
      throw new Error('batch was not stored');
    }

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'batch-15',
        answers: [
          { escalationId: customRow.id, customAnswer: 'use WAL' },
          { escalationId: unsureRow.id, unsure: true },
          { escalationId: scopeRow.id, optionId: 'o1' },
        ],
      },
    });
    expect(answered.statusCode).toBe(200);
    const storedDecisions = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.intentId, intent.id));
    const byQuestion = new Map(storedDecisions.map((row) => [row.question, row]));
    const custom = byQuestion.get('Which store?');
    expect(custom).toMatchObject({
      status: 'accepted',
      answer: 'use WAL',
    });
    expect(custom?.evidence).toBe(`escalation:${customRow.id}`);
    const unsure = byQuestion.get('Which store backs the queue?');
    expect(unsure).toMatchObject({
      status: 'provisional',
      answer: 'SQLite',
      rationale: 'unsure',
      evidence: 'unsure:batch-15',
    });
    const scopeDecision = byQuestion.get('Какие проекты затронуть?');
    expect(scopeDecision).toMatchObject({ status: 'accepted', answer: 'api, web' });
    const stored = await rowsOf(intent.id);
    expect(stored.map((row) => row.answerOption)).toEqual(['custom', 'rec', 'o1']);
    const scope = await harness.db
      .select({ key: projects.key })
      .from(intentProjects)
      .innerJoin(projects, eq(projects.id, intentProjects.projectId))
      .where(eq(intentProjects.intentId, intent.id))
      .orderBy(asc(intentProjects.position));
    expect(scope.map((row) => row.key)).toEqual(['api', 'web']);

    const frame = await mock.next();
    expect(frame.type).toBe('job.answer');
    expect(frame.answer).toMatchObject({
      batchId: 'batch-15',
      answers: [
        { label: 'use WAL' },
        { optionId: 'rec', label: 'SQLite' },
        { optionId: 'o1', label: 'api, web' },
      ],
    });

    const emptyRows = await storeQuestionBatch(
      harness,
      { kind: 'agent', id: 'runner-empty' },
      intent,
      batchOf('batch-empty', [scopeOptionCard]),
    );
    const emptyScope = emptyRows[0];
    if (emptyScope === undefined) throw new Error('the empty-scope batch was not stored');
    const emptied = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intent.id}/answers`,
      headers: cookie,
      payload: {
        batchId: 'batch-empty',
        answers: [{ escalationId: emptyScope.id, projectKeys: [] }],
      },
    });
    expect(emptied.statusCode).toBe(200);
    const remaining = await harness.db
      .select()
      .from(intentProjects)
      .where(eq(intentProjects.intentId, intent.id));
    expect(remaining).toHaveLength(0);
    const [emptyDecision] = await harness.db
      .select()
      .from(decisions)
      .where(and(eq(decisions.intentId, intent.id), eq(decisions.question, 'Какие проекты затронуть?')))
      .orderBy(desc(decisions.createdAt));
    expect(emptyDecision?.answer).toBe('no projects');
    const emptyFrame = await mock.next();
    expect(emptyFrame.type).toBe('job.answer');
    expect(emptyFrame.answer).toMatchObject({
      batchId: 'batch-empty',
      answers: [{ label: 'no projects' }],
    });
  });
});
