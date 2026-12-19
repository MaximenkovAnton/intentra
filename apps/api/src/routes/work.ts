import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ApiErrorSchema, WorkQuerySchema, WorkViewSchema } from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser, currentWorkspace, currentWorkspaceRole } from '../auth/rbac.js';
import { HttpError } from '../errors.js';
import { buildWorkView, WorkQueryError } from '../read-models/work.js';

const WorkParams = z.object({ key: z.string() });

export function registerWorkRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/workspaces/:key/work',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('viewer')],
      schema: {
        params: WorkParams,
        querystring: WorkQuerySchema,
        response: { 200: WorkViewSchema, 400: ApiErrorSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      try {
        return await buildWorkView(deps.db, {
          workspace: currentWorkspace(request),
          role: currentWorkspaceRole(request),
          viewerId: currentUser(request).id,
          query: request.query,
          now: deps.now(),
        });
      } catch (error) {
        if (error instanceof WorkQueryError) {
          throw new HttpError('VALIDATION', error.message);
        }
        throw error;
      }
    },
  );
}
