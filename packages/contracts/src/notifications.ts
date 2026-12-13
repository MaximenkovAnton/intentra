import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { ProjectRefSchema } from './project.js';
import { WorkspaceKeySchema } from './workspace.js';

export const NotificationKindSchema = z.enum([
  'escalation',
  'acceptance',
  'gate_failed',
  'runner_offline',
]);
export type NotificationKind = z.infer<typeof NotificationKindSchema>;

export const NotificationStatusSchema = z.enum(['unread', 'read', 'resolved']);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

export const NotificationItemSchema = z.object({
  id: IdSchema,
  kind: NotificationKindSchema,
  status: NotificationStatusSchema,
  title: z.string(),
  workspaceId: IdSchema.nullable(),
  project: ProjectRefSchema.nullable(),
  projectKeys: z.array(ProjectKeySchema),
  intentId: IdSchema.nullable(),
  questionId: IdSchema.nullable(),
  taskId: z.string().min(1).max(64).nullable(),
  runnerId: IdSchema.nullable(),
  createdAt: IsoDateSchema,
  readAt: IsoDateSchema.nullable(),
  resolvedAt: IsoDateSchema.nullable(),
});
export type NotificationItem = z.infer<typeof NotificationItemSchema>;

export interface NotificationTargetInput {
  readonly kind: NotificationKind;
  readonly intentId: string | null;
  readonly questionId: string | null;
  readonly taskId: string | null;
  readonly runnerId: string | null;
}

export const notificationTargetPath = (item: NotificationTargetInput): string => {
  if (item.kind === 'runner_offline') {
    return item.runnerId === null ? '/notifications' : `/runners?runner=${item.runnerId}`;
  }
  if (item.intentId === null) return '/notifications';
  if (item.kind === 'escalation') {
    return item.questionId === null
      ? '/notifications'
      : `/intents/${item.intentId}?q=${item.questionId}`;
  }
  if (item.kind === 'acceptance') return `/intents/${item.intentId}?panel=acceptance`;
  return item.taskId === null
    ? `/intents/${item.intentId}?panel=execution`
    : `/intents/${item.intentId}?panel=execution&task=${item.taskId}`;
};

export const NotificationListSchema = z.object({
  items: z.array(NotificationItemSchema),
  nextCursor: z.string().nullable(),
  unreadCount: z.number().int().min(0),
});
export type NotificationList = z.infer<typeof NotificationListSchema>;

export const NotificationUnreadCountSchema = z.object({
  count: z.number().int().min(0),
});
export type NotificationUnreadCount = z.infer<typeof NotificationUnreadCountSchema>;

export const NotificationReadAckSchema = z.object({
  id: IdSchema,
  status: NotificationStatusSchema,
  readAt: IsoDateSchema,
  unreadCount: z.number().int().min(0),
});
export type NotificationReadAck = z.infer<typeof NotificationReadAckSchema>;

export const ActiveNotificationItemSchema = z.object({
  id: z.string().min(1).max(200),
  kind: NotificationKindSchema,
  title: z.string(),
  intentId: IdSchema.nullable(),
  questionId: IdSchema.nullable(),
  questionCount: z.number().int().min(0),
  taskId: z.string().min(1).max(64).nullable(),
  runnerId: IdSchema.nullable(),
  projectKeys: z.array(ProjectKeySchema),
  createdAt: IsoDateSchema,
  ageMs: z.number().int().min(0),
  notificationIds: z.array(IdSchema).min(1),
});
export type ActiveNotificationItem = z.infer<typeof ActiveNotificationItemSchema>;

export const ActiveNotificationListSchema = z.object({
  items: z.array(ActiveNotificationItemSchema),
  total: z.number().int().min(0),
  generatedAt: IsoDateSchema,
});
export type ActiveNotificationList = z.infer<typeof ActiveNotificationListSchema>;

export const NotificationReadAllSchema = z.object({
  updated: z.number().int().min(0),
  unreadCount: z.number().int().min(0),
});
export type NotificationReadAll = z.infer<typeof NotificationReadAllSchema>;

export const NotificationsQuerySchema = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(50),
  unread: z.enum(['true', 'false']).optional(),
  status: z.enum(['unread', 'read', 'resolved', 'history']).optional(),
  sort: z.enum(['newest', 'unread_first']).default('newest'),
  workspace: WorkspaceKeySchema.optional(),
});
export type NotificationsQuery = z.infer<typeof NotificationsQuerySchema>;

export const NotificationUnreadCountQuerySchema = z.object({
  workspace: WorkspaceKeySchema.optional(),
});
export type NotificationUnreadCountQuery = z.infer<typeof NotificationUnreadCountQuerySchema>;
