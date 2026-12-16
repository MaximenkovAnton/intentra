import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { WebSocket } from 'ws';
import type { BatchQuestion, IntentBatchAnswerResult, QuestionBatch } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  createMockRunner,
  hasDatabase,
  registerRunner,
  resetDatabase,
  seedProjectInWorkspace,
  seedSession,
  seedUser,
  seedWorkspace,
  type Harness,
  type MockRunner,
  type WsMessage,
} from './harness.js';
import {
  escalations,
  intentMessages,
  intentProjects,
  intents,
  jobs,
  projectRunners,
  projects,
  stages,
  type IntentRow,
  type ProjectRow,
  type UserRow,
  type WorkspaceRow,
} from '../src/db/schema.js';
import { jobPayloadOf } from '../src/orchestrator/jobs.js';
import { storeQuestionBatch } from '../src/intents/service.js';

const hello = (workspaces: readonly string[]): WsMessage => ({
  type: 'hello',
  protocolVersion: 1,
  runnerVersion: '0.1.0',
  os: 'linux',
  arch: 'x86_64',
  adapters: [{ id: 'dsh', label: 'DSH' }],
  workspaces,
});

const scopeQuestion = (id = 'q1'): BatchQuestion => ({
  id,
  kind: 'scope',
  stage: 'discuss',
  question: 'Какие проекты затронуть?',
  context: 'The intent may span these workspace projects.',
  trigger: 'E5',
  options: [
    { id: 'o1', label: 'API and web', projectKeys: ['api', 'web'] },
    { id: 'o2', label: 'Core only', projectKeys: ['core'] },
  ],
  recommendation: 'o1',
  defaultOption: 'o1',
});

const scopeBatch = (batchId: string): QuestionBatch => ({
  batchId,
  questions: [scopeQuestion()],
});

interface Fixture {
  readonly owner: UserRow;
  readonly workspace: WorkspaceRow;
  readonly core: ProjectRow;
  readonly api: ProjectRow;
  readonly web: ProjectRow;
  readonly headers: { cookie: string; origin: string };
}

describe.skipIf(!hasDatabase)('front office discussion', () => {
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
      await expect
        .poll(() => harness.app.orchestrator.hub.online(mock.runnerId), { timeout: 3_000 })
        .toBe(false);
    }
    mocks.length = 0;
  });

  const setup = async (): Promise<Fixture> => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    const core = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'core', 'Core');
    const api = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'api', 'API');
    const web = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'web', 'Web');
    const headers = authCookie(await seedSession(harness.db, owner.id));
    return { owner, workspace, core, api, web, headers };
  };

  const connectWorkspaceRunner = async (
    fixture: Fixture,
    name: string,
    keys: readonly string[],
  ): Promise<MockRunner> => {
    const runner = await registerRunner(harness.app, fixture.headers, name, keys[0] ?? 'core');
    const mock = await createMockRunner(port, runner.runnerId, runner.token);
    mocks.push(mock);
    mock.send(hello(keys));
    await expect
      .poll(
        async () => {
          const rows = await harness.db
            .select({ projectId: projectRunners.projectId })
            .from(projectRunners)
            .where(
              and(eq(projectRunners.runnerId, runner.runnerId), isNull(projectRunners.staleAt)),
            );
          return rows.length;
        },
        { timeout: 5_000 },
      )
      .toBe(keys.length);
    mock.send({
      type: 'heartbeat',
      activeJobs: 0,
      lastSeenAt: new Date().toISOString(),
      cpuLoadPercent: 1,
    });
    return mock;
  };

  const createProjectlessIntent = async (fixture: Fixture): Promise<string> => {
    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/demo-ws/intents',
      headers: fixture.headers,
      payload: {
        title: 'Front office without scope',
        statement: 'The front office must decide which projects the work touches.',
        priority: 'normal',
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    return created.json<{ id: string }>().id;
  };

  const jobsOf = async (intentId: string) =>
    harness.db.select().from(jobs).where(eq(jobs.intentId, intentId)).orderBy(asc(jobs.createdAt));

  const currentJob = async (jobId: string) => {
    const [row] = await harness.db.select().from(jobs).where(eq(jobs.id, jobId));
    if (row === undefined) throw new Error(`job ${jobId} not found`);
    return row;
  };

  it('offers the opening discuss job of a projectless intent, resolves the typed scope answer and starts intake', async () => {
    const fixture = await setup();
    const mock = await connectWorkspaceRunner(fixture, 'front-office-runner', ['core']);
    const intentId = await createProjectlessIntent(fixture);

    const jobRows = await jobsOf(intentId);
    expect(jobRows).toHaveLength(1);
    const job = jobRows[0];
    if (job === undefined) throw new Error('the opening discuss job is missing');
    expect(job.stageId).toBeNull();
    expect(['queued', 'offered']).toContain(job.status);
    const opening = jobPayloadOf(job);
    expect(opening.kind).toBe('discuss');
    expect(opening.replyToMessageId).toBeUndefined();
    expect(opening.prompt).toContain('discussion mode (opening)');
    expect(opening.prompt).toContain('## Current scope\n(none)');
    expect(opening.prompt).toContain('## Workspace projects');
    for (const line of ['- core (Core)', '- api (API)', '- web (Web)']) {
      expect(opening.prompt).toContain(line);
    }
    for (const token of [
      'ask_user_question',
      'user-question/ask',
      'kind: scope',
      'Какие проекты затронуть?',
      'projectKeys',
      'multi-select',
      'never preselect',
      'Я всё понял, готов приступить к выполнению.',
      'I understand the task and am ready to start.',
      'do not call submit_intent_card, submit_spec, submit_plan',
    ]) {
      expect(opening.prompt).toContain(token);
    }
    expect(
      await harness.db.select().from(intentMessages).where(eq(intentMessages.intentId, intentId)),
    ).toHaveLength(0);

    const offer = await mock.next();
    expect(offer.type).toBe('job.offer');
    expect(offer.jobId).toBe(job.id);
    expect(offer.stage).toBe('discuss');
    const offerPayload = offer.payload as Record<string, unknown>;
    expect(offerPayload['projectKey']).toBe('core');
    mock.send({ type: 'job.accept', jobId: job.id });
    await expect.poll(async () => (await currentJob(job.id)).status).toBe('running');

    mock.send({ type: 'job.question', seq: 1, jobId: job.id, question: scopeBatch('scope-batch') });
    await expect
      .poll(async () => (await harness.db.select().from(escalations).where(eq(escalations.intentId, intentId))).length)
      .toBe(1);
    const [scopeRow] = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intentId));
    if (scopeRow === undefined) throw new Error('the scope question was not stored');

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/answers`,
      headers: fixture.headers,
      payload: {
        batchId: 'scope-batch',
        answers: [{ escalationId: scopeRow.id, projectKeys: ['api', 'web'] }],
      },
    });
    expect(answered.statusCode, answered.body).toBe(200);
    expect(answered.json<IntentBatchAnswerResult>().answers[0]?.decision.answer).toBe('api, web');

    const [storedIntent] = await harness.db.select().from(intents).where(eq(intents.id, intentId));
    expect(storedIntent?.projectId).toBe(fixture.api.id);
    const scopeRows = await harness.db
      .select({ key: projects.key, position: intentProjects.position })
      .from(intentProjects)
      .innerJoin(projects, eq(projects.id, intentProjects.projectId))
      .where(eq(intentProjects.intentId, intentId))
      .orderBy(asc(intentProjects.position));
    expect(scopeRows.map((row) => row.key)).toEqual(['api', 'web']);
    expect(scopeRows.map((row) => row.position)).toEqual([0, 1]);

    // The running discussion is waiting for this answer: it continues instead of a second job.
    expect(await jobsOf(intentId)).toHaveLength(1);
    const answerFrame = await mock.next();
    expect(answerFrame.type).toBe('job.answer');

    mock.send({
      type: 'job.result',
      seq: 2,
      jobId: job.id,
      status: 'succeeded',
      result: { summary: 'The scope is API and Web.' },
    });
    await expect.poll(async () => (await currentJob(job.id)).status).toBe('succeeded');
    // The running discussion received the answer, so its finish must not spawn a second reply.
    expect(await jobsOf(intentId)).toHaveLength(1);

    const started = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/start`,
      headers: fixture.headers,
    });
    expect(started.statusCode, started.body).toBe(200);
    const stageRows = await harness.db.select().from(stages).where(eq(stages.intentId, intentId));
    expect(stageRows.map((row) => row.kind)).toEqual(['intake']);
    const intakeJob = (await jobsOf(intentId)).find((row) => row.stageId !== null);
    if (intakeJob === undefined) throw new Error('the intake job is missing');
    const intakePayload = jobPayloadOf(intakeJob);
    expect(intakePayload.kind).toBe('intake');
    expect(intakePayload.prompt).toContain('## Current scope\n- api (API)\n- web (Web)');
    expect(intakePayload.prompt).toContain(
      'The current scope is already set: do not ask the scope question again.',
    );
    expect(intakePayload.prompt).not.toContain('The current scope is unset');
    expect(intakePayload.prompt).not.toContain('kind: scope');
  }, 45_000);

  it('starts an answer-mode discussion after a question batch when no discuss job is active', async () => {
    const fixture = await setup();
    const intentId = await createProjectlessIntent(fixture);
    await harness.db
      .update(jobs)
      .set({ status: 'cancelled', finishedAt: new Date(), leaseUntil: null })
      .where(eq(jobs.intentId, intentId));
    const [intentRow] = await harness.db.select().from(intents).where(eq(intents.id, intentId));
    if (intentRow === undefined) throw new Error('intent not found');
    await storeQuestionBatch(
      { db: harness.db, events: harness.events, memory: harness.memory, now: () => new Date() },
      { kind: 'system', id: 'test' },
      intentRow as IntentRow,
      scopeBatch('scope-follow-up'),
    );
    const [question] = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intentId));
    if (question === undefined) throw new Error('the scope question was not stored');

    const answered = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${intentId}/answers`,
      headers: fixture.headers,
      payload: {
        batchId: 'scope-follow-up',
        answers: [{ escalationId: question.id, projectKeys: ['api', 'web'] }],
      },
    });
    expect(answered.statusCode, answered.body).toBe(200);

    const active = (await jobsOf(intentId)).filter((row) => row.status === 'queued');
    expect(active).toHaveLength(1);
    const followUp = active[0];
    if (followUp === undefined) throw new Error('the answer-mode discuss job is missing');
    expect(followUp.stageId).toBeNull();
    const payload = jobPayloadOf(followUp);
    expect(payload.kind).toBe('discuss');
    expect(payload.replyToMessageId).toBeUndefined();
    expect(payload.prompt).toContain('Mode: answer');
    expect(payload.prompt).toContain('## Current scope\n- api (API)\n- web (Web)');
    expect(payload.prompt).toContain('Какие проекты затронуть? -> api, web');
    expect(payload.prompt).toContain('The current scope is already set: do not ask the scope question again.');
    expect(payload.prompt).toContain('Я всё понял, готов приступить к выполнению.');
    expect(
      await harness.db.select().from(intentMessages).where(eq(intentMessages.intentId, intentId)),
    ).toHaveLength(0);
  }, 45_000);
});
