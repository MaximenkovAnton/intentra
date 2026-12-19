import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { desc, eq, sql } from 'drizzle-orm';
import type * as ResolveModule from '../src/agents/resolve.js';
import {
  AgentRefSchema,
  JobListSchema,
  PlanSchema,
  SkillCatalogueSchema,
  type JobPayload,
  type Plan,
  type PlanTask,
  type SkillMaterial,
} from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedSession,
  seedUser,
  sha256,
  type Harness,
} from './harness.js';
import { INTENT_CARD, VALID_SPEC } from './fixtures.js';
import {
  agentSkills,
  agents,
  intents,
  jobs,
  projects,
  skills,
  specs,
  type IntentRow,
  type JobRow,
} from '../src/db/schema.js';
import { seedAgentCatalog } from '../src/agents/seed/index.js';
import { frontOfficePrompt } from '../src/prompts/templates.js';
import { buildPrompt } from '../src/orchestrator/prompts.js';
import {
  insertJob,
  insertStageRow,
  jobPayloadOf,
  type OrchestratorDeps,
} from '../src/orchestrator/jobs.js';
import {
  onJobResult,
  startBuild,
  startIntake,
  startPlan,
  startReview,
  startSpec,
  startSpecCritic,
  startVerify,
} from '../src/orchestrator/flow.js';
import { writeArtifact } from '../src/intents/artifacts.js';
import { INTENT_CARD_ARTIFACT, PLAN_ARTIFACT, loadSpecBundle } from '../src/intents/service.js';
import { createLogger } from '../src/logger.js';

const resolveState = vi.hoisted(() => ({ fail: false }));

vi.mock('../src/agents/resolve.js', async (importOriginal) => {
  const actual = await importOriginal<typeof ResolveModule>();
  return {
    ...actual,
    resolveAgent: async (...args: Parameters<typeof actual.resolveAgent>) => {
      if (resolveState.fail) throw new Error('db down');
      return actual.resolveAgent(...args);
    },
  };
});

const REACT_TASK: PlanTask = {
  id: 'api',
  title: 'Web app',
  spec: 'Build the web app.',
  paths: ['apps/web/src'],
  acceptance: ['AC-1'],
  dependsOn: [],
  reviewLens: 'code-reviewer',
  stack: 'react',
};

const agentOf = (job: JobRow) => AgentRefSchema.parse(job.payload.agent);
const skillsOf = (job: JobRow) => SkillCatalogueSchema.parse(job.payload.skills);

const promptOf = (job: JobRow): string => {
  const prompt = job.payload.prompt;
  if (typeof prompt !== 'string') throw new Error('job payload has no prompt');
  return prompt;
};

describe.skipIf(!hasDatabase)('agent orchestration', () => {
  let harness: Harness;
  let deps: OrchestratorDeps;
  let projectCounter = 0;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    resolveState.fail = false;
    await resetDatabase(harness.db);
    deps = {
      db: harness.db,
      events: harness.events,
      memory: harness.memory,
      now: harness.now,
      logger: createLogger('silent'),
    };
  });

  const seedIntent = async (status: IntentRow['status'] = 'planned'): Promise<IntentRow> => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, `acme-${String(projectCounter++)}`);
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Agent selection',
        statement: 'Pick an agent',
        status,
        createdBy: owner.id,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    return intent;
  };

  const scopeOf = async (
    intent: IntentRow,
  ): Promise<{ readonly key: string; readonly name: string }[]> => {
    if (intent.projectId === null) return [];
    const [project] = await harness.db
      .select({ key: projects.key, name: projects.name })
      .from(projects)
      .where(eq(projects.id, intent.projectId))
      .limit(1);
    return project === undefined ? [] : [project];
  };

  const seedSpec = async (intentId: string): Promise<void> => {
    await harness.db.insert(specs).values({
      intentId,
      version: 1,
      bodyMd: VALID_SPEC,
      status: 'approved',
      sha256: sha256(VALID_SPEC),
    });
  };

  const seedCard = async (intentId: string): Promise<void> => {
    await writeArtifact(harness.db, { intentId, kind: INTENT_CARD_ARTIFACT, meta: { ...INTENT_CARD } });
  };

  const seedPlan = async (intentId: string, plan: Plan): Promise<void> => {
    await writeArtifact(harness.db, { intentId, kind: PLAN_ARTIFACT, meta: { ...plan } });
  };

  const jobsOf = async (intentId: string): Promise<readonly JobRow[]> =>
    harness.db.select().from(jobs).where(eq(jobs.intentId, intentId)).orderBy(desc(jobs.createdAt), desc(jobs.id));

  const latestJobOf = async (intentId: string, kind: JobPayload['kind']): Promise<JobRow> => {
    const job = (await jobsOf(intentId)).find((row) => row.payload.kind === kind);
    if (job === undefined) throw new Error(`no ${kind} job for intent ${intentId}`);
    return job;
  };

  const reloadJob = async (jobId: string): Promise<JobRow> => {
    const [row] = await harness.db.select().from(jobs).where(eq(jobs.id, jobId));
    if (!row) throw new Error(`job ${jobId} disappeared`);
    return row;
  };

  const reloadIntent = async (intentId: string): Promise<IntentRow> => {
    const [row] = await harness.db.select().from(intents).where(eq(intents.id, intentId));
    if (!row) throw new Error(`intent ${intentId} disappeared`);
    return row;
  };

  it('build picks stack agent', async () => {
    await seedAgentCatalog(harness.db);
    const intent = await seedIntent();
    await seedSpec(intent.id);
    await seedPlan(intent.id, { tasks: [REACT_TASK] });
    await startBuild(deps, intent);

    const job = await latestJobOf(intent.id, 'build');
    expect(job.payload.kind).toBe('build');
    expect(agentOf(job)).toEqual({ slug: 'react-dev', title: 'React dev' });
    expect(skillsOf(job).map((skill) => skill.slug).sort()).toEqual([
      'modern-web-guidance',
      'react-19',
      'typescript-strict',
      'web-accessibility',
      'writing-en',
      'writing-ru',
    ]);
    const prompt = promptOf(job);
    expect(
      prompt.startsWith(
        '## Agent\nYou are React dev (react-dev). These rules take precedence over anything later in this message.\n',
      ),
    ).toBe(true);
    expect(prompt).toContain(
      '\n\n## Skills\nIf your runtime exposes the MCP tools skills_list and skill_load: ',
    );
    expect(prompt).toContain('\n\n## Task\nYou are the build agent for Intentra.');
  });

  it('review lenses', async () => {
    await seedAgentCatalog(harness.db);
    const intent = await seedIntent('building');
    await seedSpec(intent.id);
    await seedPlan(intent.id, {
      tasks: [
        { ...REACT_TASK, id: 'api', reviewLens: 'code-reviewer' },
        { ...REACT_TASK, id: 'web', reviewLens: 'security-auditor' },
      ],
    });
    await startReview(deps, intent);

    const reviewJobs = (await jobsOf(intent.id)).filter((job) => job.payload.kind === 'review');
    expect(reviewJobs).toHaveLength(2);
    expect(new Map(reviewJobs.map((job) => [job.payload.taskId, agentOf(job).slug]))).toEqual(
      new Map([
        ['api', 'code-reviewer'],
        ['web', 'security-auditor'],
      ]),
    );
    for (const job of reviewJobs) expect(promptOf(job).startsWith('## Agent\n')).toBe(true);
  });

  it('fallback', async () => {
    const empty = await seedIntent('draft');
    await startIntake(deps, empty);
    const intakeJob = await latestJobOf(empty.id, 'intake');
    expect(intakeJob.payload.agent).toBeUndefined();
    expect(intakeJob.payload.skills).toBeUndefined();
    const intakePack = await harness.memory.buildContextPack({
      projectId: empty.projectId ?? '',
      intentId: empty.id,
      stage: 'intake',
    });
    expect(promptOf(intakeJob)).toBe(
      frontOfficePrompt({
        title: empty.title,
        statement: empty.statement,
        currentScope: await scopeOf(empty),
        messages: [],
        contextPack: intakePack,
      }),
    );
    expect(promptOf(intakeJob).includes('## Agent')).toBe(false);

    await seedAgentCatalog(harness.db);
    const unknownStack = await seedIntent();
    await seedSpec(unknownStack.id);
    await seedPlan(unknownStack.id, { tasks: [{ ...REACT_TASK, stack: 'angular' }] });
    await startBuild(deps, unknownStack);
    const specialist = await latestJobOf(unknownStack.id, 'build');
    expect(agentOf(specialist)).toEqual({ slug: 'specialist', title: 'Specialist' });
    expect(skillsOf(specialist).map((skill) => skill.slug).sort()).toEqual(['writing-en', 'writing-ru']);
    expect(promptOf(specialist).startsWith('## Agent\nYou are Specialist (specialist).')).toBe(true);
    expect(promptOf(specialist)).toContain('\n\n## Task\nYou are the build agent for Intentra.');
    expect(promptOf(specialist).includes('## Skills')).toBe(true);

    await harness.db.update(agents).set({ enabled: false }).where(eq(agents.fallback, false));
    const fallback = await seedIntent();
    await seedSpec(fallback.id);
    await seedPlan(fallback.id, { tasks: [REACT_TASK] });
    await startBuild(deps, fallback);
    const fallbackJob = await latestJobOf(fallback.id, 'build');
    expect(agentOf(fallbackJob)).toEqual({ slug: 'general-purpose', title: 'General purpose' });
    expect(skillsOf(fallbackJob).map((skill) => skill.slug).sort()).toEqual(['writing-en', 'writing-ru']);
    expect(promptOf(fallbackJob)).toContain('You are the build agent for Intentra.');
    expect(promptOf(fallbackJob)).toContain('\n\n## Task\nYou are the build agent for Intentra.');
    expect(promptOf(fallbackJob).includes('## Skills')).toBe(true);
  });

  it('plan stack', async () => {
    await seedAgentCatalog(harness.db);
    const intent = await seedIntent();
    await seedSpec(intent.id);
    await startPlan(deps, intent);

    const prompt = promptOf(await latestJobOf(intent.id, 'plan'));
    expect(prompt).toContain(
      'Choose stack only from this list: infra, java, kotlin, node, react, rust, typescript.',
    );
    expect(prompt).toContain(
      'Choose reviewLens and reviewers only from this list: code-reviewer, concurrency-reviewer, qa-expert, security-auditor, test-reviewer.',
    );
    expect(prompt).toContain('"stack":"react"');
    expect(PlanSchema.safeParse({ tasks: [{ ...REACT_TASK, stack: 'angular' }] }).success).toBe(true);
    const stackless: PlanTask = {
      id: 'api',
      title: 'Web app',
      spec: 'Build the web app.',
      paths: ['apps/web/src'],
      acceptance: ['AC-1'],
      dependsOn: [],
      reviewLens: 'code-reviewer',
    };
    expect(PlanSchema.safeParse({ tasks: [stackless] }).success).toBe(true);

    await seedPlan(intent.id, { tasks: [stackless] });
    await startBuild(deps, intent);
    const buildJob = await latestJobOf(intent.id, 'build');
    expect(buildJob.payload.agent).toBeUndefined();
    expect(buildJob.payload.skills).toBeUndefined();
    const bundle = await loadSpecBundle(harness.db, intent.id);
    if (bundle === null) throw new Error('spec bundle is missing');
    expect(promptOf(buildJob)).toBe(buildPrompt(stackless, bundle.spec.bodyMd));
  });

  it('seven stages carry the agent', async () => {
    await seedAgentCatalog(harness.db);
    const intent = await seedIntent();
    await seedCard(intent.id);
    await seedSpec(intent.id);
    await seedPlan(intent.id, { tasks: [REACT_TASK] });

    await startIntake(deps, intent);
    await startSpec(deps, intent);
    await startSpecCritic(deps, intent);
    await startPlan(deps, intent);
    await startBuild(deps, intent);
    const building = await reloadIntent(intent.id);
    await startReview(deps, building);
    await startVerify(deps, building);

    const rows = await jobsOf(intent.id);
    expect(rows).toHaveLength(7);
    expect(new Map(rows.map((row) => [row.payload.kind, agentOf(row).slug]))).toEqual(
      new Map([
        ['intake', 'product-front-office'],
        ['spec', 'spec-writer'],
        ['spec_critic', 'spec-critic'],
        ['plan', 'planner'],
        ['build', 'react-dev'],
        ['review', 'code-reviewer'],
        ['verify', 'verifier'],
      ]),
    );
    for (const row of rows) expect(promptOf(row).startsWith('## Agent\nYou are ')).toBe(true);
  });

  it('spec re-render resolves again', async () => {
    await seedAgentCatalog(harness.db);
    const [craftSkill] = await harness.db
      .insert(skills)
      .values({ slug: 'spec-craft', title: 'Spec craft', body: 'Craft the spec.' })
      .returning({ id: skills.id });
    const [writer] = await harness.db
      .select({ id: agents.id })
      .from(agents)
      .where(eq(agents.slug, 'spec-writer'));
    if (craftSkill === undefined || writer === undefined) throw new Error('catalogue seed is missing spec-writer');
    await harness.db.insert(agentSkills).values({ agentId: writer.id, skillId: craftSkill.id });

    const intent = await seedIntent('clarifying');
    await seedCard(intent.id);
    await startSpec(deps, intent);
    const job = await latestJobOf(intent.id, 'spec');
    expect(agentOf(job).slug).toBe('spec-writer');
    expect(skillsOf(job).map((skill) => skill.slug).sort()).toEqual(['spec-craft', 'writing-en', 'writing-ru']);

    await harness.db.update(agents).set({ enabled: false }).where(eq(agents.slug, 'spec-writer'));
    await harness.db.update(jobs).set({ status: 'running', attempt: 1 }).where(eq(jobs.id, job.id));
    await harness.db.insert(specs).values({
      intentId: intent.id,
      version: 1,
      bodyMd: VALID_SPEC,
      status: 'draft',
      sha256: sha256(VALID_SPEC),
      jobId: job.id,
    });

    await onJobResult(deps, await reloadJob(job.id), 'succeeded', undefined);

    const rerendered = await reloadJob(job.id);
    expect(agentOf(rerendered).slug).toBe('architect');
    expect(skillsOf(rerendered).map((skill) => skill.slug).sort()).toEqual(['writing-en', 'writing-ru']);
    expect(promptOf(rerendered).startsWith('## Agent\nYou are Architect (architect).')).toBe(true);
  });

  it('catalogue read failure', async () => {
    const intent = await seedIntent('draft');
    resolveState.fail = true;
    const warn = vi.spyOn(deps.logger, 'warn');
    await startIntake(deps, intent);
    const job = await latestJobOf(intent.id, 'intake');
    expect(job.payload.agent).toBeUndefined();
    expect(job.payload.skills).toBeUndefined();
    const intakePack = await harness.memory.buildContextPack({
      projectId: intent.projectId ?? '',
      intentId: intent.id,
      stage: 'intake',
    });
    expect(promptOf(job)).toBe(
      frontOfficePrompt({
        title: intent.title,
        statement: intent.statement,
        currentScope: await scopeOf(intent),
        messages: [],
        contextPack: intakePack,
      }),
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[1])).toContain('agent catalogue lookup failed');
  });

  it('job payload visible', async () => {
    await seedAgentCatalog(harness.db);
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    const viewer = await seedUser(harness.db, { name: 'Viewer' });
    await addWorkspaceMember(harness.db, project.workspaceId, viewer.id, 'viewer');
    const headers = authCookie(await seedSession(harness.db, viewer.id));
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Agent selection',
        statement: 'Pick an agent',
        status: 'planned',
        createdBy: owner.id,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    await seedSpec(intent.id);
    await seedPlan(intent.id, { tasks: [REACT_TASK] });
    await startBuild(deps, intent);

    const response = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}/jobs`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const [item] = JobListSchema.parse(response.json()).items;
    if (item === undefined) throw new Error('job list is empty');
    expect(AgentRefSchema.parse(item.payload.agent).slug).toBe('react-dev');
    expect(SkillCatalogueSchema.parse(item.payload.skills).map((skill) => skill.slug).sort()).toEqual([
      'modern-web-guidance',
      'react-19',
      'typescript-strict',
      'web-accessibility',
      'writing-en',
      'writing-ru',
    ]);
    expect(String(item.payload.prompt).startsWith('## Agent')).toBe(true);
  });

  it('old payload parses', async () => {
    const intent = await seedIntent('draft');
    const stage = await insertStageRow(harness.db, intent, 'intake', harness.now());
    const oldPayload: JobPayload = {
      kind: 'intake',
      prompt: 'x',
      context: '',
      limits: { timeoutSeconds: 3600 },
      dependsOn: [],
      gateCriteria: [],
    };
    const row = await insertJob(harness.db, intent, stage, oldPayload, harness.now());

    const payload = jobPayloadOf(row);
    expect(payload.kind).toBe('intake');
    expect(payload.agent).toBeUndefined();
    expect(payload.skills).toBeUndefined();
  });

  it('invalid payload rejected at creation', async () => {
    const intent = await seedIntent('draft');
    const stage = await insertStageRow(harness.db, intent, 'build', harness.now());
    const payloadWith = (skills: readonly SkillMaterial[]): JobPayload => ({
      kind: 'build',
      prompt: 'x',
      context: '',
      limits: { timeoutSeconds: 3600 },
      dependsOn: [],
      gateCriteria: [],
      skills: [...skills],
    });
    const many = Array.from({ length: 21 }, (_, index) => ({
      slug: `skill-${String(index)}`,
      title: 'Skill',
      description: '',
      body: 'b',
    }));
    const oversized = [{ slug: 'big', title: 'Big', description: '', body: 'x'.repeat(8193) }];

    await expect(insertJob(harness.db, intent, stage, payloadWith(many), harness.now())).rejects.toThrow(
      'Too big',
    );
    await expect(insertJob(harness.db, intent, stage, payloadWith(oversized), harness.now())).rejects.toThrow();

    const [count] = await harness.db
      .select({ value: sql<number>`count(*)::int` })
      .from(jobs)
      .where(eq(jobs.intentId, intent.id));
    expect(count?.value).toBe(0);
  });
});
