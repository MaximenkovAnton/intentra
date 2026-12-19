# 2026-12-12: Queue lane, reservation and the queue read model

## Status

Accepted.

## Context

The UX contract gives the queue two lanes: batch work covers stages, builds, reviews and
verification, and interactive work covers discussion, answers and start or resume after a human
answer. It also fixes the reserved-slot formula and requires a queue read model with an honest
position, a reason and a wait that is either a range or unknown
(`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:264-287`).

`docs/adr/2026-12-09-queue-and-interactive-lane.md` decided D6 and A4 and left the per-runner
batch pause and the workspace policy storage to this slice.
`docs/adr/2026-12-12-project-bound-dispatch-and-runner-groups.md:77-80` assigns three open points
here: the queue read model, the queue reason and the offline threshold. The runner heartbeat is a
30 s constant (`crates/runner-core/src/transport.rs:22`), so three missed beats are about 90 s,
not the 45 s the UX contract assumed.

This record states how slice 7 implements those points. It does not supersede either ADR; both
stay accepted.

## Decision

1. **A job stores its lane.** `jobs.lane` is `batch` or `interactive`, NOT NULL with default
   `batch` and a check. The single writer is `insertJob`, through `laneForKind`: `intake` and
   `discuss` are interactive, every other stage kind is batch. Migration 0019 backfills existing
   jobs from `payload->>'kind'` and an old API instance that writes during the deploy window gets
   `batch` from the column default. The read model and the dispatcher read the column, so the
   mapping has one owner.
2. **The reservation is the D6 formula.** `reservedSlots(capacity, share)` returns
   `min(capacity - 1, max(1, floor(capacity × share / 100)))` for capacity above 1 and `0` at
   capacity 1. The share is the workspace policy `workspaces.reservedInteractiveShare`
   (0..100, default 20), bounded by `capacity - 1`. A share of 0 still reserves one slot when the
   capacity is above 1; "0 means off" would be a new decision.
3. **The workspace is the only policy.** No runner policy and no machine picker is added. A runner
   bound to several workspaces applies each job's own workspace share at offer time. One
   workspace's batch can then occupy slots that a sibling workspace counts as reserved; that
   limit is a named shortcut below.
4. **The dispatch order is lane first.** `nextQueuedJob` orders interactive before batch, then
   intent priority, then creation time, then id. The dispatcher offers interactive work whenever a
   slot is free. It offers batch work only while `free > reserved` and the runner's
   `batch_paused_at` is null. `claimJob` re-checks the pause for a batch job in the same update, so
   a pause that lands between read and claim cannot be overtaken. The existing group and pin rules
   are unchanged.
5. **A batch pause is runner state.** `runners.batch_paused_at` is set or cleared by
   `PUT /api/runners/{id}/batch-pause`, which is idempotent and owner-only through the existing
   `canManageRunner`. Running jobs finish; only new batch offers stop; interactive work keeps
   flowing. The audit log keeps the history (`runner.batch_pause`, `runner.batch_resume`).
6. **Staleness is one rule used twice.** `isQueueStale(lastSeenAt, now)` is true when the last
   heartbeat is older than three 30 s beats. The hub keeps the connection's last-seen time, the 5 s
   sweep calls `expireStale` and marks such a runner offline once without requeueing, and dispatch
   skips a stale connection. A missing heartbeat therefore cannot leave the queue claiming a
   runner is available.
7. **The read model recomputes on every read.** `GET /api/workspaces/{key}/queue` lists every
   non-archived project with its queued items in dispatch order, a 1-based position, the lane, a
   reason and `wait: null` in this slice. The reason precedence is `intent_paused`, `no_runner`,
   `runner_offline`, `batch_paused`, `reserved_for_interactive`, then `waiting_slot`. The response
   also lists the distinct non-revoked bound runners with their persisted capacity and reserved
   slots, and the workspace total is the sum of its projects. A shared runner is counted once.
8. **Queue events are invalidation signals.** `queue.updated` is published by `publishJob` (insert,
   claim, requeue, terminal transition, cancel and retry), by runner availability (`hello`,
   disconnect, staleness) and by the batch pause. No timer publishes it. A lost event makes a
   client stale, never the stored queue.

## Consequences

- The queue and the dispatcher share one pure rule set in
  `apps/api/src/orchestrator/queue-rules.ts`, so a screen cannot show a different order from the
  one that runs.
- `runners.capacity` persists the capacity advertised in `hello`. A runner connected before the
  deploy reads capacity 1 until it reconnects.
- The migration is additive but takes `ACCESS EXCLUSIVE` on `jobs` for the whole file: the column
  add, the CHECK validation and the filtered backfill run inside one lock. Only the rows whose
  lane changes are rewritten, but the backfill scans every row once, and the pre-create block
  moves only the validation scan out of the lock, not the backfill scan. After the backfill 0019
  re-validates the CHECK idempotently. Roll back the application image first, then
  `rollback/0019_queue_lane_down.sql`; the rollback loses the lane labels, the pause state and the
  persisted capacity, and the queue endpoint disappears with the old image. No job or decision is
  lost. `docs/operations/deploy.md` states the window and the row-count trigger for the concurrent
  pre-create block. No new index is added: `jobs_status_created_idx` already covers the status
  prefix, and a btree on (`status`, `lane`, `created_at`, `id`) cannot express the
  interactive-first order the dispatcher needs.
- The pause and the intent pause stay separate: intent pause stops queued work of one intent, the
  runner pause stops new batch offers to one runner.
- The UI is not part of this change. Slices 8 to 10 consume the endpoint and the event.

## Alternatives

- Derive the lane from `payload.kind` in every consumer. Rejected: the SQL order could not put
  interactive work first without a JSON expression, and two derivations can drift.
- Reserve the maximum share of every workspace bound to a runner. Rejected: a low-share workspace
  would lose throughput to a sibling and the per-workspace reserve could not be explained without
  leaking the other policy.
- Keep the pause as a table of intervals. Rejected: the audit log already holds the history and a
  second table would give the current state a second source.
- Mark a stale runner offline only in the read model. Rejected: the dispatcher would keep offering
  work to a hung runner while the queue reported it offline.
- Publish queue refresh on a timer. Rejected: the contract forbids a timer that invents progress,
  and a read-model invalidation event carries no state.

## Shortcuts and upgrade conditions

1. The 50-candidate window in `nextQueuedJob` stays. Upgrade: an eligibility view when one
   workspace has more than 50 queued jobs.
2. A runner bound to two workspaces applies each job's own share at offer time. Upgrade:
   per-workspace slot apportioning in a new ADR when a workspace reports interactive work waiting
   behind a sibling workspace.
3. The 90 s staleness assumes the 30 s default heartbeat. Upgrade: carry the interval in `hello`
   when the runner configuration exposes it.
4. `wait` is `null` until the data supports a range. Upgrade: an observed p50/p90 estimator behind
   the same nullable field after ten finished jobs of a kind in a project.
5. The queue read is unpaginated. Upgrade: a keyset or aggregate read when one workspace has more
   than 500 queued jobs.
