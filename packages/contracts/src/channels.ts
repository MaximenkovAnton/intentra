import { z } from 'zod';
import { IdSchema, IsoDateSchema } from './common.js';
import { NotificationKindSchema } from './notifications.js';

export const NotificationChannelSchema = z.enum(['push', 'telegram', 'email']);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export interface VapidConfig {
  readonly publicKey: string;
  readonly privateKey: string;
  readonly subject: string;
}

export const ChannelAvailabilitySchema = z.object({
  available: z.boolean(),
  reason: z.enum(['not_configured']).nullable(),
});
export type ChannelAvailability = z.infer<typeof ChannelAvailabilitySchema>;

export const TimeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export type TimeOfDay = z.infer<typeof TimeOfDaySchema>;

export const QuietHoursSchema = z.object({
  enabled: z.boolean(),
  start: TimeOfDaySchema,
  end: TimeOfDaySchema,
  timezone: z.string().min(1).max(64),
});
export type QuietHours = z.infer<typeof QuietHoursSchema>;

export const QuietHoursInputSchema = z
  .object({
    enabled: z.boolean().optional(),
    start: TimeOfDaySchema.optional(),
    end: TimeOfDaySchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required')
  .refine((value) => value.start === undefined || value.end === undefined || value.start !== value.end, {
    message: 'start and end must differ',
    path: ['start'],
  });
export type QuietHoursInput = z.infer<typeof QuietHoursInputSchema>;

export const PUSH_ENDPOINT_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
] as const;

const PUSH_ENDPOINT_SUFFIX = '.notify.windows.com';

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.port !== '') return false;
  const host = url.hostname;
  if ((PUSH_ENDPOINT_HOSTS as readonly string[]).includes(host)) return true;
  return host.endsWith(PUSH_ENDPOINT_SUFFIX) && host.length > PUSH_ENDPOINT_SUFFIX.length;
}

export const PushSubscriptionInputSchema = z.object({
  endpoint: z
    .string()
    .max(2048)
    .refine((value) => isAllowedPushEndpoint(value), 'unsupported push endpoint'),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(64),
  }),
  label: z.string().min(1).max(120).optional(),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInputSchema>;

export const PushSubscriptionViewSchema = z.object({
  id: IdSchema,
  label: z.string().nullable(),
  createdAt: IsoDateSchema,
  lastSeenAt: IsoDateSchema,
});
export type PushSubscriptionView = z.infer<typeof PushSubscriptionViewSchema>;

export const PushSectionSchema = z.object({
  publicKey: z.string().nullable(),
  subscriptions: z.array(PushSubscriptionViewSchema).max(20),
});
export type PushSection = z.infer<typeof PushSectionSchema>;

export const TelegramLinkCodeSchema = z.object({
  code: z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/),
  deepLink: z.string().url(),
  expiresAt: IsoDateSchema,
});
export type TelegramLinkCode = z.infer<typeof TelegramLinkCodeSchema>;

export const TelegramLinkStateSchema = z.object({
  linked: z.boolean(),
  username: z.string().nullable(),
});
export type TelegramLinkState = z.infer<typeof TelegramLinkStateSchema>;

export const ChannelPreferenceSchema = z.object({
  kind: NotificationKindSchema,
  inApp: z.boolean(),
  push: z.boolean(),
  telegram: z.boolean(),
  email: z.boolean(),
});
export type ChannelPreference = z.infer<typeof ChannelPreferenceSchema>;

export const ChannelPreferencesSchema = z.array(ChannelPreferenceSchema).length(4);

export const ChannelSettingsSchema = z.object({
  channels: z.object({
    push: ChannelAvailabilitySchema,
    telegram: ChannelAvailabilitySchema,
    email: ChannelAvailabilitySchema,
  }),
  preferences: ChannelPreferencesSchema,
  quietHours: QuietHoursSchema,
  push: PushSectionSchema,
  telegram: TelegramLinkStateSchema,
  digestHour: z.literal('08:00'),
});
export type ChannelSettings = z.infer<typeof ChannelSettingsSchema>;

export const ChannelPreferenceInputSchema = z.object({
  kind: NotificationKindSchema,
  channel: NotificationChannelSchema,
  enabled: z.boolean(),
});
export type ChannelPreferenceInput = z.infer<typeof ChannelPreferenceInputSchema>;

export const UpdateChannelSettingsInputSchema = z
  .object({
    preferences: z.array(ChannelPreferenceInputSchema).min(1).max(12).optional(),
    quietHours: QuietHoursInputSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');
export type UpdateChannelSettingsInput = z.infer<typeof UpdateChannelSettingsInputSchema>;

export const UnsubscribeResultSchema = z.object({
  emailDisabled: z.boolean(),
});
export type UnsubscribeResult = z.infer<typeof UnsubscribeResultSchema>;

export const CHANNEL_TICK_MS = 5000;
export const CHANNEL_MAX_ATTEMPTS = 5;
export const CHANNEL_BACKOFF_CAP_MS = 300_000;
export const SUBSCRIPTION_LIMIT = 20;
export const TELEGRAM_CODE_TTL_MS = 600_000;
export const TELEGRAM_CODE_HOURLY_LIMIT = 3;
export const TELEGRAM_UPDATE_MINUTE_LIMIT = 60;
export const DIGEST_HOUR = '08:00';
