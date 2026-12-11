import { and, eq, inArray, isNull, notInArray } from 'drizzle-orm';
import { ProjectKeySchema } from '@intentra/contracts';
import type { Database, QueryExecutor } from '../db/client.js';
import { projectRunners, projects, runners, workspaceMembers, workspaces } from '../db/schema.js';
import { HttpError } from '../errors.js';

const MAX_DECLARED_KEYS = 100;

export interface BindingSyncResult {
  readonly added: number;
  readonly stale: number;
  readonly deleted: number;
}

const declaredKeysOf = (values: readonly string[]): readonly string[] => {
  const keys = new Set<string>();
  for (const value of values) {
    const parsed = ProjectKeySchema.safeParse(value.trim());
    if (parsed.success) keys.add(parsed.data);
  }
  return [...keys].slice(0, MAX_DECLARED_KEYS);
};

export async function syncRunnerBindings(
  db: Database,
  input: {
    readonly runnerId: string;
    readonly declaredKeys: readonly string[];
    readonly now: Date;
  },
): Promise<BindingSyncResult> {
  const keys = declaredKeysOf(input.declaredKeys);
  return db.transaction(async (tx) => {
    const [runner] = await tx
      .select()
      .from(runners)
      .where(eq(runners.id, input.runnerId))
      .for('update');
    if (!runner) throw new HttpError('NOT_FOUND', 'Runner not found');

    const declared =
      keys.length === 0
        ? []
        : await tx
            .select({ id: projects.id, workspaceId: projects.workspaceId })
            .from(projects)
            .where(and(inArray(projects.key, keys), isNull(projects.archivedAt)));
    const workspaceIds = [...new Set(declared.map((project) => project.workspaceId))].sort();
    for (const workspaceId of workspaceIds) {
      await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .for('share');
    }
    const roles =
      workspaceIds.length === 0
        ? []
        : await tx
            .select({ workspaceId: workspaceMembers.workspaceId, role: workspaceMembers.role })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.userId, runner.ownerUserId),
                inArray(workspaceMembers.workspaceId, workspaceIds),
              ),
            );
    const roleByWorkspace = new Map(roles.map((row) => [row.workspaceId, row.role]));
    let added = 0;
    let deleted = 0;
    for (const project of declared) {
      const role = roleByWorkspace.get(project.workspaceId);
      if (role !== 'owner' && role !== 'editor') {
        const removed = await tx
          .delete(projectRunners)
          .where(
            and(eq(projectRunners.runnerId, runner.id), eq(projectRunners.projectId, project.id)),
          )
          .returning({ projectId: projectRunners.projectId });
        deleted += removed.length;
        continue;
      }
      const [row] = await tx
        .insert(projectRunners)
        .values({ projectId: project.id, runnerId: runner.id })
        .onConflictDoUpdate({
          target: [projectRunners.projectId, projectRunners.runnerId],
          set: { staleAt: null },
        })
        .returning({ projectId: projectRunners.projectId });
      if (row !== undefined) added += 1;
    }
    const declaredProjectIds = declared.map((project) => project.id);
    const staleRows = await tx
      .update(projectRunners)
      .set({ staleAt: input.now })
      .where(
        and(
          eq(projectRunners.runnerId, runner.id),
          isNull(projectRunners.staleAt),
          ...(declaredProjectIds.length === 0
            ? []
            : [notInArray(projectRunners.projectId, declaredProjectIds)]),
        ),
      )
      .returning({ projectId: projectRunners.projectId });
    return { added, stale: staleRows.length, deleted };
  });
}

export async function removeBindingsForLostAccess(
  executor: QueryExecutor,
  input: { readonly userId: string; readonly workspaceId: string },
): Promise<number> {
  const removed = await executor
    .delete(projectRunners)
    .where(
      and(
        inArray(
          projectRunners.runnerId,
          executor.select({ id: runners.id }).from(runners).where(eq(runners.ownerUserId, input.userId)),
        ),
        inArray(
          projectRunners.projectId,
          executor
            .select({ id: projects.id })
            .from(projects)
            .where(eq(projects.workspaceId, input.workspaceId)),
        ),
      ),
    )
    .returning({ projectId: projectRunners.projectId });
  return removed.length;
}

export async function activeBindingProjectIds(
  db: Database,
  runnerId: string,
): Promise<readonly string[]> {
  const rows = await db
    .select({ projectId: projectRunners.projectId })
    .from(projectRunners)
    .innerJoin(projects, eq(projects.id, projectRunners.projectId))
    .where(
      and(
        eq(projectRunners.runnerId, runnerId),
        isNull(projectRunners.staleAt),
        isNull(projects.archivedAt),
      ),
    );
  return rows.map((row) => row.projectId);
}
