import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { SearchHit, SearchResponse } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { intentProjectKeys } from '../intents/scope.js';
import { intents, memoryClaims, projects, projectRunners, runners } from '../db/schema.js';

export const escapeLike = (value: string): string =>
  value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');

const compareIdsAsc = (a: string, b: string): number => (a === b ? 0 : a < b ? -1 : 1);

const mergeHits = (groups: readonly (readonly SearchHit[])[], limit: number): readonly SearchHit[] => {
  const seen = new Set<string>();
  const all: SearchHit[] = [];
  for (const group of groups) {
    for (const hit of group) {
      const key = `${hit.kind}:${hit.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(hit);
    }
  }
  return all
    .sort(
      (a, b) =>
        b.score - a.score || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0) || compareIdsAsc(a.id, b.id),
    )
    .slice(0, limit);
};

export interface SearchAccess {
  readonly projectIds: readonly string[];
  readonly workspaceIds: readonly string[];
  readonly workspaceId?: string;
}

export async function search(
  db: Database,
  access: SearchAccess,
  query: string,
  limit: number,
): Promise<SearchResponse> {
  const allowedProjectIds = access.projectIds;
  const allowedWorkspaceIds = access.workspaceIds;
  if (allowedProjectIds.length === 0 && allowedWorkspaceIds.length === 0) {
    return { query, projects: [], intents: [], runners: [], memory: [], total: 0 };
  }
  const pattern = `%${escapeLike(query)}%`;
  const workspaceScope = access.workspaceId;
  const [projectRows, intentRows, runnerRows, memoryRows] = await Promise.all([
    db
      .select({
        id: projects.id,
        key: projects.key,
        workspaceId: projects.workspaceId,
        title: projects.name,
        score: sql<number>`similarity(${projects.name}, ${query})`,
      })
      .from(projects)
      .where(
        and(
          inArray(projects.id, allowedProjectIds),
          workspaceScope === undefined ? undefined : eq(projects.workspaceId, workspaceScope),
          isNull(projects.archivedAt),
          sql`${projects.name} ilike ${pattern} escape '\\'`,
        ),
      )
      .orderBy(
        desc(sql`similarity(${projects.name}, ${query})`),
        asc(projects.name),
        asc(projects.id),
      )
      .limit(limit),
    db
      .select({
        id: intents.id,
        title: intents.title,
        subtitle: sql<string>`left(${intents.statement}, 200)`,
        projectKey: projects.key,
        workspaceId: sql<string | null>`coalesce(${intents.workspaceId}, ${projects.workspaceId})`,
        score: sql<number>`greatest(similarity(${intents.title}, ${query}), similarity(${intents.statement}, ${query}))`,
      })
      .from(intents)
      .leftJoin(projects, eq(intents.projectId, projects.id))
      .where(
        and(
          sql`coalesce(${intents.workspaceId}, ${projects.workspaceId}) = any(${sql.param(allowedWorkspaceIds)}::uuid[])`,
          workspaceScope === undefined
            ? undefined
            : sql`coalesce(${intents.workspaceId}, ${projects.workspaceId}) = ${workspaceScope}`,
          isNull(projects.archivedAt),
          sql`(${intents.title} ilike ${pattern} escape '\\' or ${intents.statement} ilike ${pattern} escape '\\')`,
        ),
      )
      .orderBy(
        desc(
          sql`greatest(similarity(${intents.title}, ${query}), similarity(${intents.statement}, ${query}))`,
        ),
        asc(intents.title),
        asc(intents.id),
      )
      .limit(limit),
    db
      .select({
        id: runners.id,
        title: runners.name,
        status: runners.status,
        score: sql<number>`similarity(${runners.name}, ${query})`,
      })
      .from(runners)
      .innerJoin(projectRunners, eq(projectRunners.runnerId, runners.id))
      .innerJoin(projects, eq(projectRunners.projectId, projects.id))
      .where(
        and(
          inArray(projectRunners.projectId, allowedProjectIds),
          workspaceScope === undefined ? undefined : eq(projects.workspaceId, workspaceScope),
          isNull(projects.archivedAt),
          sql`${runners.name} ilike ${pattern} escape '\\'`,
        ),
      )
      .groupBy(runners.id, runners.name, runners.status)
      .orderBy(
        desc(sql`similarity(${runners.name}, ${query})`),
        asc(runners.name),
        asc(runners.id),
      )
      .limit(limit),
    db
      .select({
        id: memoryClaims.id,
        title: memoryClaims.key,
        subtitle: memoryClaims.statement,
        projectKey: projects.key,
        workspaceId: projects.workspaceId,
        score: sql<number>`greatest(similarity(${memoryClaims.key}, ${query}), similarity(${memoryClaims.statement}, ${query}))`,
      })
      .from(memoryClaims)
      .innerJoin(projects, eq(memoryClaims.projectId, projects.id))
      .where(
        and(
          inArray(memoryClaims.projectId, allowedProjectIds),
          workspaceScope === undefined ? undefined : eq(projects.workspaceId, workspaceScope),
          isNull(projects.archivedAt),
          sql`(${memoryClaims.key} ilike ${pattern} escape '\\' or ${memoryClaims.statement} ilike ${pattern} escape '\\')`,
        ),
      )
      .orderBy(
        desc(
          sql`greatest(similarity(${memoryClaims.key}, ${query}), similarity(${memoryClaims.statement}, ${query}))`,
        ),
        asc(memoryClaims.key),
        asc(memoryClaims.id),
      )
      .limit(limit),
  ]);

  const intentScopeKeys = await intentProjectKeys(
    db,
    intentRows.map((row) => row.id),
  );
  const projectsGroup: SearchHit[] = projectRows.map((row) => ({
    id: row.id,
    kind: 'project',
    workspaceId: row.workspaceId,
    projectKeys: [row.key],
    title: row.title,
    subtitle: row.key,
    projectKey: row.key,
    score: Number(row.score),
  }));
  const intentsGroup: SearchHit[] = intentRows.map((row) => ({
    id: row.id,
    kind: 'intent',
    workspaceId: row.workspaceId,
    projectKeys: [...(intentScopeKeys.get(row.id) ?? [])],
    title: row.title,
    subtitle: row.subtitle,
    projectKey: row.projectKey,
    score: Number(row.score),
  }));
  const runnersGroup: SearchHit[] = runnerRows.map((row) => ({
    id: row.id,
    kind: 'runner',
    workspaceId: null,
    projectKeys: [],
    title: row.title,
    subtitle: row.status,
    projectKey: null,
    score: Number(row.score),
  }));
  const memoryGroup: SearchHit[] = memoryRows.map((row) => ({
    id: row.id,
    kind: 'memory',
    workspaceId: row.workspaceId,
    projectKeys: row.projectKey === null ? [] : [row.projectKey],
    title: row.title,
    subtitle: row.subtitle,
    projectKey: row.projectKey,
    score: Number(row.score),
  }));
  const merged = mergeHits([projectsGroup, intentsGroup, runnersGroup, memoryGroup], limit);
  return {
    query,
    projects: merged.filter((hit) => hit.kind === 'project'),
    intents: merged.filter((hit) => hit.kind === 'intent'),
    runners: merged.filter((hit) => hit.kind === 'runner'),
    memory: merged.filter((hit) => hit.kind === 'memory'),
    total: merged.length,
  };
}
