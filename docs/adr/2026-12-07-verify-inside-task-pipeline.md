# 2026-12-07: Verify inside each task pipeline

## Status

Accepted, revised by [2026-12-17: Light task verify and full intent verify](2026-12-17-light-task-verify-and-full-intent-verify.md). The task verify is now light and the full suite runs at the intent verify.

## Context

The intent workflow ran `build` for every plan task, then `review`, then a single `verify` on the
intent branch. When that verify failed, its DoD rows mapped back to plan tasks, but the rework
restarted the whole build stage: every task ran again, review ran again, and a new verify round
followed. One failed row cost the work of every task, and the order was always build everything,
then verify everything.

Parallel task branches made the cost visible: a build task merged its branch the moment the build
job succeeded, so the intent branch carried work that no gate had checked, and the single verify
could only reject the whole branch.

## Decision

The verify stage moves into each task pipeline and becomes the gate that lands the task.

- A task workflow appends `verify` after its last work stage: `feature-delivery` and `quick-fix`
  run `build`, `verify`; `bugfix` runs `reproduce`, `build`, `verify`; `test-authoring` runs
  `tests`, `verify`. `research` and `docs` keep one stage and merge on success.
- The earlier stages of a task pipeline do not merge: the centre sends `mergeOnSuccess: false` and
  the runner keeps the task branch. The next job reattaches the branch with `worktreeMode:
  "resume"`, and its diff base is the merge-base with the intent branch, so the diff shows the
  task's own work and not the reversal of a sibling merge.
- The verify job runs on the task branch and reports only the DoD rows its acceptance covers. The
  runner merges the task branch into the intent branch only when no gate failed, no claim was
  contradicted and no DoD row failed; otherwise it reports the task branch tip unmerged so the
  centre can rework that task alone.
- A failed verify sends only that task back to `build` on the same branch, with the failed report
  in its prompt. The stage stays open and the other tasks keep their merged work. A verify job
  that fails outright (agent error, merge conflict) takes the same rework path instead of rerunning
  the verify on unchanged bytes.
- The intent-level `verify` stage leaves the intent workflows. Acceptance reads the latest verify
  report of every task whose workflow has one; an intent built before this change has no task
  reports and falls back to the single intent-level verify.
- A plan task names `reviewers` (up to five lenses); the review stage runs one job per task and
  lens, each in its own subagent, and the task passes only when every lens approves. `reviewLens`
  stays the single-lens form and the fallback.

## Consequences

The intent branch only carries work whose task verify passed. A failed task costs one build round
and one verify, not one of each for the whole plan, and the failure is scoped to the task that
owns the failing row.

The full suite runs once per task instead of once per intent, so a wide plan spends more runner
time in total; the parallel dispatcher and the per-task dependency ordering absorb most of it. A
change that only breaks when two tasks merge together (each task green alone) is no longer caught
by a final full-suite stage: the review sees the merged branch and its findings reopen the tasks
whose acceptance covers them. The acceptance gate still checks every task report, so a task cannot
land unverified.

An intent that was already building when this change deployed keeps its old queue: decisions
created by the previous centre carry no `isolation` and stay shared and serial, and their tasks
have no task verify jobs, so acceptance uses the intent-level verify fallback. New intents use
the per-task pipeline from their first build.

## Alternatives

Keep the intent-level verify and scope its rework by failed DoD rows. That fixes the rework cost
but not the ordering: the whole plan still merges before any full-suite gate runs, and a failing
row reopens a task that already landed. A final verify stage on the merged branch was rejected
because it reintroduces exactly the "verify everything again" round the change removes; the
review of the merged branch is the check for cross-task breakage.
