import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { SseEvent } from '@intentra/contracts';
import { ApiErrorSchema } from '@intentra/contracts';
import { and, eq } from 'drizzle-orm';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentProject, currentUser } from '../auth/rbac.js';
import { findSession, toAuthUser } from '../auth/session.js';
import { HttpError } from '../errors.js';
import { projectMembers } from '../db/schema.js';

const formatEvent = (event: SseEvent): string =>
  `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

const isNotificationEvent = (event: SseEvent): boolean =>
  event.type === 'notification.created' || event.type === 'notification.read';

export function registerEventRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/events',
    {
      preHandler: [guards.requireUser],
      schema: {
        querystring: z.object({
          project: z.string().min(1).optional(),
          lastEventId: z.string().min(1).optional(),
        }),
        response: { 401: ApiErrorSchema, 403: ApiErrorSchema },
      },
    },
    async (request, reply) => {
      if (request.query.project !== undefined) await guards.projectAccess('viewer')(request);
      const user = currentUser(request);
      const token = request.authToken;
      if (!token) throw new HttpError('AUTH_REQUIRED', 'Authentication required');
      const lastEventId =
        request.query.lastEventId ??
        (typeof request.headers['last-event-id'] === 'string' ? request.headers['last-event-id'] : undefined);
      const project = request.query.project === undefined ? null : currentProject(request);
      let allowed = project === null ? new Set(await guards.allowedProjectIds(user)) : new Set<string>();
      let allowedWorkspaces =
        project === null ? new Set(await guards.allowedWorkspaceIds(user)) : new Set<string>();

      const reloadAllowed = async (): Promise<{
        readonly projects: Set<string>;
        readonly workspaces: Set<string>;
      } | null> => {
        const authenticated = await findSession(deps.db, token, deps.now());
        if (!authenticated) return null;
        const current = toAuthUser(
          authenticated.user,
          authenticated.activeProjectKey,
          authenticated.activeWorkspaceKey,
        );
        return {
          projects: new Set(await guards.allowedProjectIds(current)),
          workspaces: new Set(await guards.allowedWorkspaceIds(current)),
        };
      };

      const stillAuthorizedProject = async (): Promise<boolean> => {
        if (project === null) return true;
        const authenticated = await findSession(deps.db, token, deps.now());
        if (!authenticated) return false;
        const [membership] = await deps.db
          .select({ userId: projectMembers.userId })
          .from(projectMembers)
          .where(
            and(
              eq(projectMembers.projectId, project.id),
              eq(projectMembers.userId, authenticated.user.id),
            ),
          )
          .limit(1);
        return membership !== undefined;
      };

      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      reply.raw.flushHeaders();
      for (const event of deps.events.replay(lastEventId)) {
        if (project !== null) {
          if (!isNotificationEvent(event) && event.projectId === project.id) {
            reply.raw.write(formatEvent(event));
          }
        } else if (isNotificationEvent(event)) {
          if (event.recipientUserId === user.id) reply.raw.write(formatEvent(event));
        } else if (
          (event.projectId !== null && allowed.has(event.projectId)) ||
          (event.projectId === null &&
            event.workspaceId !== null &&
            allowedWorkspaces.has(event.workspaceId))
        ) {
          reply.raw.write(formatEvent(event));
        }
      }

      let closed = false;
      let queue: Promise<void> = Promise.resolve();
      const cleanup = (): void => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
      };
      const close = (): void => {
        cleanup();
        reply.raw.end();
      };
      const enqueue = (task: () => Promise<void>): void => {
        queue = queue.then(task).catch(() => close());
      };
      const send = (event: SseEvent): void => {
        if (closed) return;
        const notification = isNotificationEvent(event);
        if (notification) {
          if (project !== null || event.recipientUserId !== user.id) return;
        } else if (project !== null && event.projectId !== project.id) {
          return;
        }
        enqueue(async () => {
          if (closed) return;
          if (project !== null) {
            if (!(await stillAuthorizedProject())) {
              close();
              return;
            }
            reply.raw.write(formatEvent(event));
            return;
          }
          const current = await reloadAllowed();
          if (current === null) {
            close();
            return;
          }
          allowed = current.projects;
          allowedWorkspaces = current.workspaces;
          if (notification) {
            reply.raw.write(formatEvent(event));
            return;
          }
          if (
            !(
              (event.projectId !== null && allowed.has(event.projectId)) ||
              (event.projectId === null &&
                event.workspaceId !== null &&
                allowedWorkspaces.has(event.workspaceId))
            )
          ) {
            return;
          }
          reply.raw.write(formatEvent(event));
        });
      };

      const unsubscribe = deps.events.subscribe(send);
      const heartbeat = setInterval(() => {
        enqueue(async () => {
          if (closed) return;
          if (project === null) {
            const current = await reloadAllowed();
            if (current === null) {
              close();
              return;
            }
            allowed = current.projects;
            allowedWorkspaces = current.workspaces;
          } else if (!(await stillAuthorizedProject())) {
            close();
            return;
          }
          reply.raw.write(': heartbeat\n\n');
        });
      }, deps.sseHeartbeatMs ?? 20_000);
      request.raw.on('close', cleanup);
      return reply;
    },
  );
}
