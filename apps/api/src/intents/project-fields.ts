import { eq } from 'drizzle-orm';
import { PlanSchema, type PlanTask } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { intents, projects } from '../db/schema.js';
import { readArtifactMeta } from './artifacts.js';
import { intentScopeProjects } from './scope.js';

const PLAN_ARTIFACT = 'plan';

export interface RequirementProjectFields {
  readonly projectIds: readonly string[];
  readonly projectKeys: readonly string[];
}

export const EMPTY_PROJECT_FIELDS: RequirementProjectFields = {
  projectIds: [],
  projectKeys: [],
};

export interface IntentProjectIdentity {
  readonly key: string;
  readonly name: string;
}

export interface IntentProjectIdentities {
  readonly anchorProjectId: string | null;
  readonly byId: ReadonlyMap<string, IntentProjectIdentity>;
}

export async function readPlanTasks(
  db: Database,
  intentId: string,
): Promise<readonly PlanTask[]> {
  const meta = await readArtifactMeta(db, intentId, PLAN_ARTIFACT);
  if (meta === null) return [];
  const parsed = PlanSchema.safeParse(meta);
  return parsed.success ? parsed.data.tasks : [];
}

export async function intentProjectIdentities(
  db: Database,
  intentId: string,
): Promise<IntentProjectIdentities> {
  const [intent] = await db
    .select({ projectId: intents.projectId })
    .from(intents)
    .where(eq(intents.id, intentId))
    .limit(1);
  const anchorProjectId = intent?.projectId ?? null;
  const scope = await intentScopeProjects(db, intentId);
  const byId = new Map<string, IntentProjectIdentity>(
    scope.map((project) => [project.id, { key: project.key, name: project.name }]),
  );
  if (anchorProjectId !== null && !byId.has(anchorProjectId)) {
    const [anchor] = await db
      .select({ id: projects.id, key: projects.key, name: projects.name })
      .from(projects)
      .where(eq(projects.id, anchorProjectId))
      .limit(1);
    if (anchor !== undefined) byId.set(anchor.id, { key: anchor.key, name: anchor.name });
  }
  return { anchorProjectId, byId };
}

// Criteria have no project column of their own: a plan task names the criterion in its acceptance
// list and carries the project, so the API derives the criterion's real projects from the plan.
export async function requirementProjectFields(
  db: Database,
  intentId: string,
  planTasks?: readonly PlanTask[],
): Promise<ReadonlyMap<string, RequirementProjectFields>> {
  const tasks = planTasks ?? (await readPlanTasks(db, intentId));
  if (tasks.length === 0) return new Map();
  const { anchorProjectId, byId } = await intentProjectIdentities(db, intentId);
  const fields = new Map<string, { projectIds: string[]; projectKeys: string[] }>();
  for (const task of tasks) {
    const projectId = task.projectId ?? anchorProjectId;
    if (projectId === null) continue;
    const projectKey = byId.get(projectId)?.key ?? projectId;
    for (const acId of task.acceptance) {
      const key = acId.toUpperCase();
      const entry = fields.get(key) ?? { projectIds: [], projectKeys: [] };
      if (!entry.projectIds.includes(projectId)) {
        entry.projectIds.push(projectId);
        entry.projectKeys.push(projectKey);
      }
      fields.set(key, entry);
    }
  }
  return fields;
}

export const requirementProjectFieldsOf = (
  acId: string,
  fields: ReadonlyMap<string, RequirementProjectFields> | undefined,
): RequirementProjectFields => fields?.get(acId.toUpperCase()) ?? EMPTY_PROJECT_FIELDS;
