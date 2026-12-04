import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { ApiErrorSchema, WorkflowListSchema } from '@intentra/contracts';
import type { Guards } from '../auth/rbac.js';
import { WORKFLOWS } from '../workflows/catalog.js';

export function registerWorkflowRoutes(app: FastifyInstance, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/workflows',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: { 200: WorkflowListSchema, 401: ApiErrorSchema },
      },
    },
    async () => ({ items: [...WORKFLOWS] }),
  );
}
