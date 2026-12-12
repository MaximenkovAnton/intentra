import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { IntentStatus, IntentSummary, Today } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import type { ReleaseService } from '../services/releases.js';
import { toEscalationDto } from '../dto.js';
import { escalations, intents, projects, users } from '../db/schema.js';
import type { AuthUser } from '../auth/session.js';
import { projectIntentSummaries } from './intents.js';
import { todayRunnerSummaries } from './runners.js';
import type { AllowedProject } from './context.js';

const IN_MOTION: readonly IntentStatus[] = [
  'clarifying',
  'specified',
  'critiqued',
  'planned',
  'building',
  'verifying',
];

const dayOf = (date: Date, timezone: string): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
};

const offsetOf = (instant: Date, timezone: string): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  const hour = value('hour') === 24 ? 0 : value('hour');
  return Date.UTC(value('year'), value('month') - 1, value('day'), hour, value('minute'), value('second')) - instant.getTime();
};

export const localMidnight = (date: string, timezone: string): Date => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const wallClock = Date.UTC(year, month - 1, day);
  const first = wallClock - offsetOf(new Date(wallClock), timezone);
  const second = wallClock - offsetOf(new Date(first), timezone);
  return new Date(second);
};

const shiftDate = (date: string, days: number): string => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day));
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
};

const weekWindow = (now: Date, timezone: string): readonly string[] => {
  const last = dayOf(now, timezone);
  return Array.from({ length: 7 }, (_, index) => shiftDate(last, index - 6));
};

const scopeOf = (
  allowed: readonly AllowedProject[],
  activeProject: string | null,
  projectKey: string | null,
): AllowedProject | null => {
  if (projectKey !== null) return allowed.find((project) => project.key === projectKey) ?? null;
  if (activeProject !== null) {
    const stored = allowed.find((project) => project.key === activeProject);
    if (stored !== undefined) return stored;
  }
  return [...allowed].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )[0] ?? null;
};

const sortAwaiting = (items: readonly IntentSummary[]): readonly IntentSummary[] =>
  [...items]
    .filter((item) => item.status === 'awaiting_acceptance')
    .sort(
      (a, b) =>
        Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .slice(0, 20);

const sortInMotion = (items: readonly IntentSummary[]): readonly IntentSummary[] =>
  [...items]
    .filter((item) => IN_MOTION.includes(item.status))
    .sort(
      (a, b) =>
        Date.parse(b.activeSince) - Date.parse(a.activeSince) ||
        (a.id > b.id ? -1 : a.id < b.id ? 1 : 0),
    )
    .slice(0, 20);

export async function buildToday(
  db: Database,
  releases: ReleaseService,
  user: AuthUser,
  allowed: readonly AllowedProject[],
  projectKey: string | null,
  now: Date,
): Promise<Today> {
  const timezone = user.timezone ?? 'UTC';
  const dates = weekWindow(now, timezone);
  const scope = scopeOf(allowed, user.activeProject, projectKey);
  if (scope === null) {
    return {
      project: null,
      requiresYou: { escalations: [], awaitingAcceptance: [] },
      inMotion: [],
      runners: [],
      week: { days: dates.map((date) => ({ date, accepted: 0 })), total: 0 },
    };
  }
  const allowedIds = allowed.map((project) => project.id);
  const weekStarts = dates.map((date) => localMidnight(date, timezone));
  const weekEnd = localMidnight(shiftDate(dates[dates.length - 1] ?? dates[0] ?? '', 1), timezone);
  const weekStart = weekStarts[0] ?? weekEnd;
  const [intentRows, escalationRows, weekRows, runnerRows] = await Promise.all([
    db
      .select({
        intent: intents,
        projectKey: projects.key,
        projectName: projects.name,
        author: { id: users.id, name: users.name, avatarUrl: users.avatarUrl },
      })
      .from(intents)
      .innerJoin(projects, eq(intents.projectId, projects.id))
      .innerJoin(users, eq(intents.createdBy, users.id))
      .where(and(eq(intents.projectId, scope.id), inArray(intents.status, ['awaiting_acceptance', ...IN_MOTION]))),
    db
      .select({ escalation: escalations, intentTitle: intents.title })
      .from(escalations)
      .innerJoin(intents, eq(escalations.intentId, intents.id))
      .where(and(eq(intents.projectId, scope.id), eq(escalations.status, 'open')))
      .orderBy(desc(escalations.createdAt), desc(escalations.id))
      .limit(50),
    db
      .select({ acceptedAt: intents.acceptedAt })
      .from(intents)
      .where(
        and(
          eq(intents.projectId, scope.id),
          eq(intents.status, 'accepted'),
          sql`${intents.acceptedAt} >= ${weekStart.toISOString()}::timestamptz`,
          sql`${intents.acceptedAt} < ${weekEnd.toISOString()}::timestamptz`,
        ),
      ),
    todayRunnerSummaries(db, releases, scope.id, allowedIds),
  ]);
  const summaries = await projectIntentSummaries(db, intentRows, now);
  const counts = weekStarts.map((start, index) => {
    const end = weekStarts[index + 1] ?? weekEnd;
    return weekRows.filter((row) => {
      const accepted = row.acceptedAt;
      return accepted !== null && accepted.getTime() >= start.getTime() && accepted.getTime() < end.getTime();
    }).length;
  });
  return {
    project: { id: scope.id, key: scope.key, name: scope.name, role: scope.role },
    requiresYou: {
      escalations: escalationRows.map((row) => ({
        ...toEscalationDto(row.escalation),
        intentTitle: row.intentTitle,
      })),
      awaitingAcceptance: [...sortAwaiting(summaries)],
    },
    inMotion: [...sortInMotion(summaries)],
    runners: [...runnerRows],
    week: {
      days: dates.map((date, index) => ({ date, accepted: counts[index] ?? 0 })),
      total: counts.reduce((total, count) => total + count, 0),
    },
  };
}
