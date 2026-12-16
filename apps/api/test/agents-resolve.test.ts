import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { StageKind, StackId } from '@intentra/contracts';
import { agentSkills, agents, skills, type AgentRow } from '../src/db/schema.js';
import { resolveAgent } from '../src/agents/resolve.js';
import { createHarness, hasDatabase, resetDatabase, type Harness } from './harness.js';

interface AgentFixture {
  readonly slug: string;
  readonly stages?: readonly StageKind[];
  readonly stacks?: readonly StackId[];
  readonly enabled?: boolean;
  readonly fallback?: boolean;
  readonly sortOrder?: number;
}

describe.skipIf(!hasDatabase)('Agent resolution', () => {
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

  const insertAgent = async (fixture: AgentFixture): Promise<AgentRow> => {
    const [row] = await harness.db
      .insert(agents)
      .values({
        slug: fixture.slug,
        title: fixture.slug,
        role: 'Implementer',
        goal: 'goal',
        stages: [...(fixture.stages ?? [])],
        stacks: [...(fixture.stacks ?? [])],
        enabled: fixture.enabled ?? true,
        fallback: fixture.fallback ?? false,
        sortOrder: fixture.sortOrder ?? 0,
      })
      .returning();
    if (!row) throw new Error('agent insert returned no row');
    return row;
  };

  const insertSkill = async (slug: string, body: string): Promise<string> => {
    const [row] = await harness.db
      .insert(skills)
      .values({ slug, title: slug, description: '', body })
      .returning();
    if (!row) throw new Error('skill insert returned no row');
    return row.id;
  };

  const bind = async (agentId: string, skillId: string): Promise<void> => {
    await harness.db.insert(agentSkills).values({ agentId, skillId });
  };

  const agentId = async (slug: string): Promise<string> => {
    const [row] = await harness.db.select().from(agents).where(eq(agents.slug, slug));
    if (!row) throw new Error(`agent fixture ${slug} missing`);
    return row.id;
  };

  const seedCatalogue = async (): Promise<void> => {
    await insertAgent({ slug: 'react-dev', stages: ['build'], stacks: ['react'], sortOrder: 10 });
    await insertAgent({ slug: 'specialist', stages: ['build'], sortOrder: 1 });
    await insertAgent({ slug: 'test-reviewer', stages: ['review'], sortOrder: 1 });
    await insertAgent({ slug: 'code-reviewer', stages: ['review'], sortOrder: 20 });
    await insertAgent({ slug: 'general-purpose', fallback: true, sortOrder: 100 });
    await insertAgent({ slug: 'java-dev', stages: ['build'], stacks: ['java'], sortOrder: 1 });
  };

  it('stack-specific agent wins over specialist', async () => {
    await seedCatalogue();
    const resolved = await resolveAgent(harness.db, { stage: 'build', stack: 'react' });
    expect(resolved.agent?.slug).toBe('react-dev');
  });

  it('unknown stack falls back to the specialist', async () => {
    await seedCatalogue();
    const resolved = await resolveAgent(harness.db, { stage: 'build', stack: 'angular' });
    expect(resolved.agent?.slug).toBe('specialist');
  });

  it('exact review lens wins', async () => {
    await seedCatalogue();
    const resolved = await resolveAgent(harness.db, { stage: 'review', lens: 'code-reviewer' });
    expect(resolved.agent?.slug).toBe('code-reviewer');
  });

  it('unknown lens picks the first review agent by sortOrder', async () => {
    await seedCatalogue();
    const resolved = await resolveAgent(harness.db, { stage: 'review', lens: 'security-auditor' });
    expect(resolved.agent?.slug).toBe('test-reviewer');
  });

  it('disabled agent is excluded', async () => {
    await seedCatalogue();
    await harness.db
      .update(agents)
      .set({ enabled: false })
      .where(eq(agents.id, await agentId('react-dev')));
    const build = await resolveAgent(harness.db, { stage: 'build', stack: 'react' });
    expect(build.agent?.slug).toBe('specialist');

    await harness.db
      .update(agents)
      .set({ enabled: false })
      .where(eq(agents.id, await agentId('general-purpose')));
    const verify = await resolveAgent(harness.db, { stage: 'verify' });
    expect(verify).toEqual({ agent: null, skills: [] });
  });

  it('empty catalogue returns null', async () => {
    const resolved = await resolveAgent(harness.db, { stage: 'build', stack: 'react' });
    expect(resolved).toEqual({ agent: null, skills: [] });
  });

  it('fallback is used when nothing matches', async () => {
    await insertAgent({ slug: 'java-dev', stages: ['build'], stacks: ['java'], sortOrder: 1 });
    await insertAgent({ slug: 'general-purpose', fallback: true, sortOrder: 100 });
    const resolved = await resolveAgent(harness.db, { stage: 'build', stack: 'react' });
    expect(resolved.agent?.slug).toBe('general-purpose');
    expect(resolved.agent?.fallback).toBe(true);
  });

  it('fallback is not a candidate', async () => {
    await insertAgent({ slug: 'general-purpose', stages: ['build'], fallback: true, sortOrder: 0 });
    await insertAgent({ slug: 'universal-build', stages: ['build'], sortOrder: 50 });
    const resolved = await resolveAgent(harness.db, { stage: 'build' });
    expect(resolved.agent?.slug).toBe('universal-build');
    expect(resolved.agent?.fallback).toBe(false);
  });

  it('equal sortOrder is broken by slug', async () => {
    await insertAgent({ slug: 'tie-b', stages: ['verify'], sortOrder: 7 });
    await insertAgent({ slug: 'tie-a', stages: ['verify'], sortOrder: 7 });
    const resolved = await resolveAgent(harness.db, { stage: 'verify' });
    expect(resolved.agent?.slug).toBe('tie-a');
  });

  it('skills are the bound set (order not asserted)', async () => {
    const reactDev = await insertAgent({ slug: 'react-dev', stages: ['build'], stacks: ['react'] });
    const react = await insertSkill('react-19', 'React rules');
    const typescript = await insertSkill('typescript-strict', 'TS rules');
    await bind(reactDev.id, react);
    await bind(reactDev.id, typescript);

    const resolved = await resolveAgent(harness.db, { stage: 'build', stack: 'react' });
    expect(resolved.agent?.slug).toBe('react-dev');
    expect(resolved.skills.map((skill) => skill.slug).sort()).toEqual(['react-19', 'typescript-strict']);
    expect(resolved.skills.find((skill) => skill.slug === 'react-19')?.body).toBe('React rules');
    expect([...(resolved.agent?.skillSlugs ?? [])].sort()).toEqual(['react-19', 'typescript-strict']);
  });
});
