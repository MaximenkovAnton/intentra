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
  notificationTargetPath,
  type NotificationTargetInput,
} from '../src/index.js';

const NOTIFICATION_ID = '00000000-0000-4000-8000-000000000001';
const INTENT_ID = '00000000-0000-4000-8000-000000000002';
const USER_ID = '00000000-0000-4000-8000-000000000003';
const PROJECT_ID = '00000000-0000-4000-8000-000000000004';
const QUESTION_ID = '00000000-0000-4000-8000-000000000201';
const RUNNER_ID = '00000000-0000-4000-8000-000000000301';
const AT = '2026-11-28T00:00:00.000Z';

const targetInput = (
  overrides: Partial<NotificationTargetInput> & Pick<NotificationTargetInput, 'kind'>,
): NotificationTargetInput => ({
  intentId: INTENT_ID,
  questionId: null,
  taskId: null,
  runnerId: null,
  ...overrides,
});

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
    for (const status of ['unread', 'read', 'resolved', 'history']) {
      expect(NotificationsQuerySchema.safeParse({ status }).success).toBe(true);
    }
    expect(NotificationsQuerySchema.safeParse({ status: 'all' }).success).toBe(false);

    const item = {
      id: NOTIFICATION_ID,
      kind: 'acceptance',
      status: 'unread',
      title: 'Alpha rollout',
      workspaceId: null,
      project: null,
      projectKeys: [],
      intentId: INTENT_ID,
      questionId: null,
      taskId: null,
      runnerId: null,
      createdAt: AT,
      readAt: null,
      resolvedAt: null,
    };
    expect(NotificationItemSchema.safeParse(item).success).toBe(true);
    expect(NotificationItemSchema.safeParse({ ...item, questionId: QUESTION_ID }).success).toBe(true);
    expect(NotificationItemSchema.safeParse({ ...item, taskId: 'task-1' }).success).toBe(true);
    expect(NotificationItemSchema.safeParse({ ...item, questionId: undefined }).success).toBe(false);
    expect(NotificationItemSchema.safeParse({ ...item, taskId: '' }).success).toBe(false);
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

  it('builds the exact target for every kind', () => {
    const cases: readonly {
      readonly name: string;
      readonly input: NotificationTargetInput;
      readonly target: string;
    }[] = [
      {
        name: 'escalation points at the question',
        input: targetInput({ kind: 'escalation', questionId: QUESTION_ID }),
        target: `/intents/${INTENT_ID}?q=${QUESTION_ID}`,
      },
      {
        name: 'escalation without a question',
        input: targetInput({ kind: 'escalation' }),
        target: '/notifications',
      },
      {
        name: 'acceptance points at the acceptance panel',
        input: targetInput({ kind: 'acceptance' }),
        target: `/intents/${INTENT_ID}?panel=acceptance`,
      },
      {
        name: 'acceptance without an intent',
        input: targetInput({ kind: 'acceptance', intentId: null }),
        target: '/notifications',
      },
      {
        name: 'gate failure points at the failed task',
        input: targetInput({ kind: 'gate_failed', taskId: 'task-1' }),
        target: `/intents/${INTENT_ID}?panel=execution&task=task-1`,
      },
      {
        name: 'gate failure without a task',
        input: targetInput({ kind: 'gate_failed' }),
        target: `/intents/${INTENT_ID}?panel=execution`,
      },
      {
        name: 'gate failure without an intent',
        input: targetInput({ kind: 'gate_failed', intentId: null, taskId: 'task-1' }),
        target: '/notifications',
      },
      {
        name: 'runner offline points at the runner row',
        input: targetInput({ kind: 'runner_offline', intentId: null, runnerId: RUNNER_ID }),
        target: `/runners?runner=${RUNNER_ID}`,
      },
      {
        name: 'runner offline without a runner',
        input: targetInput({ kind: 'runner_offline', intentId: null }),
        target: '/notifications',
      },
    ];
    for (const { name, input, target } of cases) {
      expect(notificationTargetPath(input), name).toBe(target);
    }
  });
});
