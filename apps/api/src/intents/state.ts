import type { IntentStatus } from '@intentra/contracts';
import { HttpError } from '../errors.js';

export const INTENT_TRANSITIONS = {
  draft: ['clarifying', 'cancelled', 'rejected', 'dropped'],
  clarifying: ['specified', 'awaiting_acceptance', 'cancelled', 'rejected', 'dropped'],
  specified: ['critiqued', 'planned', 'cancelled', 'dropped'],
  critiqued: ['planned', 'specified', 'cancelled', 'dropped'],
  planned: ['building', 'cancelled', 'dropped'],
  // A workflow without an intent-level verify (the verify now runs inside each task pipeline)
  // reaches acceptance from building; `verifying` stays for an intent whose old workflow still
  // had that stage when it started.
  building: ['verifying', 'awaiting_acceptance', 'cancelled', 'dropped'],
  verifying: ['awaiting_acceptance', 'building', 'cancelled', 'dropped'],
  awaiting_acceptance: ['accepted', 'building', 'planned', 'clarifying', 'cancelled', 'dropped'],
  accepted: [],
  rejected: [],
  cancelled: [],
  dropped: [],
} as const satisfies Record<IntentStatus, readonly IntentStatus[]>;

export const isTerminalStatus = (status: IntentStatus): boolean => INTENT_TRANSITIONS[status].length === 0;

export const canTransition = (from: IntentStatus, to: IntentStatus): boolean =>
  (INTENT_TRANSITIONS[from] as readonly IntentStatus[]).includes(to);

export function assertCanTransition(from: IntentStatus, to: IntentStatus): void {
  if (!canTransition(from, to)) {
    throw new HttpError('CONFLICT', `Intent cannot move from ${from} to ${to}`);
  }
}
