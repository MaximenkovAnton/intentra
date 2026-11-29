import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import { desc, eq } from 'drizzle-orm';
import type { IntentCard, PlanTask } from '@intentra/contracts';
import { buildPrompt, verifyPrompt } from '../src/orchestrator/prompts.js';
import {
  assembleFrontOfficePrompt,
  frontOfficePrompt,
  specCriticPrompt,
  specWriterPrompt,
} from '../src/prompts/templates.js';
import {
  CONTEXT_PACK_MAX_BYTES,
  renderContextPack,
  type ContextPack,
  type MemoryContext,
} from '../src/prompts/context.js';
import {
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedUser,
  sha256,
  type Harness,
} from './harness.js';
import { dodRows, intents, jobs, requirements, specs } from '../src/db/schema.js';
import { startVerify } from '../src/orchestrator/flow.js';
import type { OrchestratorDeps } from '../src/orchestrator/jobs.js';
import { createLogger } from '../src/logger.js';

const TASK: PlanTask = {
  id: 'api',
  title: 'Add the route',
  spec: 'Implement the route.',
  paths: ['apps/api/src'],
  acceptance: ['AC-1'],
  dependsOn: [],
  reviewLens: 'code-reviewer',
};

const CARD: IntentCard = {
  objective: 'Give a product owner a reviewed spec from a conversation.',
  users: ['product owner', 'engineer'],
  jobs: ['turn an intent into a spec', 'review the spec without a human'],
  inScope: ['intent state machine', 'mechanical spec critic'],
  outOfScope: ['runner', 'UI'],
  constraints: ['control plane only', 'no LLM calls in the control plane'],
  successSignals: ['a spec is rejected when its DoD is missing'],
  assumptions: ['Postgres stores everything'],
  risks: ['mechanical critic false positives'],
  openQuestions: ['which context pack size'],
};

const PACK: ContextPack = {
  decisions: ['Use OIDC only'],
  claims: ['auth: OIDC verified at apps/api/src/auth/oidc.ts:1'],
  capabilities: ['intents CRUD'],
  traps: ['pino bans console'],
  episodes: ['previous intent shipped'],
};

const messages = Array.from({ length: 21 }, (_, index) => ({
  role: (index % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
  body: `message ${index + 1}`,
}));

describe('prompt templates', () => {
  it('renders the front office prompt with the last twenty messages', () => {
    const prompt = frontOfficePrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages,
      contextPack: PACK,
      capabilities: ['intents', 'spec'],
    });
    expect(prompt).toContain('assistant: message 2');
    expect(prompt).not.toContain('user: message 1\n');
    expect(prompt).toContain('submit_intent_card');
    expect(prompt).toContain('no limit on how many questions you ask');
    expect(prompt).not.toContain('one batch of three');
    expect(prompt).toMatchSnapshot();
  });

  it('renders the spec writer prompt from an intent card', () => {
    const prompt = specWriterPrompt({
      card: CARD,
      acceptedDecisions: [{ question: 'Which DB?', answer: 'Postgres' }],
      contextPack: PACK,
      findings: [
        {
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'Spec is missing DoD rows',
          requiredChange: 'Add one DoD row per acceptance criterion',
        },
      ],
    });
    expect(prompt).toContain('AC-1');
    expect(prompt).toContain('Spec is missing DoD rows');
    expect(prompt).toContain('-> fix: Add one DoD row per acceptance criterion');
    expect(prompt).toContain('Type is exactly functional or nonfunctional');
    expect(prompt).toMatchSnapshot();
  });

  it('renders the spec critic prompt bound to the spec sha', () => {
    const prompt = specCriticPrompt({
      specMd: '# Spec\n\n## Context\n\nSomething',
      specSha256: 'a'.repeat(64),
      acceptedDecisions: [{ question: 'Which DB?', answer: 'Postgres' }],
      contextPack: PACK,
    });
    expect(prompt).toContain('a'.repeat(64));
    expect(prompt).toContain('ask the user a direct question with 2-4 concrete answer options');
    expect(prompt).toContain('do not block on a decision only the user can make');
    expect(prompt).toMatchSnapshot();
  });

  it('caps the context pack at two kilobytes', () => {
    const huge: ContextPack = {
      decisions: Array.from({ length: 40 }, (_, index) => `decision ${index} ${'x'.repeat(200)}`),
      claims: [],
      capabilities: [],
      traps: [],
      episodes: [],
    };
    const rendered = renderContextPack(huge);
    expect(Buffer.byteLength(rendered, 'utf8')).toBeLessThanOrEqual(CONTEXT_PACK_MAX_BYTES);
    expect(rendered).toContain('decision 0');
    expect(rendered).not.toContain('decision 39');
  });

  it('loads the context pack through the memory port', async () => {
    const seen: string[] = [];
    const memory: MemoryContext = {
      buildContextPack: async (query) => {
        seen.push(`${query.projectId}:${query.intentId}:${query.query}`);
        return PACK;
      },
    };
    const prompt = await assembleFrontOfficePrompt(memory, {
      projectId: 'project-1',
      intentId: 'intent-1',
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages: [],
      capabilities: [],
    });
    expect(seen).toEqual(['project-1:intent-1:Turn intents into reviewed specs']);
    expect(prompt).toContain('### Decisions');
  });

  it('build scopes verification', () => {
    const prompt = buildPrompt(TASK, '# Spec');
    expect(prompt).toContain('## Verification');
    expect(prompt).toContain(
      'Run the linters and only the unit/integration tests affected by your change',
    );
    expect(prompt).toContain('do not run the full suite, e2e or architecture tests');
    expect(prompt).toContain('Exceptions');
    expect(prompt).toContain('Report the commands and exit codes');
    expect(prompt).not.toContain('Run the project gates');
    expect(prompt.startsWith('You are the build agent for Intentra.')).toBe(true);
  });

  it('verify runs the full suite', () => {
    const prompt = verifyPrompt(['build', 'tests'], []);
    expect(prompt).toContain('the full unit and integration suite, e2e and architecture tests');
    expect(prompt).toContain('## Gates');
  });
});

describe.skipIf(!hasDatabase)('verify prompt', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness({}, { now: () => new Date('2026-11-27T22:30:00.000Z') });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
  });

  it('lists every DoD row in the verify prompt', async () => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Verify prompt',
        statement: 'Carry every DoD row into the verify prompt',
        status: 'building',
        createdBy: owner.id,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    const bodyMd = '# Verify prompt spec\n';
    const [spec] = await harness.db
      .insert(specs)
      .values({ intentId: intent.id, version: 1, bodyMd, status: 'approved', sha256: sha256(bodyMd) })
      .returning();
    if (!spec) throw new Error('spec insert returned no row');
    const requirementRows = await harness.db
      .insert(requirements)
      .values([
        { specId: spec.id, acId: 'AC-1', text: 'Creates an intent', kind: 'functional', status: 'open' },
        { specId: spec.id, acId: 'AC-2', text: 'Typechecks', kind: 'nonfunctional', status: 'open' },
      ])
      .returning();
    const [ac1, ac2] = requirementRows;
    if (!ac1 || !ac2) throw new Error('requirement insert returned no row');
    const dodRowRows = await harness.db
      .insert(dodRows)
      .values([
        {
          requirementId: ac1.id,
          testRef: 'apps/api/test/intents-api.test.ts::creates an intent',
          probe: null,
        },
        { requirementId: ac2.id, testRef: null, probe: 'pnpm -w typecheck' },
      ])
      .returning();
    const [row1, row2] = dodRowRows;
    if (!row1 || !row2) throw new Error('dod row insert returned no row');

    const deps: OrchestratorDeps = {
      db: harness.db,
      events: harness.events,
      memory: harness.memory,
      now: harness.now,
      logger: createLogger('silent'),
    };
    await startVerify(deps, intent);

    const [verifyJob] = await harness.db
      .select()
      .from(jobs)
      .where(eq(jobs.intentId, intent.id))
      .orderBy(desc(jobs.createdAt))
      .limit(1);
    if (!verifyJob) throw new Error('verify job insert returned no row');
    const payload = verifyJob.payload;
    expect(payload.kind).toBe('verify');
    const prompt = typeof payload.prompt === 'string' ? payload.prompt : '';
    expect(prompt).toContain('## DoD rows');
    expect(prompt).toContain('dodRowId');
    expect(prompt).toContain(row1.id);
    expect(prompt).toContain(row2.id);
    expect(prompt).toContain('AC-1');
    expect(prompt).toContain('AC-2');
    expect(prompt).toContain('apps/api/test/intents-api.test.ts::creates an intent');
    expect(prompt).toContain('status is pass, fail or skipped');
    expect(prompt).toContain('never return command output, file contents or diffs');
  });
});
