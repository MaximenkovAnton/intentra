import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq } from 'drizzle-orm';
import { AddMemberInputSchema, ApiErrorSchema, MemberListSchema } from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentProject } from '../auth/rbac.js';
import { HttpError } from '../errors.js';
import { toMemberDto } from '../dto.js';
import { afterCreatedAt, createdAtText, decodeCursor, encodeCursor, pageOf } from '../pagination.js';
import { projectMembers, users } from '../db/schema.js';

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
        response: { 400: ApiErrorSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async () => {
      throw new HttpError('FORBIDDEN', 'Forbidden');
    },
  );

  typed.delete(
    '/api/projects/:key/members/:userId',
    {
      preHandler: [guards.requireUser, guards.projectAccess('owner')],
      schema: {
        params: z.object({ key: z.string(), userId: z.string().uuid() }),
        response: { 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async () => {
      throw new HttpError('FORBIDDEN', 'Forbidden');
    },
  );
}
