import { eq, sql } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { agentSkills, agents, skills } from '../../db/schema.js';
import { SEED_AGENTS } from './agents.js';
import { SEED_SKILLS } from './skills.js';

export interface SeedResult {
  readonly seeded: boolean;
  readonly agents: number;
  readonly skills: number;
}

const alreadySeeded: SeedResult = { seeded: false, agents: 0, skills: 0 };

export async function seedAgentCatalog(db: Database): Promise<SeedResult> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ count: sql<number>`count(*)::int` }).from(agents);
    if ((existing?.count ?? 0) > 0) {
      const withoutRole = await tx
        .select({ id: agents.id, slug: agents.slug, title: agents.title })
        .from(agents)
        .where(eq(agents.role, ''));
      const seedRoles = new Map(SEED_AGENTS.map((agent) => [agent.slug, agent.role]));
      for (const row of withoutRole) {
        const role = seedRoles.get(row.slug) ?? row.title.trim();
        if (role === '') continue;
        await tx.update(agents).set({ role }).where(eq(agents.id, row.id));
      }
      return alreadySeeded;
    }

    const skillRows = await tx
      .insert(skills)
      .values(
        SEED_SKILLS.map((skill) => ({
          slug: skill.slug,
          title: skill.title,
          description: skill.description,
          body: skill.body,
          sourceUrl: skill.sourceUrl ?? null,
          builtin: true,
        })),
      )
      .returning({ id: skills.id, slug: skills.slug });
    const skillIdBySlug = new Map(skillRows.map((row) => [row.slug, row.id]));

    const agentRows = await tx
      .insert(agents)
      .values(
        SEED_AGENTS.map((agent) => ({
          slug: agent.slug,
          title: agent.title,
          role: agent.role,
          description: agent.description,
          goal: agent.goal,
          stages: [...agent.stages],
          stacks: [...agent.stacks],
          enabled: true,
          builtin: true,
          fallback: agent.fallback,
          sortOrder: agent.sortOrder,
        })),
      )
      .returning({ id: agents.id, slug: agents.slug });
    const agentIdBySlug = new Map(agentRows.map((row) => [row.slug, row.id]));

    const links = SEED_AGENTS.flatMap((agent) => {
      const agentId = agentIdBySlug.get(agent.slug);
      if (agentId === undefined) throw new Error(`seedAgentCatalog: agent ${agent.slug} was not inserted`);
      return agent.skillSlugs.map((skillSlug) => {
        const skillId = skillIdBySlug.get(skillSlug);
        if (skillId === undefined) {
          throw new Error(`seedAgentCatalog: agent ${agent.slug} references unknown skill ${skillSlug}`);
        }
        return { agentId, skillId };
      });
    });
    if (links.length > 0) await tx.insert(agentSkills).values(links);

    return { seeded: true, agents: agentRows.length, skills: skillRows.length };
  });
}
