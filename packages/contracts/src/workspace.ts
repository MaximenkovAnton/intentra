import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { ProjectRoleSchema } from './member.js';

export const WorkspaceKeySchema = ProjectKeySchema;
export type WorkspaceKey = z.infer<typeof WorkspaceKeySchema>;

export const WorkspaceRoleSchema = ProjectRoleSchema;
export type WorkspaceRole = z.infer<typeof WorkspaceRoleSchema>;

export const WorkspaceRefSchema = z.object({
  key: WorkspaceKeySchema,
  name: z.string(),
  role: WorkspaceRoleSchema,
});
export type WorkspaceRef = z.infer<typeof WorkspaceRefSchema>;

export const WorkspaceSchema = z.object({
  id: IdSchema,
  key: WorkspaceKeySchema,
  name: z.string(),
  createdAt: IsoDateSchema,
});
export type Workspace = z.infer<typeof WorkspaceSchema>;

export const WorkspaceDetailSchema = WorkspaceSchema.extend({
  role: WorkspaceRoleSchema,
  counts: z.object({
    projects: z.number().int().min(0),
    members: z.number().int().min(0),
  }),
});
export type WorkspaceDetail = z.infer<typeof WorkspaceDetailSchema>;

export const WorkspaceListSchema = z.object({
  items: z.array(WorkspaceRefSchema),
});
export type WorkspaceList = z.infer<typeof WorkspaceListSchema>;

export const CreateWorkspaceInputSchema = z.object({
  key: WorkspaceKeySchema,
  name: z.string().min(1).max(120),
});
export type CreateWorkspaceInput = z.infer<typeof CreateWorkspaceInputSchema>;

export const UpdateWorkspaceInputSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(120)
    .refine((value) => value.trim().length > 0, 'name must not be empty'),
});
export type UpdateWorkspaceInput = z.infer<typeof UpdateWorkspaceInputSchema>;

export const SetActiveWorkspaceInputSchema = z.object({
  workspaceKey: WorkspaceKeySchema,
});
export type SetActiveWorkspaceInput = z.infer<typeof SetActiveWorkspaceInputSchema>;
