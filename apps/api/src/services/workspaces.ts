import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import {
  decisions,
  intents,
  jobs,
  notifications,
  projects,
  users,
  workspaces,
} from '../db/schema.js';
import { HttpError } from '../errors.js';
import { recordAudit } from './audit.js';

/**
 * Deletes a workspace and every project, intent, run, memory claim, notification,
 * invitation and membership that belongs to it. Runners stay in their owners'
 * accounts; deleting the projects removes their project bindings and tokens.
 */
export async function deleteWorkspace(
  db: Database,
  input: { readonly workspaceId: string; readonly actorId: string },
): Promise<readonly string[]> {
  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .select({ id: workspaces.id, key: workspaces.key })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .for('update');
    if (!workspace) throw new HttpError('NOT_FOUND', 'Workspace not found');

    const projectRows = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.workspaceId, workspace.id));
    const projectIds = projectRows.map((row) => row.id);

    const intentConditions = [eq(intents.workspaceId, workspace.id)];
    if (projectIds.length > 0) intentConditions.push(inArray(intents.projectId, projectIds));
    const intentRows = await tx
      .select({ id: intents.id })
      .from(intents)
      .where(or(...intentConditions));
    const intentIds = intentRows.map((row) => row.id);

    if (intentIds.length > 0) {
      const jobRows = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(inArray(jobs.intentId, intentIds));
      const jobIds = jobRows.map((row) => row.id);
      const notificationConditions = [];
      if (projectIds.length > 0) notificationConditions.push(inArray(notifications.projectId, projectIds));
      if (intentIds.length > 0) notificationConditions.push(inArray(notifications.intentId, intentIds));
      if (jobIds.length > 0) {
        notificationConditions.push(
          and(
            eq(notifications.kind, 'runner_offline'),
            inArray(notifications.sourceId, jobIds),
          ),
        );
      }
      if (notificationConditions.length > 0) {
        await tx.delete(notifications).where(or(...notificationConditions));
      }
    } else if (projectIds.length > 0) {
      await tx
        .delete(notifications)
        .where(inArray(notifications.projectId, projectIds));
    }

    await tx
      .update(users)
      .set({ activeWorkspaceId: null })
      .where(eq(users.activeWorkspaceId, workspace.id));
    if (projectIds.length > 0) {
      await tx
        .update(users)
        .set({ activeProjectId: null })
        .where(inArray(users.activeProjectId, projectIds));
    }

    const decisionConditions = [eq(decisions.workspaceId, workspace.id)];
    if (projectIds.length > 0) decisionConditions.push(inArray(decisions.projectId, projectIds));
    if (intentIds.length > 0) decisionConditions.push(inArray(decisions.intentId, intentIds));
    await tx.delete(decisions).where(or(...decisionConditions));

    if (projectIds.length > 0) {
      const projectIdText = sql.join(
        projectIds.map((id) => sql`${id}::text`),
        sql`, `,
      );
      await tx.execute(sql`
        delete from outbox
        where payload->'node'->>'projectId' in (${projectIdText})
           or payload->'point'->>'projectId' in (${projectIdText})
           or payload->'edge'->>'projectId' in (${projectIdText})
      `);
    }

    await tx.delete(intents).where(or(...intentConditions));
    await tx.delete(projects).where(eq(projects.workspaceId, workspace.id));
    await tx.delete(workspaces).where(eq(workspaces.id, workspace.id));
    await recordAudit(tx, {
      actorKind: 'user',
      actorId: input.actorId,
      action: 'workspace.delete',
      target: workspace.key,
      meta: { projects: projectIds.length, intents: intentIds.length },
    });
    return projectIds;
  });
}
