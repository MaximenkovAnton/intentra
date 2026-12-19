import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { WorkspaceKeySchema } from './workspace.js';

export const ProjectRefSchema = z.object({
  id: IdSchema,
  key: ProjectKeySchema,
  name: z.string(),
});
export type ProjectRef = z.infer<typeof ProjectRefSchema>;

export const ProjectHealthStateSchema = z.enum([
  'missing_runner',
  'runner_offline',
  'building',
  'attention',
  'ready',
]);
export type ProjectHealthState = z.infer<typeof ProjectHealthStateSchema>;

export const ProjectHealthSchema = z.object({
  state: ProjectHealthStateSchema,
  onlineRunners: z.number().int().min(0),
  totalRunners: z.number().int().min(0),
  activeJobs: z.number().int().min(0),
  failedChecks: z.number().int().min(0),
});
export type ProjectHealth = z.infer<typeof ProjectHealthSchema>;

export const ProjectSchema = z.object({
  id: IdSchema,
  key: ProjectKeySchema,
  name: z.string(),
  description: z.string().nullable(),
  repoUrl: z.string().nullable(),
  defaultBranch: z.string(),
  workspaceId: IdSchema,
  workspaceKey: WorkspaceKeySchema,
  createdBy: IdSchema,
  createdAt: IsoDateSchema,
  archivedAt: IsoDateSchema.nullable(),
  lastActivityAt: IsoDateSchema,
  health: ProjectHealthSchema,
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectInputSchema = z.object({
  key: ProjectKeySchema,
  workspaceKey: WorkspaceKeySchema.optional(),
  name: z.string().min(1).max(120),
  description: z.string().max(2000).nullable().optional(),
  repoUrl: z.string().max(500).nullable().optional(),
  defaultBranch: z.string().min(1).max(120).default('main'),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const UpdateProjectInputSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    description: z.string().max(2000).nullable().optional(),
    repoUrl: z.string().max(500).nullable().optional(),
    defaultBranch: z.string().min(1).max(120).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');
export type UpdateProjectInput = z.infer<typeof UpdateProjectInputSchema>;

export const ProjectListSchema = z.object({
  items: z.array(ProjectSchema),
  nextCursor: z.string().nullable(),
});
export type ProjectList = z.infer<typeof ProjectListSchema>;
