import { z } from 'zod';
import { StageKindSchema } from './job.js';

export const WorkflowScopeSchema = z.enum(['intent', 'task']);
export type WorkflowScope = z.infer<typeof WorkflowScopeSchema>;

export const WorkflowIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/);
export type WorkflowId = z.infer<typeof WorkflowIdSchema>;

export const StageIdSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,31}$/);
export type StageId = z.infer<typeof StageIdSchema>;

export const WorkflowStageSchema = z.object({
  id: StageIdSchema,
  kind: StageKindSchema,
  title: z.string().min(1).max(120),
  maxRounds: z.number().int().min(1).optional(),
});
export type WorkflowStage = z.infer<typeof WorkflowStageSchema>;

export const WorkflowSchema = z.object({
  id: WorkflowIdSchema,
  title: z.string().min(1).max(120),
  scope: WorkflowScopeSchema,
  stages: z.array(WorkflowStageSchema).min(1),
});
export type Workflow = z.infer<typeof WorkflowSchema>;

export const WorkflowListSchema = z.object({
  items: z.array(WorkflowSchema),
});
export type WorkflowList = z.infer<typeof WorkflowListSchema>;
