import { and, arrayContains, eq } from 'drizzle-orm';
import type { Agent, SkillMaterial, StageKind } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { agentSkills, agents, skills, type AgentRow } from '../db/schema.js';
import { agentRunCounts } from '../read-models/agents.js';
import { toAgentDto, toSkillMaterial } from './dto.js';

export interface ResolveAgentInput {
  readonly stage: StageKind;
  readonly stack?: string;
  readonly lens?: string;
}

export interface ResolvedAgent {
  readonly agent: Agent | null;
  readonly skills: SkillMaterial[];
}

const bySortOrderThenSlug = (left: AgentRow, right: AgentRow): number => {
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
  if (left.slug === right.slug) return 0;
  return left.slug < right.slug ? -1 : 1;
};

const chooseCandidate = (candidates: ReadonlyArray<AgentRow>, input: ResolveAgentInput): AgentRow | null => {
  if (input.stage === 'review' && input.lens !== undefined) {
    const exact = candidates.find((candidate) => candidate.slug === input.lens);
    if (exact) return exact;
  }
  const stack = input.stack;
  const pool =
    stack === undefined
      ? [...candidates]
      : candidates.filter(
          (candidate) => candidate.stacks.length === 0 || candidate.stacks.some((value) => value === stack),
        );
  pool.sort((left, right) => {
    if (stack !== undefined) {
      const leftSpecific = left.stacks.length > 0 ? 0 : 1;
      const rightSpecific = right.stacks.length > 0 ? 0 : 1;
      if (leftSpecific !== rightSpecific) return leftSpecific - rightSpecific;
    }
    return bySortOrderThenSlug(left, right);
  });
  return pool[0] ?? null;
};

export type AgentLookup = Pick<Database, 'select'>;

export async function resolveAgent(db: AgentLookup, input: ResolveAgentInput): Promise<ResolvedAgent> {
  const candidates = await db
    .select()
    .from(agents)
    .where(and(eq(agents.enabled, true), eq(agents.fallback, false), arrayContains(agents.stages, [input.stage])));
  const chosen =
    chooseCandidate(candidates, input) ??
    (
      await db
        .select()
        .from(agents)
        .where(and(eq(agents.enabled, true), eq(agents.fallback, true)))
        .limit(1)
    )[0] ??
    null;
  if (chosen === null) return { agent: null, skills: [] };
  const bound = await db
    .select({
      slug: skills.slug,
      title: skills.title,
      description: skills.description,
      body: skills.body,
    })
    .from(agentSkills)
    .innerJoin(skills, eq(skills.id, agentSkills.skillId))
    .where(eq(agentSkills.agentId, chosen.id));
  const materials: SkillMaterial[] = bound.map(toSkillMaterial);
  const runs = (await agentRunCounts(db, [chosen.slug])).get(chosen.slug) ?? 0;
  return {
    agent: toAgentDto(
      chosen,
      materials.map((material) => material.slug),
      runs,
    ),
    skills: materials,
  };
}
