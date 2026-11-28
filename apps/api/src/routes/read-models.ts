import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  ApiErrorSchema,
  MeContextSchema,
  SearchQuerySchema,
  SearchResponseSchema,
  TodaySchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser } from '../auth/rbac.js';
import { allowedProjects, meContext } from '../read-models/context.js';
import { buildToday } from '../read-models/today.js';
import { search } from '../read-models/search.js';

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
    async (request) => meContext(deps.db, currentUser(request)),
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
        response: { 200: SearchResponseSchema, 400: ApiErrorSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const allowed = await guards.allowedProjectIds(currentUser(request));
      return search(deps.db, allowed, request.query.q, request.query.limit);
    },
  );
}
