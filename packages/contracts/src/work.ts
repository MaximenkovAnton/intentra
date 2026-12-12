import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { ProjectRoleSchema } from './member.js';
import { ProjectRefSchema } from './project.js';
import { IntentSummaryListSchema, IntentSummarySchema } from './read-models.js';
import { QueueViewSchema } from './queue.js';
import { WorkspaceKeySchema } from './workspace.js';

export const WorkSegmentSchema = z.enum(['all', 'mine', 'active', 'queued', 'done']);
export type WorkSegment = z.infer<typeof WorkSegmentSchema>;

export const WorkQuerySchema = z.object({
  project: ProjectKeySchema.optional(),
  segment: WorkSegmentSchema.default('all'),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(50),
});
export type WorkQuery = z.infer<typeof WorkQuerySchema>;

export const WorkWorkspaceSchema = z.object({
  key: WorkspaceKeySchema,
  name: z.string(),
  role: ProjectRoleSchema,
  projectCount: z.number().int().min(0),
  reservedInteractiveShare: z.number().int().min(0).max(100),
});
export type WorkWorkspace = z.infer<typeof WorkWorkspaceSchema>;

export const WorkAttentionKindSchema = z.enum([
  'question',
  'acceptance',
  'gate_failed',
  'runner_offline',
  'missing_runner',
]);
export type WorkAttentionKind = z.infer<typeof WorkAttentionKindSchema>;

export const WorkAttentionSchema = z.object({
  id: z.string().min(1).max(200),
  kind: WorkAttentionKindSchema,
  intentId: IdSchema.nullable(),
  intentTitle: z.string().nullable(),
  projectKeys: z.array(ProjectKeySchema),
  questionId: IdSchema.nullable(),
  questionCount: z.number().int().min(0),
  taskId: z.string().min(1).max(64).nullable(),
  runnerId: IdSchema.nullable(),
  createdAt: IsoDateSchema,
  ageMs: z.number().int().min(0),
});
export type WorkAttention = z.infer<typeof WorkAttentionSchema>;

export const WorkSegmentsSchema = z.object({
  all: z.number().int().min(0),
  mine: z.number().int().min(0),
  active: z.number().int().min(0),
  queued: z.number().int().min(0),
  done: z.number().int().min(0),
});
export type WorkSegments = z.infer<typeof WorkSegmentsSchema>;

export const WorkHealthRunnerSchema = z.object({
  projectKey: ProjectKeySchema,
  online: z.number().int().min(0),
  total: z.number().int().min(0),
});
export type WorkHealthRunner = z.infer<typeof WorkHealthRunnerSchema>;

export const WorkHealthSchema = z.object({
  results: z.array(IntentSummarySchema).max(3),
  checks: z.object({
    windowMs: z.number().int().positive(),
    passed: z.number().int().min(0),
    failed: z.number().int().min(0),
  }),
  runners: z.array(WorkHealthRunnerSchema),
});
export type WorkHealth = z.infer<typeof WorkHealthSchema>;

export const WorkViewSchema = z.object({
  workspace: WorkWorkspaceSchema,
  projects: z.array(ProjectRefSchema),
  attention: z.array(WorkAttentionSchema).max(50),
  segments: WorkSegmentsSchema,
  intents: IntentSummaryListSchema,
  queue: QueueViewSchema,
  health: WorkHealthSchema,
  generatedAt: IsoDateSchema,
});
export type WorkView = z.infer<typeof WorkViewSchema>;
