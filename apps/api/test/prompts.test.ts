import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { desc, eq } from 'drizzle-orm';
import type { IntentCard, PlanTask } from '@intentra/contracts';
import {
  buildPrompt,
  documentReviewPrompt,
  docsPrompt,
  planPrompt,
  reproducePrompt,
  researchPrompt,
  reviewPrompt,
  studyPrompt,
  verifyPrompt,
} from '../src/orchestrator/prompts.js';
import {
  taskReproducePrompt,
  taskResearchPrompt,
  testAuthoringPrompt,
} from '../src/orchestrator/prompts.js';
import { SEED_AGENTS } from '../src/agents/seed/agents.js';
import {
  assembleFrontOfficePrompt,
  discussionPrompt,
  frontOfficePrompt,
  specCriticPrompt,
  specWriterPrompt,
} from '../src/prompts/templates.js';
import { type ContextPack, type MemoryContext } from '../src/prompts/context.js';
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
import { TASK_WORKFLOWS } from '../src/workflows/catalog.js';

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
  kind: 'feature',
  purpose: 'Ship a reviewed spec from a conversation.',
  expectedOutcome: 'A spec with AC ids and a DoD row for every criterion.',
  alternatives: ['write the spec by hand', 'skip the critic'],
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
  text: [
    '### Decisions',
    '- Use OIDC only',
    '### Claims',
    '- auth: OIDC verified at apps/api/src/auth/oidc.ts:1',
    '### Capabilities',
    '- intents CRUD',
    '### Traps',
    '- pino bans console',
    '### Episodes',
    '- previous intent shipped',
  ].join('\n'),
  bytes: 240,
  degraded: false,
  version: 1,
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
    });
    expect(prompt).toContain('assistant: message 2');
    expect(prompt).not.toContain('user: message 1\n');
    expect(prompt).toContain('submit_intent_card');
    expect(prompt).toContain('Grill the user until the intent is decidable');
    expect(prompt).toContain('openQuestions must be empty when you submit');
    expect(prompt).toContain('### Decisions');
    expect(prompt).not.toContain('## Capabilities\n(none)');
    expect(prompt).toMatchSnapshot();
  });

  it('renders the scope question first', () => {
    const workspaceProjects = [
      { key: 'core', name: 'Core' },
      { key: 'api', name: 'API' },
    ];
    const prompt = frontOfficePrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages: [],
      contextPack: PACK,
      workspaceProjects,
    });
    expect(prompt).toContain('## Workspace projects');
    expect(prompt).toContain('- core (Core)');
    expect(prompt).toContain('- api (API)');
    expect(prompt).toContain('Какие проекты затронуть?');
    expect(prompt.indexOf('## Workspace projects')).toBeLessThan(prompt.indexOf('## Conversation'));

    const discussion = discussionPrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages: [{ role: 'user', body: 'Which projects should this touch?' }],
      contextPack: PACK,
      workspaceProjects,
    });
    expect(discussion).toContain('## Workspace projects');
    expect(discussion).toContain('- core (Core)');
    expect(discussion).toContain('Какие проекты затронуть?');
    expect(discussion.indexOf('## Workspace projects')).toBeLessThan(
      discussion.indexOf('## Conversation'),
    );
  });

  it('renders one batch instruction and puts the scope question first when the scope is unset', () => {
    const workspaceProjects = [
      { key: 'core', name: 'Core' },
      { key: 'api', name: 'API' },
    ];
    const prompt = frontOfficePrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages: [],
      contextPack: PACK,
      workspaceProjects,
    });
    expect(prompt).toContain('Ask every material question in one user-question/ask call.');
    expect(prompt).toContain(
      'The current scope is unset, so the first structured question is the scope question: kind: scope',
    );
    expect(prompt).toContain('Какие проекты затронуть?');
    expect(prompt).toContain('projectKeys: [<the project key(s) it stands for>]');
    expect(prompt).toContain('multi-select');
    expect(prompt).toContain('never preselect');
    expect(prompt).not.toContain('Ask in rounds: one question per decision');
    expect(prompt.indexOf('The current scope is unset')).toBeLessThan(
      prompt.indexOf('## Workspace projects'),
    );
    expect(prompt.indexOf('The current scope is unset')).toBeLessThan(
      prompt.indexOf('## Conversation'),
    );
    expect(prompt).toContain('## Current scope\n(none)');
  });

  it('does not ask the scope question again once the scope is set', () => {
    const workspaceProjects = [
      { key: 'core', name: 'Core' },
      { key: 'api', name: 'API' },
    ];
    const frontOffice = frontOfficePrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages: [],
      contextPack: PACK,
      workspaceProjects,
      currentScope: [{ key: 'core', name: 'Core' }],
    });
    for (const prompt of [frontOffice]) {
      expect(prompt).toContain('The current scope is already set: do not ask the scope question again.');
      expect(prompt).not.toContain('The current scope is unset');
      expect(prompt).not.toContain('Какие проекты затронуть?');
      expect(prompt).toContain('## Current scope\n- core (Core)');
    }
    const discussion = discussionPrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages: [],
      contextPack: PACK,
      workspaceProjects,
      currentScope: [{ key: 'core', name: 'Core' }],
    });
    expect(discussion).toContain('The current scope is already set: do not ask the scope question again.');
    expect(discussion).not.toContain('The current scope is unset');
    expect(discussion).not.toContain('Какие проекты затронуть?');
    expect(discussion).toContain('## Current scope\n- core (Core)');
  });

  it('renders a discussion prompt that answers the chat and forbids submission tools', () => {
    const prompt = discussionPrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      mode: 'answer',
      messages: [
        { role: 'assistant', body: 'What should the queue do?' },
        { role: 'user', body: 'Which queue do we use?' },
      ],
      contextPack: PACK,
    });
    for (const token of [
      'product_front_office',
      'discussion mode (answer)',
      'Mode: answer',
      'Answer the last user message.',
      'ask_user_question',
      'user-question/ask',
      'under 6 KB',
      'Which queue do we use?',
      'kind: scope',
      'projectKeys',
      'multi-select',
      'never preselect',
      'kind, purpose, expectedOutcome, alternatives, objective, users, jobs, inScope, outOfScope, constraints, successSignals, assumptions, risks',
      'do not call submit_intent_card, submit_spec, submit_plan',
      'Я всё понял, готов приступить к выполнению.',
      'I understand the task and am ready to start.',
    ]) {
      expect(prompt).toContain(token);
    }
    expect(prompt).toContain('### Decisions');
  });

  it('renders an opening discussion round without a user message', () => {
    const prompt = discussionPrompt({
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      mode: 'opening',
      messages: [],
      contextPack: PACK,
    });
    expect(prompt).toContain('discussion mode (opening)');
    expect(prompt).toContain('Mode: opening');
    expect(prompt).toContain('the user has just created the intent and has not written a message yet');
    expect(prompt).toContain('## Conversation (last 20 messages)\n(none)');
  });

  it('renders the four new card fields in the front-office prompt', () => {
    const prompt = frontOfficePrompt({
      title: 'Fix the endpoint',
      statement: 'The endpoint returns 500',
      messages: [],
      contextPack: PACK,
      previousCard: {
        ...CARD,
        kind: 'bugfix',
        purpose: 'Ship the fix',
        expectedOutcome: 'No 500',
        alternatives: ['patch', 'rewrite'],
      },
    });
    for (const token of ['"kind"', '"purpose"', '"expectedOutcome"', '"alternatives"']) {
      expect(prompt).toContain(token);
    }
    for (const kind of ['feature', 'bugfix', 'quick-fix', 'research', 'project-setup']) {
      expect(prompt).toContain(kind);
    }
    expect(prompt).toContain('Kind: bugfix');
    expect(prompt).toContain('Purpose: Ship the fix');
    expect(prompt).toContain('Expected outcome: No 500');
    expect(prompt).toContain('Alternatives: patch; rewrite');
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
    expect(prompt).toContain('copy it and change only the clauses the findings name');
    expect(prompt).toContain('## Previous spec\n# Spec');
    expect(prompt).toContain('old wording');
    expect(prompt).toContain('(assumption: the user did not answer in time, the default was applied)');
    expect(prompt).toContain('Which docs source wins? -> Keep docs/ for this diff');
    expect(prompt).toMatchSnapshot();
  });

  it('omits the previous investigation when the intent has none', () => {
    const prompt = specWriterPrompt({ card: CARD, acceptedDecisions: [], contextPack: PACK });
    expect(prompt).toContain('## Previous spec');
    expect(prompt).not.toContain('## Previous investigation');
  });

  it('keeps a quick-fix spec small', () => {
    const prompt = specWriterPrompt({
      card: { ...CARD, kind: 'quick-fix' },
      acceptedDecisions: [],
      contextPack: PACK,
    });
    expect(prompt).toContain('This is a quick-fix. Aim for 2-4 ACs and a spec under 4 KB');
    expect(prompt).not.toContain('Aim for 8-12 ACs and 8-12 KB');
  });

  it('keeps a quick-fix plan to one task', () => {
    const prompt = planPrompt('# Spec', ['AC-1'], { quickFix: true });
    expect(prompt).toContain('This is a quick-fix. Prefer one task');
    expect(prompt).toContain('do not create a separate test-authoring task');
  });

  it('builds the research, reproduce and document review prompts', () => {
    const research = researchPrompt(CARD, { followUp: 'review' });
    expect(research).toContain('You are the research agent for Intentra.');
    expect(research).toContain('docs/research/YYYY-MM-DD-<slug>.md');
    expect(research).toContain('The review stage reads the report.');
    expect(researchPrompt(CARD, { followUp: 'spec' })).toContain('The spec stage follows this audit.');

    const reproduce = reproducePrompt(CARD);
    expect(reproduce).toContain('You are the reproduce agent for Intentra.');
    expect(reproduce).toContain('Change at least one file: a repro note or a failing test.');
    expect(reproduce).toContain('Do not implement the fix.');

    const review = documentReviewPrompt(
      CARD,
      {
        reportPath: 'docs/research/2026-12-04-intent-pipelines.md',
        summary: 'The catalog routes intents by card kind.',
      },
      [{ path: 'docs/research/2026-12-04-intent-pipelines.md', additions: 40, deletions: 0 }],
    );
    expect(review).toContain('You are the document reviewer for Intentra.');
    expect(review).toContain('## Report');
    expect(review).toContain('Path: docs/research/2026-12-04-intent-pipelines.md');
    expect(review).toContain('The catalog routes intents by card kind.');
    expect(review).toContain('The verdict is bound to the research report artifact.');
  });

  it('names the project, repository, source set and submit path in the study prompt', () => {
    const prompt = studyPrompt({
      project: { key: 'acme', name: 'Acme' },
      repository: 'https://example.com/acme.git',
      sources: { mode: 'paths', paths: ['docs', 'src'] },
      existingClaims: [{ key: 'study-catalog', path: 'src/workflows/catalog.ts' }],
    });
    for (const token of [
      'Acme',
      'acme',
      'https://example.com/acme.git',
      '## Source set\n- docs\n- src',
      '## Existing claims (key: codeRef path)',
      '- study-catalog: src/workflows/catalog.ts',
      'README',
      'AGENTS.md',
      'documentation directory',
      'claim_verify',
      'submit_study',
      '`study` field',
      'Change no file',
    ]) {
      expect(prompt).toContain(token);
    }
    expect(
      studyPrompt({
        project: { key: 'acme', name: 'Acme' },
        repository: 'https://example.com/acme.git',
        sources: { mode: 'whole', paths: [] },
        existingClaims: [],
      }),
    ).toContain('## Source set\nthe whole repository');
  });

  it('tells the documentation agent the date-based ADR naming rule', () => {
    const prompt = docsPrompt(TASK, '# Spec');
    expect(prompt).toContain('docs/adr/YYYY-MM-DD-topic.md');
    expect(prompt).toContain('# YYYY-MM-DD: Topic');
    expect(prompt).toContain('no sequential numbers');
    expect(prompt).toContain('a reference uses the file name');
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
    expect(prompt).toContain('close it when the revised spec satisfies it');
  });

  it('loads the context pack through the memory port', async () => {
    const seen: string[] = [];
    const memory: MemoryContext = {
      buildContextPack: async (query) => {
        seen.push(`${query.projectId}:${query.intentId}:${query.stage ?? '-'}`);
        return PACK;
      },
    };
    const prompt = await assembleFrontOfficePrompt(memory, {
      projectId: 'project-1',
      intentId: 'intent-1',
      title: 'Intent-driven flow',
      statement: 'Turn intents into reviewed specs',
      messages: [],
    });
    expect(seen).toEqual(['project-1:intent-1:intake']);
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

  it('quick-fix build keeps the change minimal', () => {
    const prompt = buildPrompt(TASK, '# Spec', { variant: 'quick-fix' });
    expect(
      prompt.startsWith(
        'You are the build agent for Intentra. Make the smallest change that satisfies the task; do not refactor or extend beyond it.',
      ),
    ).toBe(true);
    expect(prompt).not.toContain('Implement the task in the repository worktree');
    expect(buildPrompt(TASK, '# Spec').startsWith('You are the build agent for Intentra.')).toBe(true);
  });

  it('review variant switches the document and test texts', () => {
    const files = [{ path: 'docs/research/2026-12-04-task-workflows.md', additions: 1, deletions: 0 }];
    expect(reviewPrompt(TASK, '# Spec', files, { variant: 'document' })).toContain(
      'Review the committed document against the task and its AC.',
    );
    expect(reviewPrompt(TASK, '# Spec', files, { variant: 'test' })).toContain(
      'Review the committed tests against the task and its AC.',
    );
    expect(reviewPrompt(TASK, '# Spec', files)).toContain(
      'Review the change against the task and its AC.',
    );
  });

  it('asks the planner for a task workflow from the catalog', () => {
    const scopePrompt = planPrompt('# Spec', ['AC-1'], {
      scope: [
        { id: '00000000-0000-4000-8000-0000000000a1', key: 'alpha', name: 'Alpha' },
        { id: '00000000-0000-4000-8000-0000000000a2', key: 'beta', name: 'Beta' },
      ],
    });
    expect(scopePrompt).toContain('## Intent scope projects');
    expect(scopePrompt).toContain('- 00000000-0000-4000-8000-0000000000a1 — alpha (Alpha)');
    expect(scopePrompt).toContain('Every project in this list must be served by at least one task.');
    expect(scopePrompt).toContain('"projectId":"<uuid>"');

    const prompt = planPrompt('# Spec', ['AC-1']);
    expect(prompt).toContain(
      'Choose workflow only from this list: feature-delivery, quick-fix, bugfix, test-authoring, research, docs.',
    );
    expect(prompt).toContain('"workflow":"feature-delivery"');
    expect(prompt).toContain(TASK_WORKFLOWS.map((item) => item.id).join(', '));
  });

  it('tells the planner to own DoD files, avoid needless splits and recommend one reviewer for small docs and tests tasks', () => {
    const prompt = planPrompt('# Spec', ['AC-1']);
    expect(prompt).toContain('Each task owns its DoD tests');
    expect(prompt).toContain(
      'the DoD files its task verify checks must lie inside the task paths and not in a dependency task\'s paths',
    );
    expect(prompt).toContain('Do not split small dependent docs or tests work into a separate task');
    expect(prompt).toContain('A separate docs, research or tests task is allowed only when it is independent');
    expect(prompt).toContain('Recommend one reviewer for small docs, research and test-authoring tasks');
    expect(prompt).toContain('the validator sets no hard reviewer cap');

    const planner = SEED_AGENTS.find((agent) => agent.slug === 'planner');
    if (planner === undefined) throw new Error('missing seed agent planner');
    expect(planner.goal).toContain('Each task owns its DoD tests');
    expect(planner.goal).toContain('Do not split small dependent docs or tests work into a separate task');
    expect(planner.goal).toContain('Recommend one reviewer for small docs, research and test-authoring tasks');
    expect(planner.goal).toContain('the validator sets no hard reviewer cap');
  });

  it('no stage prompt requires a git commit', () => {
    const planner = SEED_AGENTS.find((agent) => agent.slug === 'planner');
    if (planner === undefined) throw new Error('missing seed agent planner');
    const seededPlanner = planner;
    const stagePrompts: readonly { readonly name: string; readonly prompt: string }[] = [
      { name: 'seed planner', prompt: planner.goal },
      { name: 'planner', prompt: planPrompt('# Spec', ['AC-1']) },
      { name: 'seeded planner', prompt: seededPlanner.goal },
      { name: 'build', prompt: buildPrompt(TASK, '# Spec') },
      { name: 'quick-fix build', prompt: buildPrompt(TASK, '# Spec', { variant: 'quick-fix' }) },
      { name: 'review', prompt: reviewPrompt(TASK, '# Spec', []) },
      { name: 'document review lens', prompt: reviewPrompt(TASK, '# Spec', [], { variant: 'document' }) },
      { name: 'test review lens', prompt: reviewPrompt(TASK, '# Spec', [], { variant: 'test' }) },
      { name: 'task reproduce', prompt: taskReproducePrompt(TASK, '# Spec') },
      { name: 'test authoring', prompt: testAuthoringPrompt(TASK, '# Spec') },
      { name: 'task research', prompt: taskResearchPrompt(TASK, '# Spec') },
      { name: 'docs', prompt: docsPrompt(TASK, '# Spec') },
      {
        name: 'task verify',
        prompt: verifyPrompt(['build'], [], { task: { id: TASK.id, title: TASK.title } }),
      },
      { name: 'intent verify', prompt: verifyPrompt(['build'], []) },
      { name: 'research', prompt: researchPrompt(CARD, { followUp: 'spec' }) },
      { name: 'reproduce', prompt: reproducePrompt(CARD) },
      {
        name: 'document review',
        prompt: documentReviewPrompt(
          CARD,
          {
            reportPath: 'docs/research/2026-12-04-prompt-commits.md',
            summary: 'Stage prompts leave commits to the runner.',
          },
          [],
        ),
      },
    ];

    for (const { name, prompt } of stagePrompts) {
      expect(prompt, name).toContain('Leave commits to the runner');
      expect(prompt, name).toContain('requires no git commit');
      for (const forbidden of [
        'Return a commit',
        'Commit at least one file',
        'Write and commit',
        'write the documentation this task names and commit it',
      ]) {
        expect(prompt, name).not.toContain(forbidden);
      }
      expect(prompt, name).not.toMatch(/\b(?:run|return|write|make|create)\s+`?git commit/i);
    }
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

  it('task verify runs only the light checks and the task compliance', () => {
    const prompt = verifyPrompt(['build', 'tests'], [], {
      task: { id: 'api', title: 'API' },
      changedFiles: [{ path: 'apps/api/src/orchestrator/flow.ts', additions: 2, deletions: 1 }],
    });
    expect(prompt).toContain('Run only the light checks');
    expect(prompt).toContain('the unit tests that cover the changed lines');
    expect(prompt).toContain('Do not run the full unit and integration suite, e2e, architecture or database tests');
    expect(prompt).toContain('security blocker in the changed lines');
    expect(prompt).toContain('Do not modify files in this verify');
    expect(prompt).not.toContain('Rebuild the project and run the full unit and integration suite');
  });

  it('intent verify names the plan tasks and the fix-in-place decision', () => {
    const prompt = verifyPrompt(['build', 'tests', 'e2e', 'architecture'], [], {
      tasks: [{ id: 'api', title: 'API', acceptance: ['AC-1', 'AC-2'] }],
    });
    expect(prompt).toContain('## Plan tasks');
    expect(prompt).toContain('- api: API (acceptance: AC-1, AC-2)');
    expect(prompt).toContain('may be fixed here');
    expect(prompt).toContain('A failed gate or claim with no failed DoD row sends the whole plan back');
  });

  it('plan carries the project expectations, not only the tasks', () => {
    const prompt = planPrompt('# Spec', ['AC-1']);
    expect(prompt).toContain('## Project expectations');
    expect(prompt).toContain('the architecture test that holds each boundary');
    expect(prompt).toContain('how its tests isolate themselves');
    expect(prompt).toContain('Two tasks that run the same proof on the same worktree are one task');
    expect(prompt).toContain('intent verify runs the full suite, e2e and architecture tests');
  });

  it('build keeps a long log out of the context and proves the documents', () => {
    const prompt = buildPrompt(TASK, '# Spec');
    expect(prompt).toContain('in a subagent that returns the exit code');
    expect(prompt).toContain('a gate an earlier stage recorded on the same tree is proof');
    expect(prompt).toContain('A test that needs a database, a port, a service or a clock');
    expect(prompt).toContain('A delivery carries the documents it owes in the same commit');
  });

  it('verify proves the project expectations once, without repeating a gate', () => {
    const prompt = verifyPrompt(['build', 'tests'], []);
    expect(prompt).toContain('a gate an earlier stage recorded on the same tree is proof');
    expect(prompt).toContain('in a subagent that returns the exit code');
    expect(prompt).toContain('the architecture test for every boundary it touches');
  });

  it('review judges the architecture test and the documents and does not re-run verify', () => {
    const prompt = reviewPrompt(TASK, '# Spec', []);
    expect(prompt).toContain('do not re-run the full suite here');
    expect(prompt).toContain('without the architecture test that fails on the wrong import is a blocking finding');
    expect(prompt).toContain('capability row the task spec named that the diff does not carry');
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
