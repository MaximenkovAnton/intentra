import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import {
  ApiErrorSchema,
  MeContextSchema,
  SearchQuerySchema,
  SearchResponseSchema,
  SetActiveWorkspaceInputSchema,
  TodaySchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser } from '../auth/rbac.js';
import { allowedProjects, meContext, workspaceMemberships } from '../read-models/context.js';
import { buildToday } from '../read-models/today.js';
import { search } from '../read-models/search.js';
import { HttpError } from '../errors.js';
import { users } from '../db/schema.js';

export function registerReadModelRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/me/context',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: { 200: MeContextSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => meContext(deps.db, currentUser(request), deps.now()),
  );

  typed.patch(
    '/api/me/context',
    {
      preHandler: [guards.requireUser],
      schema: {
        body: SetActiveWorkspaceInputSchema,
        response: {
          200: MeContextSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const memberships = await workspaceMemberships(deps.db, user.id);
      const selected = memberships.find((membership) => membership.key === request.body.workspaceKey);
      if (!selected) throw new HttpError('FORBIDDEN', 'Forbidden');
      await deps.db.update(users).set({ activeWorkspaceId: selected.id }).where(eq(users.id, user.id));
      return meContext(deps.db, { ...user, activeWorkspace: selected.key }, deps.now());
    },
  );

  typed.get(
    '/api/today',
    {
      preHandler: [guards.requireUser, guards.projectAccessIfPresent('viewer')],
      schema: {
        querystring: z.object({ project: z.string().min(1).optional() }),
        response: { 200: TodaySchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const projects = await allowedProjects(deps.db, user);
      return buildToday(deps.db, deps.releases, user, projects, request.query.project ?? null, deps.now());
    },
  );

  typed.get(
    '/api/search',
    {
      preHandler: [guards.requireUser],
      schema: {
        querystring: SearchQuerySchema,
        response: { 200: SearchResponseSchema, 400: ApiErrorSchema, 401: ApiErrorSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const [allowedProjectIds, allowedWorkspaceIds, memberships] = await Promise.all([
        guards.allowedProjectIds(user),
        guards.allowedWorkspaceIds(user),
        request.query.workspace === undefined
          ? Promise.resolve([])
          : workspaceMemberships(deps.db, user.id),
      ]);
      const workspaceId =
        request.query.workspace === undefined
          ? undefined
          : memberships.find((membership) => membership.key === request.query.workspace)?.id;
      if (request.query.workspace !== undefined && workspaceId === undefined) {
        throw new HttpError('FORBIDDEN', 'Forbidden');
      }
      return search(
        deps.db,
        { projectIds: allowedProjectIds, workspaceIds: allowedWorkspaceIds, workspaceId },
        request.query.q,
        request.query.limit,
      );
    },
  );
}
