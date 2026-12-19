# 2026-12-17: Light task verify and full intent verify

## Status

Accepted. Revises [2026-12-07: Verify inside each task pipeline](2026-12-07-verify-inside-task-pipeline.md).

## Context

The 2026-12-07 decision moved the full unit and integration suite, e2e and architecture tests into
the verify stage of every task. A task pipeline therefore ran the same heavy suite once per task,
and the intent branch only reached a full-suite check through those per-task runs. Independent
tasks could run several suites at once on one runner.

Intent `79576195` ("Queue by project" in runners) showed the cost. A quick-fix plan produced two
tasks, feature-delivery and test-authoring. Nine jobs consumed 57.9 million DSH tokens including
cache reads, and both verify jobs hit their 3600 second timeout. The full suite alone took 23.9
minutes in the clean retry, before e2e and the other gates. The test-authoring verify also failed
again because the rework path assumed a `build` stage, and the intent stayed in `building` with no
queued job after that.

A task verify must answer one question: does this task deliver its acceptance with focused
evidence? The full build and proof of the merged result is a different question. It belongs after
review, on the branch that will be accepted, and its failures must be routed back to the task that
owns them.

## Decision

Verification has two levels.

- A task verify is light. It runs the linters, the typecheck and the unit tests that cover the
  changed lines, checks the task spec and acceptance, and checks for security blockers in the
  changed lines. It does not run the full unit and integration suite, e2e, architecture or
  database tests, it does not modify files, and it runs its checks directly without subagents.
  The runner refuses to commit a task verify that changed its worktree. A failed task verify
  returns to the stage before verify in the task workflow: `tests` for test-authoring, `build` for
  the other code workflows.
- A quick-fix spec aims for 2-4 acceptance criteria and a spec under 4 KB. A quick-fix plan stays
  one task: the tests and the documents go into the task that changes the behaviour, and the
  validator rejects a split quick-fix plan so the planner merges it instead of starting separate
  build, review and verify sessions for one small change.
- The intent workflow adds `verify` after `review` and before `accept` for delivery, quick-fix,
  bugfix and project-setup. The research workflow keeps its document review and acceptance.
- The intent verify starts after every task has passed its light verify and the review passed. It
  runs on an isolated branch cut from the merged intent branch. The runner first syncs that branch
  with the workspace base by merging the base into the intent branch, so the full proof runs
  against the base the work will land on. The sync is a merge, not a history rewrite: the intent
  branch carries merge commits from task branches, and rewriting them at verify would add conflict
  work without changing the tested tree. An automatic resolver handles a conflicting sync. A sync
  the resolver cannot finish fails the job before the verifier runs.
- The intent verify rebuilds the project and runs the full unit and integration suite, e2e and
  architecture tests. It checks every DoD row of the intent and the project expectations. The job
  has a 7200 second budget.
- The intent verify job status is its verdict. A passing report commits and merges the verify
  branch, so a fix the verifier made in place lands with the verification. The verifier may fix a
  mechanical or cross-task integration issue in place when the fix does not change a task's
  acceptance. When a failure belongs to a task, the verifier fails that task's DoD row or
  contradicts its claim and leaves the code for the task.
- On a failed intent verify report, the failed DoD rows map to the plan tasks whose acceptance
  they cover. Only those tasks go back to `build` on the intent branch, with the failed report as
  their verify context; the review and the intent verify run again after them. A failed gate or
  claim with no failed DoD row sends the whole plan back, so the prompt asks the verifier to name
  the owning task in a failed DoD row when the failure is task-specific.
- A failed intent verify without a report, such as an agent error, a merge conflict or a base sync
  failure, fails the stage for a human retry. It does not start a full rebuild without a finding.
- Acceptance requires the latest intent verify report to pass. An intent that predates the split
  has no intent verify job and keeps the task verify report fallback.

## Consequences

The full suite runs once per intent after review, not once per task. Task verify stays cheap and
catches task-local defects before a task merges; the intent verify catches cross-task breakage and
regressions against the current base. A wide plan spends less time running the same suite on
separate task branches.

On intent `79576195`, 1.02 million of the 1.67 million input and output tokens went to three
verify jobs and a rework that only removed `.pnpm-store`. The full-suite task verify, the second
task and the cleanup rework are now gone from that path. The 27 subagent sessions of that run came from the
full suite, e2e and test commands inside the build and verify jobs; a light task verify does not
spawn them, and the full suite runs in one intent verify.

A task verify no longer proves the full suite on its own branch. A regression that only appears
when tasks are combined is caught at the intent verify, which sends the affected tasks back. The
intent verify is allowed to run longer and can resolve a small integration failure in place.

The intent branch is synced with the workspace base during the intent verify. The base is the
workspace checkout HEAD at that moment. A base sync that conflicts and cannot be resolved fails
the stage for a human, who can resolve the base and retry.

## Alternatives

Keep the full suite in every task verify. Rejected because it multiplies a 24 minute suite by the
number of tasks, and the `79576195` run showed the resulting timeouts and token cost.

Run only the full suite at the intent verify and drop the task verify. Rejected because a failed
task would merge into the intent branch before any check, and the rework scope would be the whole
plan instead of the task that owns the failure.

Rebase the intent branch onto the base. Rejected because the branch carries merge commits from
task branches. Merging the base into the branch applies the same combined tree to the full verify
and uses the existing conflict resolver.
