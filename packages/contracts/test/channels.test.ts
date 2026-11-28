import { describe, expect, it } from 'vitest';
import {
  ChannelPreferenceSchema,
  NotificationChannelSchema,
  ChannelSettingsSchema,
  PushSubscriptionInputSchema,
  QuietHoursInputSchema,
  QuietHoursSchema,
  TelegramLinkCodeSchema,
  UpdateChannelSettingsInputSchema,
} from '../src/index.js';

const USER_ID = '00000000-0000-4000-8000-000000000003';
const AT = '2026-11-28T00:00:00.000Z';
const PUBLIC_KEY = 'A'.repeat(87);
const P256DH = 'B'.repeat(80);
const AUTH = 'C'.repeat(20);

const VALID_ENDPOINTS = [
  'https://fcm.googleapis.com/fcm/send/abc',
  'https://android.googleapis.com/gcm/send/abc',
  'https://updates.push.services.mozilla.com/wpush/v2/abc',
  'https://push.services.mozilla.com/wpush/v2/abc',
  'https://web.push.apple.com/2/abc',
  'https://bn1.notify.windows.com/w/?token=abc',
];

const INVALID_ENDPOINTS = [
  'http://fcm.googleapis.com/x',
  'https://127.0.0.1/x',
  'https://169.254.169.254/latest/meta-data',
  'https://[::1]/x',
  'https://evil.example.com/x',
];

const preference = (kind: string) => ({
  kind,
  inApp: true,
  push: true,
  telegram: false,
  email: false,
});

const settings = () => ({
  channels: {
    push: { available: true, reason: null },
    telegram: { available: false, reason: 'not_configured' },
    email: { available: false, reason: 'not_configured' },
  },
  preferences: [
    preference('escalation'),
    preference('acceptance'),
    preference('gate_failed'),
    preference('runner_offline'),
  ],
  quietHours: { enabled: true, start: '22:00', end: '08:00', timezone: 'UTC' },
  push: {
    publicKey: PUBLIC_KEY,
    subscriptions: [
      { id: USER_ID, label: null, createdAt: AT, lastSeenAt: AT },
    ],
  },
  telegram: { linked: false, username: null },
  digestHour: '08:00',
});

describe('channel contracts', () => {
  it('parses the channel contracts and rejects invalid input', () => {
    expect(NotificationChannelSchema.options).toEqual(['push', 'telegram', 'email']);
    expect(NotificationChannelSchema.safeParse('inApp').success).toBe(false);
    expect(ChannelPreferenceSchema.safeParse({ ...preference('escalation'), push: 'yes' }).success).toBe(false);
    expect(ChannelSettingsSchema.safeParse(settings()).success).toBe(true);
    expect(ChannelSettingsSchema.parse(settings()).preferences).toHaveLength(4);

    for (const kind of ['digest', 'inApp', 'escalation']) {
      const expected = kind === 'escalation';
      expect(ChannelPreferenceSchema.safeParse({ ...preference(kind), kind }).success).toBe(expected);
    }
    for (const params of [
      { start: '25:00' },
      { start: '9:00' },
      { start: '22:00', end: '22:00' },
      { timezone: 'Europe/Berlin' },
      { enabled: 'true' },
      {},
    ]) {
      expect(QuietHoursInputSchema.safeParse(params).success).toBe(false);
    }
    expect(QuietHoursInputSchema.safeParse({ start: '23:15' }).success).toBe(true);
    expect(QuietHoursSchema.safeParse({ enabled: true, start: '22:00', end: '08:00', timezone: 'UTC' }).success).toBe(true);
    expect(QuietHoursSchema.safeParse({ enabled: true, start: '22:00', end: '08:00', timezone: '' }).success).toBe(false);

    expect(
      UpdateChannelSettingsInputSchema.safeParse({
        preferences: [{ kind: 'escalation', channel: 'inApp', enabled: true }],
      }).success,
    ).toBe(false);
    expect(
      UpdateChannelSettingsInputSchema.safeParse({
        preferences: [{ kind: 'escalation', channel: 'push', enabled: false }],
      }).success,
    ).toBe(true);

    expect(TelegramLinkCodeSchema.safeParse({ code: 'ABCDEFGH', deepLink: 'https://t.me/bot?start=ABCDEFGH', expiresAt: AT }).success).toBe(true);
    for (const code of ['ABCDEFG', 'ABCDEFGHJ', 'ABCDEFG0', 'abcdefgh']) {
      expect(
        TelegramLinkCodeSchema.safeParse({ code, deepLink: 'https://t.me/bot', expiresAt: AT }).success,
      ).toBe(false);
    }
  });

  it('allows only push-service endpoints and rejects SSRF targets', () => {
    for (const endpoint of VALID_ENDPOINTS) {
      expect(
        PushSubscriptionInputSchema.safeParse({ endpoint, keys: { p256dh: P256DH, auth: AUTH } }).success,
      ).toBe(true);
    }
    for (const endpoint of INVALID_ENDPOINTS) {
      expect(
        PushSubscriptionInputSchema.safeParse({ endpoint, keys: { p256dh: P256DH, auth: AUTH } }).success,
      ).toBe(false);
    }
    expect(
      PushSubscriptionInputSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: '', auth: AUTH },
      }).success,
    ).toBe(false);
    expect(
      PushSubscriptionInputSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: P256DH, auth: AUTH },
        label: 'x'.repeat(121),
      }).success,
    ).toBe(false);
  });

  it('requires exactly four preferences in the settings response', () => {
    const missing = settings();
    missing.preferences = missing.preferences.slice(0, 3);
    expect(ChannelSettingsSchema.safeParse(missing).success).toBe(false);
    const duplicate = settings();
    duplicate.preferences = [
      preference('escalation'),
      preference('escalation'),
      preference('gate_failed'),
      preference('runner_offline'),
    ];
    expect(ChannelSettingsSchema.safeParse(duplicate).success).toBe(true);
  });

  it('rejects a settings response with another digest hour', () => {
    expect(ChannelSettingsSchema.safeParse({ ...settings(), digestHour: '09:00' }).success).toBe(false);
  });
});
