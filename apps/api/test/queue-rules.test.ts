import { describe, expect, it } from 'vitest';
import type { JobLane, StageKind } from '@intentra/contracts';
import {
  compareQueueOrder,
  isQueueStale,
  laneForKind,
  laneRank,
  queueReason,
  reservedSlots,
} from '../src/orchestrator/queue-rules.js';

describe('queue rules', () => {
  it('matches the D6 reservation table', () => {
    const table = [
      [1, 0, 0],
      [1, 20, 0],
      [1, 50, 0],
      [1, 100, 0],
      [2, 0, 1],
      [2, 20, 1],
      [2, 50, 1],
      [2, 100, 1],
      [3, 0, 1],
      [3, 20, 1],
      [3, 50, 1],
      [3, 100, 2],
      [4, 0, 1],
      [4, 20, 1],
      [4, 50, 2],
      [4, 100, 3],
      [5, 0, 1],
      [5, 20, 1],
      [5, 50, 2],
      [5, 100, 4],
      [10, 0, 1],
      [10, 20, 2],
      [10, 50, 5],
      [10, 100, 9],
    ] as const;
    for (const [capacity, share, expected] of table) {
      expect(reservedSlots(capacity, share), `capacity ${capacity} share ${share}`).toBe(expected);
    }
  });

  it('maps intake and discuss to interactive and every other kind to batch', () => {
    const table = [
      ['intake', 'interactive'],
      ['discuss', 'interactive'],
      ['spec', 'batch'],
      ['spec_critic', 'batch'],
      ['plan', 'batch'],
      ['build', 'batch'],
      ['review', 'batch'],
      ['verify', 'batch'],
      ['accept', 'batch'],
      ['research', 'batch'],
      ['reproduce', 'batch'],
      ['tests', 'batch'],
      ['docs', 'batch'],
    ] as const satisfies readonly (readonly [StageKind, JobLane])[];
    for (const [kind, lane] of table) {
      expect(laneForKind(kind), kind).toBe(lane);
    }
  });

  it('treats three missed 30 s beats as stale', () => {
    const lastSeenAt = new Date('2026-12-12T10:00:00.000Z');
    expect(isQueueStale(lastSeenAt, new Date(lastSeenAt.getTime() + 90_000))).toBe(false);
    expect(isQueueStale(lastSeenAt, new Date(lastSeenAt.getTime() + 90_001))).toBe(true);
    expect(isQueueStale(null, new Date(lastSeenAt.getTime() + 90_001))).toBe(true);
  });

  it('orders interactive before batch, then priority, then age, then id', () => {
    const base = new Date('2026-12-12T10:00:00.000Z');
    const ordered = [
      { lane: 'batch' as const, kind: 'build' as const, priority: 'urgent' as const, createdAt: new Date(base.getTime() + 3_000), id: 'a' },
      { lane: 'batch' as const, kind: 'build' as const, priority: 'normal' as const, createdAt: new Date(base.getTime() + 1_000), id: 'b' },
      { lane: 'interactive' as const, kind: 'intake' as const, priority: 'low' as const, createdAt: new Date(base.getTime() + 2_000), id: 'c' },
      { lane: 'batch' as const, kind: 'build' as const, priority: 'normal' as const, createdAt: new Date(base.getTime() + 1_000), id: 'a' },
    ].sort(compareQueueOrder);
    expect(ordered.map((item) => item.id)).toEqual(['c', 'a', 'a', 'b']);
    expect(laneRank('interactive')).toBeLessThan(laneRank('batch'));
  });

  it('puts discuss before intake and any other interactive job regardless of intent priority', () => {
    const base = new Date('2026-12-12T10:00:00.000Z');
    const ordered = [
      { lane: 'interactive' as const, kind: 'intake' as const, priority: 'urgent' as const, createdAt: new Date(base.getTime()), id: 'intake-urgent' },
      { lane: 'interactive' as const, kind: 'intake' as const, priority: 'low' as const, createdAt: new Date(base.getTime() + 1_000), id: 'intake-low' },
      { lane: 'interactive' as const, kind: 'discuss' as const, priority: 'low' as const, createdAt: new Date(base.getTime() + 2_000), id: 'discuss-low' },
      { lane: 'interactive' as const, kind: 'discuss' as const, priority: 'urgent' as const, createdAt: new Date(base.getTime() + 3_000), id: 'discuss-urgent' },
    ].sort(compareQueueOrder);
    expect(ordered.map((item) => item.id)).toEqual([
      'discuss-urgent',
      'discuss-low',
      'intake-urgent',
      'intake-low',
    ]);
  });

  it.each([
    {
      lane: 'batch' as const,
      intentPaused: true,
      boundRunnerCount: 1,
      runners: [{ free: 1, reserved: 1, batchPaused: false }],
      reason: 'intent_paused',
    },
    {
      lane: 'batch' as const,
      intentPaused: false,
      boundRunnerCount: 0,
      runners: [],
      reason: 'no_runner',
    },
    {
      lane: 'batch' as const,
      intentPaused: false,
      boundRunnerCount: 1,
      runners: [],
      reason: 'runner_offline',
    },
    {
      lane: 'batch' as const,
      intentPaused: false,
      boundRunnerCount: 1,
      runners: [{ free: 2, reserved: 1, batchPaused: true }],
      reason: 'batch_paused',
    },
    {
      lane: 'batch' as const,
      intentPaused: false,
      boundRunnerCount: 1,
      runners: [{ free: 1, reserved: 1, batchPaused: false }],
      reason: 'reserved_for_interactive',
    },
    {
      lane: 'batch' as const,
      intentPaused: false,
      boundRunnerCount: 1,
      runners: [{ free: 2, reserved: 1, batchPaused: false }],
      reason: 'waiting_slot',
    },
    {
      lane: 'interactive' as const,
      intentPaused: false,
      boundRunnerCount: 1,
      runners: [{ free: 1, reserved: 1, batchPaused: false }],
      reason: 'waiting_slot',
    },
  ])('names the queue reason $reason', (input) => {
    expect(queueReason(input)).toBe(input.reason);
  });
});
