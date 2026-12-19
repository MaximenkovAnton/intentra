import type { Agent, Skill, SkillMaterial } from '@intentra/contracts';
import type { AgentRow, SkillRow } from '../db/schema.js';

const iso = (value: Date): string => value.toISOString();

export function toSkillMaterial(skill: Pick<SkillRow, 'slug' | 'title' | 'description' | 'body'>): SkillMaterial {
  return { slug: skill.slug, title: skill.title, description: skill.description, body: skill.body };
}

export function toAgentDto(
  agent: AgentRow,
  skillSlugs: readonly string[],
  runs: number,
): Agent {
  return {
    id: agent.id,
    slug: agent.slug,
    title: agent.title,
    role: agent.role,
    description: agent.description,
    goal: agent.goal,
    stages: agent.stages,
    stacks: agent.stacks,
    skillSlugs: [...skillSlugs],
    enabled: agent.enabled,
    builtin: agent.builtin,
    fallback: agent.fallback,
    runs,
    sortOrder: agent.sortOrder,
    createdAt: iso(agent.createdAt),
    updatedAt: iso(agent.updatedAt),
  };
}

export function toSkillDto(skill: SkillRow): Skill {
  return {
    id: skill.id,
    slug: skill.slug,
    title: skill.title,
    description: skill.description,
    body: skill.body,
    builtin: skill.builtin,
    sourceUrl: skill.sourceUrl,
    sourceUpdatedAt: skill.sourceUpdatedAt === null ? null : iso(skill.sourceUpdatedAt),
    createdAt: iso(skill.createdAt),
    updatedAt: iso(skill.updatedAt),
  };
}
