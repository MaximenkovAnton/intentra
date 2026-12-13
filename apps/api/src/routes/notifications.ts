import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  ActiveNotificationListSchema,
  ApiErrorSchema,
  IdSchema,
  NotificationListSchema,
  NotificationReadAckSchema,
  NotificationReadAllSchema,
  NotificationsQuerySchema,
  NotificationUnreadCountQuerySchema,
  NotificationUnreadCountSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser, currentWorkspace } from '../auth/rbac.js';
import type { AuthUser } from '../auth/session.js';
import { HttpError } from '../errors.js';
import { workspaceMemberships } from '../read-models/context.js';
import {
  activeNotificationGroups,
  countUnread,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../read-models/notifications.js';

const NotificationParams = z.object({ id: IdSchema });

const workspaceIdOf = async (
  db: AppDeps['db'],
  user: AuthUser,
  key: string | undefined,
): Promise<string | undefined> => {
  if (key === undefined) return undefined;
  const memberships = await workspaceMemberships(db, user.id);
  const selected = memberships.find((membership) => membership.key === key);
  if (selected === undefined) throw new HttpError('FORBIDDEN', 'Forbidden');
  return selected.id;
};

export function registerNotificationRoutes(
  app: FastifyInstance,
  deps: AppDeps,
  guards: Guards,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/notifications',
    {
      preHandler: [guards.requireUser],
      schema: {
        querystring: NotificationsQuerySchema,
        response: { 200: NotificationListSchema, 400: ApiErrorSchema, 401: ApiErrorSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const query = request.query;
      if (query.sort === 'unread_first' && query.cursor !== undefined) {
        throw new HttpError('VALIDATION', 'A cursor is not supported with sort=unread_first');
      }
      const user = currentUser(request);
      const [accessibleProjectIds, workspaceId] = await Promise.all([
        guards.allowedProjectIds(user),
        workspaceIdOf(deps.db, user, query.workspace),
      ]);
      return listNotifications(deps.db, {
        userId: user.id,
        accessibleProjectIds,
        workspaceId,
        query,
        now: deps.now(),
      });
    },
  );

  typed.get(
    '/api/notifications/unread-count',
    {
      preHandler: [guards.requireUser],
      schema: {
        querystring: NotificationUnreadCountQuerySchema,
        response: { 200: NotificationUnreadCountSchema, 401: ApiErrorSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const [accessibleProjectIds, workspaceId] = await Promise.all([
        guards.allowedProjectIds(user),
        workspaceIdOf(deps.db, user, request.query.workspace),
      ]);
      return {
        count: await countUnread(deps.db, user.id, accessibleProjectIds, deps.now(), workspaceId),
      };
    },
  );

  typed.get(
    '/api/workspaces/:key/notifications/active',
    {
      preHandler: [guards.requireUser, guards.workspaceAccess('viewer')],
      schema: {
        params: z.object({ key: z.string() }),
        response: { 200: ActiveNotificationListSchema, 403: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const workspace = currentWorkspace(request);
      const accessibleProjectIds = await guards.allowedProjectIds(user);
      return activeNotificationGroups(deps.db, {
        userId: user.id,
        workspaceId: workspace.id,
        accessibleProjectIds,
        now: deps.now(),
      });
    },
  );

  typed.patch(
    '/api/notifications/:id/read',
    {
      preHandler: [guards.requireUser],
      schema: {
        params: NotificationParams,
        response: {
          200: NotificationReadAckSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          404: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const accessibleProjectIds = await guards.allowedProjectIds(user);
      const result = await markNotificationRead(deps.db, {
        userId: user.id,
        accessibleProjectIds,
        notificationId: request.params.id,
        now: deps.now(),
      });
      if (result === null) throw new HttpError('NOT_FOUND', 'Notification not found');
      if (result.changed) {
        deps.events.publish({
          type: 'notification.read',
          projectId: null,
          recipientUserId: user.id,
          data: {
            notificationId: result.ack.id,
            readAll: false,
            unreadCount: result.ack.unreadCount,
          },
        });
      }
      return result.ack;
    },
  );

  typed.post(
    '/api/notifications/read-all',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: { 200: NotificationReadAllSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const accessibleProjectIds = await guards.allowedProjectIds(user);
      const now = deps.now();
      const updated = await markAllNotificationsRead(deps.db, {
        userId: user.id,
        accessibleProjectIds,
        now,
      });
      const unreadCount = await countUnread(deps.db, user.id, accessibleProjectIds, now);
      if (updated.length > 0) {
        deps.events.publish({
          type: 'notification.read',
          projectId: null,
          recipientUserId: user.id,
          data: { notificationId: null, readAll: true, unreadCount },
        });
      }
      return { updated: updated.length, unreadCount };
    },
  );
}
