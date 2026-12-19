import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  AnswerBatchInputSchema,
  AnswerIntentInputSchema,
  ApiErrorSchema,
  CreateIntentInputSchema,
  DropIntentInputSchema,
  EvidenceSchema,
  FindingListSchema,
  IntentAnswerResultSchema,
  IntentBatchAnswerResultSchema,
  IntentCardSchema,
  IntentDetailSchema,
  IntentListSchema,
  IntentMessageListSchema,
  IntentMessageSchema,
  IntentOverviewSchema,
  IntentSchema,
  IntentStatusSchema,
  IntentSummaryListSchema,
  JobListSchema,
  SpecVersionListSchema,
  StageKindSchema,
  PlanSchema,
  PostIntentMessageInputSchema,
  ReworkIntentInputSchema,
  SpecBundleSchema,
  UpdateIntentInputSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentIntent, currentProject, currentUser, currentWorkspace } from '../auth/rbac.js';
import { HttpError } from '../errors.js';
import {
  toEscalationDto,
  toFindingDto,
  toIntentAuthorDto,
  toIntentDto,
  toIntentMessageDto,
  toJobDto,
} from '../dto.js';
import {
  afterCreatedAt,
  createdAtText,
  decodeCursor,
  decodeIdCursor,
  encodeCursor,
  encodeIdCursor,
  pageOf,
} from '../pagination.js';
import { escalations, findings, jobs, type IntentRow } from '../db/schema.js';
import { readArtifactMeta } from '../intents/artifacts.js';
import { intentScope, intentScopes } from '../intents/scope.js';
import {
  intentOverview,
  intentParticipants,
  listIntents,
  messageList,
  projectIntentCandidates,
  specVersionList,
} from '../read-models/intents.js';
import {
  INTENT_CARD_ARTIFACT,
  createIntent,
  loadSpecBundle,
  postMessage,
  readPlan,
  setIntentPriority,
  type IntentDeps,
} from '../intents/service.js';

const ProjectParams = z.object({ key: z.string() });
const IntentParams = z.object({ id: z.string().uuid() });
const ListQuery = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(50),
});

export function registerIntentRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const intentDeps: IntentDeps = {
    db: deps.db,
    events: deps.events,
    memory: deps.memory,
    now: deps.now,
    logger: deps.logger,
    channels: deps.channels,
  };
  const intentDto = async (intent: IntentRow) =>
    toIntentDto(intent, await intentScope(deps.db, intent));

  typed.get(
    '/api/intents',
    {
      preHandler: [guards.requireUser, guards.projectAccessIfPresent('viewer')],
      schema: {
        querystring: z.object({
          project: z.string().min(1).optional(),
          status: IntentStatusSchema.optional(),
          stage: StageKindSchema.optional(),
          cursor: z.string().min(1).max(200).optional(),
          limit: z.coerce.number().int().min(1).max(50).default(50),
        }),
        response: {
          200: IntentSummaryListSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const project = request.query.project === undefined ? undefined : currentProject(request);
      const cursor = request.query.cursor === undefined ? undefined : decodeCursor(request.query.cursor);
      return listIntents(
        deps.db,
        {
          viewer: { id: user.id },
          projectId: project?.id,
          status: request.query.status,
          stage: request.query.stage,
          cursor,
          limit: request.query.limit,
        },
        deps.now(),
      );
    },
  );

  typed.get(
    '/api/projects/:key/intents',
    {
      preHandler: [guards.requireUser, guards.projectAccess('viewer')],
      schema: {
        params: ProjectParams,
        querystring: ListQuery,
        response: { 200: IntentListSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => {
      const project = currentProject(request);
      const { limit } = request.query;
      const cursor = request.query.cursor ? decodeCursor(request.query.cursor) : undefined;
      const { page, nextCursor } = await projectIntentCandidates(deps.db, {
        projectId: project.id,
        cursor,
        limit,
      });
      const scopes = await intentScopes(
        deps.db,
        page.map((row) => row.intent),
      );
      return {
        items: page.map((row) => {
          const scope = scopes.get(row.intent.id);
          if (scope === undefined) throw new HttpError('INTERNAL', 'Intent scope is missing');
          return toIntentDto(row.intent, scope);
        }),
        nextCursor,
      };
    },
  );

  typed.post(
    '/api/workspaces/:key/intents',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('editor')],
      schema: {
        params: z.object({ key: z.string() }),
        body: CreateIntentInputSchema,
        response: {
          201: IntentSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const workspace = currentWorkspace(request);
      const user = currentUser(request);
      const created = await createIntent(intentDeps, { kind: 'user', id: user.id }, {
        workspaceId: workspace.id,
        projectKeys: request.body.projectKeys,
        title: request.body.title,
        statement: request.body.statement,
        priority: request.body.priority,
      });
      await app.orchestrator.openDiscussion(created);
      reply.status(201);
      return intentDto(created);
    },
  );

  typed.post(
    '/api/projects/:key/intents',
    {
      preHandler: [guards.requireUser, guards.projectAccess('editor')],
      schema: {
        params: ProjectParams,
        body: CreateIntentInputSchema,
        response: {
          201: IntentSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const project = currentProject(request);
      const user = currentUser(request);
      const created = await createIntent(intentDeps, { kind: 'user', id: user.id }, {
        workspaceId: project.workspaceId,
        projectKeys: [project.key],
        title: request.body.title,
        statement: request.body.statement,
        priority: request.body.priority,
      });
      await app.orchestrator.openDiscussion(created);
      reply.status(201);
      return intentDto(created);
    },
  );

  typed.get(
    '/api/intents/:id',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentDetailSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      await app.orchestrator.expireDue(intent);
      const [open, meta, participants] = await Promise.all([
        deps.db
          .select()
          .from(escalations)
          .where(and(eq(escalations.intentId, intent.id), eq(escalations.status, 'open')))
          .orderBy(
            sql`case when ${escalations.kind} = 'scope' then 0 else 1 end`,
            asc(escalations.position),
            asc(escalations.createdAt),
            asc(escalations.id),
          ),
        readArtifactMeta(deps.db, intent.id, INTENT_CARD_ARTIFACT),
        intentParticipants(deps.db, intent),
      ]);
      const card = meta === null ? null : IntentCardSchema.safeParse(meta);
      return {
        intent: await intentDto(intent),
        card: card !== null && card.success ? card.data : null,
        participants: [...participants],
        openEscalations: open.map(toEscalationDto),
      };
    },
  );

  typed.patch(
    '/api/intents/:id',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        body: UpdateIntentInputSchema,
        response: {
          200: IntentSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(
        await setIntentPriority(
          intentDeps,
          { kind: 'user', id: user.id },
          intent,
          request.body.priority,
        ),
      );
    },
  );

  typed.post(
    '/api/intents/:id/messages',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        body: PostIntentMessageInputSchema,
        response: {
          201: IntentMessageSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      const { message } = await postMessage(
        intentDeps,
        { kind: 'user', id: user.id },
        intent,
        request.body,
      );
      await app.orchestrator.discuss(intent);
      reply.status(201);
      return toIntentMessageDto(message, toIntentAuthorDto(user));
    },
  );

  typed.post(
    '/api/intents/:id/answer',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        body: AnswerIntentInputSchema,
        response: {
          200: IntentAnswerResultSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
          410: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      await app.orchestrator.expireDue(intent);
      return app.orchestrator.answerEscalation(
        { kind: 'user', id: user.id },
        intent,
        request.body,
      );
    },
  );

  typed.post(
    '/api/intents/:id/answers',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        body: AnswerBatchInputSchema,
        response: {
          200: IntentBatchAnswerResultSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
          410: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      await app.orchestrator.expireDue(intent);
      return app.orchestrator.answerQuestionBatch(
        { kind: 'user', id: user.id },
        intent,
        request.body,
      );
    },
  );

  typed.post(
    '/api/intents/:id/accept',
    {
      preHandler: [guards.requireUser, guards.intentAccess('owner')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      const accepted = await app.orchestrator.accept({ kind: 'user', id: user.id }, intent);
      return intentDto(accepted.intent);
    },
  );

  typed.post(
    '/api/intents/:id/rework',
    {
      preHandler: [guards.requireUser, guards.intentAccess('owner')],
      schema: {
        params: IntentParams,
        body: ReworkIntentInputSchema,
        response: {
          200: IntentSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.rework({ kind: 'user', id: user.id }, intent, request.body));
    },
  );

  typed.post(
    '/api/intents/:id/cancel',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.cancel({ kind: 'user', id: user.id }, intent));
    },
  );

  typed.post(
    '/api/intents/:id/retry',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor', { hidden: 'notfound' })],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.retry({ kind: 'user', id: user.id }, intent));
    },
  );

  typed.post(
    '/api/intents/:id/pause',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.pause({ kind: 'user', id: user.id }, intent));
    },
  );

  typed.post(
    '/api/intents/:id/resume',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.resume({ kind: 'user', id: user.id }, intent));
    },
  );

  typed.post(
    '/api/intents/:id/start',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.startIntent({ kind: 'user', id: user.id }, intent));
    },
  );

  typed.post(
    '/api/intents/:id/drop',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        body: DropIntentInputSchema,
        response: {
          200: IntentSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(
        await app.orchestrator.dropIntent({ kind: 'user', id: user.id }, intent, request.body),
      );
    },
  );

  typed.post(
    '/api/intents/:id/stages/resume',
    {
      preHandler: [guards.requireUser, guards.intentAccess('editor')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.resumeStage({ kind: 'user', id: user.id }, intent));
    },
  );

  typed.post(
    '/api/intents/:id/spec/accept',
    {
      preHandler: [guards.requireUser, guards.intentAccess('owner')],
      schema: {
        params: IntentParams,
        response: {
          200: IntentSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const user = currentUser(request);
      return intentDto(await app.orchestrator.acceptSpec({ kind: 'user', id: user.id }, intent));
    },
  );

  typed.get(
    '/api/intents/:id/spec',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        response: {
          200: SpecBundleSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const bundle = await loadSpecBundle(deps.db, intent.id);
      if (!bundle) throw new HttpError('NOT_FOUND', 'Spec not found');
      return bundle;
    },
  );

  typed.get(
    '/api/intents/:id/findings',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        querystring: ListQuery,
        response: { 200: FindingListSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const { limit } = request.query;
      const cursor = request.query.cursor ? decodeIdCursor(request.query.cursor) : null;
      const conditions = [eq(findings.intentId, intent.id)];
      if (cursor) conditions.push(sql`${findings.id} < ${cursor}`);
      const rows = await deps.db
        .select()
        .from(findings)
        .where(and(...conditions))
        .orderBy(desc(findings.id))
        .limit(limit + 1);
      const { page, nextCursor } = pageOf(rows, limit, (row) => encodeIdCursor(row.id));
      return { items: page.map(toFindingDto), nextCursor };
    },
  );

  typed.get(
    '/api/intents/:id/plan',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        response: { 200: PlanSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const plan = await readPlan(deps.db, intent.id);
      if (!plan) throw new HttpError('NOT_FOUND', 'Plan not found');
      return plan;
    },
  );

  typed.get(
    '/api/intents/:id/jobs',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        querystring: ListQuery,
        response: { 200: JobListSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const { limit } = request.query;
      const cursor = request.query.cursor ? decodeCursor(request.query.cursor) : null;
      const conditions = [eq(jobs.intentId, intent.id)];
      if (cursor) conditions.push(afterCreatedAt(jobs.createdAt, jobs.id, cursor));
      const rows = await deps.db
        .select({ job: jobs, cursorAt: createdAtText(jobs.createdAt) })
        .from(jobs)
        .where(and(...conditions))
        .orderBy(desc(jobs.createdAt), desc(jobs.id))
        .limit(limit + 1);
      const { page, nextCursor } = pageOf(rows, limit, (row) =>
        encodeCursor({ createdAt: row.cursorAt, id: row.job.id }),
      );
      return { items: page.map((row) => toJobDto(row.job)), nextCursor };
    },
  );

  typed.get(
    '/api/intents/:id/evidence',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        response: { 200: EvidenceSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => app.orchestrator.evidence(currentIntent(request)),
  );

  typed.get(
    '/api/intents/:id/overview',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        response: { 200: IntentOverviewSchema, 403: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => intentOverview(deps.db, currentIntent(request)),
  );

  typed.get(
    '/api/intents/:id/messages',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        querystring: ListQuery,
        response: {
          200: IntentMessageListSchema,
          400: ApiErrorSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const intent = currentIntent(request);
      const cursor = request.query.cursor === undefined ? null : decodeCursor(request.query.cursor);
      return messageList(deps.db, intent.id, cursor, request.query.limit);
    },
  );

  typed.get(
    '/api/intents/:id/spec/versions',
    {
      preHandler: [guards.requireUser, guards.intentAccess('viewer')],
      schema: {
        params: IntentParams,
        response: {
          200: SpecVersionListSchema,
          403: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => specVersionList(deps.db, currentIntent(request).id),
  );
}
