# 2026-12-08: Verify job status

## Status

Accepted.

## Context

The per-task verify closed its job as `succeeded` before it read the report. Only the task run
became `failed`, and that failure sent the task back to build. The UI reads job statuses, so a
verify that found a failed gate, a contradicted claim or a failed DoD row looked green while the
build restarted. On the `study-contracts` task of intent `78c28775`, verify 0 and verify 1 both
reported a contradicted claim, but both jobs are `succeeded` in the database. The retry was visible
only through a new build job.

## Decision

The verify job status is the verdict of the verify.

- A report with no failing gate, no contradicted claim and no failed DoD row closes the job
  `succeeded`, marks the task run `succeeded`, merges the task branch and advances the task to
  review.
- A report with any of those problems closes the job `failed`. The report stays in `jobs.result`,
  the task run becomes `failed`, and the task returns to build on the same branch. The rework
  prompt carries the failed gates, the contradicted claims and the failed DoD rows as verify
  context.
- `applyVerifyReport` runs in the same transaction that stores the result, for a passing and a
  failing report alike, so DoD rows and requirements move once.
- A verify job that fails without a report, such as an agent error or a merge conflict, still
  closes `failed` and reworks the task with the error as the note. A report that arrives with the
  failure stays on the job and becomes the rework context.
- The attempt budget and the stage failure at its limit do not change.

## Consequences

A green verify job now means the task passed, and a red one means the task went back to build. The
UI needs no separate task-run read model to show the verdict.

## Alternatives

Keep the job `succeeded` and add a task-run status field to the UI. That hides the verdict behind a
second model, and a failed verify would still look green in every surface that reads job statuses.
