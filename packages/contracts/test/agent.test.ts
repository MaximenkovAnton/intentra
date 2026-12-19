import { describe, expect, it } from 'vitest';
import {
  AgentListSchema,
  AgentSchema,
  AgentStageSchema,
  CreateAgentInputSchema,
  CreateSkillInputSchema,
  JobPayloadSchema,
  PlanTaskSchema,
  SkillCatalogueSchema,
  SkillListSchema,
  SkillMaterialSchema,
  SkillSchema,
  StageKindSchema,
  UpdateAgentInputSchema,
  UpdateSkillInputSchema,
} from '../src/index.js';

const agent = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'typescript-dev',
  title: 'TypeScript dev',
  role: 'Implementer',
  description: 'TypeScript engineer',
  goal: 'Ship typed code',
  stages: ['build'],
  stacks: ['typescript'],
  skillSlugs: ['typescript-strict'],
  enabled: true,
  builtin: false,
  fallback: false,
  runs: 4,
  sortOrder: 0,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
};

const skill = {
  id: '00000000-0000-4000-8000-000000000002',
  slug: 'typescript-strict',
  title: 'TypeScript strict',
  description: 'strict mode',
  body: 'always on',
  builtin: false,
  sourceUrl: null,
  sourceUpdatedAt: null,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
};

const material = (slug: string, body = 'body') => ({
  slug,
  title: 'Skill',
  description: 'Description',
  body,
});

describe('agent catalogue contracts', () => {
  it('accepts a valid agent, skill and list envelope and applies the create defaults', () => {
    expect(AgentSchema.parse(agent)).toEqual(agent);
    expect(SkillSchema.parse(skill)).toEqual(skill);

    const createdAgent = CreateAgentInputSchema.parse({
      slug: 'typescript-dev',
      title: 'TypeScript dev',
      role: 'Implementer',
      goal: 'Ship typed code',
    });
    expect(createdAgent).toMatchObject({
      role: 'Implementer',
      description: '',
      stages: [],
      stacks: [],
      skillSlugs: [],
      enabled: true,
      sortOrder: 0,
    });

    expect(
      CreateSkillInputSchema.parse({ slug: 'typescript-strict', title: 'TypeScript strict', body: 'always on' }),
    ).toMatchObject({ description: '' });

    expect(
      CreateSkillInputSchema.parse({
        slug: 'modern-web-guidance',
        title: 'Modern web guidance',
        body: 'Use the guide',
        sourceUrl: 'https://raw.githubusercontent.com/GoogleChrome/modern-web-guidance/main/skills/modern-web-guidance/SKILL.md',
      }).sourceUrl,
    ).toContain('raw.githubusercontent.com');
    expect(SkillSchema.safeParse({ ...skill, sourceUrl: 'http://example.com/SKILL.md' }).success).toBe(false);
    expect(
      SkillSchema.safeParse({ ...skill, sourceUrl: 'https://user:pass@example.com/SKILL.md' }).success,
    ).toBe(false);
    expect(
      SkillSchema.safeParse({ ...skill, sourceUrl: 'https://example.com:444/SKILL.md' }).success,
    ).toBe(false);
    expect(SkillSchema.safeParse({ ...skill, sourceUrl: 'x'.repeat(1001) }).success).toBe(false);

    expect(AgentListSchema.parse({ items: [agent], nextCursor: null }).nextCursor).toBeNull();
    expect(SkillListSchema.parse({ items: [skill], nextCursor: null }).nextCursor).toBeNull();
  });

  it('rejects an invalid slug, unknown stage, unknown stack and duplicate skill slugs', () => {
    const slugs = [
      { slug: 'a', valid: true },
      { slug: 'a'.repeat(64), valid: true },
      { slug: 'typescript-dev', valid: true },
      { slug: '', valid: false },
      { slug: 'TypeScript-dev', valid: false },
      { slug: '-dev', valid: false },
      { slug: 'a'.repeat(65), valid: false },
    ];
    for (const { slug, valid } of slugs) {
      expect(AgentSchema.safeParse({ ...agent, slug }).success).toBe(valid);
      expect(SkillSchema.safeParse({ ...skill, slug }).success).toBe(valid);
      expect(CreateAgentInputSchema.safeParse({ slug, title: 'Title', role: 'Implementer', goal: 'Goal' }).success).toBe(valid);
    }

    expect(AgentStageSchema.options).toContain('accept');
    expect(AgentStageSchema.options).toEqual(StageKindSchema.options);

    expect(AgentSchema.safeParse({ ...agent, stages: ['design'] }).success).toBe(false);
    expect(AgentSchema.safeParse({ ...agent, stacks: ['angular'] }).success).toBe(false);
    expect(AgentSchema.safeParse({ ...agent, skillSlugs: ['typescript-strict', 'typescript-strict'] }).success).toBe(
      false,
    );
    expect(
      AgentSchema.safeParse({
        ...agent,
        skillSlugs: Array.from({ length: 21 }, (_, index) => `skill-${index}`),
      }).success,
    ).toBe(false);
    expect(
      AgentSchema.safeParse({
        ...agent,
        skillSlugs: Array.from({ length: 20 }, (_, index) => `skill-${index}`),
      }).success,
    ).toBe(true);
  });

  it('rejects title, role, description, goal and body over their limits', () => {
    const agentLimits = [
      { field: 'title', length: 120, valid: true },
      { field: 'title', length: 121, valid: false },
      { field: 'role', length: 120, valid: true },
      { field: 'role', length: 121, valid: false },
      { field: 'description', length: 500, valid: true },
      { field: 'description', length: 501, valid: false },
      { field: 'goal', length: 8000, valid: true },
      { field: 'goal', length: 8001, valid: false },
    ] as const;
    for (const { field, length, valid } of agentLimits) {
      expect(AgentSchema.safeParse({ ...agent, [field]: 'x'.repeat(length) }).success).toBe(valid);
    }

    const skillLimits = [
      { field: 'title', length: 200, valid: true },
      { field: 'title', length: 201, valid: false },
      { field: 'description', length: 200, valid: true },
      { field: 'description', length: 201, valid: false },
      { field: 'body', length: 8192, valid: true },
      { field: 'body', length: 8193, valid: false },
    ] as const;
    for (const { field, length, valid } of skillLimits) {
      expect(SkillSchema.safeParse({ ...skill, [field]: 'x'.repeat(length) }).success).toBe(valid);
    }
  });

  it('keeps slug and system flags out of the update inputs and rejects an empty update', () => {
    const invalidAgents = [{}, { slug: 'x' }, { fallback: false }, { builtin: true }];
    for (const input of invalidAgents) {
      expect(UpdateAgentInputSchema.safeParse(input).success).toBe(false);
    }
    expect(UpdateAgentInputSchema.safeParse({ title: 'TypeScript dev' }).success).toBe(true);
    expect(UpdateAgentInputSchema.safeParse({ role: 'Implementer' }).success).toBe(true);

    const invalidSkills = [{}, { slug: 'x' }, { builtin: true }];
    for (const input of invalidSkills) {
      expect(UpdateSkillInputSchema.safeParse(input).success).toBe(false);
    }
    expect(UpdateSkillInputSchema.safeParse({ title: 'TypeScript strict' }).success).toBe(true);
    expect(UpdateSkillInputSchema.safeParse({ sourceUrl: null }).success).toBe(true);
    expect(UpdateSkillInputSchema.safeParse({ sourceUrl: 'https://example.com/SKILL.md' }).success).toBe(true);
    expect(UpdateSkillInputSchema.safeParse({ sourceUrl: 'http://example.com/SKILL.md' }).success).toBe(false);
  });
});

describe('agent job payloads', () => {
  const payload = { kind: 'build', prompt: 'do the task' };

  it('accepts a job payload with an agent and skills and without them', () => {
    const parsed = JobPayloadSchema.parse({
      ...payload,
      agent: { slug: 'react-dev', title: 'React dev' },
      skills: [material('typescript-strict'), material('react-strict')],
    });
    expect(parsed.agent?.slug).toBe('react-dev');
    expect(parsed.skills?.length).toBe(2);

    const legacy = JobPayloadSchema.parse(payload);
    expect(legacy.agent).toBeUndefined();
    expect(legacy.skills).toBeUndefined();
  });

  it('rejects a skill catalogue over 20 entries, with duplicate slugs or over 48 KB of bodies', () => {
    const unique = (count: number, body = 'body') =>
      Array.from({ length: count }, (_, index) => material(`skill-${index}`, body));

    expect(SkillCatalogueSchema.safeParse(unique(21)).success).toBe(false);
    expect(SkillCatalogueSchema.safeParse([material('typescript-strict'), material('typescript-strict')]).success).toBe(
      false,
    );
    expect(SkillCatalogueSchema.safeParse(unique(6, 'x'.repeat(8192))).success).toBe(true);
    expect(SkillCatalogueSchema.safeParse(unique(7, 'x'.repeat(8192))).success).toBe(false);
    expect(
      SkillCatalogueSchema.safeParse([
        ...unique(6, 'x'.repeat(8192)),
        material('skill-overflow', 'x'),
      ]).success,
    ).toBe(false);
  });

  it('rejects a skill material title, description or body over its limits', () => {
    const cases = [
      { field: 'title', length: 200, valid: true },
      { field: 'title', length: 201, valid: false },
      { field: 'description', length: 200, valid: true },
      { field: 'description', length: 201, valid: false },
      { field: 'body', length: 8192, valid: true },
      { field: 'body', length: 8193, valid: false },
    ] as const;
    for (const { field, length, valid } of cases) {
      expect(SkillMaterialSchema.safeParse({ ...material('typescript-strict'), [field]: 'x'.repeat(length) }).success).toBe(
        valid,
      );
    }
  });
});

describe('plan task stack', () => {
  const task = {
    id: 'contracts',
    title: 'Contracts',
    spec: 'Do the contracts work',
    acceptance: ['contracts compile'],
    reviewLens: 'code-reviewer',
  };

  it('accepts a plan task with and without a stack', () => {
    const parsed = PlanTaskSchema.parse({ ...task, stack: 'kotlin' });
    expect(parsed.stack).toBe('kotlin');
    expect(PlanTaskSchema.safeParse({ ...task, stack: 'x' }).success).toBe(true);
    expect(PlanTaskSchema.safeParse({ ...task, stack: 'x'.repeat(32) }).success).toBe(true);
    expect(PlanTaskSchema.parse(task).stack).toBeUndefined();
    expect(PlanTaskSchema.safeParse({ ...task, stack: '' }).success).toBe(false);
    expect(PlanTaskSchema.safeParse({ ...task, stack: 'x'.repeat(33) }).success).toBe(false);
    expect(parsed.reviewLens).toBe('code-reviewer');
  });
});
