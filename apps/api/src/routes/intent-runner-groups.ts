import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  ApiErrorSchema,
  ReplaceRunnerGroupsInputSchema,
  RunnerGroupListSchema,
  RunnerGroupParamsSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentIntent, currentUser } from '../auth/rbac.js';
import { continueOnAuto, replaceRunnerGroups, runnerGroupsOf } from '../intents/runner-groups.js';

const IntentParams = z.object({ id: z.string().uuid() });

export function registerIntentRunnerGroupRoutes(
  app: FastifyInstance,
  deps: AppDeps,
  guards: Guards,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/intents/:id/runner-groups',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        response: {
          200: RunnerGroupListSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      return { groups: [...(await runnerGroupsOf(deps.db, intent.id))] };
    },
  );

  typed.put(
    '/api/intents/:id/runner-groups',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        body: ReplaceRunnerGroupsInputSchema,
        response: {
          200: RunnerGroupListSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      const groups = await replaceRunnerGroups(deps, { kind: 'user', id: user.id }, intent, request.body);
      return { groups: [...groups] };
    },
  );

  typed.post(
    '/api/intents/:id/runner-groups/:groupId/continue-on-auto',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: RunnerGroupParamsSchema,
        response: {
          200: RunnerGroupListSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      const groups = await continueOnAuto(
        deps,
        { kind: 'user', id: user.id },
        intent,
        request.params.groupId,
      );
      await app.orchestrator.dispatch();
      return { groups: [...groups] };
    },
  );
}
