import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { ProjectRole, WorkspaceRef } from '@intentra/contracts';
import { createHash, randomBytes } from 'node:crypto';
import type { Database, QueryExecutor } from '../db/client.js';
import { projects, workspaceInvitations, workspaceMembers, workspaces } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { insertWorkspaceMember } from '../services/workspace-members.js';

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const sha256 = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');

export function invitationLink(publicUrl: string, token: string): string {
  return `${publicUrl.replace(/\/$/, '')}/invite#${token}`;
}

export async function createInvitation(
  executor: QueryExecutor,
  input: {
    readonly workspaceId: string;
    readonly email: string | null;
    readonly role: ProjectRole;
    readonly invitedBy: string;
    readonly now: Date;
  },
): Promise<{ readonly invitation: typeof workspaceInvitations.$inferSelect; readonly token: string }> {
  const token = randomBytes(32).toString('base64url');
  const [invitation] = await executor
    .insert(workspaceInvitations)
    .values({
      workspaceId: input.workspaceId,
      email: input.email,
      role: input.role,
      tokenHash: sha256(token),
      invitedBy: input.invitedBy,
      expiresAt: new Date(input.now.getTime() + INVITATION_TTL_MS),
    })
    .returning();
  if (!invitation) throw new HttpError('INTERNAL', 'Invitation insert returned no row');
  return { invitation, token };
}

export async function acceptInvitation(
  db: Database,
  input: { readonly token: string; readonly userId: string; readonly email: string; readonly now: Date },
): Promise<WorkspaceRef> {
  const tokenHash = sha256(input.token);
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(workspaceInvitations)
      .set({ acceptedAt: input.now, acceptedBy: input.userId })
      .where(
        and(
          eq(workspaceInvitations.tokenHash, tokenHash),
          isNull(workspaceInvitations.acceptedAt),
          gt(workspaceInvitations.expiresAt, input.now),
        ),
      )
      .returning();
    if (!claimed) throw new HttpError('NOT_FOUND', 'Invitation not found');
    if (claimed.email !== null && claimed.email !== input.email) {
      throw new HttpError('FORBIDDEN', 'Forbidden');
    }
    const [existing] = await tx
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, claimed.workspaceId),
          eq(workspaceMembers.userId, input.userId),
        ),
      )
      .limit(1);
    if (existing) throw new HttpError('CONFLICT', 'Already a workspace member');
    const member = await insertWorkspaceMember(tx, {
      workspaceId: claimed.workspaceId,
      userId: input.userId,
      role: claimed.role,
      direct: true,
    });
    if (member === null) throw new HttpError('CONFLICT', 'Already a workspace member');
    const [workspace] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, claimed.workspaceId))
      .limit(1);
    if (!workspace) throw new HttpError('NOT_FOUND', 'Workspace not found');
    const [counted] = await tx
      .select({ value: sql<number>`count(*)::int` })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspace.id), isNull(projects.archivedAt)));
    return {
      key: workspace.key,
      name: workspace.name,
      role: claimed.role,
      projectCount: Number(counted?.value ?? 0),
    };
  });
}
