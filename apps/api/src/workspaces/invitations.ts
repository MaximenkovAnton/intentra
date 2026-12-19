import { and, eq, isNull, sql } from 'drizzle-orm';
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

export interface AcceptInvitationResult {
  readonly workspace: WorkspaceRef;
  readonly created: boolean;
}

export interface RevokeInvitationResult {
  readonly invitation: typeof workspaceInvitations.$inferSelect;
  readonly revoked: boolean;
}

export async function revokeInvitation(
  db: Database,
  input: {
    readonly workspaceId: string;
    readonly invitationId: string;
    readonly actorId: string;
    readonly now: Date;
  },
): Promise<RevokeInvitationResult> {
  return db.transaction(async (tx) => {
    const [invitation] = await tx
      .select()
      .from(workspaceInvitations)
      .where(
        and(
          eq(workspaceInvitations.id, input.invitationId),
          eq(workspaceInvitations.workspaceId, input.workspaceId),
        ),
      )
      .for('update');
    if (!invitation) throw new HttpError('NOT_FOUND', 'Invitation not found');
    if (invitation.acceptedAt !== null) throw new HttpError('CONFLICT', 'Invitation already accepted');
    if (invitation.revokedAt !== null) return { invitation, revoked: false };
    const [revoked] = await tx
      .update(workspaceInvitations)
      .set({ revokedAt: input.now, revokedBy: input.actorId })
      .where(eq(workspaceInvitations.id, invitation.id))
      .returning();
    if (!revoked) throw new HttpError('INTERNAL', 'Invitation revoke returned no row');
    return { invitation: revoked, revoked: true };
  });
}

const readWorkspaceRef = async (
  executor: QueryExecutor,
  workspaceId: string,
  role: ProjectRole,
): Promise<WorkspaceRef> => {
  const [workspace] = await executor
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!workspace) throw new HttpError('NOT_FOUND', 'Workspace not found');
  const [counted] = await executor
    .select({ value: sql<number>`count(*)::int` })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspace.id), isNull(projects.archivedAt)));
  return {
    key: workspace.key,
    name: workspace.name,
    role,
    projectCount: Number(counted?.value ?? 0),
  };
};

const findMemberRole = async (
  executor: QueryExecutor,
  workspaceId: string,
  userId: string,
): Promise<ProjectRole | null> => {
  const [member] = await executor
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
    )
    .limit(1);
  return member?.role ?? null;
};

export async function acceptInvitation(
  db: Database,
  input: { readonly token: string; readonly userId: string; readonly email: string; readonly now: Date },
): Promise<AcceptInvitationResult> {
  const tokenHash = sha256(input.token);
  return db.transaction(async (tx) => {
    const [invitation] = await tx
      .select()
      .from(workspaceInvitations)
      .where(eq(workspaceInvitations.tokenHash, tokenHash))
      .for('update');
    if (!invitation) throw new HttpError('NOT_FOUND', 'Invitation not found');

    if (invitation.acceptedAt !== null) {
      if (invitation.acceptedBy !== input.userId) {
        throw new HttpError('NOT_FOUND', 'Invitation not found');
      }
      const role = await findMemberRole(tx, invitation.workspaceId, input.userId);
      if (role === null) throw new HttpError('NOT_FOUND', 'Invitation not found');
      return {
        workspace: await readWorkspaceRef(tx, invitation.workspaceId, role),
        created: false,
      };
    }

    if (invitation.revokedAt !== null) throw new HttpError('NOT_FOUND', 'Invitation not found');
    if (invitation.email !== null && invitation.email !== input.email) {
      throw new HttpError('FORBIDDEN', 'Forbidden');
    }
    if (invitation.expiresAt.getTime() <= input.now.getTime()) {
      throw new HttpError('NOT_FOUND', 'Invitation not found');
    }
    if ((await findMemberRole(tx, invitation.workspaceId, input.userId)) !== null) {
      throw new HttpError('CONFLICT', 'Already a workspace member');
    }

    const member = await insertWorkspaceMember(tx, {
      workspaceId: invitation.workspaceId,
      userId: input.userId,
      role: invitation.role,
      direct: true,
    });
    if (member === null) throw new HttpError('CONFLICT', 'Already a workspace member');
    await tx
      .update(workspaceInvitations)
      .set({ acceptedAt: input.now, acceptedBy: input.userId })
      .where(eq(workspaceInvitations.id, invitation.id));

    return {
      workspace: await readWorkspaceRef(tx, invitation.workspaceId, invitation.role),
      created: true,
    };
  });
}
