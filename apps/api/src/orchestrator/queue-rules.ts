import { INTENT_PRIORITY_RANK, type IntentPriority, type JobLane, type QueueReason, type StageKind } from '@intentra/contracts';

export const HEARTBEAT_SECONDS = 30;
export const QUEUE_STALE_AFTER_MS = 3 * HEARTBEAT_SECONDS * 1_000;

export const laneForKind = (kind: StageKind): JobLane =>
  kind === 'intake' || kind === 'discuss' ? 'interactive' : 'batch';

export const laneRank = (lane: JobLane): number => (lane === 'interactive' ? 0 : 1);

export const reservedSlots = (capacity: number, share: number): number => {
  if (capacity <= 1) return 0;
  return Math.min(capacity - 1, Math.max(1, Math.floor((capacity * share) / 100)));
};

export interface QueueOrderKey {
  readonly lane: JobLane;
  readonly kind: StageKind;
  readonly priority: IntentPriority;
  readonly createdAt: Date;
  readonly id: string;
}

// A discussion is the human's live turn before the work starts: it goes ahead of every other
// interactive job, regardless of the intent priority, while lane reservation and the ordering
// inside the lane stay unchanged.
const kindRank = (lane: JobLane, kind: StageKind): number =>
  lane === 'interactive' ? (kind === 'discuss' ? 0 : 1) : 0;

export const compareQueueOrder = (left: QueueOrderKey, right: QueueOrderKey): number => {
  const lane = laneRank(left.lane) - laneRank(right.lane);
  if (lane !== 0) return lane;
  const kind = kindRank(left.lane, left.kind) - kindRank(right.lane, right.kind);
  if (kind !== 0) return kind;
  const priority = INTENT_PRIORITY_RANK[right.priority] - INTENT_PRIORITY_RANK[left.priority];
  if (priority !== 0) return priority;
  const createdAt = left.createdAt.getTime() - right.createdAt.getTime();
  if (createdAt !== 0) return createdAt;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
};

export const isQueueStale = (lastSeenAt: Date | null, now: Date): boolean =>
  lastSeenAt === null || now.getTime() - lastSeenAt.getTime() > QUEUE_STALE_AFTER_MS;

export interface QueueRunnerState {
  readonly free: number;
  readonly reserved: number;
  readonly batchPaused: boolean;
}

export interface QueueReasonInput {
  readonly lane: JobLane;
  readonly intentPaused: boolean;
  readonly boundRunnerCount: number;
  readonly runners: readonly QueueRunnerState[];
}

export const queueReason = (input: QueueReasonInput): QueueReason => {
  if (input.intentPaused) return 'intent_paused';
  if (input.boundRunnerCount === 0) return 'no_runner';
  if (input.runners.length === 0) return 'runner_offline';
  if (input.lane === 'batch' && input.runners.every((runner) => runner.batchPaused)) return 'batch_paused';
  if (
    input.lane === 'batch' &&
    input.runners.some((runner) => runner.free > 0) &&
    !input.runners.some((runner) => !runner.batchPaused && runner.free > runner.reserved)
  ) {
    return 'reserved_for_interactive';
  }
  return 'waiting_slot';
};
