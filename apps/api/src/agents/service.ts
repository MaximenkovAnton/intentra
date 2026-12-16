import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import {
  CatalogSlugSchema,
  SkillCatalogueSchema,
  type Agent,
  type AgentList,
  type CatalogListQuery,
  type CreateAgentInput,
  type CreateSkillInput,
  type Skill,
  type SkillList,
  type SkillMaterial,
  type UpdateAgentInput,
  type UpdateSkillInput,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { agentSkills, agents, skills, type AgentRow, type SkillRow } from '../db/schema.js';
import { HttpError, isPgUniqueViolation } from '../errors.js';
import { pageOf } from '../pagination.js';
import { recordAudit } from '../services/audit.js';
import { agentRunCounts } from '../read-models/agents.js';
import { toAgentDto, toSkillDto, toSkillMaterial } from './dto.js';
import { parseSkillSourceDocument, type SkillSourceFetcher } from './skill-source.js';

interface AgentCursor {
  readonly sortOrder: number;
  readonly slug: string;
}

interface LoadedAgent {
  readonly row: AgentRow;
  readonly skillSlugs: string[];
  readonly runs: number;
}

const SORT_ORDER_PATTERN = /^-?\d+$/;

const encodeAgentCursor = (cursor: AgentCursor): string =>
  Buffer.from(`${cursor.sortOrder}|${cursor.slug}`, 'utf8').toString('base64url');

const decodeAgentCursor = (raw: string): AgentCursor => {
  const [rawSortOrder, slug, ...rest] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const sortOrder =
    rawSortOrder !== undefined && SORT_ORDER_PATTERN.test(rawSortOrder) ? Number(rawSortOrder) : Number.NaN;
  const parsedSlug = CatalogSlugSchema.safeParse(slug);
  if (rest.length > 0 || !Number.isSafeInteger(sortOrder) || !parsedSlug.success) {
    throw new HttpError('VALIDATION', 'Invalid pagination cursor');
  }
  return { sortOrder, slug: parsedSlug.data };
};

const encodeSkillCursor = (slug: string): string => Buffer.from(slug, 'utf8').toString('base64url');

const decodeSkillCursor = (raw: string): string => {
  const parsed = CatalogSlugSchema.safeParse(Buffer.from(raw, 'base64url').toString('utf8'));
  if (!parsed.success) throw new HttpError('VALIDATION', 'Invalid pagination cursor');
  return parsed.data;
};

const skillRowsFor = async (db: Database, slugs: readonly string[]): Promise<Map<string, SkillRow>> => {
  if (slugs.length === 0) return new Map();
  const rows = await db.select().from(skills).where(inArray(skills.slug, [...slugs]));
  return new Map(rows.map((row) => [row.slug, row]));
};

const orderedSkillRows = (slugs: readonly string[], found: ReadonlyMap<string, SkillRow>): SkillRow[] => {
  const missing = slugs.filter((slug) => !found.has(slug));
  if (missing.length > 0) {
    throw new HttpError('VALIDATION', 'Unknown skill slugs', { unknownSkillSlugs: [...missing].sort() });
  }
  return slugs.map((slug) => {
    const row = found.get(slug);
    if (row === undefined) throw new HttpError('VALIDATION', 'Unknown skill slugs', { unknownSkillSlugs: [slug] });
    return row;
  });
};

const assertSkillCatalogue = (rows: ReadonlyArray<SkillRow>): void => {
  if (!SkillCatalogueSchema.safeParse(rows.map(toSkillMaterial)).success) {
    throw new HttpError('VALIDATION', 'Skill catalogue exceeds its limits');
  }
};

const loadAgent = async (db: Database, id: string): Promise<LoadedAgent> => {
  const [row] = await db.select().from(agents).where(eq(agents.id, id)).limit(1);
  if (!row) throw new HttpError('NOT_FOUND', 'Agent not found');
  const bindings = await db
    .select({ slug: skills.slug })
    .from(agentSkills)
    .innerJoin(skills, eq(skills.id, agentSkills.skillId))
    .where(eq(agentSkills.agentId, id));
  const runs = (await agentRunCounts(db, [row.slug])).get(row.slug) ?? 0;
  return { row, skillSlugs: bindings.map((binding) => binding.slug), runs };
};

const loadSkill = async (db: Database, id: string): Promise<SkillRow> => {
  const [row] = await db.select().from(skills).where(eq(skills.id, id)).limit(1);
  if (!row) throw new HttpError('NOT_FOUND', 'Skill not found');
  return row;
};

const assertBoundCatalogues = async (db: Database, skillId: string, body: string): Promise<void> => {
  const bound = await db
    .select({ agentId: agentSkills.agentId })
    .from(agentSkills)
    .where(eq(agentSkills.skillId, skillId));
  const agentIds = bound.map((row) => row.agentId);
  if (agentIds.length === 0) return;
  const rows = await db
    .select({
      agentId: agentSkills.agentId,
      skillId: skills.id,
      slug: skills.slug,
      title: skills.title,
      description: skills.description,
      body: skills.body,
    })
    .from(agentSkills)
    .innerJoin(skills, eq(skills.id, agentSkills.skillId))
    .where(inArray(agentSkills.agentId, agentIds));
  const groups = new Map<string, SkillMaterial[]>();
  for (const row of rows) {
    const material: SkillMaterial = {
      slug: row.slug,
      title: row.title,
      description: row.description,
      body: row.skillId === skillId ? body : row.body,
    };
    const group = groups.get(row.agentId);
    if (group === undefined) groups.set(row.agentId, [material]);
    else group.push(material);
  }
  for (const catalogue of groups.values()) {
    if (!SkillCatalogueSchema.safeParse(catalogue).success) {
      throw new HttpError('VALIDATION', 'Skill catalogue exceeds its limits');
    }
  }
};

export async function listAgents(db: Database, query: CatalogListQuery): Promise<AgentList> {
  const cursor = query.cursor === undefined ? null : decodeAgentCursor(query.cursor);
  const rows = await db
    .select()
    .from(agents)
    .where(
      cursor === null
        ? undefined
        : sql`(${agents.sortOrder}, ${agents.slug}) > (${cursor.sortOrder}, ${cursor.slug})`,
    )
    .orderBy(asc(agents.sortOrder), asc(agents.slug))
    .limit(query.limit + 1);
  const { page, nextCursor } = pageOf(rows, query.limit, (row) =>
    encodeAgentCursor({ sortOrder: row.sortOrder, slug: row.slug }),
  );
  const ids = page.map((row) => row.id);
  const bindings =
    ids.length === 0
      ? []
      : await db
          .select({ agentId: agentSkills.agentId, slug: skills.slug })
          .from(agentSkills)
          .innerJoin(skills, eq(skills.id, agentSkills.skillId))
          .where(inArray(agentSkills.agentId, ids));
  const slugsByAgent = new Map<string, string[]>();
  for (const binding of bindings) {
    const list = slugsByAgent.get(binding.agentId);
    if (list === undefined) slugsByAgent.set(binding.agentId, [binding.slug]);
    else list.push(binding.slug);
  }
  const runsBySlug = await agentRunCounts(
    db,
    page.map((row) => row.slug),
  );
  return {
    items: page.map((row) =>
      toAgentDto(row, slugsByAgent.get(row.id) ?? [], runsBySlug.get(row.slug) ?? 0),
    ),
    nextCursor,
  };
}

export async function getAgent(db: Database, id: string): Promise<Agent> {
  const loaded = await loadAgent(db, id);
  return toAgentDto(loaded.row, loaded.skillSlugs, loaded.runs);
}

export async function createAgent(db: Database, actorId: string, input: CreateAgentInput): Promise<Agent> {
  const found = await skillRowsFor(db, input.skillSlugs);
  const chosen = orderedSkillRows(input.skillSlugs, found);
  assertSkillCatalogue(chosen);
  try {
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(agents)
        .values({
          slug: input.slug,
          title: input.title,
          role: input.role,
          description: input.description,
          goal: input.goal,
          stages: input.stages,
          stacks: input.stacks,
          enabled: input.enabled,
          sortOrder: input.sortOrder,
        })
        .returning();
      if (!row) throw new HttpError('INTERNAL', 'Agent insert returned no row');
      if (chosen.length > 0) {
        await tx.insert(agentSkills).values(chosen.map((skill) => ({ agentId: row.id, skillId: skill.id })));
      }
      return row;
    });
    await recordAudit(db, { actorKind: 'user', actorId, action: 'agent.create', target: created.slug });
    const runs = (await agentRunCounts(db, [created.slug])).get(created.slug) ?? 0;
    return toAgentDto(created, input.skillSlugs, runs);
  } catch (error: unknown) {
    if (isPgUniqueViolation(error)) throw new HttpError('CONFLICT', 'Agent slug already exists');
    throw error;
  }
}

export async function updateAgent(
  db: Database,
  actorId: string,
  id: string,
  input: UpdateAgentInput,
): Promise<Agent> {
  const current = await getAgent(db, id);
  if (current.fallback && input.enabled === false) {
    throw new HttpError('CONFLICT', 'The fallback agent cannot be disabled');
  }
  let finalSkillSlugs = current.skillSlugs;
  let added: SkillRow[] = [];
  if (input.skillSlugs !== undefined) {
    finalSkillSlugs = [...new Set([...current.skillSlugs, ...input.skillSlugs])];
    const found = await skillRowsFor(db, finalSkillSlugs);
    const selected = orderedSkillRows(finalSkillSlugs, found);
    assertSkillCatalogue(selected);
    added = selected.filter((row) => !current.skillSlugs.includes(row.slug));
  }
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(agents)
      .set({
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.role === undefined ? {} : { role: input.role }),
        ...(input.description === undefined ? {} : { description: input.description }),
        ...(input.goal === undefined ? {} : { goal: input.goal }),
        ...(input.stages === undefined ? {} : { stages: input.stages }),
        ...(input.stacks === undefined ? {} : { stacks: input.stacks }),
        ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
        ...(input.sortOrder === undefined ? {} : { sortOrder: input.sortOrder }),
        updatedAt: sql`now()`,
      })
      .where(eq(agents.id, id))
      .returning();
    if (!row) throw new HttpError('NOT_FOUND', 'Agent not found');
    if (added.length > 0) {
      await tx
        .insert(agentSkills)
        .values(added.map((skill) => ({ agentId: id, skillId: skill.id })))
        .onConflictDoNothing();
    }
    return row;
  });
  await recordAudit(db, {
    actorKind: 'user',
    actorId,
    action: 'agent.update',
    target: updated.slug,
    meta: { fields: Object.keys(input).sort() },
  });
  return toAgentDto(updated, finalSkillSlugs, current.runs);
}

export async function deleteAgent(db: Database, actorId: string, id: string): Promise<void> {
  const current = await getAgent(db, id);
  if (current.fallback) throw new HttpError('CONFLICT', 'The fallback agent cannot be deleted');
  await db.delete(agents).where(eq(agents.id, id));
  await recordAudit(db, {
    actorKind: 'user',
    actorId,
    action: 'agent.delete',
    target: current.slug,
    meta: { id: current.id },
  });
}

export async function detachAgentSkill(
  db: Database,
  actorId: string,
  agentId: string,
  skillSlug: string,
): Promise<void> {
  const current = await getAgent(db, agentId);
  const [skill] = await db.select().from(skills).where(eq(skills.slug, skillSlug)).limit(1);
  if (!skill) throw new HttpError('NOT_FOUND', 'Skill not found');
  const removed = await db
    .delete(agentSkills)
    .where(and(eq(agentSkills.agentId, agentId), eq(agentSkills.skillId, skill.id)))
    .returning({ agentId: agentSkills.agentId });
  if (removed.length === 0) return;
  await recordAudit(db, {
    actorKind: 'user',
    actorId,
    action: 'agent.update',
    target: current.slug,
    meta: { fields: ['skillSlugs'], detached: skill.slug },
  });
}

export async function listSkills(db: Database, query: CatalogListQuery): Promise<SkillList> {
  const cursor = query.cursor === undefined ? null : decodeSkillCursor(query.cursor);
  const rows = await db
    .select()
    .from(skills)
    .where(cursor === null ? undefined : gt(skills.slug, cursor))
    .orderBy(asc(skills.slug))
    .limit(query.limit + 1);
  const { page, nextCursor } = pageOf(rows, query.limit, (row) => encodeSkillCursor(row.slug));
  return { items: page.map(toSkillDto), nextCursor };
}

export async function createSkill(db: Database, actorId: string, input: CreateSkillInput): Promise<Skill> {
  try {
    const [row] = await db
      .insert(skills)
      .values({
        slug: input.slug,
        title: input.title,
        description: input.description,
        body: input.body,
        sourceUrl: input.sourceUrl ?? null,
      })
      .returning();
    if (!row) throw new HttpError('INTERNAL', 'Skill insert returned no row');
    await recordAudit(db, { actorKind: 'user', actorId, action: 'skill.create', target: row.slug });
    return toSkillDto(row);
  } catch (error: unknown) {
    if (isPgUniqueViolation(error)) throw new HttpError('CONFLICT', 'Skill slug already exists');
    throw error;
  }
}

export async function updateSkill(
  db: Database,
  actorId: string,
  id: string,
  input: UpdateSkillInput,
): Promise<Skill> {
  const current = await loadSkill(db, id);
  if (input.body !== undefined) await assertBoundCatalogues(db, id, input.body);
  const bodyChanged = input.body !== undefined && input.body !== current.body;
  const sourceChanged = input.sourceUrl !== undefined && input.sourceUrl !== current.sourceUrl;
  const [row] = await db
    .update(skills)
    .set({
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.body === undefined ? {} : { body: input.body }),
      ...(input.sourceUrl === undefined ? {} : { sourceUrl: input.sourceUrl }),
      ...(bodyChanged || sourceChanged ? { sourceUpdatedAt: null } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(skills.id, id))
    .returning();
  if (!row) throw new HttpError('NOT_FOUND', 'Skill not found');
  await recordAudit(db, {
    actorKind: 'user',
    actorId,
    action: 'skill.update',
    target: row.slug,
    meta: { fields: Object.keys(input).sort() },
  });
  return toSkillDto(row);
}

export async function refreshSkillSource(
  db: Database,
  actorId: string,
  id: string,
  source: SkillSourceFetcher,
): Promise<Skill> {
  const current = await loadSkill(db, id);
  if (current.sourceUrl === null) throw new HttpError('VALIDATION', 'Skill has no source URL');
  let raw: string;
  try {
    raw = await source.fetch(current.sourceUrl);
  } catch (error: unknown) {
    if (error instanceof HttpError) throw error;
    throw new HttpError('UPSTREAM_FAILED', 'Skill source request failed');
  }
  const body = parseSkillSourceDocument(raw);
  await assertBoundCatalogues(db, id, body);
  const [row] = await db
    .update(skills)
    .set({ body, sourceUpdatedAt: sql`now()`, updatedAt: sql`now()` })
    .where(eq(skills.id, id))
    .returning();
  if (!row) throw new HttpError('NOT_FOUND', 'Skill not found');
  await recordAudit(db, {
    actorKind: 'user',
    actorId,
    action: 'skill.refresh',
    target: row.slug,
    meta: { sourceUrl: current.sourceUrl },
  });
  return toSkillDto(row);
}

export async function deleteSkill(db: Database, actorId: string, id: string): Promise<void> {
  const row = await loadSkill(db, id);
  await db.delete(skills).where(eq(skills.id, id));
  await recordAudit(db, {
    actorKind: 'user',
    actorId,
    action: 'skill.delete',
    target: row.slug,
    meta: { id: row.id },
  });
}
