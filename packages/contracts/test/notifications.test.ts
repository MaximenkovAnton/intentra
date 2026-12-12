import { describe, expect, it } from 'vitest';
import {
  EventTypeSchema,
  NotificationCreatedDataSchema,
  NotificationItemSchema,
  NotificationListSchema,
  NotificationReadAckSchema,
  NotificationReadAllSchema,
  NotificationReadDataSchema,
  NotificationUnreadCountSchema,
  NotificationsQuerySchema,
  SseEventSchema,
} from '../src/index.js';

const NOTIFICATION_ID = '00000000-0000-4000-8000-000000000001';
const INTENT_ID = '00000000-0000-4000-8000-000000000002';
const USER_ID = '00000000-0000-4000-8000-000000000003';
const PROJECT_ID = '00000000-0000-4000-8000-000000000004';
const AT = '2026-11-28T00:00:00.000Z';

describe('notification contracts', () => {
  it('parses the notification contracts and the extended event', () => {
    expect(EventTypeSchema.options).toHaveLength(11);
    expect(EventTypeSchema.options).toEqual(
      expect.arrayContaining(['notification.created', 'notification.read']),
    );

    expect(
      SseEventSchema.safeParse({
        id: 'evt-1',
        workspaceId: null,
        type: 'notification.created',
        projectId: null,
        recipientUserId: USER_ID,
        at: AT,
        data: { notificationId: NOTIFICATION_ID },
      }).success,
    ).toBe(true);

    expect(
      SseEventSchema.safeParse({
        id: 'evt-2',
        workspaceId: null,
        type: 'intent.updated',
        projectId: PROJECT_ID,
        recipientUserId: USER_ID,
        at: AT,
      }).success,
    ).toBe(true);

    expect(
      SseEventSchema.safeParse({
        id: 'evt-3',
        workspaceId: null,
        type: 'intent.updated',
        recipientUserId: USER_ID,
        at: AT,
      }).success,
    ).toBe(false);

    expect(
      SseEventSchema.safeParse({
        id: 'evt-4',
        workspaceId: null,
        type: 'intent.updated',
        projectId: PROJECT_ID,
        recipientUserId: 'nope',
        at: AT,
      }).success,
    ).toBe(false);

    const created = {
      notificationId: NOTIFICATION_ID,
      kind: 'escalation',
      title: 'Alpha rollout',
      unreadCount: 1,
      intentId: INTENT_ID,
      runnerId: null,
    };
    expect(NotificationCreatedDataSchema.safeParse(created).success).toBe(true);
    expect(
      NotificationCreatedDataSchema.safeParse({
        notificationId: NOTIFICATION_ID,
        kind: 'escalation',
        title: 'Alpha rollout',
        intentId: INTENT_ID,
        runnerId: null,
      }).success,
    ).toBe(false);
    expect(NotificationCreatedDataSchema.safeParse({ ...created, kind: 'chat' }).success).toBe(false);

    const read = { notificationId: NOTIFICATION_ID, readAll: false, unreadCount: 0 };
    expect(NotificationReadDataSchema.safeParse(read).success).toBe(true);
    expect(NotificationReadDataSchema.safeParse({ ...read, readAll: 'yes' }).success).toBe(false);
    expect(NotificationReadDataSchema.safeParse({ ...read, unreadCount: '1' }).success).toBe(false);

    const defaultQuery = NotificationsQuerySchema.parse({ sort: 'unread_first' });
    expect(defaultQuery).toMatchObject({ sort: 'unread_first', limit: 50 });
    expect(NotificationsQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
    expect(NotificationsQuerySchema.safeParse({ sort: 'recent' }).success).toBe(false);

    const item = {
      id: NOTIFICATION_ID,
      kind: 'acceptance',
      status: 'unread',
      title: 'Alpha rollout',
      workspaceId: null,
      project: null,
      projectKeys: [],
      intentId: INTENT_ID,
      runnerId: null,
      createdAt: AT,
      readAt: null,
      resolvedAt: null,
    };
    expect(NotificationItemSchema.safeParse(item).success).toBe(true);
    expect(NotificationListSchema.safeParse({ items: [item], nextCursor: null, unreadCount: 1 }).success).toBe(
      true,
    );
    expect(NotificationUnreadCountSchema.safeParse({ count: 1 }).success).toBe(true);
    expect(
      NotificationReadAckSchema.safeParse({
        id: NOTIFICATION_ID,
        status: 'read',
        readAt: AT,
        unreadCount: 0,
      }).success,
    ).toBe(true);
    expect(NotificationReadAllSchema.safeParse({ updated: 2, unreadCount: 0 }).success).toBe(true);
  });
});
