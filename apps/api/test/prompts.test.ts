import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import { desc, eq } from 'drizzle-orm';
import type { IntentCard, PlanTask } from '@intentra/contracts';
import { buildPrompt, planPrompt, reviewPrompt, verifyPrompt } from '../src/orchestrator/prompts.js';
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

  it('renders the spec writer prompt from an intent card and revises the previous spec', () => {
    const prompt = specWriterPrompt({
      card: CARD,
      acceptedDecisions: [
        { question: 'Which DB?', answer: 'Postgres' },
        { question: 'Which docs source wins?', answer: 'Keep docs/ for this diff', status: 'provisional' },
      ],
      contextPack: PACK,
      previousSpec: '# Spec\n\n## Acceptance criteria\n| AC | Text | Type | Priority |\n| --- | --- | --- | --- |\n| AC-1 | old wording | functional | must |',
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
    expect(prompt).toContain('revise it instead of writing a new one');
    expect(prompt).toContain('## Previous spec\n# Spec');
    expect(prompt).toContain('old wording');
    expect(prompt).toContain('(assumption: the user did not answer in time, the default was applied)');
    expect(prompt).toContain('Which docs source wins? -> Keep docs/ for this diff');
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

  it('tells the spec critic what the previous round found', () => {
    const prompt = specCriticPrompt({
      specMd: '# Spec\n\n## Context\n\nSomething',
      specSha256: 'a'.repeat(64),
      acceptedDecisions: [],
      contextPack: PACK,
      previousFindings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no DoD row',
          evidence: 'the DoD table has no AC-1 row',
          requiredChange: 'Add the DoD row',
        },
      ],
    });
    expect(prompt).toContain('## Previous findings');
    expect(prompt).toContain('AC-1 has no DoD row');
    expect(prompt).toContain('-> fix: Add the DoD row');
    expect(prompt).toContain('do not re-post a finding the revised spec satisfies');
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

  it('build carries the review findings, the failed verify and the previous attempt', () => {
    const prompt = buildPrompt(TASK, '# Spec', {
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'AC-1 has no stage branch',
          evidence: 'the stage machine has no review branch',
          requiredChange: 'Add the review branch',
        },
      ],
      verify: {
        gates: [{ criterion: 'tests', status: 'fail' }],
        claims: [{ statement: 'the route exists', status: 'contradicted' }],
        dodRows: [{ dodRowId: 'dod-1', status: 'fail', acId: 'AC-3' }],
        passed: false,
      },
      previousWork: {
        files: [{ path: 'apps/api/src/orchestrator/flow.ts', additions: 42, deletions: 3 }],
        link: { taskId: TASK.id, commit: 'abc1234', branch: 'intentra/flow' },
      },
      reworkReason: 'The phone header still overlaps the content',
    });
    expect(prompt).toContain('## Review findings');
    expect(prompt).toContain('[blocking missing-evidence] AC-1: AC-1 has no stage branch');
    expect(prompt).toContain('-> fix: Add the review branch');
    expect(prompt).toContain('## Previous verify');
    expect(prompt).toContain('- gate tests: fail');
    expect(prompt).toContain('- claim contradicted: the route exists');
    expect(prompt).toContain('- DoD dod-1 (AC-3): fail');
    expect(prompt).toContain('## Previous attempt');
    expect(prompt).toContain('- apps/api/src/orchestrator/flow.ts +42 -3');
    expect(prompt).toContain('commit abc1234');
    expect(prompt).toContain('## Human rework request');
    expect(prompt).toContain('The phone header still overlaps the content');
  });

  it('plan revises the previous plan with its findings', () => {
    const prompt = planPrompt('# Spec', ['AC-1', 'AC-2'], {
      previousPlan: {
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
      findings: [
        {
          acId: 'AC-2',
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: 'Acceptance criterion "AC-2" is not covered by any plan task',
          requiredChange: 'Add the criterion to a plan task acceptance list',
        },
      ],
      reworkReason: 'Split the API task',
    });
    expect(prompt).toContain('## Previous plan');
    expect(prompt).toContain('"id": "api"');
    expect(prompt).toContain('Revise the previous plan minimally');
    expect(prompt).toContain('## Plan findings');
    expect(prompt).toContain('Acceptance criterion "AC-2" is not covered');
    expect(prompt).toContain('## Human rework request');
  });

  it('review rechecks the previous findings against the changed files', () => {
    const prompt = reviewPrompt(
      TASK,
      '# Spec',
      [{ path: 'apps/api/src/orchestrator/flow.ts', additions: 7, deletions: 1 }],
      {
        findings: [
          {
            acId: 'AC-1',
            class: 'missing-evidence',
            severity: 'blocking',
            requirement: 'The review branch is missing',
            status: 'carried',
          },
        ],
        verify: {
          gates: [{ criterion: 'lint', status: 'fail' }],
          claims: [],
          dodRows: [],
          passed: false,
        },
        links: [{ taskId: TASK.id, commit: 'def5678' }],
      },
    );
    expect(prompt).toContain('## Changed files (path and line counts)');
    expect(prompt).toContain('- apps/api/src/orchestrator/flow.ts +7 -1');
    expect(prompt).toContain('## Build links');
    expect(prompt).toContain('commit def5678');
    expect(prompt).toContain('## Previous review findings');
    expect(prompt).toContain('[blocking missing-evidence] AC-1: The review branch is missing (carried)');
    expect(prompt).toContain('Do not report a finding that is fixed');
    expect(prompt).toContain('## Previous verify');
    expect(prompt).toContain('- gate lint: fail');
  });

  it('verify sees the change, the review results and the previous verify', () => {
    const prompt = verifyPrompt(['build', 'tests'], [], {
      changedFiles: [{ path: 'apps/api/src/orchestrator/flow.ts', additions: 7, deletions: 1 }],
      links: [{ taskId: 'api', commit: 'def5678' }],
      verdicts: [{ taskId: 'api', decision: 'approve', round: 1 }],
      findings: [
        {
          acId: 'AC-1',
          class: 'missing-evidence',
          severity: 'nit',
          requirement: 'AC-1 has no negative case',
          status: 'closed',
        },
      ],
      previous: {
        gates: [{ criterion: 'tests', status: 'fail' }],
        claims: [],
        dodRows: [{ dodRowId: 'dod-1', status: 'fail', acId: 'AC-1' }],
        passed: false,
      },
    });
    expect(prompt).toContain('## Changed files (path and line counts)');
    expect(prompt).toContain('- apps/api/src/orchestrator/flow.ts +7 -1');
    expect(prompt).toContain('## Build links');
    expect(prompt).toContain('commit def5678');
    expect(prompt).toContain('## Review results');
    expect(prompt).toContain('- api: approve (round 1)');
    expect(prompt).toContain('## Review findings');
    expect(prompt).toContain('[nit missing-evidence] AC-1: AC-1 has no negative case (closed)');
    expect(prompt).toContain('## Previous verify');
    expect(prompt).toContain('- gate tests: fail');
    expect(prompt).toContain('- DoD dod-1 (AC-1): fail');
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
