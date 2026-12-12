import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { desc, eq } from 'drizzle-orm';
import type { CreateEscalationInput, IntentCard } from '@intentra/contracts';
import { IntentCardSchema } from '@intentra/contracts';
import {
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedUser,
  type Harness,
} from './harness.js';
import { INTENT_CARD } from './fixtures.js';
import { auditLog, decisions, escalations, intentMessages, intents, jobs } from '../src/db/schema.js';
import {
  answerEscalation,
  createIntent,
  escalate,
  expireDueEscalations,
  postMessage,
  submitIntentCard,
  type Actor,
  type IntentDeps,
} from '../src/intents/service.js';
import { resolveDecision } from '../src/intents/decisions.js';
import { readArtifactMeta, writeArtifact } from '../src/intents/artifacts.js';
import { startSpec } from '../src/orchestrator/flow.js';
import type { OrchestratorDeps } from '../src/orchestrator/jobs.js';
import { createLogger } from '../src/logger.js';

const CARD_INPUT: CreateEscalationInput = {
  stage: 'intake',
  question: 'Which runtime executes the agent jobs?',
  context: 'Greenfield: no memory, no code, and the choice fixes the protocol.',
  trigger: 'E1',
  options: [
    { id: 'dsh', label: 'DSH', meaning: 'The DeepSeek Harness runtime' },
    { id: 'cli', label: 'Generic CLI', meaning: 'Any CLI behind an adapter' },
  ],
  recommendation: 'dsh',
  defaultOption: 'dsh',
};

describe.skipIf(!hasDatabase)('intent services', () => {
  let harness: Harness;
  let actor: Actor;
  let projectId: string;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
    const user = await seedUser(harness.db);
    const project = await seedProject(harness.db, user.id, 'acme');
    actor = { kind: 'user', id: user.id };
    projectId = project.id;
  });

  const deps = (): IntentDeps => ({
    db: harness.db,
    events: harness.events,
    memory: harness.memory,
    now: () => new Date(),
  });

  const orchestratorDeps = (): OrchestratorDeps => ({
    ...deps(),
    logger: createLogger('silent'),
  });

  const newIntent = () =>
    createIntent(deps(), actor, {
      projectId,
      title: 'Intent-driven flow',
      statement: 'Turn intent conversations into reviewed specs',
      priority: 'normal',
    });

  it('creates an intent in draft and keeps it draft on the first message', async () => {
    const seen: string[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event.type));
    const intent = await newIntent();
    expect(intent.status).toBe('draft');

    const { message, intent: updated } = await postMessage(deps(), actor, intent, { body: 'Hello' });
    expect(updated.status).toBe('draft');
    expect(message.role).toBe('user');
    expect(message.body).toBe('Hello');

    const stored = await harness.db.select().from(intentMessages).where(eq(intentMessages.intentId, intent.id));
    expect(stored.map((row) => row.body)).toEqual(['Hello']);
    expect(seen).toContain('intent.updated');
    const audits = await harness.db.select().from(auditLog).where(eq(auditLog.action, 'intent.transition'));
    expect(audits).toHaveLength(0);
    unsubscribe();
  });

  it('stores the intent card as an artifact', async () => {
    const intent = await newIntent();
    const updated = await submitIntentCard(deps(), actor, intent, INTENT_CARD);
    expect(updated.status).toBe('clarifying');

    const meta = await readArtifactMeta(harness.db, intent.id, 'intent_card');
    expect(meta).toMatchObject({ objective: INTENT_CARD.objective, users: INTENT_CARD.users });
  });

  it('stores the intent workflow from the submitted card kind', async () => {
    const bugfix = await newIntent();
    const storedBugfix = await submitIntentCard(deps(), actor, bugfix, { ...INTENT_CARD, kind: 'bugfix' });
    expect(storedBugfix.workflowId).toBe('bugfix');

    const feature = await newIntent();
    const storedFeature = await submitIntentCard(deps(), actor, feature, { ...INTENT_CARD, kind: 'feature' });
    expect(storedFeature.workflowId).toBe('delivery');

    const omitted = await newIntent();
    const omittedKind = IntentCardSchema.parse({ ...INTENT_CARD, kind: undefined });
    expect(omittedKind.kind).toBe('feature');
    expect((await submitIntentCard(deps(), actor, omitted, omittedKind)).workflowId).toBe('delivery');

    const created = await newIntent();
    const clarified = (await postMessage(deps(), actor, created, { body: 'Hello' })).intent;
    const partial = IntentCardSchema.parse({
      ...INTENT_CARD,
      kind: 'feature',
      openQuestions: ['why?'],
    });
    const first = await submitIntentCard(deps(), actor, clarified, partial);
    expect(first.status).toBe('clarifying');
    expect(first.workflowId).toBe('delivery');

    const [reloaded] = await harness.db.select().from(intents).where(eq(intents.id, created.id)).limit(1);
    if (reloaded === undefined) throw new Error('intent reload returned no row');
    const final: IntentCard = { ...INTENT_CARD, kind: 'bugfix' };
    const updated = await submitIntentCard(deps(), actor, reloaded, final);
    expect(updated.status).toBe('clarifying');
    expect(updated.workflowId).toBe('bugfix');
  });

  it('starts the spec stage from a card stored before the required fields', async () => {
    const intent = await newIntent();
    const clarified = (await postMessage(deps(), actor, intent, { body: 'Hello' })).intent;
    await writeArtifact(harness.db, {
      intentId: clarified.id,
      kind: 'intent_card',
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
    await startSpec(orchestratorDeps(), clarified);
    const rows = await harness.db.select().from(jobs).where(eq(jobs.intentId, clarified.id));
    expect(rows.some((row) => row.payload['kind'] === 'spec')).toBe(true);
  });

  it('escalates a question, answers it and records an accepted decision', async () => {
    const seen: { type: string; data?: Record<string, unknown> }[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event));
    const intent = await newIntent();
    const escalation = await escalate(deps(), actor, intent, CARD_INPUT);
    expect(escalation.status).toBe('open');
    expect(escalation.options).toHaveLength(2);
    expect(escalation.batchId).toBe(escalation.id);
    expect(escalation.kind).toBe('decision');
    expect(escalation.position).toBe(0);

    const result = await answerEscalation(deps(), actor, intent, {
      escalationId: escalation.id,
      optionId: 'cli',
      note: 'Until DSH is installed',
    });
    expect(result.escalation.status).toBe('answered');
    expect(result.escalation.answerOption).toBe('cli');
    expect(result.decision.status).toBe('accepted');
    expect(result.decision.answer).toBe('Generic CLI');
    expect(result.escalation.decisionId).toBe(result.decision.id);
    expect(seen).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'question.batch_created',
          data: expect.objectContaining({
            batchId: escalation.id,
            questionIds: [escalation.id],
            intentId: intent.id,
          }),
        }),
        expect.objectContaining({
          type: 'question.batch_answered',
          data: expect.objectContaining({
            batchId: escalation.id,
            questionIds: [escalation.id],
            status: 'answered',
          }),
        }),
      ]),
    );
    expect(seen.some((event) => event.type === 'escalation.created')).toBe(false);
    expect(seen.some((event) => event.type === 'escalation.answered')).toBe(false);
    unsubscribe();

    const [stored] = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.id, escalation.id));
    expect(stored?.decisionId).toBe(result.decision.id);
    expect(stored?.answeredBy).toBe(actor.id);
  });

  it('rejects a repeated question but accepts any number of distinct escalations', async () => {
    const intent = await newIntent();
    await escalate(deps(), actor, intent, CARD_INPUT);
    await expect(
      escalate(deps(), actor, intent, { ...CARD_INPUT, options: CARD_INPUT.options, question: CARD_INPUT.question }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    for (const question of [
      'Which database stores sessions?',
      'Which CI runs the gates?',
      'Which queue carries runner jobs?',
    ]) {
      const escalation = await escalate(deps(), actor, intent, { ...CARD_INPUT, question });
      expect(escalation.status).toBe('open');
    }

    const rows = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intent.id));
    expect(rows).toHaveLength(4);
  });

  it('feeds an answered spec-critic question into the next spec writer prompt', async () => {
    const created = await newIntent();
    const clarified = (await postMessage(deps(), actor, created, { body: 'Hi' })).intent;
    await submitIntentCard(deps(), actor, clarified, INTENT_CARD);
    const question = await escalate(deps(), actor, clarified, {
      ...CARD_INPUT,
      stage: 'spec_critic',
      question: 'Must the spec require offline use?',
      options: [
        { id: 'yes', label: 'Works offline' },
        { id: 'no', label: 'Requires a connection' },
      ],
      recommendation: 'no',
      defaultOption: 'no',
    });

    await answerEscalation(deps(), actor, clarified, {
      escalationId: question.id,
      optionId: 'yes',
    });
    await startSpec(orchestratorDeps(), clarified);

    const [job] = await harness.db
      .select()
      .from(jobs)
      .where(eq(jobs.intentId, created.id))
      .orderBy(desc(jobs.createdAt))
      .limit(1);
    expect(JSON.stringify(job?.payload)).toContain(
      'Must the spec require offline use? -> Works offline',
    );
  });

  it('rejects a card whose default is not an option', async () => {
    const intent = await newIntent();
    await expect(
      escalate(deps(), actor, intent, { ...CARD_INPUT, defaultOption: 'ghost' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it.each([
    { name: 'a one-option card', options: [{ id: 'dsh', label: 'DSH' }], defaultOption: 'dsh' },
    {
      name: 'a five-option card',
      options: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, label: id })),
      defaultOption: 'a',
    },
  ])('rejects $name before writing an escalation', async ({ options, defaultOption }) => {
    const intent = await newIntent();
    await expect(
      escalate(deps(), actor, intent, {
        ...CARD_INPUT,
        options,
        recommendation: undefined,
        defaultOption,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const rows = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.intentId, intent.id));
    expect(rows).toHaveLength(0);
  });

  it('expires an overdue escalation to its default as a provisional decision and never asks again', async () => {
    const intent = await newIntent();
    const escalation = await escalate(deps(), actor, intent, CARD_INPUT);
    await harness.db
      .update(escalations)
      .set({ createdAt: new Date(Date.now() - 31 * 60 * 1000) })
      .where(eq(escalations.id, escalation.id));

    const expired = await expireDueEscalations(deps(), actor, intent);
    expect(expired.map((row) => row.id)).toEqual([escalation.id]);

    await expect(
      answerEscalation(deps(), actor, intent, { escalationId: escalation.id, optionId: 'cli' }),
    ).rejects.toMatchObject({ code: 'ESCALATION_EXPIRED' });

    const [stored] = await harness.db
      .select()
      .from(escalations)
      .where(eq(escalations.id, escalation.id));
    expect(stored?.status).toBe('expired');
    expect(stored?.answerOption).toBe('dsh');
    const [decision] = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.id, stored?.decisionId ?? ''));
    expect(decision?.status).toBe('provisional');
    expect(decision?.answer).toBe('DSH');

    await expect(escalate(deps(), actor, intent, CARD_INPUT)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('supersedes an accepted decision instead of editing it', async () => {
    const first = await resolveDecision(deps(), {
      projectId,
      intentId: null,
      question: 'Which database stores sessions?',
      answer: 'Postgres',
      status: 'accepted',
      authorKind: 'user',
      authorId: actor.id,
    });
    const second = await resolveDecision(deps(), {
      projectId,
      intentId: null,
      question: 'Which database stores sessions?',
      answer: 'SQLite',
      status: 'accepted',
      authorKind: 'user',
      authorId: actor.id,
    });
    expect(second.supersedesId).toBe(first.id);

    const rows = await harness.db.select().from(decisions);
    const old = rows.find((row) => row.id === first.id);
    expect(old?.status).toBe('superseded');
    expect(old?.answer).toBe('Postgres');
    expect(second.status).toBe('accepted');
  });

  it('promotes an assumption when an accepted answer arrives and keeps an accepted decision intact', async () => {
    const assumption = await resolveDecision(deps(), {
      projectId,
      intentId: null,
      question: 'Which runtime executes the agent jobs?',
      answer: 'Generic CLI',
      status: 'provisional',
      authorKind: 'system',
      authorId: 'system:assumption',
    });
    const accepted = await resolveDecision(deps(), {
      projectId,
      intentId: null,
      question: 'Which runtime executes the agent jobs?',
      answer: 'DSH',
      status: 'accepted',
      authorKind: 'user',
      authorId: actor.id,
    });
    expect(accepted.supersedesId).toBe(assumption.id);

    const later = await resolveDecision(deps(), {
      projectId,
      intentId: null,
      question: 'Which runtime executes the agent jobs?',
      answer: 'Something else',
      status: 'provisional',
      authorKind: 'system',
      authorId: 'system:assumption',
    });
    expect(later.id).toBe(accepted.id);

    const [storedAssumption] = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.id, assumption.id));
    expect(storedAssumption?.status).toBe('superseded');
    const [storedAccepted] = await harness.db
      .select()
      .from(decisions)
      .where(eq(decisions.id, accepted.id));
    expect(storedAccepted?.status).toBe('accepted');
  });

  it('audits intent creation with the acting user', async () => {
    const intent = await newIntent();
    const prioritized = await createIntent(deps(), actor, {
      projectId,
      title: 'Urgent intent',
      statement: 'A priority chosen at creation is audited',
      priority: 'high',
    });
    const audits = await harness.db.select().from(auditLog).where(eq(auditLog.action, 'intent.create'));
    expect(audits).toHaveLength(2);
    const defaultAudit = audits.find((row) => row.target === intent.id);
    const explicitAudit = audits.find((row) => row.target === prioritized.id);
    expect(defaultAudit?.actorId).toBe(actor.id);
    expect(defaultAudit?.meta).toMatchObject({ priority: 'normal' });
    expect(explicitAudit?.meta).toMatchObject({ priority: 'high' });
    const [row] = await harness.db.select().from(intents).where(eq(intents.id, intent.id));
    expect(row?.projectId).toBe(projectId);
  });
});
