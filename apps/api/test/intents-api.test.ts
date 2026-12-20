import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { Plan } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedSession,
  seedUser,
  type Harness,
} from './harness.js';
import { INTENT_CARD, VALID_SPEC } from './fixtures.js';
import {
  escalations,
  decisions,
  artifacts,
  auditLog,
  intentMessages,
  intents,
  jobs,
  stages,
} from '../src/db/schema.js';
import { jobPayloadOf } from '../src/orchestrator/jobs.js';
import type { IntentRow, UserRow } from '../src/db/schema.js';
import {
  SPEC_CRITIC_ROLE,
  createIntent,
  escalate,
  postMessage,
  submitFindings,
  submitIntentCard,
  submitPlan,
  submitSpec,
  submitVerdict,
  transitionIntent,
  type Actor,
  type IntentDeps,
} from '../src/intents/service.js';

const ESCALATION = {
  stage: 'intake',
  question: 'Which runtime executes the agent jobs?',
  context: 'Greenfield: the choice fixes the protocol.',
  trigger: 'E1' as const,
  options: [
    { id: 'dsh', label: 'DSH' },
    { id: 'cli', label: 'Generic CLI' },
  ],
  recommendation: 'dsh',
  defaultOption: 'dsh',
};

const PLAN: Plan = {
  tasks: [
    {
      id: 'intents',
      title: 'Intents',
      spec: 'Implement the intent services.',
      paths: ['apps/api/src/intents', 'apps/api/test/intents-api.test.ts'],
      acceptance: ['AC-1', 'AC-2'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
    },
  ],
};

interface Session {
  readonly user: UserRow;
  readonly headers: { readonly cookie: string; readonly origin: string };
}

describe.skipIf(!hasDatabase)('intent API', () => {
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

  const deps = (): IntentDeps => ({ db: harness.db, events: harness.events, memory: harness.memory, now: () => new Date() });
  const actorOf = (user: UserRow): Actor => ({ kind: 'user', id: user.id });

  const session = async (): Promise<Session> => {
    const user = await seedUser(harness.db);
    return { user, headers: authCookie(await seedSession(harness.db, user.id)) };
  };

  const setupProject = async () => {
    const owner = await session();
    const project = await seedProject(harness.db, owner.user.id, 'acme');
    const editor = await session();
    const viewer = await session();
    await addWorkspaceMember(harness.db, project.workspaceId, editor.user.id, 'editor');
    await addWorkspaceMember(harness.db, project.workspaceId, viewer.user.id, 'viewer');
    return { owner, editor, viewer, project };
  };

  const call = (
    headers: Session['headers'],
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    payload?: Record<string, unknown>,
  ): Promise<LightMyRequestResponse> =>
    harness.app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) });

  const reload = async (id: string): Promise<IntentRow> => {
    const [row] = await harness.db.select().from(intents).where(eq(intents.id, id));
    if (!row) throw new Error('intent disappeared');
    return row;
  };

  const createIntentThroughApi = async (headers: Session['headers'], title = 'Intent-driven flow') => {
    const response = await call(headers, 'POST', '/api/projects/acme/intents', {
      title,
      statement: 'Turn intent conversations into reviewed specs',
      priority: 'normal',
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ id: string; status: string }>();
  };

  const clarified = async (projectId: string, actor: Actor) => {
    const created = await createIntent(deps(), actor, {
      projectId,
      title: 'Intent-driven flow',
      statement: 'Turn intent conversations into reviewed specs',
      priority: 'normal',
    });
    const { intent } = await postMessage(deps(), actor, created, { body: 'Hi' });
    return transitionIntent(deps(), actor, intent, 'clarifying');
  };

  const critiqued = async (projectId: string, actor: Actor): Promise<IntentRow> => {
    const intent = await clarified(projectId, actor);
    await submitSpec(deps(), actor, intent, { bodyMd: VALID_SPEC });
    const [job] = await harness.db
      .insert(jobs)
      .values({ intentId: intent.id, runtime: 'test' })
      .returning();
    if (!job) throw new Error('job insert returned no row');
    await submitVerdict(deps(), actor, await reload(intent.id), {
      jobId: job.id,
      role: SPEC_CRITIC_ROLE,
      decision: 'approve',
    });
    return reload(intent.id);
  };

  it('requires a session', async () => {
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/intents/00000000-0000-4000-8000-000000000001',
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'AUTH_REQUIRED' });
  });

  it('rejects a malformed intent id with VALIDATION', async () => {
    const { editor } = await setupProject();
    const response = await call(editor.headers, 'POST', '/api/intents/not-a-uuid/messages', {
      body: 'Hi',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'VALIDATION' });
  });

  it('lets an editor create and message an intent while a viewer can only read it', async () => {
    const { editor, viewer } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers);
    expect(intent.status).toBe('draft');

    const blocked = await call(viewer.headers, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'Hi',
    });
    expect(blocked.statusCode).toBe(403);

    const posted = await call(editor.headers, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'Hi',
    });
    expect(posted.statusCode).toBe(201);
    expect(posted.json()).toMatchObject({ intentId: intent.id, role: 'user', body: 'Hi' });

    const detail = await call(viewer.headers, 'GET', `/api/intents/${intent.id}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      intent: { id: intent.id, status: 'draft' },
      card: null,
      openEscalations: [],
    });
  });

  it('returns the submitted intent card in the detail read', async () => {
    const { editor, viewer, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Intent card',
      statement: 'Expose the intent card through the detail read',
      priority: 'normal',
    });
    await submitIntentCard(deps(), actorOf(editor.user), created, INTENT_CARD);

    const detail = await call(viewer.headers, 'GET', `/api/intents/${created.id}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      intent: { id: created.id, status: 'clarifying' },
      card: INTENT_CARD,
      openEscalations: [],
    });
  });

  it('exposes the workflow id on the intent detail', async () => {
    const { editor, viewer, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Workflow id',
      statement: 'Expose the stored workflow id',
      priority: 'normal',
    });
    await harness.db.update(intents).set({ workflowId: 'delivery' }).where(eq(intents.id, created.id));
    const detail = await call(viewer.headers, 'GET', `/api/intents/${created.id}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json<{ intent: { workflowId: string | null } }>().intent.workflowId).toBe('delivery');

    const draft = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Draft workflow',
      statement: 'A draft intent has no workflow yet',
      priority: 'normal',
    });
    const draftDetail = await call(viewer.headers, 'GET', `/api/intents/${draft.id}`);
    expect(draftDetail.json<{ intent: { workflowId: string | null } }>().intent.workflowId).toBeNull();
  });

  it('returns a null card for a stored card that predates the required fields', async () => {
    const { editor, viewer, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Legacy card',
      statement: 'A stored card predates the new fields',
      priority: 'normal',
    });
    await harness.db.insert(artifacts).values({
      intentId: created.id,
      kind: 'intent_card',
      uri: `intent://${created.id}/intent_card`,
      meta: {
        objective: 'Ship the fix',
        users: ['operators'],
        jobs: ['report a failure'],
        inScope: ['the failing endpoint'],
        outOfScope: ['the redesign'],
        constraints: ['control plane only'],
        successSignals: ['no 500'],
        assumptions: ['Postgres is up'],
        risks: ['the fix regresses'],
        openQuestions: [],
      },
    });
    const detail = await call(viewer.headers, 'GET', `/api/intents/${created.id}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json<{ card: unknown }>().card).toBeNull();
  });

  it('answers an escalation and returns the accepted decision', async () => {
    const { owner, editor, project } = await setupProject();
    const intent = await clarified(project.id, actorOf(owner.user));
    const escalation = await escalate(deps(), actorOf(owner.user), intent, ESCALATION);

    const response = await call(editor.headers, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: escalation.id,
      optionId: 'cli',
      note: 'Until DSH is installed',
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      escalation: { status: string };
      decision: { status: string; answer: string };
    }>();
    expect(body.escalation.status).toBe('answered');
    expect(body.decision.status).toBe('accepted');
    expect(body.decision.answer).toBe('Generic CLI');

    const again = await call(editor.headers, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: escalation.id,
      optionId: 'dsh',
    });
    expect(again.statusCode).toBe(409);
  }, 40_000);

  it('answers an expired escalation with 410 ESCALATION_EXPIRED', async () => {
    const { owner, project } = await setupProject();
    const intent = await clarified(project.id, actorOf(owner.user));
    const escalation = await escalate(deps(), actorOf(owner.user), intent, ESCALATION);
    await harness.db
      .update(escalations)
      .set({ createdAt: new Date(Date.now() - 31 * 60 * 1000) })
      .where(eq(escalations.id, escalation.id));

    const response = await call(owner.headers, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: escalation.id,
      optionId: 'cli',
    });
    expect(response.statusCode).toBe(410);
    expect(response.json()).toMatchObject({ code: 'ESCALATION_EXPIRED' });
  });

  it('answers an escalation with a custom answer', async () => {
    const { owner, editor, project } = await setupProject();
    const intent = await clarified(project.id, actorOf(owner.user));
    const escalation = await escalate(deps(), actorOf(owner.user), intent, ESCALATION);

    const response = await call(editor.headers, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: escalation.id,
      customAnswer: 'SQLite с WAL',
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      escalation: { status: string };
      decision: { answer: string; alternatives: string[] };
    }>();
    expect(body.decision.answer).toBe('SQLite с WAL');
    expect(body.decision.alternatives).toEqual(['DSH', 'Generic CLI']);

    const [row] = await harness.db.select().from(escalations).where(eq(escalations.id, escalation.id));
    expect(row).toMatchObject({
      status: 'answered',
      answerOption: 'custom',
      answerCustom: 'SQLite с WAL',
      answeredBy: editor.user.id,
    });

    const detail = await call(editor.headers, 'GET', `/api/intents/${intent.id}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json<{ openEscalations: unknown[] }>().openEscalations).toHaveLength(0);
  }, 40_000);

  it('rejects an answer that is not exactly one choice', async () => {
    const { owner, editor, project } = await setupProject();
    const intent = await clarified(project.id, actorOf(owner.user));
    const escalation = await escalate(deps(), actorOf(owner.user), intent, ESCALATION);

    const rejections: readonly {
      readonly name: string;
      readonly payload: Record<string, unknown>;
      readonly status: number;
      readonly code: string;
    }[] = [
      {
        name: 'both choices',
        payload: { escalationId: escalation.id, optionId: 'dsh', customAnswer: 'SQLite с WAL' },
        status: 400,
        code: 'VALIDATION',
      },
      {
        name: 'neither choice',
        payload: { escalationId: escalation.id },
        status: 400,
        code: 'VALIDATION',
      },
      {
        name: 'a blank custom answer',
        payload: { escalationId: escalation.id, customAnswer: ' ' },
        status: 400,
        code: 'VALIDATION',
      },
      {
        name: 'an unknown ready option',
        payload: { escalationId: escalation.id, optionId: 'nope' },
        status: 400,
        code: 'VALIDATION',
      },
    ];
    for (const rejection of rejections) {
      const response = await call(
        editor.headers,
        'POST',
        `/api/intents/${intent.id}/answer`,
        rejection.payload,
      );
      expect(response.statusCode, rejection.name).toBe(rejection.status);
      expect(response.json(), rejection.name).toMatchObject({ code: rejection.code });
    }
    const [stillOpen] = await harness.db.select().from(escalations).where(eq(escalations.id, escalation.id));
    expect(stillOpen?.status).toBe('open');
    expect(await harness.db.select().from(decisions).where(eq(decisions.intentId, intent.id))).toHaveLength(0);

    const otherIntent = await clarified(project.id, actorOf(owner.user));
    const foreign = await escalate(deps(), actorOf(owner.user), otherIntent, ESCALATION);
    const notFound = await call(editor.headers, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: foreign.id,
      optionId: 'dsh',
    });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json()).toMatchObject({ code: 'NOT_FOUND' });
    const [foreignRow] = await harness.db.select().from(escalations).where(eq(escalations.id, foreign.id));
    expect(foreignRow?.status).toBe('open');
    expect(await harness.db.select().from(decisions).where(eq(decisions.intentId, otherIntent.id))).toHaveLength(0);

    const answered = await call(editor.headers, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: escalation.id,
      optionId: 'dsh',
    });
    expect(answered.statusCode).toBe(200);
    expect(await harness.db.select().from(decisions).where(eq(decisions.intentId, intent.id))).toHaveLength(1);
    const conflict = await call(editor.headers, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: escalation.id,
      customAnswer: 'SQLite с WAL',
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ code: 'CONFLICT' });
    expect(await harness.db.select().from(decisions).where(eq(decisions.intentId, intent.id))).toHaveLength(1);
  }, 40_000);

  it('returns the author of a posted message and null for a legacy one', async () => {
    const { editor, project } = await setupProject();
    const intent = await clarified(project.id, actorOf(editor.user));

    const posted = await call(editor.headers, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'A message with an author',
    });
    expect(posted.statusCode).toBe(201);
    const message = posted.json<{
      id: string;
      role: string;
      body: string;
      author: { userId: string; name: string; avatarUrl: string | null } | null;
    }>();
    expect(message.author).toEqual({
      userId: editor.user.id,
      name: editor.user.name,
      avatarUrl: null,
    });
    expect(message).toMatchObject({ role: 'user', body: 'A message with an author' });

    const [legacy] = await harness.db
      .insert(intentMessages)
      .values({ intentId: intent.id, role: 'user', body: 'Written before authors existed' })
      .returning();
    const [assistant] = await harness.db
      .insert(intentMessages)
      .values({ intentId: intent.id, role: 'assistant', body: 'Intentra replied' })
      .returning();
    if (!legacy || !assistant) throw new Error('message insert returned no row');

    const history = await call(editor.headers, 'GET', `/api/intents/${intent.id}/messages`);
    expect(history.statusCode).toBe(200);
    const items = history.json<{
      items: { id: string; role: string; body: string; author: unknown }[];
    }>().items;
    const legacyItem = items.find((item) => item.id === legacy.id);
    const assistantItem = items.find((item) => item.id === assistant.id);
    expect(legacyItem).toMatchObject({ role: 'user', body: 'Written before authors existed', author: null });
    expect(assistantItem).toMatchObject({ role: 'assistant', body: 'Intentra replied', author: null });
  });

  it('derives the participants from the creator, answers and office messages', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner One' });
    const answerer = await seedUser(harness.db, { name: 'Ada Lovelace' });
    const writer = await seedUser(harness.db, { name: 'Grace Hopper' });
    const idle = await seedUser(harness.db, { name: 'Zoe Idle' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    await addWorkspaceMember(harness.db, project.workspaceId, answerer.id, 'editor');
    await addWorkspaceMember(harness.db, project.workspaceId, writer.id, 'editor');
    await addWorkspaceMember(harness.db, project.workspaceId, idle.id, 'viewer');
    const headersOf = async (user: UserRow): Promise<Session['headers']> =>
      authCookie(await seedSession(harness.db, user.id));
    const ownerHeaders = await headersOf(owner);
    const answererHeaders = await headersOf(answerer);
    const writerHeaders = await headersOf(writer);

    const created = await createIntentThroughApi(ownerHeaders);
    const intent = await reload(created.id);
    const escalation = await escalate(deps(), actorOf(owner), intent, ESCALATION);
    const answered = await call(answererHeaders, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: escalation.id,
      optionId: 'dsh',
    });
    expect(answered.statusCode).toBe(200);
    const written = await call(writerHeaders, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'The queue is checked',
    });
    expect(written.statusCode).toBe(201);

    const detail = await call(ownerHeaders, 'GET', `/api/intents/${intent.id}`);
    expect(detail.statusCode).toBe(200);
    const participants = detail.json<{
      participants: { userId: string; name: string; avatarUrl: string | null; role: string }[];
    }>().participants;
    expect(participants).toHaveLength(3);
    expect(participants[0]).toEqual({
      userId: owner.id,
      name: 'Owner One',
      avatarUrl: null,
      role: 'owner',
    });
    expect(participants[1]).toEqual({
      userId: answerer.id,
      name: 'Ada Lovelace',
      avatarUrl: null,
      role: 'participant',
    });
    expect(participants[2]).toEqual({
      userId: writer.id,
      name: 'Grace Hopper',
      avatarUrl: null,
      role: 'participant',
    });
    expect(participants.some((participant) => participant.userId === idle.id)).toBe(false);
    expect(new Set(participants.map((participant) => participant.userId)).size).toBe(3);

    // A user who answered and wrote is one participant: the second answer adds no entry.
    const second = await escalate(deps(), actorOf(owner), await reload(intent.id), {
      ...ESCALATION,
      question: 'Which storage backs the queue?',
    });
    const secondAnswer = await call(writerHeaders, 'POST', `/api/intents/${intent.id}/answer`, {
      escalationId: second.id,
      optionId: 'cli',
    });
    expect(secondAnswer.statusCode).toBe(200);
    const again = await call(ownerHeaders, 'GET', `/api/intents/${intent.id}`);
    const repeated = again.json<{ participants: unknown[] }>().participants;
    expect(repeated).toHaveLength(3);
  }, 40_000);

  it('cancels, accepts and reworks an intent', async () => {
    const { owner, editor, project } = await setupProject();
    const actor = actorOf(owner.user);

    const draft = await createIntentThroughApi(editor.headers, 'Cancelled');
    const cancelled = await call(editor.headers, 'POST', `/api/intents/${draft.id}/cancel`);
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json()).toMatchObject({ status: 'cancelled' });
    const twice = await call(editor.headers, 'POST', `/api/intents/${draft.id}/cancel`);
    expect(twice.statusCode).toBe(409);

    const acceptedIntent = await critiqued(project.id, actor);
    await submitPlan(deps(), actor, acceptedIntent, PLAN);
    let current = await reload(acceptedIntent.id);
    for (const next of ['building', 'verifying', 'awaiting_acceptance'] as const) {
      current = await transitionIntent(deps(), actor, current, next);
    }
    const acceptanceBlocked = await call(editor.headers, 'POST', `/api/intents/${current.id}/accept`);
    expect(acceptanceBlocked.statusCode).toBe(403);
    const accepted = await call(owner.headers, 'POST', `/api/intents/${current.id}/accept`);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toMatchObject({ status: 'accepted' });
    expect(accepted.json<{ acceptedAt: string | null }>().acceptedAt).not.toBeNull();

    const reworkIntent = await critiqued(project.id, actor);
    let reworkCurrent = reworkIntent;
    for (const next of ['planned', 'building', 'verifying', 'awaiting_acceptance'] as const) {
      reworkCurrent = await transitionIntent(deps(), actor, reworkCurrent, next);
    }
    const reworkBlocked = await call(editor.headers, 'POST', `/api/intents/${reworkCurrent.id}/rework`, {
      reason: 'The diff summary is missing',
    });
    expect(reworkBlocked.statusCode).toBe(403);
    const reworked = await call(owner.headers, 'POST', `/api/intents/${reworkCurrent.id}/rework`, {
      reason: 'The diff summary is missing',
    });
    expect(reworked.statusCode).toBe(200);
    expect(reworked.json()).toMatchObject({ status: 'building' });
  });

  it('serves the spec bundle, findings, plan, jobs and evidence', async () => {
    const { owner, editor, project } = await setupProject();
    const actor = actorOf(owner.user);
    const intent = await clarified(project.id, actor);
    const submission = await submitSpec(deps(), actor, intent, { bodyMd: VALID_SPEC });
    const [job] = await harness.db
      .insert(jobs)
      .values({ intentId: intent.id, runtime: 'test' })
      .returning();
    if (!job) throw new Error('job insert returned no row');
    await submitFindings(deps(), actor, intent, {
      role: SPEC_CRITIC_ROLE,
      jobId: job.id,
      findings: [{ class: 'ambiguous', severity: 'nit', requirement: 'Tighten AC-1 wording' }],
    });
    await submitVerdict(deps(), actor, await reload(intent.id), {
      jobId: job.id,
      role: SPEC_CRITIC_ROLE,
      decision: 'approve',
    });
    await submitPlan(deps(), actor, await reload(intent.id), PLAN);

    const spec = await call(editor.headers, 'GET', `/api/intents/${intent.id}/spec`);
    expect(spec.statusCode).toBe(200);
    expect(spec.json<{ spec: { sha256: string } }>().spec.sha256).toBe(submission.spec.sha256);

    const findingList = await call(editor.headers, 'GET', `/api/intents/${intent.id}/findings`);
    expect(findingList.statusCode).toBe(200);
    expect(findingList.json<{ items: unknown[] }>().items).toHaveLength(1);

    const plan = await call(editor.headers, 'GET', `/api/intents/${intent.id}/plan`);
    expect(plan.statusCode).toBe(200);
    expect(plan.json()).toEqual(PLAN);

    const jobList = await call(editor.headers, 'GET', `/api/intents/${intent.id}/jobs`);
    expect(jobList.statusCode).toBe(200);
    expect(jobList.json<{ items: unknown[] }>().items).toHaveLength(1);

    const evidence = await call(editor.headers, 'GET', `/api/intents/${intent.id}/evidence`);
    expect(evidence.statusCode).toBe(200);
    const pack = evidence.json<{ findings: unknown[]; verdicts: unknown[] }>();
    expect(pack.findings).toHaveLength(1);
    expect(pack.verdicts).toHaveLength(1);

    const fresh = await createIntentThroughApi(editor.headers, 'No spec yet');
    expect((await call(editor.headers, 'GET', `/api/intents/${fresh.id}/spec`)).statusCode).toBe(404);
    expect((await call(editor.headers, 'GET', `/api/intents/${fresh.id}/plan`)).statusCode).toBe(404);
    expect((await call(editor.headers, 'GET', `/api/intents/${fresh.id}/findings`)).statusCode).toBe(200);
    expect((await call(editor.headers, 'GET', `/api/intents/${fresh.id}/evidence`)).statusCode).toBe(200);
  });

  it('pages the project intent list and hides it from a non-member', async () => {
    const { owner, editor, project } = await setupProject();
    const actor = actorOf(owner.user);
    for (const title of ['alpha', 'bravo', 'charlie']) {
      await createIntent(deps(), actor, { projectId: project.id, title, statement: title, priority: 'normal' });
    }
    const first = await call(editor.headers, 'GET', '/api/projects/acme/intents?limit=2');
    expect(first.statusCode).toBe(200);
    const firstPage = first.json<{ items: { title: string }[]; nextCursor: string | null }>();
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();
    const second = await call(
      editor.headers,
      'GET',
      `/api/projects/acme/intents?limit=2&cursor=${encodeURIComponent(firstPage.nextCursor ?? '')}`,
    );
    expect(second.json<{ items: unknown[] }>().items).toHaveLength(1);

    const outsider = await session();
    const forbidden = await call(outsider.headers, 'GET', '/api/projects/acme/intents');
    expect(forbidden.statusCode).toBe(403);
  });

  it('denies a non-member admin intent detail and messages', async () => {
    const { owner, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(owner.user), {
      projectId: project.id,
      title: 'Hidden intent',
      statement: 'Only the project members may read this.',
      priority: 'normal',
    });
    const admin = await seedUser(harness.db, { isAdmin: true, name: 'Admin' });
    const adminHeaders = authCookie(await seedSession(harness.db, admin.id));

    const detail = await call(adminHeaders, 'GET', `/api/intents/${created.id}`);
    expect(detail.statusCode).toBe(403);
    expect(detail.json()).toMatchObject({ code: 'FORBIDDEN' });
    const messages = await call(adminHeaders, 'GET', `/api/intents/${created.id}/messages`);
    expect(messages.statusCode).toBe(403);
    expect(messages.json()).toMatchObject({ code: 'FORBIDDEN' });
    const retry = await call(adminHeaders, 'POST', `/api/intents/${created.id}/retry`);
    expect(retry.statusCode).toBe(404);
    expect(retry.json()).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('publishes an intent.updated event to the shared bus', async () => {
    const { editor, project } = await setupProject();
    const seen: { type: string; projectId: string | null }[] = [];
    harness.events.subscribe((event) => seen.push({ type: event.type, projectId: event.projectId }));
    await createIntentThroughApi(editor.headers);
    expect(seen).toEqual(expect.arrayContaining([{ type: 'intent.updated', projectId: project.id }]));
  });

  it('creates a draft intent with one opening discuss job and no user message', async () => {
    const { editor } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers);
    expect(intent.status).toBe('draft');
    const jobRows = await harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id));
    expect(jobRows).toHaveLength(1);
    const job = jobRows[0];
    if (job === undefined) throw new Error('the opening discuss job is missing');
    expect(job.stageId).toBeNull();
    expect(job.status).toBe('queued');
    const payload = jobPayloadOf(job);
    expect(payload.kind).toBe('discuss');
    expect(payload.replyToMessageId).toBeUndefined();
    expect(payload.prompt).toContain('discussion mode (opening)');
    expect(payload.prompt).toContain('## Current scope');
    expect(payload.prompt).not.toContain('Какие проекты затронуть?');
    expect(payload.prompt).toContain(
      'The current scope is already set: do not ask the scope question again.',
    );
    expect(
      await harness.db.select().from(intentMessages).where(eq(intentMessages.intentId, intent.id)),
    ).toHaveLength(0);
    expect(
      await harness.db.select().from(stages).where(eq(stages.intentId, intent.id)),
    ).toHaveLength(0);
  });

  it('refreshes the queued opening job in place when a message arrives before it starts', async () => {
    const { editor } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers);
    const [opening] = await harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id));
    if (opening === undefined) throw new Error('the opening discuss job is missing');

    const posted = await call(editor.headers, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'Which queue should back the front office?',
    });
    expect(posted.statusCode).toBe(201);
    const messageId = posted.json<{ id: string }>().id;
    const jobRows = await harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id));
    expect(jobRows).toHaveLength(1);
    const refreshed = jobRows[0];
    if (refreshed === undefined) throw new Error('the refreshed discuss job is missing');
    expect(refreshed.id).toBe(opening.id);
    expect(refreshed.stageId).toBeNull();
    expect(refreshed.status).toBe('queued');
    const payload = jobPayloadOf(refreshed);
    expect(payload.kind).toBe('discuss');
    expect(payload.replyToMessageId).toBe(messageId);
    expect(payload.prompt).toContain('Mode: answer');
    expect(payload.prompt).toContain('Which queue should back the front office?');
    expect(payload.prompt).not.toContain('Mode: opening');
    expect(
      await harness.db.select().from(intentMessages).where(eq(intentMessages.intentId, intent.id)),
    ).toHaveLength(1);
  });

  it('creates an intent with an explicit priority and an omitted one as normal', async () => {
    const { editor } = await setupProject();
    const explicit = await call(editor.headers, 'POST', '/api/projects/acme/intents', {
      title: 'Priority intent',
      statement: 'An urgent intent is served first',
      priority: 'high',
    });
    expect(explicit.statusCode).toBe(201);
    expect(explicit.json()).toMatchObject({ priority: 'high' });
    expect((await reload(explicit.json<{ id: string }>().id)).priority).toBe('high');

    const omitted = await call(editor.headers, 'POST', '/api/projects/acme/intents', {
      title: 'Default priority',
      statement: 'An omitted priority is normal',
    });
    expect(omitted.statusCode).toBe(201);
    expect(omitted.json()).toMatchObject({ priority: 'normal' });
    expect((await reload(omitted.json<{ id: string }>().id)).priority).toBe('normal');
  });

  it('round-trips a priority and the author through create, list and patch', async () => {
    const { editor } = await setupProject();
    const created = await call(editor.headers, 'POST', '/api/projects/acme/intents', {
      title: 'Priority round trip',
      statement: 'The list carries the priority and its author',
      priority: 'urgent',
    });
    expect(created.statusCode).toBe(201);
    const id = created.json<{ id: string }>().id;

    type Listed = {
      items: Array<{
        id: string;
        priority: string;
        author: { userId: string; name: string; avatarUrl: string | null };
      }>;
    };
    const list = async (): Promise<Listed> =>
      (await call(editor.headers, 'GET', '/api/intents?project=acme')).json<Listed>();

    const afterCreate = (await list()).items.find((entry) => entry.id === id);
    expect(afterCreate?.priority).toBe('urgent');
    expect(afterCreate?.author).toEqual({
      userId: editor.user.id,
      name: editor.user.name,
      avatarUrl: null,
    });

    const patched = await call(editor.headers, 'PATCH', `/api/intents/${id}`, {
      priority: 'low',
    });
    expect(patched.statusCode).toBe(200);
    expect((await list()).items.find((entry) => entry.id === id)?.priority).toBe('low');
  });

  it('changes the priority of an intent and records the audit and the event', async () => {
    const { editor, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Raise the priority',
      statement: 'The queue serves this intent before normal ones',
      priority: 'normal',
    });
    const seen: { type: string; data?: Record<string, unknown> }[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event));

    const response = await call(editor.headers, 'PATCH', `/api/intents/${created.id}`, {
      priority: 'urgent',
    });
    unsubscribe();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: created.id, priority: 'urgent' });
    expect((await reload(created.id)).priority).toBe('urgent');

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'intent.priority'));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorId: editor.user.id,
      target: created.id,
      meta: { previous: 'normal', priority: 'urgent' },
    });
    expect(
      seen.filter((event) => event.type === 'intent.updated' && event.data?.['id'] === created.id),
    ).toHaveLength(1);
  });

  it('changes the priority of a terminal intent', async () => {
    const { editor, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Accepted priority',
      statement: 'A terminal intent still accepts a priority change',
      priority: 'normal',
    });
    await harness.db.update(intents).set({ status: 'accepted' }).where(eq(intents.id, created.id));

    const response = await call(editor.headers, 'PATCH', `/api/intents/${created.id}`, {
      priority: 'low',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'accepted', priority: 'low' });
    expect((await reload(created.id)).priority).toBe('low');
  });

  it('refuses a priority change from a viewer, a demoted author and a non-member', async () => {
    const { editor, viewer, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Guarded priority',
      statement: 'Only a project editor changes the priority',
      priority: 'normal',
    });
    const demoted = await createIntent(deps(), actorOf(viewer.user), {
      projectId: project.id,
      title: 'Demoted author',
      statement: 'The author is now a viewer',
      priority: 'normal',
    });
    expect(demoted.createdBy).toBe(viewer.user.id);
    const outsider = await session();

    for (const headers of [viewer.headers, outsider.headers]) {
      const response = await call(headers, 'PATCH', `/api/intents/${created.id}`, {
        priority: 'urgent',
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: 'FORBIDDEN' });
    }
    const demotedResponse = await call(viewer.headers, 'PATCH', `/api/intents/${demoted.id}`, {
      priority: 'urgent',
    });
    expect(demotedResponse.statusCode).toBe(403);
    expect(demotedResponse.json()).toMatchObject({ code: 'FORBIDDEN' });
    expect((await reload(created.id)).priority).toBe('normal');
    expect((await reload(demoted.id)).priority).toBe('normal');
  });

  it('rejects a priority change without a valid priority', async () => {
    const { editor, project } = await setupProject();
    const created = await createIntent(deps(), actorOf(editor.user), {
      projectId: project.id,
      title: 'Invalid priority',
      statement: 'The body must carry one of the four levels',
      priority: 'normal',
    });

    for (const payload of [{}, { priority: 'critical' }]) {
      const response = await call(editor.headers, 'PATCH', `/api/intents/${created.id}`, payload);
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'VALIDATION' });
    }
    expect((await reload(created.id)).priority).toBe('normal');
  });

  it('starts the intake stage and cancels the queued discuss job', async () => {
    const { editor } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers);
    const posted = await call(editor.headers, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'Which queue do we use?',
    });
    expect(posted.statusCode).toBe(201);

    const started = await call(editor.headers, 'POST', `/api/intents/${intent.id}/start`);
    expect(started.statusCode).toBe(200);
    expect(started.json()).toMatchObject({ status: 'draft' });

    const stageRows = await harness.db.select().from(stages).where(eq(stages.intentId, intent.id));
    expect(stageRows).toHaveLength(1);
    expect(stageRows[0]).toMatchObject({ kind: 'intake', status: 'running' });

    const jobRows = await harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id));
    expect(jobRows).toHaveLength(2);
    const discuss = jobRows.find((job) => job.stageId === null);
    expect(discuss?.status).toBe('cancelled');
    const intake = jobRows.find((job) => job.stageId !== null);
    expect(intake?.status).toBe('queued');

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'intent.start'));
    expect(audits).toHaveLength(1);
  });

  it('refuses a second start with 409', async () => {
    const { editor } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers);
    const posted = await call(editor.headers, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'Which queue do we use?',
    });
    expect(posted.statusCode).toBe(201);
    expect((await call(editor.headers, 'POST', `/api/intents/${intent.id}/start`)).statusCode).toBe(200);

    const second = await call(editor.headers, 'POST', `/api/intents/${intent.id}/start`);
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ code: 'CONFLICT' });
    expect(await harness.db.select().from(stages).where(eq(stages.intentId, intent.id))).toHaveLength(1);
    expect(await harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id))).toHaveLength(2);
  });

  it('drops the intent with a recorded reason and cancels its jobs', async () => {
    const { editor } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers);
    const posted = await call(editor.headers, 'POST', `/api/intents/${intent.id}/messages`, {
      body: 'Which queue do we use?',
    });
    expect(posted.statusCode).toBe(201);

    const dropped = await call(editor.headers, 'POST', `/api/intents/${intent.id}/drop`, {
      reason: 'No budget this quarter',
    });
    expect(dropped.statusCode).toBe(200);
    expect(dropped.json()).toMatchObject({ status: 'dropped' });
    const [discuss] = await harness.db.select().from(jobs).where(eq(jobs.intentId, intent.id));
    expect(discuss?.status).toBe('cancelled');

    const decisionRows = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.intentId, intent.id));
    expect(decisionRows).toHaveLength(1);
    expect(decisionRows[0]).toMatchObject({
      question: 'Why was intent "Intent-driven flow" dropped?',
      answer: 'No budget this quarter',
      status: 'accepted',
      intentId: intent.id,
    });
    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'intent.drop'));
    expect(audits).toHaveLength(1);
    expect(audits[0]?.meta).toMatchObject({ reason: 'No budget this quarter' });
  });

  it('refuses to drop an accepted intent', async () => {
    const { owner, editor, project } = await setupProject();
    const actor = actorOf(owner.user);
    const acceptedIntent = await critiqued(project.id, actor);
    await submitPlan(deps(), actor, acceptedIntent, PLAN);
    let current = await reload(acceptedIntent.id);
    for (const next of ['building', 'verifying', 'awaiting_acceptance'] as const) {
      current = await transitionIntent(deps(), actor, current, next);
    }
    const accepted = await call(owner.headers, 'POST', `/api/intents/${current.id}/accept`);
    expect(accepted.statusCode).toBe(200);

    const dropped = await call(editor.headers, 'POST', `/api/intents/${current.id}/drop`, {
      reason: 'too late',
    });
    expect(dropped.statusCode).toBe(409);
    expect(dropped.json()).toMatchObject({ code: 'CONFLICT' });
    expect((await reload(current.id)).status).toBe('accepted');
    expect(
      await harness.db.select().from(decisions).where(eq(decisions.intentId, current.id)),
    ).toHaveLength(0);
    expect(
      await harness.db.select().from(auditLog).where(eq(auditLog.action, 'intent.drop')),
    ).toHaveLength(0);
  });

  it('pauses and continues an intent without touching its queue', async () => {
    const { editor, viewer } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers, 'Pausable');
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId: intent.id, kind: 'intake', status: 'running', startedAt: new Date() })
      .returning();
    if (stage === undefined) throw new Error('stage insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({ intentId: intent.id, stageId: stage.id, runtime: 'test', status: 'queued' })
      .returning();
    if (job === undefined) throw new Error('job insert returned no row');

    const seen: string[] = [];
    harness.events.subscribe((event) => {
      if (event.type === 'intent.updated') seen.push(event.type);
    });

    const paused = await call(editor.headers, 'POST', `/api/intents/${intent.id}/pause`);
    expect(paused.statusCode).toBe(200);
    const pausedAt = paused.json<{ pausedAt: string | null }>().pausedAt;
    expect(pausedAt).not.toBeNull();
    expect(seen).toContain('intent.updated');

    const detail = await call(viewer.headers, 'GET', `/api/intents/${intent.id}`);
    expect(detail.json<{ intent: { pausedAt: string | null } }>().intent.pausedAt).toBe(pausedAt);

    // A pause offers nothing new and cancels nothing: the queued job is still queued.
    const [waiting] = await harness.db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(waiting?.status).toBe('queued');

    expect((await call(editor.headers, 'POST', `/api/intents/${intent.id}/pause`)).statusCode).toBe(409);
    expect((await call(viewer.headers, 'POST', `/api/intents/${intent.id}/pause`)).statusCode).toBe(403);
    expect((await call(viewer.headers, 'POST', `/api/intents/${intent.id}/resume`)).statusCode).toBe(403);

    const resumed = await call(editor.headers, 'POST', `/api/intents/${intent.id}/resume`);
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json<{ pausedAt: string | null }>().pausedAt).toBeNull();
    expect((await call(editor.headers, 'POST', `/api/intents/${intent.id}/resume`)).statusCode).toBe(409);

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.target, intent.id), eq(auditLog.actorId, editor.user.id)));
    expect(audits.filter((row) => row.action === 'intent.pause')).toHaveLength(1);
    expect(audits.filter((row) => row.action === 'intent.resume')).toHaveLength(1);
  });

  it('refuses to pause a terminal intent', async () => {
    const { editor } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers, 'Cancelled before pause');
    expect((await call(editor.headers, 'POST', `/api/intents/${intent.id}/cancel`)).statusCode).toBe(200);

    const paused = await call(editor.headers, 'POST', `/api/intents/${intent.id}/pause`);
    expect(paused.statusCode).toBe(409);
    const resumed = await call(editor.headers, 'POST', `/api/intents/${intent.id}/resume`);
    expect(resumed.statusCode).toBe(409);
  });

  it('clears the pause when a paused intent becomes terminal', async () => {
    const { editor, viewer } = await setupProject();
    const intent = await createIntentThroughApi(editor.headers, 'Cancelled while paused');
    expect((await call(editor.headers, 'POST', `/api/intents/${intent.id}/pause`)).statusCode).toBe(200);

    const cancelled = await call(editor.headers, 'POST', `/api/intents/${intent.id}/cancel`);
    expect(cancelled.statusCode).toBe(200);
    // A terminal intent cannot be paused: the shell must not show «На паузе» next to «Отменено»,
    // and no resume is left dangling.
    expect(cancelled.json<{ pausedAt: string | null }>().pausedAt).toBeNull();
    const detail = await call(viewer.headers, 'GET', `/api/intents/${intent.id}`);
    expect(detail.json<{ intent: { pausedAt: string | null } }>().intent.pausedAt).toBeNull();
  });
});
