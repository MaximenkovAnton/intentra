import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  ApiErrorSchema,
  CreateProjectInputSchema,
  ProjectListSchema,
  ProjectSchema,
  UpdateProjectInputSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentProject, currentUser } from '../auth/rbac.js';
import type { AuthUser } from '../auth/session.js';
import type { Database } from '../db/client.js';
import type { WorkspaceMembership } from '../read-models/context.js';
import { effectiveWorkspace, workspaceMemberships } from '../read-models/context.js';
import { HttpError, isPgUniqueViolation } from '../errors.js';
import { toProjectDto } from '../dto.js';
import { afterCreatedAt, createdAtText, decodeCursor, encodeCursor, pageOf } from '../pagination.js';
import { projectMembers, projects, workspaces } from '../db/schema.js';
import { publishJob, publishStage } from '../orchestrator/jobs.js';
import { recordAudit } from '../services/audit.js';
import { createStudyIntent } from '../study/seed.js';
import { resolveProjectSources } from '../study/sources.js';
import {
  missingProjectHealth,
  projectHealthFromCounts,
  projectSummaries,
  projectSummaryExpressions,
} from '../read-models/projects.js';

const resolveCreateWorkspace = async (
  db: Database,
  user: AuthUser,
  workspaceKey: string | undefined,
): Promise<WorkspaceMembership> => {
  const memberships = await workspaceMemberships(db, user.id);
  const selected =
    workspaceKey === undefined
      ? effectiveWorkspace(memberships, user.activeWorkspace)
      : (memberships.find((membership) => membership.key === workspaceKey) ?? null);
  if (selected === null) throw new HttpError('FORBIDDEN', 'Forbidden');
  if (selected.role !== 'owner') throw new HttpError('FORBIDDEN', 'Forbidden');
  return selected;
};

export function registerProjectRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const projectDto = async (project: Parameters<typeof toProjectDto>[0]) => {
    const [workspace] = await deps.db
      .select({ key: workspaces.key })
      .from(workspaces)
      .where(eq(workspaces.id, project.workspaceId))
      .limit(1);
    const summaries = await projectSummaries(deps.db, [project.id], deps.now());
    const summary = summaries.get(project.id) ?? {
      lastActivityAt: project.createdAt,
      health: missingProjectHealth,
    };
    return toProjectDto(project, workspace?.key ?? '', summary);
  };

  typed.get(
    '/api/projects',
    {
      preHandler: [guards.requireUser],
      schema: {
        querystring: z.object({
          cursor: z.string().min(1).max(200).optional(),
          limit: z.coerce.number().int().min(1).max(50).default(50),
        }),
        response: { 200: ProjectListSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const { limit } = request.query;
      const cursor = request.query.cursor ? decodeCursor(request.query.cursor) : null;
      const conditions = [isNull(projects.archivedAt)];
      if (cursor) conditions.push(afterCreatedAt(projects.createdAt, projects.id, cursor));

      const expressions = projectSummaryExpressions(sql`${projects.id}`, deps.now());
      const rows = await deps.db
        .select({
          project: projects,
          workspaceKey: workspaces.key,
          cursorAt: createdAtText(projects.createdAt),
          lastActivityAt: expressions.lastActivityAt,
          totalRunners: expressions.totalRunners,
          onlineRunners: expressions.onlineRunners,
          activeJobs: expressions.activeJobs,
          failedChecks: expressions.failedChecks,
        })
        .from(projects)
        .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
        .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
        .where(and(...conditions, eq(projectMembers.userId, user.id)))
        .orderBy(desc(projects.createdAt), desc(projects.id))
        .limit(limit + 1);

      const { page, nextCursor } = pageOf(rows, limit, (row) =>
        encodeCursor({ createdAt: row.cursorAt, id: row.project.id }),
      );
      return {
        items: page.map((row) => {
          const lastActivityAt =
            row.lastActivityAt === null
              ? row.project.createdAt
              : row.lastActivityAt instanceof Date
                ? row.lastActivityAt
                : new Date(row.lastActivityAt);
          return toProjectDto(row.project, row.workspaceKey, {
            lastActivityAt,
            health: projectHealthFromCounts({
              totalRunners: Number(row.totalRunners),
              onlineRunners: Number(row.onlineRunners),
              activeJobs: Number(row.activeJobs),
              failedChecks: Number(row.failedChecks),
            }),
          });
        }),
        nextCursor,
      };
    },
  );

  typed.post(
    '/api/projects',
    {
      preHandler: [guards.requireUser],
      schema: {
        body: CreateProjectInputSchema,
        response: {
          201: ProjectSchema,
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
      const workspace = await resolveCreateWorkspace(deps.db, user, body.workspaceKey);
      try {
        const created = await deps.db.transaction(async (tx) => {
          const [project] = await tx
            .insert(projects)
            .values({
              key: body.key,
              name: body.name,
              description: body.description ?? null,
              repoUrl: body.repoUrl ?? null,
              defaultBranch: body.defaultBranch,
              createdBy: user.id,
              workspaceId: workspace.id,
            })
            .returning();
          if (!project) throw new HttpError('INTERNAL', 'Project insert returned no row');
          const study = await createStudyIntent(tx, {
            project,
            actor: { kind: 'user', id: user.id },
            sources: resolveProjectSources(project),
            existingClaims: [],
            now: project.createdAt,
          });
          return { project, study };
        });
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: user.id,
          action: 'project.create',
          target: created.project.key,
        });
        deps.events.publish({
          type: 'intent.updated',
          projectId: created.project.id,
          data: { id: created.study.intent.id, status: created.study.intent.status },
        });
        publishStage(deps, created.study.intent, created.study.stage);
        if (created.study.job !== null) publishJob(deps, created.study.intent, created.study.job);
        reply.status(201);
        return projectDto(created.project);
      } catch (error: unknown) {
        if (isPgUniqueViolation(error)) throw new HttpError('CONFLICT', 'Project key already exists');
        throw error;
      }
    },
  );

  typed.get(
    '/api/projects/:key',
    {
      preHandler: [guards.requireUser, guards.projectAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        response: { 200: ProjectSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => projectDto(currentProject(request)),
  );

  typed.patch(
    '/api/projects/:key',
    {
      preHandler: [guards.requireUser, guards.projectAccess('owner')],
      schema: {
        params: z.object({ key: z.string() }),
        body: UpdateProjectInputSchema,
        response: { 200: ProjectSchema, 400: ApiErrorSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const project = currentProject(request);
      const body = request.body;
      const [updated] = await deps.db
        .update(projects)
        .set({
          ...(body.name === undefined ? {} : { name: body.name }),
          ...(body.description === undefined ? {} : { description: body.description }),
          ...(body.repoUrl === undefined ? {} : { repoUrl: body.repoUrl }),
          ...(body.defaultBranch === undefined ? {} : { defaultBranch: body.defaultBranch }),
        })
        .where(eq(projects.id, project.id))
        .returning();
      if (!updated) throw new HttpError('NOT_FOUND', 'Project not found');
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: user.id,
        action: 'project.update',
        target: project.key,
        meta: { fields: Object.keys(body) },
      });
      return projectDto(updated);
    },
  );

  typed.delete(
    '/api/projects/:key',
    {
      preHandler: [guards.requireUser, guards.projectAccess('owner')],
      schema: {
        params: z.object({ key: z.string() }),
        response: { 204: z.void(), 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const project = currentProject(request);
      if (!project.archivedAt) {
        await deps.db.update(projects).set({ archivedAt: deps.now() }).where(eq(projects.id, project.id));
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: user.id,
          action: 'project.archive',
          target: project.key,
        });
      }
      return reply.status(204).send();
    },
  );
}
