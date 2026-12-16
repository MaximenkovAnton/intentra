import { and, eq, inArray } from 'drizzle-orm';
import type { ProjectRole } from '@intentra/contracts';
import { isAtLeast } from '../auth/rbac.js';
import type { Database, QueryExecutor } from '../db/client.js';
import { projects, users, workspaceMembers, workspaces, type WorkspaceMemberRow } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { removeBindingsForLostAccess } from '../orchestrator/bindings.js';
import { recordAudit } from './audit.js';

export interface WorkspaceMemberUpsert {
  readonly workspaceId: string;
  readonly userId: string;
  readonly role: ProjectRole;
  readonly direct: boolean;
}

export type WorkspaceMemberUpsertResult =
  | { readonly kind: 'conflict' }
  | { readonly kind: 'member'; readonly member: WorkspaceMemberRow };

export async function upsertWorkspaceMember(
  executor: QueryExecutor,
  input: WorkspaceMemberUpsert,
): Promise<WorkspaceMemberUpsertResult> {
  const [existing] = await executor
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, input.workspaceId),
        eq(workspaceMembers.userId, input.userId),
      ),
    )
    .for('update');
  if (!existing) {
    const [created] = await executor
      .insert(workspaceMembers)
      .values({
        workspaceId: input.workspaceId,
        userId: input.userId,
        role: input.role,
        direct: input.direct,
      })
      .returning();
    if (!created) throw new HttpError('INTERNAL', 'Member insert returned no row');
    return { kind: 'member', member: created };
  }
  if (isAtLeast(existing.role, input.role)) return { kind: 'conflict' };
  const [updated] = await executor
    .update(workspaceMembers)
    .set({ role: input.role, direct: input.direct ? true : existing.direct })
    .where(
      and(
        eq(workspaceMembers.workspaceId, input.workspaceId),
        eq(workspaceMembers.userId, input.userId),
      ),
    )
    .returning();
  if (!updated) throw new HttpError('INTERNAL', 'Member update returned no row');
  return { kind: 'member', member: updated };
}

export async function insertWorkspaceMember(
  executor: QueryExecutor,
  input: WorkspaceMemberUpsert,
): Promise<WorkspaceMemberRow | null> {
  const [created] = await executor
    .insert(workspaceMembers)
    .values({
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: input.role,
      direct: input.direct,
    })
    .onConflictDoNothing()
    .returning();
  return created ?? null;
}

export async function changeWorkspaceMemberRole(
  db: Database,
  input: { readonly workspaceId: string; readonly userId: string; readonly role: ProjectRole },
): Promise<WorkspaceMemberRow> {
  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .for('update');
    if (!workspace) throw new HttpError('NOT_FOUND', 'Workspace not found');
    const [member] = await tx
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, input.workspaceId),
          eq(workspaceMembers.userId, input.userId),
        ),
      )
      .for('update');
    if (!member) throw new HttpError('NOT_FOUND', 'Member not found');
    if (member.role === 'owner' && input.role !== 'owner') {
      const owners = await tx
        .select({ userId: workspaceMembers.userId })
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, input.workspaceId), eq(workspaceMembers.role, 'owner')),
        );
      if (owners.length <= 1) throw new HttpError('CONFLICT', 'Cannot demote the last workspace owner');
    }
    const [updated] = await tx
      .update(workspaceMembers)
      .set({ role: input.role })
      .where(
        and(
          eq(workspaceMembers.workspaceId, input.workspaceId),
          eq(workspaceMembers.userId, input.userId),
        ),
      )
      .returning();
    if (!updated) throw new HttpError('INTERNAL', 'Member update returned no row');
    if (!isAtLeast(updated.role, 'editor')) {
      await removeBindingsForLostAccess(tx, {
        userId: input.userId,
        workspaceId: input.workspaceId,
      });
    }
    return updated;
  });
}

async function removeMemberInTransaction(
  tx: QueryExecutor,
  input: { readonly workspaceId: string; readonly userId: string },
  lastOwnerMessage = 'Cannot remove the last workspace owner',
): Promise<WorkspaceMemberRow> {
  const [workspace] = await tx
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, input.workspaceId))
    .for('update');
  if (!workspace) throw new HttpError('NOT_FOUND', 'Workspace not found');
  const [member] = await tx
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, input.workspaceId),
        eq(workspaceMembers.userId, input.userId),
      ),
    )
    .for('update');
  if (!member) throw new HttpError('NOT_FOUND', 'Member not found');
  if (member.role === 'owner') {
    const owners = await tx
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, input.workspaceId), eq(workspaceMembers.role, 'owner')),
      );
    if (owners.length <= 1) throw new HttpError('CONFLICT', lastOwnerMessage);
  }
  await removeBindingsForLostAccess(tx, {
    userId: input.userId,
    workspaceId: input.workspaceId,
  });
  await tx
    .delete(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, input.workspaceId),
        eq(workspaceMembers.userId, input.userId),
      ),
    );
  await tx
    .update(users)
    .set({ activeProjectId: null })
    .where(
      and(
        eq(users.id, input.userId),
        inArray(
          users.activeProjectId,
          tx
            .select({ id: projects.id })
            .from(projects)
            .where(eq(projects.workspaceId, input.workspaceId)),
        ),
      ),
    );
  await tx
    .update(users)
    .set({ activeWorkspaceId: null })
    .where(and(eq(users.id, input.userId), eq(users.activeWorkspaceId, input.workspaceId)));
  return member;
}

export async function removeWorkspaceMember(
  db: Database,
  input: { readonly workspaceId: string; readonly userId: string },
): Promise<WorkspaceMemberRow> {
  return db.transaction((tx) => removeMemberInTransaction(tx, input));
}

export async function leaveWorkspace(
  db: Database,
  input: { readonly workspaceId: string; readonly userId: string; readonly workspaceKey: string },
): Promise<WorkspaceMemberRow> {
  return db.transaction(async (tx) => {
    const member = await removeMemberInTransaction(
      tx,
      input,
      'Cannot leave the workspace as its last owner',
    );
    await recordAudit(tx, {
      actorKind: 'user',
      actorId: input.userId,
      action: 'workspace.leave',
      target: input.workspaceKey,
      meta: { role: member.role },
    });
    return member;
  });
}
