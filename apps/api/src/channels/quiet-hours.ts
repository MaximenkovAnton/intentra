import type { TimeOfDay } from '@intentra/contracts';

const formatter = (timezone: string): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

interface LocalParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

const localParts = (instant: Date, timezone: string): LocalParts => {
  const values = new Map<string, number>();
  for (const part of formatter(timezone).formatToParts(instant)) {
    if (part.type === 'literal') continue;
    values.set(part.type, Number(part.value));
  }
  const read = (key: string): number => {
    const value = values.get(key);
    if (value === undefined || !Number.isFinite(value)) throw new RangeError(`missing ${key} for ${timezone}`);
    return value;
  };
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  };
};

const offsetMs = (instant: Date, timezone: string): number => {
  const parts = localParts(instant, timezone);
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return wall - instant.getTime();
};

const timeMinutes = (time: string): number => {
  const [hour = '', minute = ''] = time.split(':');
  return Number(hour) * 60 + Number(minute);
};

export function isQuietHours(now: Date, start: string, end: string, timezone: string): boolean {
  const startMinutes = timeMinutes(start);
  const endMinutes = timeMinutes(end);
  if (startMinutes === endMinutes) return false;
  const parts = localParts(now, timezone);
  const current = parts.hour * 60 + parts.minute;
  if (startMinutes < endMinutes) return current >= startMinutes && current < endMinutes;
  return current >= startMinutes || current < endMinutes;
}

export function nextLocalInstant(timezone: string, now: Date, time: string): Date {
  const targetMinutes = timeMinutes(time);
  const parts = localParts(now, timezone);
  const currentMinutes = parts.hour * 60 + parts.minute;
  const dayOffset = currentMinutes < targetMinutes ? 0 : 1;
  const wall = new Date(
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day + dayOffset,
      Math.floor(targetMinutes / 60),
      targetMinutes % 60,
      0,
    ),
  );
  const initial = wall.getTime() - offsetMs(wall, timezone);
  const corrected = wall.getTime() - offsetMs(new Date(initial), timezone);
  return new Date(corrected);
}

export function quietHoursWindow(
  now: Date,
  settings: { readonly enabled: boolean; readonly start: TimeOfDay; readonly end: TimeOfDay; readonly timezone: string },
): { readonly active: boolean; readonly digestAt: Date } {
  return {
    active: settings.enabled && isQuietHours(now, settings.start, settings.end, settings.timezone),
    digestAt: nextLocalInstant(settings.timezone, now, '08:00'),
  };
}
