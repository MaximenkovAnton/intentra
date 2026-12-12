import { z } from 'zod';
import { IdSchema, IsoDateSchema } from './common.js';
import { NotificationKindSchema } from './notifications.js';

export const EventTypeSchema = z.enum([
  'intent.updated',
  'stage.updated',
  'job.updated',
  'question.batch_created',
  'question.batch_answered',
  'finding.created',
  'runner.updated',
  'queue.updated',
  'memory.updated',
  'notification.created',
  'notification.read',
]);
export type EventType = z.infer<typeof EventTypeSchema>;

export const SseEventSchema = z.object({
  id: z.string().min(1),
  type: EventTypeSchema,
  projectId: IdSchema.nullable(),
  workspaceId: IdSchema.nullable(),
  recipientUserId: IdSchema.optional(),
  at: IsoDateSchema,
  data: z.record(z.string(), z.unknown()).optional(),
});
export type SseEvent = z.infer<typeof SseEventSchema>;

export const SseQuerySchema = z.object({
  project: z.string().optional(),
  lastEventId: z.string().optional(),
});
export type SseQuery = z.infer<typeof SseQuerySchema>;

export const NotificationCreatedDataSchema = z.object({
  notificationId: IdSchema,
  kind: NotificationKindSchema,
  title: z.string(),
  unreadCount: z.number().int().min(0),
  intentId: IdSchema.nullable(),
  runnerId: IdSchema.nullable(),
});
export type NotificationCreatedData = z.infer<typeof NotificationCreatedDataSchema>;

export const NotificationReadDataSchema = z.object({
  notificationId: IdSchema.nullable(),
  readAll: z.boolean(),
  unreadCount: z.number().int().min(0),
});
export type NotificationReadData = z.infer<typeof NotificationReadDataSchema>;
