import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  AddMemberInputSchema,
  ApiErrorSchema,
  MemberListSchema,
  MemberSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentProject, currentUser } from '../auth/rbac.js';
import { HttpError, isPgUniqueViolation } from '../errors.js';
import { toMemberDto } from '../dto.js';
import { afterCreatedAt, createdAtText, decodeCursor, encodeCursor, pageOf } from '../pagination.js';
import {
  projectMembers,
  projectRunners,
  projects,
  runners,
  users,
  workspaceMembers,
  workspaces,
} from '../db/schema.js';
import { recordAudit } from '../services/audit.js';
import { upsertWorkspaceMember } from '../services/workspace-members.js';

export function registerMemberRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/projects/:key/members',
    {
      preHandler: [guards.requireUser, guards.projectAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        querystring: z.object({
          cursor: z.string().min(1).max(200).optional(),
          limit: z.coerce.number().int().min(1).max(50).default(50),
        }),
        response: { 200: MemberListSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => {
      const project = currentProject(request);
      const { limit } = request.query;
      const cursor = request.query.cursor ? decodeCursor(request.query.cursor) : null;
      const conditions = [eq(projectMembers.projectId, project.id)];
      if (cursor) conditions.push(afterCreatedAt(projectMembers.createdAt, projectMembers.userId, cursor));
      const rows = await deps.db
        .select({
          userId: projectMembers.userId,
          role: projectMembers.role,
          createdAt: projectMembers.createdAt,
          user: users,
          cursorAt: createdAtText(projectMembers.createdAt),
        })
        .from(projectMembers)
        .innerJoin(users, eq(users.id, projectMembers.userId))
        .where(and(...conditions))
        .orderBy(desc(projectMembers.createdAt), desc(projectMembers.userId))
        .limit(limit + 1);
      const { page, nextCursor } = pageOf(rows, limit, (row) =>
        encodeCursor({ createdAt: row.cursorAt, id: row.userId }),
      );
      return {
        items: page.map((row) => toMemberDto(row, row.user)),
        nextCursor,
      };
    },
  );

  typed.post(
    '/api/projects/:key/members',
    {
      preHandler: [guards.requireUser, guards.projectAccess('owner')],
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
      const project = currentProject(request);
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
            .where(eq(workspaces.id, project.workspaceId))
            .for('update');
          return upsertWorkspaceMember(tx, {
            workspaceId: project.workspaceId,
            userId: target.id,
            role: request.body.role,
            direct: false,
          });
        });
        if (result.kind === 'conflict') {
          throw new HttpError('CONFLICT', 'User already has this role or a higher role');
        }
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: actor.id,
          action: 'member.add',
          target: project.key,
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

  typed.delete(
    '/api/projects/:key/members/:userId',
    {
      preHandler: [guards.requireUser, guards.projectAccess('owner')],
      schema: {
        params: z.object({ key: z.string(), userId: z.string().uuid() }),
        response: { 204: z.void(), 403: ApiErrorSchema, 404: ApiErrorSchema, 409: ApiErrorSchema },
      },
    },
    async (request, reply) => {
      const actor = currentUser(request);
      const project = currentProject(request);
      const removed = await deps.db.transaction(async (tx) => {
        const [workspace] = await tx
          .select()
          .from(workspaces)
          .where(eq(workspaces.id, project.workspaceId))
          .for('update');
        if (!workspace) throw new HttpError('NOT_FOUND', 'Workspace not found');
        const [member] = await tx
          .select()
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspace.id),
              eq(workspaceMembers.userId, request.params.userId),
            ),
          )
          .limit(1);
        if (!member) throw new HttpError('NOT_FOUND', 'Member not found');
        const owners = await tx
          .select({ userId: workspaceMembers.userId })
          .from(workspaceMembers)
          .where(and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.role, 'owner')));
        if (member.role === 'owner' && owners.length <= 1) {
          throw new HttpError('CONFLICT', 'Cannot remove the last workspace owner');
        }
        if (member.direct) {
          throw new HttpError('CONFLICT', 'Access is workspace-level; remove the member in the workspace settings');
        }
        const [projectCount] = await tx
          .select({ value: sql<number>`count(*)::int` })
          .from(projects)
          .where(and(eq(projects.workspaceId, workspace.id), isNull(projects.archivedAt)));
        if ((projectCount?.value ?? 0) > 1) {
          throw new HttpError('CONFLICT', 'Access is workspace-level; remove the member in the workspace settings');
        }
        await tx
          .delete(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspace.id),
              eq(workspaceMembers.userId, request.params.userId),
            ),
          );
        await tx
          .update(users)
          .set({ activeProjectId: null })
          .where(and(eq(users.id, request.params.userId), eq(users.activeProjectId, project.id)));
        await tx
          .update(users)
          .set({ activeWorkspaceId: null })
          .where(and(eq(users.id, request.params.userId), eq(users.activeWorkspaceId, workspace.id)));
        await tx.delete(projectRunners).where(
          and(
            eq(projectRunners.projectId, project.id),
            inArray(
              projectRunners.runnerId,
              tx
                .select({ id: runners.id })
                .from(runners)
                .where(eq(runners.ownerUserId, request.params.userId)),
            ),
          ),
        );
        return member;
      });
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: actor.id,
        action: 'member.remove',
        target: project.key,
        meta: { userId: request.params.userId, role: removed.role },
      });
      return reply.status(204).send();
    },
  );
}
