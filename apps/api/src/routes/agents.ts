import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  AgentListSchema,
  AgentSchema,
  ApiErrorSchema,
  CatalogListQuerySchema,
  CatalogSlugSchema,
  CreateAgentInputSchema,
  CreateSkillInputSchema,
  IdSchema,
  SkillListSchema,
  SkillSchema,
  UpdateAgentInputSchema,
  UpdateSkillInputSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser } from '../auth/rbac.js';
import {
  createAgent,
  createSkill,
  deleteAgent,
  deleteSkill,
  detachAgentSkill,
  listAgents,
  listSkills,
  refreshSkillSource,
  updateAgent,
  updateSkill,
} from '../agents/service.js';

const AgentParams = z.object({ id: IdSchema });
const SkillParams = z.object({ id: IdSchema });
const AgentSkillParams = z.object({ id: IdSchema, slug: CatalogSlugSchema });

export function registerAgentRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/admin/agents',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        querystring: CatalogListQuerySchema,
        response: {
          200: AgentListSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
        },
      },
    },
    async (request) => listAgents(deps.db, request.query),
  );

  typed.post(
    '/api/admin/agents',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        body: CreateAgentInputSchema,
        response: {
          201: AgentSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const agent = await createAgent(deps.db, user.id, request.body);
      reply.status(201);
      return agent;
    },
  );

  typed.patch(
    '/api/admin/agents/:id',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        params: AgentParams,
        body: UpdateAgentInputSchema,
        response: {
          200: AgentSchema,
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
      return updateAgent(deps.db, user.id, request.params.id, request.body);
    },
  );

  typed.delete(
    '/api/admin/agents/:id',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        params: AgentParams,
        response: {
          204: z.void(),
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      await deleteAgent(deps.db, user.id, request.params.id);
      return reply.status(204).send();
    },
  );

  typed.delete(
    '/api/admin/agents/:id/skills/:slug',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        params: AgentSkillParams,
        response: {
          204: z.void(),
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      await detachAgentSkill(deps.db, user.id, request.params.id, request.params.slug);
      return reply.status(204).send();
    },
  );

  typed.get(
    '/api/admin/skills',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        querystring: CatalogListQuerySchema,
        response: {
          200: SkillListSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
        },
      },
    },
    async (request) => listSkills(deps.db, request.query),
  );

  typed.post(
    '/api/admin/skills',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        body: CreateSkillInputSchema,
        response: {
          201: SkillSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const skill = await createSkill(deps.db, user.id, request.body);
      reply.status(201);
      return skill;
    },
  );

  typed.patch(
    '/api/admin/skills/:id',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        params: SkillParams,
        body: UpdateSkillInputSchema,
        response: {
          200: SkillSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      return updateSkill(deps.db, user.id, request.params.id, request.body);
    },
  );

  typed.post(
    '/api/admin/skills/:id/refresh-source',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        params: SkillParams,
        response: {
          200: SkillSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          502: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      return refreshSkillSource(deps.db, user.id, request.params.id, deps.skillSource);
    },
  );

  typed.delete(
    '/api/admin/skills/:id',
    {
      preHandler: [guards.requireAdmin],
      schema: {
        params: SkillParams,
        response: {
          204: z.void(),
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      await deleteSkill(deps.db, user.id, request.params.id);
      return reply.status(204).send();
    },
  );
}
