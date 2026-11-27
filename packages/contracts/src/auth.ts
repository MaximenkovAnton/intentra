import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';

export const LocaleSchema = z.enum(['ru', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;

export const ThemeSchema = z.enum(['light', 'dark', 'system']);
export type Theme = z.infer<typeof ThemeSchema>;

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
  timezone: z.string().nullable(),
  activeProject: ProjectKeySchema.nullable(),
});
export type Me = z.infer<typeof MeSchema>;

export const UpdateMeInputSchema = z
  .object({
    locale: LocaleSchema.optional(),
    theme: ThemeSchema.optional(),
    timezone: z.string().min(1).max(64).nullable().optional(),
    activeProject: ProjectKeySchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');
export type UpdateMeInput = z.infer<typeof UpdateMeInputSchema>;

export const SessionSchema = z.object({
  id: IdSchema,
  userId: IdSchema,
  authMethod: z.enum(['oidc', 'dev']),
  expiresAt: IsoDateSchema,
});
export type Session = z.infer<typeof SessionSchema>;

export const LogoutResponseSchema = z.object({
  redirectUrl: z.string().nullable(),
});
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>;
