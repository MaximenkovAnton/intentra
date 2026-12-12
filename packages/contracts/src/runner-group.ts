import { z } from 'zod';
import { IdSchema } from './common.js';
import { ProjectRefSchema } from './project.js';

export const RunnerGroupStateSchema = z.enum(['auto', 'pinned', 'waiting']);
export type RunnerGroupState = z.infer<typeof RunnerGroupStateSchema>;

export const RunnerGroupReasonSchema = z.enum(['runner_offline', 'runner_unbound', 'runner_revoked']);
export type RunnerGroupReason = z.infer<typeof RunnerGroupReasonSchema>;

export const RunnerGroupSchema = z.object({
  id: IdSchema,
  position: z.number().int().min(0),
  state: RunnerGroupStateSchema,
  reason: RunnerGroupReasonSchema.nullable(),
  runner: z.object({ id: IdSchema, name: z.string() }).nullable(),
  projects: z.array(ProjectRefSchema),
  eligibleRunnerIds: z.array(IdSchema),
});
export type RunnerGroup = z.infer<typeof RunnerGroupSchema>;

export const RunnerGroupListSchema = z.object({
  groups: z.array(RunnerGroupSchema),
});
export type RunnerGroupList = z.infer<typeof RunnerGroupListSchema>;

export const RunnerGroupInputSchema = z.object({
  id: IdSchema.optional(),
  runnerId: IdSchema.nullable().default(null),
  projectIds: z.array(IdSchema).min(1),
});
export type RunnerGroupInput = z.infer<typeof RunnerGroupInputSchema>;

export const ReplaceRunnerGroupsInputSchema = z.object({
  groups: z.array(RunnerGroupInputSchema).min(1),
});
export type ReplaceRunnerGroupsInput = z.infer<typeof ReplaceRunnerGroupsInputSchema>;

export const RunnerGroupParamsSchema = z.object({ id: IdSchema, groupId: IdSchema });
