import { asc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { ProjectRef } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { intentProjects, intents, projects, workspaces, type IntentRow } from '../db/schema.js';
import type { IntentScopeDto } from '../dto.js';

export async function intentScopes(
  db: Database,
  rows: readonly IntentRow[],
  workspace?: { readonly id: string; readonly key: string },
): Promise<ReadonlyMap<string, IntentScopeDto>> {
  if (rows.length === 0) return new Map();
  const ids = rows.map((row) => row.id);
  const anchorIds = rows.flatMap((row) => (row.projectId === null ? [] : [row.projectId]));
  const [scopeRows, anchors] = await Promise.all([
    db
      .select({
        intentId: intentProjects.intentId,
        id: projects.id,
        key: projects.key,
        name: projects.name,
        workspaceId: projects.workspaceId,
      })
      .from(intentProjects)
      .innerJoin(projects, eq(projects.id, intentProjects.projectId))
      .where(inArray(intentProjects.intentId, ids))
      .orderBy(intentProjects.position),
    anchorIds.length === 0
      ? []
      : db
          .select({ id: projects.id, key: projects.key, name: projects.name, workspaceId: projects.workspaceId })
          .from(projects)
          .where(inArray(projects.id, anchorIds)),
  ]);
  const anchorById = new Map(anchors.map((project) => [project.id, project]));
  const projectsByIntent = new Map<string, ProjectRef[]>();
  for (const row of scopeRows) {
    const list = projectsByIntent.get(row.intentId) ?? [];
    list.push({ id: row.id, key: row.key, name: row.name });
    projectsByIntent.set(row.intentId, list);
  }
  const workspaceIds = new Set<string>();
  const resolved = new Map<string, { workspaceId: string | null; projects: readonly ProjectRef[] }>();
  for (const row of rows) {
    const anchor = row.projectId === null ? undefined : anchorById.get(row.projectId);
    const scope = projectsByIntent.get(row.id) ?? (anchor === undefined ? [] : [{ id: anchor.id, key: anchor.key, name: anchor.name }]);
    const workspaceId = row.workspaceId ?? anchor?.workspaceId ?? null;
    if (workspaceId !== null) workspaceIds.add(workspaceId);
    resolved.set(row.id, { workspaceId, projects: scope });
  }
  const workspaceRows =
    workspace !== undefined || workspaceIds.size === 0
      ? []
      : await db
          .select({ id: workspaces.id, key: workspaces.key })
          .from(workspaces)
          .where(inArray(workspaces.id, [...workspaceIds]));
  const keyById =
    workspace === undefined
      ? new Map(workspaceRows.map((row) => [row.id, row.key]))
      : new Map([[workspace.id, workspace.key]]);
  const result = new Map<string, IntentScopeDto>();
  for (const [intentId, entry] of resolved) {
    if (entry.workspaceId === null) continue;
    result.set(intentId, {
      workspaceId: entry.workspaceId,
      workspaceKey: keyById.get(entry.workspaceId) ?? '',
      projects: entry.projects,
    });
  }
  return result;
}

export async function intentScope(db: Database, intent: IntentRow): Promise<IntentScopeDto> {
  const scopes = await intentScopes(db, [intent]);
  const scope = scopes.get(intent.id);
  if (scope === undefined) throw new Error(`intent ${intent.id} has no workspace`);
  return scope;
}

export interface IntentScopeProject {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

export async function intentScopeProjects(
  db: Database,
  intentId: string,
): Promise<readonly IntentScopeProject[]> {
  return db
    .select({ id: intentProjects.projectId, key: projects.key, name: projects.name })
    .from(intentProjects)
    .innerJoin(projects, eq(projects.id, intentProjects.projectId))
    .where(eq(intentProjects.intentId, intentId))
    .orderBy(asc(intentProjects.position));
}

export async function intentProjectKeys(
  db: Database,
  intentIds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const ids = [...new Set(intentIds)];
  if (ids.length === 0) return new Map();
  const anchorProjects = alias(projects, 'anchor_projects');
  const rows = await db
    .select({
      intentId: intents.id,
      key: projects.key,
      anchorKey: anchorProjects.key,
    })
    .from(intents)
    .leftJoin(intentProjects, eq(intentProjects.intentId, intents.id))
    .leftJoin(projects, eq(projects.id, intentProjects.projectId))
    .leftJoin(anchorProjects, eq(anchorProjects.id, intents.projectId))
    .where(inArray(intents.id, ids))
    .orderBy(asc(intents.id), asc(intentProjects.position));
  const keys = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const row of rows) {
    if (row.key === null) continue;
    keys.get(row.intentId)?.push(row.key);
  }
  for (const row of rows) {
    const list = keys.get(row.intentId);
    if (list === undefined || list.length > 0 || row.anchorKey === null) continue;
    list.push(row.anchorKey);
  }
  return keys;
}

export async function intentPromptAnchor(db: Database, intent: IntentRow): Promise<string | null> {
  if (intent.projectId !== null) return intent.projectId;
  const [row] = await db
    .select({ projectId: intentProjects.projectId })
    .from(intentProjects)
    .where(eq(intentProjects.intentId, intent.id))
    .orderBy(intentProjects.position)
    .limit(1);
  return row?.projectId ?? null;
}

export const anchorProjectId = (intent: IntentRow): string => {
  if (intent.projectId === null) throw new Error(`intent ${intent.id} has no anchor project`);
  return intent.projectId;
};
