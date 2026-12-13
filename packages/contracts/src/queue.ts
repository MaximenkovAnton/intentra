import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { IntentPrioritySchema } from './intent.js';
import { StageKindSchema } from './job.js';

export const JobLaneSchema = z.enum(['batch', 'interactive']);
export type JobLane = z.infer<typeof JobLaneSchema>;

export const QueueReasonSchema = z.enum([
  'waiting_slot',
  'reserved_for_interactive',
  'batch_paused',
  'runner_offline',
  'no_runner',
  'intent_paused',
]);
export type QueueReason = z.infer<typeof QueueReasonSchema>;

export const QueueWaitSchema = z.object({
  minMs: z.number().int().nonnegative(),
  maxMs: z.number().int().nonnegative(),
});
export type QueueWait = z.infer<typeof QueueWaitSchema>;

export const QueueItemSchema = z.object({
  jobId: IdSchema,
  intentId: IdSchema,
  intentTitle: z.string(),
  intentPriority: IntentPrioritySchema,
  kind: StageKindSchema,
  lane: JobLaneSchema,
  position: z.number().int().min(1),
  reason: QueueReasonSchema,
  wait: QueueWaitSchema.nullable(),
  queuedAt: IsoDateSchema,
});
export type QueueItem = z.infer<typeof QueueItemSchema>;

export const QueueProjectSchema = z.object({
  projectKey: ProjectKeySchema,
  projectName: z.string(),
  queued: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  items: z.array(QueueItemSchema),
});
export type QueueProject = z.infer<typeof QueueProjectSchema>;

export const QueueRunnerSchema = z.object({
  runnerId: IdSchema,
  name: z.string(),
  online: z.boolean(),
  capacity: z.number().int().min(1),
  reserved: z.number().int().nonnegative(),
  free: z.number().int(),
  batchPausedAt: IsoDateSchema.nullable(),
});
export type QueueRunner = z.infer<typeof QueueRunnerSchema>;

export const QueueTotalsSchema = z.object({
  queued: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  capacity: z.number().int().nonnegative(),
  free: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
});
export type QueueTotals = z.infer<typeof QueueTotalsSchema>;

export const QueueViewSchema = z.object({
  workspaceKey: z.string(),
  generatedAt: IsoDateSchema,
  totals: QueueTotalsSchema,
  projects: z.array(QueueProjectSchema),
  runners: z.array(QueueRunnerSchema),
});
export type QueueView = z.infer<typeof QueueViewSchema>;

export const BatchPauseInputSchema = z.object({ paused: z.boolean() });
export type BatchPauseInput = z.infer<typeof BatchPauseInputSchema>;

export const QueueUpdatedDataSchema = z.object({
  jobId: IdSchema.optional(),
  runnerId: IdSchema.optional(),
});
export type QueueUpdatedData = z.infer<typeof QueueUpdatedDataSchema>;
