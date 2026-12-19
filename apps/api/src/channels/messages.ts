import { notificationTargetPath, type Locale, type NotificationKind } from '@intentra/contracts';

const LABELS: Record<NotificationKind, Record<Locale, string>> = {
  escalation: { ru: 'Требуется ответ', en: 'Response needed' },
  acceptance: { ru: 'Готова приёмка', en: 'Acceptance ready' },
  gate_failed: { ru: 'Гейт упал', en: 'Gate failed' },
  runner_offline: { ru: 'Раннер офлайн', en: 'Runner offline' },
};

const DIGEST_TITLE: Record<Locale, string> = {
  ru: 'Ночные уведомления',
  en: 'Overnight updates',
};

const MORE: Record<Locale, (count: number) => string> = {
  ru: (count) => `и ещё ${count}`,
  en: (count) => `and ${count} more`,
};

const MAX_DIGEST_LINES = 5;
const MAX_PUSH_TITLE = 256;
const MAX_PUSH_PROJECT = 128;
const MAX_PUSH_BYTES = 2048;

export interface MessageSource {
  readonly kind: NotificationKind;
  readonly title: string;
  readonly intentId: string | null;
  readonly questionId: string | null;
  readonly taskId: string | null;
  readonly runnerId: string | null;
  readonly projectName: string | null;
}

export type PushKind = NotificationKind | 'digest';

export interface PushPayload {
  readonly kind: PushKind;
  readonly projectName: string | null;
  readonly title: string;
  readonly deepLink: string;
  readonly tag: string;
  readonly body?: string;
}

export interface RenderedNotification {
  readonly label: string;
  readonly title: string;
  readonly body: string;
  readonly deepLink: string;
  readonly emailSubject: string;
  readonly emailText: string;
  readonly push: PushPayload;
}

const truncate = (value: string, limit: number): string =>
  value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;

const absolute = (publicUrl: string, path: string): string => {
  const base = publicUrl.endsWith('/') ? publicUrl : `${publicUrl}/`;
  return new URL(path.replace(/^\//, ''), base).toString();
};

export const notificationBody = (projectName: string | null, title: string): string =>
  projectName === null ? title : `${projectName} · ${title}`;

const pushBytes = (payload: PushPayload): number => Buffer.byteLength(JSON.stringify(payload), 'utf8');

const pushTag = (source: MessageSource): string => {
  if (source.intentId !== null) return `intent:${source.intentId}`;
  if (source.runnerId !== null) return `runner:${source.runnerId}`;
  return 'digest';
};

const boundedPayload = (payload: PushPayload): PushPayload => {
  if (pushBytes(payload) <= MAX_PUSH_BYTES) return payload;
  const compact: PushPayload = {
    ...payload,
    projectName: payload.projectName === null ? null : truncate(payload.projectName, MAX_PUSH_PROJECT),
    title: truncate(payload.title, MAX_PUSH_TITLE),
  };
  return pushBytes(compact) <= MAX_PUSH_BYTES ? compact : { ...compact, title: truncate(compact.title, 64) };
};

export function renderNotification(
  source: MessageSource,
  locale: Locale,
  publicUrl: string,
): RenderedNotification {
  const label = LABELS[source.kind][locale];
  const path = notificationTargetPath(source);
  const body = notificationBody(source.projectName, source.title);
  return {
    label,
    title: source.title,
    body,
    deepLink: path,
    emailSubject: `${label} — ${source.title}`,
    emailText: `${body}\n\n${absolute(publicUrl, path)}`,
    push: boundedPayload({
      kind: source.kind,
      projectName: source.projectName,
      title: source.title,
      deepLink: path,
      tag: pushTag(source),
    }),
  };
}

export interface DigestEntry {
  readonly kind: NotificationKind;
  readonly title: string;
  readonly projectName: string | null;
}

export interface RenderedDigest {
  readonly title: string;
  readonly entries: readonly string[];
  readonly push: PushPayload;
  readonly emailSubject: string;
  readonly emailText: string;
  readonly telegramText: string;
}

const digestLine = (entry: DigestEntry, locale: Locale): string => {
  const label = LABELS[entry.kind][locale];
  return entry.projectName === null
    ? `${label} · ${entry.title}`
    : `${label} · ${entry.projectName} · ${entry.title}`;
};

export function renderDigest(
  input: readonly DigestEntry[],
  locale: Locale,
  publicUrl: string,
): RenderedDigest {
  const title = `${DIGEST_TITLE[locale]} · ${input.length}`;
  const all = input.map((entry) => digestLine(entry, locale));
  const shown = all.slice(0, MAX_DIGEST_LINES);
  if (all.length > MAX_DIGEST_LINES) shown.push(MORE[locale](all.length - MAX_DIGEST_LINES));
  const body = shown.join('\n');
  const link = absolute(publicUrl, '/notifications');
  return {
    title,
    entries: shown,
    push: boundedPayload({
      kind: 'digest',
      projectName: null,
      title,
      deepLink: '/notifications',
      tag: 'digest',
      body,
    }),
    emailSubject: title,
    emailText: `${body}\n\n${link}`,
    telegramText: `${title}\n${body}\n${link}`,
  };
}
