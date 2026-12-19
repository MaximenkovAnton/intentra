import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { eq } from 'drizzle-orm';
import {
  ApiErrorSchema,
  ProjectSourcesSchema,
  StudyOverviewSchema,
  StudyRefreshResultSchema,
  UpdateProjectSourcesInputSchema,
  type ProjectSources,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Database } from '../db/client.js';
import type { Guards } from '../auth/rbac.js';
import { currentProject, currentUser } from '../auth/rbac.js';
import { HttpError } from '../errors.js';
import { projects, type ProjectRow } from '../db/schema.js';
import { recordAudit } from '../services/audit.js';
import { toIntentDto } from '../dto.js';
import { intentScope } from '../intents/scope.js';
import { publishJob, publishStage } from '../orchestrator/jobs.js';
import { buildStudyOverview } from '../study/read-model.js';
import { refreshStudy } from '../study/refresh.js';
import { normalizeSourcePaths, resolveProjectSources } from '../study/sources.js';

export async function saveProjectSources(input: {
  readonly db: Database;
  readonly project: Pick<ProjectRow, 'id' | 'key'>;
  readonly actorUserId: string;
  readonly paths: ReadonlyArray<string> | null;
}): Promise<ProjectSources> {
  const { db, project, actorUserId, paths } = input;
  const [updated] = await db
    .update(projects)
    .set({ sourcePaths: normalizeSourcePaths(paths) })
    .where(eq(projects.id, project.id))
    .returning();
  if (!updated) throw new HttpError('NOT_FOUND', 'Project not found');
  const sources = resolveProjectSources(updated);
  await recordAudit(db, {
    actorKind: 'user',
    actorId: actorUserId,
    action: 'project.sources.update',
    target: project.key,
    meta: { mode: sources.mode, count: sources.paths.length },
  });
  return sources;
}

export function registerProjectStudyRoutes(
  app: FastifyInstance,
  deps: AppDeps,
  guards: Guards,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/projects/:key/sources',
    {
      preHandler: [guards.requireUser, guards.projectAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        response: {
          200: ProjectSourcesSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => resolveProjectSources(currentProject(request)),
  );

  typed.put(
    '/api/projects/:key/sources',
    {
      preHandler: [guards.requireUser, guards.projectAccess('editor')],
      schema: {
        params: z.object({ key: z.string() }),
        body: UpdateProjectSourcesInputSchema,
        response: {
          200: ProjectSourcesSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const project = currentProject(request);
      return saveProjectSources({
        db: deps.db,
        project,
        actorUserId: currentUser(request).id,
        paths: request.body.paths,
      });
    },
  );

  typed.get(
    '/api/projects/:key/study',
    {
      preHandler: [guards.requireUser, guards.projectAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        response: {
          200: StudyOverviewSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => buildStudyOverview({ db: deps.db, project: currentProject(request) }),
  );

  typed.post(
    '/api/projects/:key/study/refresh',
    {
      preHandler: [guards.requireUser, guards.projectAccess('editor')],
      schema: {
        params: z.object({ key: z.string() }),
        response: {
          201: StudyRefreshResultSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const project = currentProject(request);
      const { seed, overview } = await refreshStudy({
        db: deps.db,
        memory: deps.memory,
        project,
        actor: { kind: 'user', id: currentUser(request).id },
        now: deps.now(),
      });
      deps.events.publish({
        type: 'intent.updated',
        projectId: project.id,
        data: { id: seed.intent.id, status: seed.intent.status },
      });
      publishStage(deps, seed.intent, seed.stage);
      if (seed.job !== null) publishJob(deps, seed.intent, seed.job);
      reply.status(201);
      return { intent: toIntentDto(seed.intent, await intentScope(deps.db, seed.intent)), overview };
    },
  );
}
