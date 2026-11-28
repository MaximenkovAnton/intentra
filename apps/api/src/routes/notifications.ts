import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  ApiErrorSchema,
  IdSchema,
  NotificationListSchema,
  NotificationReadAckSchema,
  NotificationReadAllSchema,
  NotificationsQuerySchema,
  NotificationUnreadCountSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser } from '../auth/rbac.js';
import { HttpError } from '../errors.js';
import {
  countUnread,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../read-models/notifications.js';

const NotificationParams = z.object({ id: IdSchema });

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
        response: { 200: NotificationListSchema, 400: ApiErrorSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const query = request.query;
      if (query.sort === 'unread_first' && query.cursor !== undefined) {
        throw new HttpError('VALIDATION', 'A cursor is not supported with sort=unread_first');
      }
      const user = currentUser(request);
      const accessibleProjectIds = await guards.allowedProjectIds(user);
      return listNotifications(deps.db, {
        userId: user.id,
        accessibleProjectIds,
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
        response: { 200: NotificationUnreadCountSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const accessibleProjectIds = await guards.allowedProjectIds(user);
      return {
        count: await countUnread(deps.db, user.id, accessibleProjectIds, deps.now()),
      };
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
