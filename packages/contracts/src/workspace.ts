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
  projectCount: z.number().int().min(0),
});
export type WorkspaceRef = z.infer<typeof WorkspaceRefSchema>;

export const WorkspaceSchema = z.object({
  id: IdSchema,
  key: WorkspaceKeySchema,
  name: z.string(),
  reservedInteractiveShare: z.number().int().min(0).max(100),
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

export const UpdateWorkspaceInputSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(120)
      .refine((value) => value.trim().length > 0, 'name must not be empty')
      .optional(),
    key: WorkspaceKeySchema.optional(),
    reservedInteractiveShare: z.number().int().min(0).max(100).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');
export type UpdateWorkspaceInput = z.infer<typeof UpdateWorkspaceInputSchema>;

export const InvitationStatusSchema = z.enum(['pending', 'accepted', 'expired', 'revoked']);
export type InvitationStatus = z.infer<typeof InvitationStatusSchema>;

export const InvitationSchema = z.object({
  id: IdSchema,
  email: z.string().email().nullable(),
  role: ProjectRoleSchema,
  status: InvitationStatusSchema,
  createdAt: IsoDateSchema,
  expiresAt: IsoDateSchema,
  acceptedAt: IsoDateSchema.nullable(),
  revokedAt: IsoDateSchema.nullable(),
});
export type Invitation = z.infer<typeof InvitationSchema>;

export const InvitationListSchema = z.object({
  items: z.array(InvitationSchema),
});
export type InvitationList = z.infer<typeof InvitationListSchema>;

export const CreateInvitationInputSchema = z.object({
  email: z.string().email().nullable().optional(),
  role: ProjectRoleSchema,
});
export type CreateInvitationInput = z.infer<typeof CreateInvitationInputSchema>;

export const AcceptInvitationInputSchema = z.object({
  token: z.string().min(1).max(200),
});
export type AcceptInvitationInput = z.infer<typeof AcceptInvitationInputSchema>;

export const CreateInvitationResultSchema = z.object({
  invitation: InvitationSchema,
  token: z.string(),
  link: z.string(),
  emailSent: z.boolean(),
});
export type CreateInvitationResult = z.infer<typeof CreateInvitationResultSchema>;

export const SetActiveWorkspaceInputSchema = z.object({
  workspaceKey: WorkspaceKeySchema,
});
export type SetActiveWorkspaceInput = z.infer<typeof SetActiveWorkspaceInputSchema>;
