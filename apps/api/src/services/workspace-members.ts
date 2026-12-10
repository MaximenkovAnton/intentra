import { and, eq } from 'drizzle-orm';
import type { ProjectRole } from '@intentra/contracts';
import { isAtLeast } from '../auth/rbac.js';
import type { QueryExecutor } from '../db/client.js';
import { workspaceMembers, type WorkspaceMemberRow } from '../db/schema.js';
import { HttpError } from '../errors.js';

export interface WorkspaceMemberUpsert {
  readonly workspaceId: string;
  readonly userId: string;
  readonly role: ProjectRole;
  readonly direct: boolean;
}

export type WorkspaceMemberUpsertResult =
  | { readonly kind: 'conflict' }
  | { readonly kind: 'member'; readonly member: WorkspaceMemberRow; readonly created: boolean };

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
    return { kind: 'member', member: created, created: true };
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
  return { kind: 'member', member: updated, created: false };
}
