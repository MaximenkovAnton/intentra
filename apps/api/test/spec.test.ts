import { describe, expect, it } from 'vitest';
import type { FindingInput, Plan, PlanTask, SpecBundle } from '@intentra/contracts';
import { resolveRejectionRouting } from '../src/orchestrator/verify.js';
import { critiqueSpec } from '../src/spec/critic.js';
import { validatePlan } from '../src/spec/plan.js';
import { formatOnlyTestRefChecker, knownTestRefChecker } from '../src/spec/test-refs.js';
import { workflowForTaskId } from '../src/workflows/catalog.js';

import { VALID_SPEC } from './fixtures.js';


const withRisks = (body: string): string => VALID_SPEC.replace('- Scope creep into the runner.', body);

const task = (overrides: Partial<PlanTask> & Pick<PlanTask, 'id' | 'acceptance'>): PlanTask => ({
  title: `Task ${overrides.id}`,
  spec: 'Implement the task as specified.',
  dependsOn: [],
  paths: ['apps/api/src'],
  reviewLens: 'code-reviewer',
  ...overrides,
});

const planOf = (...tasks: PlanTask[]): Plan => ({ tasks });

describe('mechanical spec critic', () => {
  it('approves a spec whose AC table, DoD rows and refs are complete', () => {
    const result = critiqueSpec({ bodyMd: VALID_SPEC, testRefs: formatOnlyTestRefChecker });
    expect(result.verdict).toBe('approve');
    expect(result.findings).toEqual([]);
    expect(result.parsed.acRows.map((row) => row.acId)).toEqual(['AC-1', 'AC-2']);
    expect(result.parsed.dodRows).toEqual([
      { acId: 'AC-1', testRef: 'apps/api/test/intents-api.test.ts::creates an intent', probe: null },
      { acId: 'AC-2', testRef: null, probe: 'pnpm -w typecheck' },
    ]);
  });

  it.each([
    {
      name: 'a missing definition of done',
      body: VALID_SPEC.replace(/\n## Definition of done[\s\S]*?(?=\n## Decisions)/, '\n'),
      expected: { class: 'missing-evidence', requirement: /definition of done/ },
    },
    {
      name: 'a placeholder instead of content',
      body: withRisks('TBD'),
      expected: { class: 'ambiguous', requirement: /risks/i },
    },
    {
      name: 'a duplicated criterion',
      body: VALID_SPEC.replace(
        '| AC-2 | Every route is documented in OpenAPI | nonfunctional | must |',
        '| AC-2 | Every route is documented in OpenAPI | nonfunctional | must |\n| AC-1 | A second AC-1 | functional | must |',
      ),
      expected: { class: 'contradiction', requirement: /more than once/ },
    },
    {
      name: 'an unspecified priority',
      body: VALID_SPEC.replace('| functional | must |', '| functional |  |'),
      expected: { class: 'ambiguous', requirement: /no priority/, acId: 'AC-1' },
    },
    {
      name: 'a criterion without a DoD row',
      body: VALID_SPEC.replace('| AC-2 | - | pnpm -w typecheck |', ''),
      expected: { class: 'missing-evidence', requirement: /no definition of done row/, acId: 'AC-2' },
    },
    {
      name: 'an unknown criterion in the DoD',
      body: VALID_SPEC.replace('| AC-2 | - | pnpm -w typecheck |', '| AC-9 | - | pnpm -w typecheck |'),
      expected: { class: 'contradiction', requirement: /unknown acceptance criterion/, acId: 'AC-9' },
    },
    {
      name: 'a test ref that is not a path',
      body: VALID_SPEC.replace(
        'apps/api/test/intents-api.test.ts::creates an intent',
        'the intent creation test',
      ),
      expected: { class: 'unprovable', requirement: /is not a test path/, acId: 'AC-1' },
    },
    {
      name: 'a missing required section',
      body: VALID_SPEC.replace(/\n## Constraints\n\n- Everything runs online in the control plane\.\n- Session state is stored in Postgres\.\n/, ''),
      expected: { class: 'ambiguous', requirement: /missing the "constraints"/ },
    },
    {
      name: 'a spec over the size budget',
      body: `${VALID_SPEC}\n${'x'.repeat(25 * 1024)}\n`,
      expected: { class: 'scope', requirement: /bytes; the limit is/ },
    },
    {
      name: 'contradictory constraints',
      body: VALID_SPEC.replace(
        '- Everything runs online in the control plane.',
        '- Offline-first is mandatory.\n- The API is online only.',
      ),
      expected: { class: 'contradiction', requirement: /both sides of offline\/online/ },
    },
    {
      name: 'a repeat of a superseded decision',
      body: VALID_SPEC.replace(
        '- Postgres is the only store; no cache.',
        '- SQLite is the primary store for all sessions',
      ),
      supersededDecisions: [
        { question: 'Which database?', answer: 'SQLite is the primary store for all sessions' },
      ],
      expected: { class: 'stale-doc', requirement: /superseded decision/ },
    },
    {
      name: 'a constraint that contradicts an accepted decision',
      body: VALID_SPEC.replace(
        '- Everything runs online in the control plane.',
        '- The processor is asynchronous.',
      ),
      acceptedDecisions: [{ question: 'Processor model', answer: 'Run the processor synchronously in the request' }],
      expected: { class: 'contradiction', requirement: /contradict the accepted decision/ },
    },
  ])('rejects $name with a blocking finding', ({ body, expected, acceptedDecisions, supersededDecisions }) => {
    const result = critiqueSpec({
      bodyMd: body,
      testRefs: formatOnlyTestRefChecker,
      acceptedDecisions: acceptedDecisions ?? [],
      supersededDecisions: supersededDecisions ?? [],
    });
    expect(result.verdict).toBe('changes');
    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: expected.class,
          severity: 'blocking',
          requirement: expect.stringMatching(expected.requirement),
          ...('acId' in expected ? { acId: expected.acId } : {}),
        }),
      ]),
    );
  });

  it('rejects a test ref the workspace does not contain', () => {
    const findings = critiqueSpec({
      bodyMd: VALID_SPEC,
      testRefs: knownTestRefChecker(['apps/api/test/other.test.ts::something']),
    }).findings;
    expect(findings).toEqual([
      expect.objectContaining({
        class: 'unprovable',
        acId: 'AC-1',
        requirement: expect.stringMatching(/does not exist/),
      }),
    ]);
  });
});

describe('plan validation', () => {
  const acIds = new Set(['AC-1', 'AC-2']);
  const planFindings = (plan: Plan): readonly FindingInput[] => validatePlan(plan, acIds);

  it('accepts a plan that covers every criterion inside the budgets', () => {
    const plan = planOf(
      task({ id: 'api', acceptance: ['AC-1'] }),
      task({ id: 'docs', acceptance: ['AC-2'], dependsOn: ['api'] }),
    );
    expect(planFindings(plan)).toEqual([]);
  });

  it.each([
    {
      name: 'more than ten tasks',
      plan: planOf(
        ...Array.from({ length: 11 }, (_, index) =>
          task({ id: `task-${index}`, acceptance: ['AC-1', 'AC-2'] }),
        ),
      ),
      expected: { class: 'scope' as const, requirement: /at most 10/ },
    },
    {
      name: 'an unknown dependency',
      plan: planOf(task({ id: 'api', acceptance: ['AC-1', 'AC-2'], dependsOn: ['ghost'] })),
      expected: { class: 'contradiction' as const, requirement: /unknown task "ghost"/ },
    },
    {
      name: 'a dependency cycle',
      plan: planOf(
        task({ id: 'api', acceptance: ['AC-1', 'AC-2'], dependsOn: ['web'] }),
        task({ id: 'web', acceptance: ['AC-1'], dependsOn: ['api'] }),
      ),
      expected: { class: 'contradiction' as const, requirement: /form a cycle/ },
    },
    {
      name: 'more than four direct dependents',
      plan: planOf(
        task({ id: 'base', acceptance: ['AC-1', 'AC-2'] }),
        ...Array.from({ length: 5 }, (_, index) =>
          task({ id: `child-${index}`, acceptance: ['AC-1'], dependsOn: ['base'] }),
        ),
      ),
      expected: { class: 'scope' as const, requirement: /5 direct dependents/ },
    },
    {
      name: 'a task with no paths',
      plan: planOf(task({ id: 'api', acceptance: ['AC-1', 'AC-2'], paths: [] })),
      expected: { class: 'ambiguous' as const, requirement: /names no paths/ },
    },
    {
      name: 'an acceptance id missing from the spec',
      plan: planOf(task({ id: 'api', acceptance: ['AC-1', 'AC-2', 'AC-7'] })),
      expected: { class: 'contradiction' as const, requirement: /unknown criterion "AC-7"/, acId: 'AC-7' },
    },
    {
      name: 'a repeated reviewer lens',
      plan: planOf(
        task({ id: 'api', acceptance: ['AC-1', 'AC-2'], reviewers: ['code-reviewer', 'code-reviewer'] }),
      ),
      expected: { class: 'contradiction' as const, requirement: /names the same reviewer lens twice/ },
    },
    {
      name: 'an empty reviewer lens',
      plan: planOf(task({ id: 'api', acceptance: ['AC-1', 'AC-2'], reviewers: [''] })),
      expected: { class: 'ambiguous' as const, requirement: /names an empty reviewer lens/ },
    },
  ])('reports $name', ({ plan, expected }) => {
    expect(planFindings(plan)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: expected.class,
          severity: 'blocking',
          requirement: expect.stringMatching(expected.requirement),
          ...('acId' in expected ? { acId: expected.acId } : {}),
        }),
      ]),
    );
  });

  it('accepts a plan task with a known task workflow', () => {
    const plan = planOf(
      task({ id: 'api', acceptance: ['AC-1'] }),
      task({ id: 'fix', acceptance: ['AC-2'], workflow: 'bugfix' }),
    );
    expect(planFindings(plan)).toEqual([]);
  });

  it('accepts several reviewer lenses on one task', () => {
    const plan = planOf(
      task({
        id: 'api',
        acceptance: ['AC-1', 'AC-2'],
        reviewers: ['code-reviewer', 'test-reviewer'],
      }),
    );
    expect(planFindings(plan)).toEqual([]);
  });

  it('rejects a plan task with an unknown workflow', () => {
    const plan = planOf(
      task({ id: 'api', acceptance: ['AC-1', 'AC-2'], workflow: 'deploy' }),
    );
    const findings = planFindings(plan);
    expect(findings).toHaveLength(1);
    expect(findings).toEqual([
      {
        class: 'contradiction',
        severity: 'blocking',
        requirement: 'Plan task "api" names unknown workflow "deploy"',
        requiredChange: 'Use a task workflow id from the catalog',
      },
    ]);
  });

  it('reads an absent workflow as feature-delivery', () => {
    const plan = planOf(task({ id: 'api', acceptance: ['AC-1', 'AC-2'] }));
    expect(planFindings(plan)).toEqual([]);
    expect(workflowForTaskId(undefined).id).toBe('feature-delivery');
  });

  it('rejects an intent workflow id on a plan task', () => {
    const plan = planOf(
      task({ id: 'api', acceptance: ['AC-1', 'AC-2'], workflow: 'delivery' }),
    );
    expect(planFindings(plan)).toEqual([
      expect.objectContaining({
        class: 'contradiction',
        requirement: 'Plan task "api" names unknown workflow "delivery"',
      }),
    ]);
  });

  it('reports a criterion no plan task accepts', () => {
    const plan = planOf(task({ id: 'api', acceptance: ['AC-1'] }));
    expect(planFindings(plan)).toEqual([
      expect.objectContaining({
        class: 'missing-evidence',
        acId: 'AC-2',
        requirement: expect.stringMatching(/not covered/),
      }),
    ]);
  });

  it('keeps a quick-fix plan to one task', () => {
    const plan = planOf(
      task({ id: 'api', acceptance: ['AC-1'] }),
      task({ id: 'web', acceptance: ['AC-2'] }),
    );
    const findings = validatePlan(plan, acIds, [], 'quick-fix');
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      class: 'scope',
      severity: 'blocking',
      requirement: expect.stringContaining('quick-fix stays one task'),
    });
    expect(validatePlan(plan, acIds)).toEqual([]);
  });

  it('rejects a task outside the intent scope and a project with no task', () => {
    const scope = [
      { id: '00000000-0000-4000-8000-0000000000a1', key: 'alpha' },
      { id: '00000000-0000-4000-8000-0000000000a2', key: 'beta' },
    ];
    const plan = planOf(task({ id: 'api', acceptance: ['AC-1'], projectId: '00000000-0000-4000-8000-0000000000ff' }));
    const findings = validatePlan(plan, new Set(['AC-1']), scope);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: 'contradiction',
          severity: 'blocking',
          requirement: expect.stringContaining('outside the intent scope'),
        }),
        expect.objectContaining({
          class: 'missing-evidence',
          severity: 'blocking',
          requirement: expect.stringContaining('is not covered by any plan task'),
        }),
      ]),
    );
  });

  it('adds plan coverage findings to the critic result', () => {
    const plan = planOf(task({ id: 'api', acceptance: ['AC-1'] }));
    const result = critiqueSpec({ bodyMd: VALID_SPEC, testRefs: formatOnlyTestRefChecker, plan });
    expect(result.verdict).toBe('changes');
    expect(result.findings).toEqual([
      expect.objectContaining({ class: 'missing-evidence', acId: 'AC-2' }),
    ]);
  });
});

describe('project-bound plan validation', () => {
  it('accepts a plan that serves every scope project once', () => {
    const scope = [
      { id: '00000000-0000-4000-8000-0000000000a1', key: 'alpha' },
      { id: '00000000-0000-4000-8000-0000000000a2', key: 'beta' },
    ];
    const plan = planOf(
      task({ id: 'api', acceptance: ['AC-1'], projectId: scope[0]?.id }),
      task({ id: 'web', acceptance: ['AC-1'], projectId: scope[1]?.id }),
    );
    expect(validatePlan(plan, new Set(['AC-1']), scope)).toEqual([]);
  });
});

describe('plan DoD ownership and task granularity', () => {
  it('rejects a task verify that needs a DoD file of a dependency or outside its paths', () => {
    const dodRows = [
      { acId: 'AC-1', testRef: 'apps/api/test/feature.test.ts::proves the feature' },
      { acId: 'AC-2', testRef: 'apps/api/test/api.test.ts::proves the API' },
      { acId: 'AC-3', testRef: 'apps/api/test/docs.test.ts::proves the docs' },
    ];
    const criteria = new Set(['AC-1', 'AC-2', 'AC-3']);
    const rejected = planOf(
      task({ id: 'api', acceptance: ['AC-1'], paths: ['apps/api/test'] }),
      task({
        id: 'tests',
        acceptance: ['AC-2'],
        paths: ['apps/api/test'],
        dependsOn: ['api'],
        spec: 'Proof command: pnpm exec vitest run apps/api/test/api.test.ts',
      }),
      task({ id: 'web', acceptance: ['AC-3'], paths: ['apps/web/src'] }),
    );
    const findings = validatePlan(rejected, criteria, [], undefined, { dodRows });
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: 'contradiction',
          severity: 'blocking',
          requirement: expect.stringContaining(
            'Plan task "tests" verify requires DoD file "apps/api/test/api.test.ts" owned by dependency task "api"',
          ),
          evidence: 'apps/api/test/api.test.ts',
          requiredChange: expect.stringContaining('overlapping DoD check'),
        }),
        expect.objectContaining({
          class: 'contradiction',
          severity: 'blocking',
          requirement: expect.stringContaining('Plan task "web" verify requires DoD file "apps/api/test/docs.test.ts" outside its paths'),
          evidence: 'apps/api/test/docs.test.ts',
          requiredChange: expect.stringContaining('"web" paths'),
        }),
      ]),
    );
    expect(
      findings.find((item) => item.requirement.includes('Plan task "tests"'))?.requirement,
    ).toContain('owned by dependency task "api"');

    const specOnly = planOf(
      task({
        id: 'feature',
        acceptance: ['AC-1'],
        paths: ['apps/api/src'],
        spec: 'Proof command: pnpm exec vitest run apps/api/test/feature.test.ts',
      }),
    );
    expect(validatePlan(specOnly, new Set(['AC-1']))).toEqual([
      expect.objectContaining({
        class: 'contradiction',
        severity: 'blocking',
        requirement: expect.stringContaining('Plan task "feature" verify requires DoD file "apps/api/test/feature.test.ts" outside its paths'),
        requiredChange: expect.stringContaining('apps/api/test/feature.test.ts'),
      }),
    ]);

    const accepted = planOf(
      task({ id: 'feature', acceptance: ['AC-1'], paths: ['apps/api/test/feature.test.ts'] }),
      task({ id: 'api-docs', acceptance: ['AC-2'], paths: ['apps/api/test/api.test.ts'] }),
      task({ id: 'web-docs', acceptance: ['AC-3'], paths: ['apps/api/test/docs.test.ts'] }),
    );
    expect(validatePlan(accepted, criteria, [], undefined, { dodRows })).toEqual([]);
  });

  it('rejects a separate docs or tests task that covers a dependency behaviour change and accepts a dependent setup-only docs task', () => {
    const dodRows = [
      { acId: 'AC-1', testRef: 'apps/api/test/feature.test.ts::proves the feature' },
      { acId: 'AC-2', testRef: 'apps/api/test/feature.test.ts::proves the tests' },
      { acId: 'AC-3', testRef: 'scripts/setup.test.ts::proves setup' },
      { acId: 'AC-4', testRef: 'docs/setup.md::documents setup' },
      { acId: 'AC-5', testRef: 'docs/research/report.md::documents research' },
      { acId: 'AC-6', testRef: 'apps/api/test/extra.test.ts::proves extra tests' },
      { acId: 'AC-7', testRef: null },
      { acId: 'AC-8', testRef: 'apps/api/test/setup-smoke.test.ts::proves setup smoke' },
    ];
    const feature = task({
      id: 'feature',
      acceptance: ['AC-1'],
      paths: ['apps/api/src/feature.ts', 'apps/api/test/feature.test.ts'],
    });
    const docsSplit = task({
      id: 'docs',
      workflow: 'docs',
      title: 'Document the feature',
      acceptance: ['AC-1'],
      paths: ['apps/api/test/feature.test.ts'],
      dependsOn: ['feature'],
    });
    const testsSplit = task({
      id: 'extra-tests',
      workflow: 'test-authoring',
      acceptance: ['AC-2'],
      paths: ['apps/api/test/feature.test.ts'],
      dependsOn: ['feature'],
    });

    const docsFindings = validatePlan(planOf(feature, docsSplit), new Set(['AC-1']), [], undefined, { dodRows });
    expect(docsFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: 'scope',
          severity: 'blocking',
          requirement: expect.stringContaining('Plan task "docs" depends on "feature" and covers its changed behaviour'),
          evidence: 'dependency feature',
          requiredChange: expect.stringContaining('Merge "docs" into "feature"'),
        }),
      ]),
    );

    const testsFindings = validatePlan(
      planOf(feature, testsSplit),
      new Set(['AC-1', 'AC-2']),
      [],
      undefined,
      { dodRows },
    );
    expect(testsFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: 'scope',
          severity: 'blocking',
          requirement: expect.stringContaining('Plan task "extra-tests" depends on "feature" and covers its changed behaviour'),
          requiredChange: expect.stringContaining('Merge "extra-tests" into "feature"'),
        }),
      ]),
    );

    const sharedFeature = task({
      id: 'feature',
      acceptance: ['AC-1', 'AC-7'],
      paths: ['apps/api/src/feature.ts', 'apps/api/test/feature.test.ts'],
    });
    const docsWithFeatureWorkflow = task({
      id: 'docs-workflow',
      workflow: 'feature-delivery',
      title: 'Document the feature',
      acceptance: ['AC-7'],
      paths: ['docs/feature.md'],
      dependsOn: ['feature'],
    });
    const docsWorkflowFindings = validatePlan(
      planOf(sharedFeature, docsWithFeatureWorkflow),
      new Set(['AC-1', 'AC-7']),
      [],
      undefined,
      { dodRows },
    );
    expect(docsWorkflowFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: 'scope',
          severity: 'blocking',
          requirement: expect.stringContaining(
            'Plan task "docs-workflow" depends on "feature" and covers its changed behaviour',
          ),
          evidence: 'dependency feature',
          requiredChange: expect.stringContaining('Merge "docs-workflow" into "feature"'),
        }),
      ]),
    );

    const researchSplit = task({
      id: 'research-split',
      workflow: 'research',
      title: 'Research the feature',
      acceptance: ['AC-7'],
      paths: ['docs/research/feature.md'],
      dependsOn: ['feature'],
    });
    const researchFindings = validatePlan(
      planOf(sharedFeature, researchSplit),
      new Set(['AC-1', 'AC-7']),
      [],
      undefined,
      { dodRows },
    );
    expect(researchFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          class: 'scope',
          severity: 'blocking',
          requirement: expect.stringContaining(
            'Plan task "research-split" depends on "feature" and covers its changed behaviour',
          ),
          evidence: 'dependency feature',
          requiredChange: expect.stringContaining('Merge "research-split" into "feature"'),
        }),
      ]),
    );

    const setup = task({
      id: 'setup',
      acceptance: ['AC-3'],
      paths: ['scripts/setup.test.ts'],
    });
    const setupDocs = task({
      id: 'setup-docs',
      workflow: 'docs',
      title: 'Document setup',
      acceptance: ['AC-4'],
      paths: ['docs/setup.md'],
      dependsOn: ['setup'],
    });
    const setupTests = task({
      id: 'setup-tests',
      workflow: 'test-authoring',
      title: 'Add setup smoke tests',
      acceptance: ['AC-8'],
      paths: ['apps/api/test/setup-smoke.test.ts'],
      dependsOn: ['setup'],
    });
    const independentResearch = task({
      id: 'research',
      workflow: 'research',
      acceptance: ['AC-5'],
      paths: ['docs/research/report.md'],
    });
    const independentTests = task({
      id: 'extra-tests',
      workflow: 'test-authoring',
      acceptance: ['AC-6'],
      paths: ['apps/api/test/extra.test.ts'],
    });
    const accepted = planOf(setup, setupDocs, setupTests, independentResearch, independentTests);
    expect(
      validatePlan(accepted, new Set(['AC-3', 'AC-4', 'AC-5', 'AC-6', 'AC-8']), [], undefined, {
        dodRows,
      }),
    ).toEqual([]);
  });

  it('resolves rejection routing with the same DoD file mapping as plan validation', () => {
    const plan = planOf(
      task({
        id: 'feature',
        acceptance: ['AC-1'],
        paths: ['apps/api/src/feature.ts', 'apps/api/test/feature.test.ts'],
        spec: 'Proof: feature.test.ts::proves the feature',
      }),
      task({
        id: 'shared-area',
        title: 'Shared test area',
        acceptance: ['AC-2'],
        paths: ['apps/api/test'],
      }),
    );
    expect(validatePlan(plan, new Set(['AC-1', 'AC-2']))).toEqual([]);
    const specId = '00000000-0000-4000-8000-000000000001';
    const requirementId = '00000000-0000-4000-8000-000000000002';
    const bundle: SpecBundle = {
      spec: {
        id: specId,
        intentId: '00000000-0000-4000-8000-000000000003',
        version: 1,
        bodyMd: '# Intent: feature',
        status: 'approved',
        sha256: 'a'.repeat(64),
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      requirements: [
        {
          id: requirementId,
          specId,
          acId: 'AC-1',
          text: 'The feature works',
          kind: 'functional',
          status: 'open',
          projectIds: [],
          projectKeys: [],
        },
        {
          id: '00000000-0000-4000-8000-000000000004',
          specId,
          acId: 'AC-2',
          text: 'The shared area stays green',
          kind: 'functional',
          status: 'open',
          projectIds: [],
          projectKeys: [],
        },
      ],
      dodRows: [
        {
          id: '00000000-0000-4000-8000-000000000005',
          requirementId,
          testRef: null,
          probe: 'pnpm --filter @intentra/api exec vitest run test/spec.test.ts',
          status: 'pending',
          projectIds: [],
          projectKeys: [],
        },
      ],
    };
    expect(
      resolveRejectionRouting(plan, bundle, ['apps/api/test/feature.test.ts']),
    ).toEqual({
      paths: [{ path: 'apps/api/test/feature.test.ts', taskId: 'feature' }],
      taskIds: ['feature'],
    });
  });

  it('resolves rejection routing through the same DoD file mapping as plan validation', () => {
    const plan = planOf(
      task({
        id: 'feature',
        acceptance: ['AC-1'],
        paths: ['apps/api/test', 'apps/api/test/foo.test.ts'],
        spec: 'Definition of done: `foo.test.ts`',
      }),
      task({ id: 'other', acceptance: ['AC-2'], paths: ['apps/api/test'] }),
    );
    expect(validatePlan(plan, new Set(['AC-1', 'AC-2']))).toEqual([]);
    expect(resolveRejectionRouting(plan, null, ['apps/api/test/foo.test.ts'])).toEqual({
      paths: [{ path: 'apps/api/test/foo.test.ts', taskId: 'feature' }],
      taskIds: ['feature'],
    });
  });
});
