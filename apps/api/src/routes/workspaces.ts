import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  AddMemberInputSchema,
  ApiErrorSchema,
  CreateWorkspaceInputSchema,
  MemberListSchema,
  MemberSchema,
  UpdateWorkspaceInputSchema,
  WorkspaceDetailSchema,
  WorkspaceListSchema,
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
  workspaceMembers,
  workspaces,
  type WorkspaceRow,
} from '../db/schema.js';
import { workspaceMemberships } from '../read-models/context.js';
import { recordAudit } from '../services/audit.js';
import { upsertWorkspaceMember } from '../services/workspace-members.js';

const toWorkspaceDto = (workspace: WorkspaceRow): Workspace => ({
  id: workspace.id,
  key: workspace.key,
  name: workspace.name,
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

export function registerWorkspaceRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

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
      return { items: memberships.map(({ key, name, role }) => ({ key, name, role })) };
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
        const detail: WorkspaceDetail = {
          ...toWorkspaceDto(workspace),
          role: 'owner',
          counts: { projects: 0, members: 1 },
        };
        return detail;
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
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const workspace = currentWorkspace(request);
      const [updated] = await deps.db
        .update(workspaces)
        .set({ name: request.body.name })
        .where(eq(workspaces.id, workspace.id))
        .returning();
      if (!updated) throw new HttpError('NOT_FOUND', 'Workspace not found');
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: user.id,
        action: 'workspace.update',
        target: updated.key,
        meta: { fields: ['name'] },
      });
      return workspaceDetail(deps.db, updated, currentWorkspaceRole(request));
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
          await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspace.id)).for('update');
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
