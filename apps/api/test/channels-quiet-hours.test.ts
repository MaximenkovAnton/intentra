import { describe, expect, it } from 'vitest';
import { isQuietHours, nextLocalInstant, quietHoursWindow } from '../src/channels/quiet-hours.js';

const at = (iso: string): Date => new Date(iso);

describe('quiet hours', () => {
  it('classifies the local window and the next 08:00 across DST', () => {
    expect(isQuietHours(at('2026-11-28T21:59:00Z'), '22:00', '08:00', 'UTC')).toBe(false);
    expect(isQuietHours(at('2026-11-28T22:00:00Z'), '22:00', '08:00', 'UTC')).toBe(true);
    expect(isQuietHours(at('2026-11-28T03:00:00Z'), '22:00', '08:00', 'UTC')).toBe(true);
    expect(isQuietHours(at('2026-11-28T08:00:00Z'), '22:00', '08:00', 'UTC')).toBe(false);

    expect(nextLocalInstant('Europe/Berlin', at('2026-10-24T23:30:00Z'), '08:00').toISOString()).toBe(
      '2026-10-25T07:00:00.000Z',
    );
    expect(nextLocalInstant('Europe/Berlin', at('2026-03-28T23:30:00Z'), '08:00').toISOString()).toBe(
      '2026-03-29T06:00:00.000Z',
    );
    expect(nextLocalInstant('Europe/Berlin', at('2026-11-28T22:30:00Z'), '08:00').toISOString()).toBe(
      '2026-11-29T07:00:00.000Z',
    );

    expect(isQuietHours(at('2026-11-28T22:30:00Z'), '23:15', '07:45', 'Europe/Berlin')).toBe(true);
    expect(isQuietHours(at('2026-11-28T06:00:00Z'), '23:15', '07:45', 'Europe/Berlin')).toBe(true);
    expect(isQuietHours(at('2026-11-28T07:00:00Z'), '23:15', '07:45', 'Europe/Berlin')).toBe(false);
    expect(isQuietHours(at('2026-11-28T08:00:00Z'), '23:15', '07:45', 'Europe/Berlin')).toBe(false);
    expect(nextLocalInstant('Europe/Berlin', at('2026-11-28T22:30:00Z'), '07:45').toISOString()).toBe(
      '2026-11-29T06:45:00.000Z',
    );
    expect(nextLocalInstant('Europe/Berlin', at('2026-11-28T22:30:00Z'), '08:00').toISOString()).toBe(
      '2026-11-29T07:00:00.000Z',
    );
  });

  it('keeps the window half-open and independent of the UTC clock', () => {
    expect(isQuietHours(at('2026-11-28T22:00:00Z'), '06:00', '09:00', 'UTC')).toBe(false);
    expect(isQuietHours(at('2026-11-28T06:00:00Z'), '06:00', '09:00', 'UTC')).toBe(true);
    expect(isQuietHours(at('2026-11-28T08:59:00Z'), '06:00', '09:00', 'UTC')).toBe(true);
    expect(isQuietHours(at('2026-11-28T09:00:00Z'), '06:00', '09:00', 'UTC')).toBe(false);
    expect(isQuietHours(at('2026-11-28T12:00:00Z'), '22:00', '08:00', 'Europe/Berlin')).toBe(false);
    expect(isQuietHours(at('2026-11-28T22:30:00Z'), '22:00', '22:00', 'UTC')).toBe(false);
  });

  it('computes the next local 08:00 digest before and after the target time', () => {
    const window = quietHoursWindow(at('2026-11-28T22:30:00Z'), {
      enabled: true,
      start: '22:00',
      end: '08:00',
      timezone: 'Europe/Berlin',
    });
    expect(window.active).toBe(true);
    expect(window.digestAt.toISOString()).toBe('2026-11-29T07:00:00.000Z');

    const disabled = quietHoursWindow(at('2026-11-28T22:30:00Z'), {
      enabled: false,
      start: '22:00',
      end: '08:00',
      timezone: 'Europe/Berlin',
    });
    expect(disabled.active).toBe(false);

    expect(nextLocalInstant('UTC', at('2026-11-28T07:59:00Z'), '08:00').toISOString()).toBe(
      '2026-11-28T08:00:00.000Z',
    );
    expect(nextLocalInstant('UTC', at('2026-11-28T08:00:00Z'), '08:00').toISOString()).toBe(
      '2026-11-29T08:00:00.000Z',
    );
  });
});
