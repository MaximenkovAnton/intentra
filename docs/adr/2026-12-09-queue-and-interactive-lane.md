# 2026-12-09: Queue and the interactive lane

## Status

Accepted.

## Context

The contract adds interactive work as a job class with a reservation in the dispatcher
(`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:780`, `:815`). The reservation
must be computable at every capacity, and the workspace policy and the runner cap must not
disagree.

The feasibility review found three undefined points (F6):

- How the share is rounded.
- What "bounded by the runner" means when the workspace policy is higher.
- What happens on a runner with one slot, where a reserved slot leaves batch at zero.

The decision below closes them. The decision table in
`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:795-806` stays the source; this
record states the trade-off and the rejected alternatives.

## Decision

**D6.** `reserved = min(capacity - 1, max(1, floor(capacity × share)))` for `capacity > 1`;
`reserved = 0` for `capacity = 1`, where interactive is offered first. The effective share is the
lower of the workspace policy and the runner cap.

**A4.** The interactive share is 20% by default, at least one slot when capacity > 1, set by the
workspace policy and bounded by the runner; capacity 1 reserves nothing and interactive is
dispatched first.

## Consequences

- A runner with more than one slot reserves `min(capacity - 1, max(1, floor(capacity × share)))`
  slots for interactive work. Batch jobs fill only the unreserved slots.
- Capacity 1 reserves nothing (`reserved = 0`). A running batch job finishes first, then interactive
  work is dispatched before the next batch job.
- The effective share is the lower of the workspace policy and the runner cap. The default share is
  20%.
- The dispatcher and the UI show the same "резерв N из M". The UI shows the promise and the result.
- The per-runner batch pause API and the workspace policy storage stay in the dispatcher slice
  (Q6, Q20).

## Alternatives

- Always reserve at least one slot, including capacity 1. Rejected: batch work would never run on a
  single-slot runner (F6).
- Round the share up with `ceil`. Rejected: at some capacities it reserves more slots than the
  floor rule, and every reserved slot is unavailable to batch.
- Let the runner own the whole policy, with no workspace setting. Rejected: the effective share is
  the lower of the workspace policy and the runner cap, so both limits apply (A4).
- Use a fixed 20% and no policy. Rejected: the contract sets the share by the workspace policy,
  with 20% as the default (A4).
