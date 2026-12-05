# 2026-12-05: Intent list terminal statuses

- Status: accepted
- Date: 2026-12-05
- Extends: 2026-11-30-intent-index-list-model.md (the list model this ADR amends)
- Supersedes: 2026-11-30-intent-index-list-model.md on the done set and the completion time; the
  rest of that ADR stands (one client-side list, the group order, the ten aggregate dots, the URL
  contract `q`/`status`/`project`/`stage`, the 8+4 reveal and the title-only local search). The
  superseded file stays on disk as history.

## Context

An intent has twelve statuses: `draft`, `clarifying`, `specified`, `critiqued`, `planned`,
`building`, `verifying`, `awaiting_acceptance`, `accepted`, `rejected`, `cancelled` and `dropped`.
The front office drop action (`POST /api/intents/:id/drop`) closes an intent as `dropped` with the
reason stored in an accepted decision. That makes `dropped` a terminal status with no further
stage: the orchestrator cancels the intent's jobs and the intent never reaches acceptance.

The web decides what a terminal intent shows. The shell renders the cancel action and the failure
block, the header shows a time with its title, and the index groups every status into one of three
groups. A terminal status that the client does not recognize leaves controls that can only fail and
a failure panel for an intent that was closed on purpose.

## Decision

1. **`dropped` is a terminal intent status.** The done set is `accepted`, `rejected`, `cancelled`,
   `dropped`. Every status belongs to exactly one of the three groups: `active` (`building`,
   `verifying`, `awaiting_acceptance`), `queued` (`draft`, `clarifying`, `specified`, `critiqued`,
   `planned`) and `done` (`accepted`, `rejected`, `cancelled`, `dropped`).
2. **The shell treats all four alike.** A terminal intent hides the cancel action and the failure
   block, and its time-in-state carries the finished-time title. The intent detail and the status
   badge keep the real status, so a dropped intent reads «Отброшен».
3. **The list groups dropped under «Завершённые».** `groupOf` maps `dropped` to `done` and the order
   inside the group stays: accepted rows first by `acceptedAt` DESC, then the other terminal rows by
   `createdAt` DESC, with `id` as the tie-break.
4. **No fabricated completion time.** `IntentSummary` has no terminal-transition timestamp.
   A dropped row has no `acceptedAt`, so it shows `—` in the done group and sorts by `createdAt`,
   like rejected and cancelled rows.
5. **The aggregate dots stay honest.** `dotsFor` keeps the ten fixed phases; for `dropped` the
   default branch returns the phase reached by the last stage with no live dot, so a dropped intent
   claims no progress it did not make.

## Consequences

- The front office page, the intent shell and the index agree on one terminal set; a new terminal
  status needs no new group, no new dot and no new screen.
- The status label for `dropped` exists in both languages (`intents.statuses.dropped`:
  «Отброшен»/«Dropped»); the drop reason is read from the accepted decision, not from the status.
- The done group keeps its order and its `—` for a row without a completion time.

## Upgrade conditions

- **A terminal-transition timestamp arrives** (`completedAt` on `IntentSummary` or a terminal event).
  The done group then sorts and shows the real completion time for rejected, cancelled and dropped
  rows, and the shortcut in [`docs/capabilities/web-intent-workspace.md`](../capabilities/web-intent-workspace.md)
  is removed.
- **A fifth terminal status arrives.** The set here, the shell terminal check, `TERMINAL_STATUSES`
  in `intentWorkspace.ts` and `groupOf` are the places to change; a status that is not in the set
  keeps the cancel action and the failure block.
