import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  AcceptInvitationInputSchema,
  AddMemberInputSchema,
  ApiErrorSchema,
  CreateInvitationInputSchema,
  CreateInvitationResultSchema,
  CreateWorkspaceInputSchema,
  InvitationListSchema,
  MemberListSchema,
  MemberSchema,
  QueueViewSchema,
  UpdateMemberInputSchema,
  UpdateWorkspaceInputSchema,
  WorkspaceDetailSchema,
  WorkspaceListSchema,
  WorkspaceRefSchema,
  type Invitation,
  type ProjectRole,
  type Workspace,
  type WorkspaceDetail,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Database } from '../db/client.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser, currentWorkspace, currentWorkspaceRole } from '../auth/rbac.js';
import { HttpError, isPgUniqueViolation } from '../errors.js';
import { toMemberDto } from '../dto.js';
import { afterCreatedAt, createdAtText, decodeCursor, encodeCursor, pageOf } from '../pagination.js';
import {
  projects,
  users,
  workspaceInvitations,
  workspaceMembers,
  workspaces,
  type WorkspaceRow,
} from '../db/schema.js';
import { workspaceMemberships } from '../read-models/context.js';
import { workspaceQueue } from '../read-models/queue.js';
import { recordAudit } from '../services/audit.js';
import {
  changeWorkspaceMemberRole,
  leaveWorkspace,
  removeWorkspaceMember,
  upsertWorkspaceMember,
} from '../services/workspace-members.js';
import { deleteWorkspace } from '../services/workspaces.js';
import { acceptInvitation, createInvitation, invitationLink, revokeInvitation } from '../workspaces/invitations.js';

const toWorkspaceDto = (workspace: WorkspaceRow): Workspace => ({
  id: workspace.id,
  key: workspace.key,
  name: workspace.name,
  reservedInteractiveShare: workspace.reservedInteractiveShare,
  createdAt: workspace.createdAt.toISOString(),
});

const workspaceDetail = async (
  db: Database,
  workspace: WorkspaceRow,
  role: ProjectRole,
): Promise<WorkspaceDetail> => {
  const [projectCount] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(projects)
    .where(eq(projects.workspaceId, workspace.id));
  const [memberCount] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, workspace.id));
  return {
    ...toWorkspaceDto(workspace),
    role,
    counts: { projects: projectCount?.value ?? 0, members: memberCount?.value ?? 0 },
  };
};

const invitationStatus = (
  row: typeof workspaceInvitations.$inferSelect,
  now: Date,
): Invitation['status'] => {
  if (row.acceptedAt !== null) return 'accepted';
  if (row.revokedAt !== null) return 'revoked';
  if (row.expiresAt.getTime() <= now.getTime()) return 'expired';
  return 'pending';
};

const toInvitationDto = (
  row: typeof workspaceInvitations.$inferSelect,
  now: Date,
): Invitation => ({
  id: row.id,
  email: row.email,
  role: row.role,
  status: invitationStatus(row, now),
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt.toISOString(),
  acceptedAt: row.acceptedAt === null ? null : row.acceptedAt.toISOString(),
  revokedAt: row.revokedAt === null ? null : row.revokedAt.toISOString(),
});

export function registerWorkspaceRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    '/api/invitations/accept',
    {
      preHandler: [guards.requireUser],
      schema: {
        body: AcceptInvitationInputSchema,
        response: {
          200: WorkspaceRefSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const { workspace, created } = await acceptInvitation(deps.db, {
        token: request.body.token,
        userId: user.id,
        email: user.email,
        now: deps.now(),
      });
      if (created) {
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: user.id,
          action: 'workspace.invite.accept',
          target: workspace.key,
        });
      }
      return workspace;
    },
  );

  typed.get(
    '/api/workspaces',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: { 200: WorkspaceListSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const memberships = await workspaceMemberships(deps.db, user.id);
      return {
        items: memberships.map(({ key, name, role, projectCount }) => ({
          key,
          name,
          role,
          projectCount,
        })),
      };
    },
  );

  typed.post(
    '/api/workspaces',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        body: CreateWorkspaceInputSchema,
        response: {
          201: WorkspaceDetailSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const body = request.body;
      try {
        const workspace = await deps.db.transaction(async (tx) => {
          const [created] = await tx
            .insert(workspaces)
            .values({ key: body.key, name: body.name })
            .returning();
          if (!created) throw new HttpError('INTERNAL', 'Workspace insert returned no row');
          await tx
            .insert(workspaceMembers)
            .values({ workspaceId: created.id, userId: user.id, role: 'owner', direct: true });
          return created;
        });
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: user.id,
          action: 'workspace.create',
          target: workspace.key,
        });
        reply.status(201);
        return {
          ...toWorkspaceDto(workspace),
          role: 'owner',
          counts: { projects: 0, members: 1 },
        } satisfies WorkspaceDetail;
      } catch (error: unknown) {
        if (isPgUniqueViolation(error)) throw new HttpError('CONFLICT', 'Workspace key already exists');
        throw error;
      }
    },
  );

  typed.get(
    '/api/workspaces/:key',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        response: { 200: WorkspaceDetailSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => workspaceDetail(deps.db, currentWorkspace(request), currentWorkspaceRole(request)),
  );

  typed.get(
    '/api/workspaces/:key/queue',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        response: { 200: QueueViewSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const workspace = currentWorkspace(request);
      return workspaceQueue(deps.db, workspace, workspace.reservedInteractiveShare, deps.now());
    },
  );

  typed.patch(
    '/api/workspaces/:key',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string() }),
        body: UpdateWorkspaceInputSchema,
        response: {
          200: WorkspaceDetailSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const workspace = currentWorkspace(request);
      const body = request.body;
      let updated: WorkspaceRow;
      try {
        const [row] = await deps.db
          .update(workspaces)
          .set({
            ...(body.name === undefined ? {} : { name: body.name }),
            ...(body.key === undefined ? {} : { key: body.key }),
            ...(body.reservedInteractiveShare === undefined
              ? {}
              : { reservedInteractiveShare: body.reservedInteractiveShare }),
          })
          .where(eq(workspaces.id, workspace.id))
          .returning();
        if (!row) throw new HttpError('NOT_FOUND', 'Workspace not found');
        updated = row;
      } catch (error: unknown) {
        if (isPgUniqueViolation(error)) throw new HttpError('CONFLICT', 'Workspace key already exists');
        throw error;
      }
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: user.id,
        action: 'workspace.update',
        target: updated.key,
        meta: { fields: Object.keys(body) },
      });
      return workspaceDetail(deps.db, updated, currentWorkspaceRole(request));
    },
  );

  typed.post(
    '/api/workspaces/:key/leave',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        response: {
          204: z.void(),
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const workspace = currentWorkspace(request);
      await leaveWorkspace(deps.db, {
        workspaceId: workspace.id,
        userId: user.id,
        workspaceKey: workspace.key,
      });
      return reply.status(204).send();
    },
  );

  typed.delete(
    '/api/workspaces/:key',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string() }),
        response: {
          204: z.void(),
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const workspace = currentWorkspace(request);
      const projectIds = await deleteWorkspace(deps.db, {
        workspaceId: workspace.id,
        actorId: user.id,
      });
      if (projectIds.length > 0) {
        try {
          await deps.memory.deleteProjects(projectIds);
        } catch (error: unknown) {
          request.log.warn(
            {
              workspace: workspace.key,
              projects: projectIds.length,
              error: error instanceof Error ? error.name : 'unknown',
            },
            'workspace external memory cleanup failed',
          );
        }
      }
      return reply.status(204).send();
    },
  );

  typed.post(
    '/api/workspaces/:key/invitations',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string() }),
        body: CreateInvitationInputSchema,
        response: {
          201: CreateInvitationResultSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const workspace = currentWorkspace(request);
      const email = request.body.email ?? null;
      const created = await createInvitation(deps.db, {
        workspaceId: workspace.id,
        email,
        role: request.body.role,
        invitedBy: user.id,
        now: deps.now(),
      });
      const link = invitationLink(deps.config.publicUrl, created.token);
      let emailSent = false;
      if (email !== null) {
        emailSent = await deps.channels.sendTransactionalEmail(
          email,
          `Invitation to ${workspace.name}`,
          `You were invited to the workspace ${workspace.name}. Accept: ${link}`,
        );
      }
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: user.id,
        action: 'workspace.invite.create',
        target: workspace.key,
        meta: { role: request.body.role, emailBound: email !== null, emailSent },
      });
      reply.status(201);
      return {
        invitation: toInvitationDto(created.invitation, deps.now()),
        token: created.token,
        link,
        emailSent,
      };
    },
  );

  typed.get(
    '/api/workspaces/:key/invitations',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string() }),
        response: { 200: InvitationListSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const workspace = currentWorkspace(request);
      const rows = await deps.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.workspaceId, workspace.id))
        .orderBy(desc(workspaceInvitations.createdAt));
      return { items: rows.map((row) => toInvitationDto(row, deps.now())) };
    },
  );

  typed.delete(
    '/api/workspaces/:key/invitations/:id',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string(), id: z.string().uuid() }),
        response: { 204: z.void(), 403: ApiErrorSchema, 404: ApiErrorSchema, 409: ApiErrorSchema },
      },
    },
    async (request, reply) => {
      const actor = currentUser(request);
      const workspace = currentWorkspace(request);
      const revoked = await revokeInvitation(deps.db, {
        workspaceId: workspace.id,
        invitationId: request.params.id,
        actorId: actor.id,
        now: deps.now(),
      });
      if (revoked.revoked) {
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: actor.id,
          action: 'workspace.invite.revoke',
          target: workspace.key,
          meta: { invitationId: revoked.invitation.id },
        });
      }
      return reply.status(204).send();
    },
  );

  typed.get(
    '/api/workspaces/:key/members',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        querystring: z.object({
          cursor: z.string().min(1).max(200).optional(),
          limit: z.coerce.number().int().min(1).max(50).default(50),
        }),
        response: { 200: MemberListSchema, 400: ApiErrorSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const workspace = currentWorkspace(request);
      const { limit } = request.query;
      const cursor = request.query.cursor ? decodeCursor(request.query.cursor) : null;
      const conditions = [eq(workspaceMembers.workspaceId, workspace.id)];
      if (cursor) conditions.push(afterCreatedAt(workspaceMembers.createdAt, workspaceMembers.userId, cursor));
      const rows = await deps.db
        .select({ member: workspaceMembers, user: users, cursorAt: createdAtText(workspaceMembers.createdAt) })
        .from(workspaceMembers)
        .innerJoin(users, eq(users.id, workspaceMembers.userId))
        .where(and(...conditions))
        .orderBy(desc(workspaceMembers.createdAt), desc(workspaceMembers.userId))
        .limit(limit + 1);
      const { page, nextCursor } = pageOf(rows, limit, (row) =>
        encodeCursor({ createdAt: row.cursorAt, id: row.member.userId }),
      );
      return {
        items: page.map((row) => toMemberDto(row.member, row.user)),
        nextCursor,
      };
    },
  );

  typed.patch(
    '/api/workspaces/:key/members/:userId',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string(), userId: z.string().uuid() }),
        body: UpdateMemberInputSchema,
        response: {
          200: MemberSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const actor = currentUser(request);
      const workspace = currentWorkspace(request);
      const member = await changeWorkspaceMemberRole(deps.db, {
        workspaceId: workspace.id,
        userId: request.params.userId,
        role: request.body.role,
      });
      const [user] = await deps.db.select().from(users).where(eq(users.id, member.userId)).limit(1);
      if (!user) throw new HttpError('NOT_FOUND', 'Member not found');
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: actor.id,
        action: 'member.role',
        target: workspace.key,
        meta: { userId: member.userId, role: member.role },
      });
      return toMemberDto(member, user);
    },
  );

  typed.delete(
    '/api/workspaces/:key/members/:userId',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string(), userId: z.string().uuid() }),
        response: { 204: z.void(), 403: ApiErrorSchema, 404: ApiErrorSchema, 409: ApiErrorSchema },
      },
    },
    async (request, reply) => {
      const actor = currentUser(request);
      const workspace = currentWorkspace(request);
      const removed = await removeWorkspaceMember(deps.db, {
        workspaceId: workspace.id,
        userId: request.params.userId,
      });
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: actor.id,
        action: 'member.remove',
        target: workspace.key,
        meta: { userId: removed.userId, role: removed.role },
      });
      return reply.status(204).send();
    },
  );

  typed.post(
    '/api/workspaces/:key/members',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('owner')],
      schema: {
        params: z.object({ key: z.string() }),
        body: AddMemberInputSchema,
        response: {
          201: MemberSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const actor = currentUser(request);
      const workspace = currentWorkspace(request);
      const [target] = await deps.db
        .select()
        .from(users)
        .where(eq(users.email, request.body.email))
        .limit(1);
      if (!target) throw new HttpError('NOT_FOUND', 'User has not signed in yet');
      try {
        const result = await deps.db.transaction(async (tx) => {
          await tx
            .select({ id: workspaces.id })
            .from(workspaces)
            .where(eq(workspaces.id, workspace.id))
            .for('update');
          return upsertWorkspaceMember(tx, {
            workspaceId: workspace.id,
            userId: target.id,
            role: request.body.role,
            direct: true,
          });
        });
        if (result.kind === 'conflict') {
          throw new HttpError('CONFLICT', 'User already has this role or a higher role');
        }
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: actor.id,
          action: 'member.add',
          target: workspace.key,
          meta: { userId: target.id, role: request.body.role },
        });
        reply.status(201);
        return toMemberDto(result.member, target);
      } catch (error: unknown) {
        if (isPgUniqueViolation(error)) throw new HttpError('CONFLICT', 'User is already a member');
        throw error;
      }
    },
  );
}
