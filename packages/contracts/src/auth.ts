import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { WorkspaceKeySchema } from './workspace.js';

export const LocaleSchema = z.enum(['ru', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;

export const ThemeSchema = z.enum(['light', 'dark', 'system']);
export type Theme = z.infer<typeof ThemeSchema>;

export const DensitySchema = z.enum(['comfortable', 'compact']);
export type Density = z.infer<typeof DensitySchema>;

export const UserSchema = z.object({
  id: IdSchema,
  email: z.string().email(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  locale: LocaleSchema,
  isAdmin: z.boolean(),
});
export type User = z.infer<typeof UserSchema>;

export const MeSchema = UserSchema.extend({
  theme: ThemeSchema,
  density: DensitySchema,
  timezone: z.string().nullable(),
  activeProject: ProjectKeySchema.nullable(),
  activeWorkspace: WorkspaceKeySchema.nullable(),
});
export type Me = z.infer<typeof MeSchema>;

export const UpdateMeInputSchema = z
  .object({
    locale: LocaleSchema.optional(),
    theme: ThemeSchema.optional(),
    density: DensitySchema.optional(),
    timezone: z.string().min(1).max(64).nullable().optional(),
    activeProject: ProjectKeySchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');
export type UpdateMeInput = z.infer<typeof UpdateMeInputSchema>;

export const SessionSchema = z.object({
  id: IdSchema,
  userId: IdSchema,
  authMethod: z.enum(['oidc', 'dev', 'device']),
  expiresAt: IsoDateSchema,
});
export type Session = z.infer<typeof SessionSchema>;

export const LogoutResponseSchema = z.object({
  redirectUrl: z.string().nullable(),
});
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>;

export const DeviceStartResponseSchema = z.object({
  flowId: z.string().min(1),
  userCode: z.string().min(1),
  verificationUri: z.string().url(),
  verificationUriComplete: z.string().url().nullable(),
  expiresAt: IsoDateSchema,
  intervalSeconds: z.number().int().positive(),
});
export type DeviceStartResponse = z.infer<typeof DeviceStartResponseSchema>;

export const DevicePollInputSchema = z.object({ flowId: z.string().min(1).max(128) });
export type DevicePollInput = z.infer<typeof DevicePollInputSchema>;

export const DevicePollStatusSchema = z.enum(['pending', 'slow_down', 'expired', 'denied', 'authorized']);
export type DevicePollStatus = z.infer<typeof DevicePollStatusSchema>;

export const DevicePollExpiredSchema = z.object({ status: z.literal('expired') });
export type DevicePollExpired = z.infer<typeof DevicePollExpiredSchema>;

export const DevicePollResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending'), intervalSeconds: z.number().int().positive() }),
  z.object({ status: z.literal('slow_down'), intervalSeconds: z.number().int().positive() }),
  DevicePollExpiredSchema,
  z.object({ status: z.literal('denied') }),
  z.object({ status: z.literal('authorized'), token: z.string().min(1), expiresAt: IsoDateSchema, user: MeSchema }),
]);
export type DevicePollResponse = z.infer<typeof DevicePollResponseSchema>;
