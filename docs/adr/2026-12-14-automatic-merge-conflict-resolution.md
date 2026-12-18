# 2026-12-14: Automatic merge conflict resolution

## Status

Accepted.

Amended by: 2026-12-18-merge-resolver-timeout.md (the resolver timeout is 1800 seconds and a failed merge keeps the reason and conflicted files in the error; all other decisions stand).

## Context

The runner merges each finished task branch into the intent branch in a temporary worktree. A
conflict currently aborts the merge, removes the worktree and fails the job. The centre then either
reworks the task or, when the verify rework budget is spent, fails the build stage and cancels the
remaining tasks.

On intent `78c28775-894e-4d42-9747-38d387bdc27f` that stopped the `runner-study` task. Its verify
passed every gate, but merging its branch failed on `apps/api/src/services/audit.ts` (both sides
added `study.create` and one added `study.refresh`) and `apps/api/src/study/seed.ts` (both sides
added the file with small formatting and constant differences). A human had to resolve two
mechanical conflicts, and the intent did not continue on its own.

The runner is the component that owns the branches and has the code in its workspace. The centre
never receives diffs or file contents, so resolution has to happen on the runner.

## Decision

The runner resolves a merge conflict by running one more agent session in the conflicted merge
worktree.

- `Repo::integrate_begin` starts the merge and returns either the merge commit or a
  `MergeConflict` that contains the worktree path, both branch names, the base commit, the
  conflicted files and the merge output. The worktree stays in the merge state.
- The job manager runs the resolver with the job's adapter, runtime and model. The resolver prompt
  names the task branch, the intent branch and the conflicted files, requires the result to keep
  both sides' behaviour, forbids `git commit`, `git merge`, `git merge --abort`, `git reset` and
  `git cherry-pick`, and tells the resolver not to ask questions.
- The resolver session is non-interactive (`JobSpec.interactive = false`). The DSH, CLI and mock
  adapters use `NoHost`, so the session emits no events or questions for a job id the centre does
  not own. The runner registers a temporary MCP job id for its tools and removes it, with the
  temporary evidence directory, after the session.
- After the resolver returns, the runner checks every conflicted file for binary content and
  conflict markers. It stages tracked changes and the conflicted paths (untracked resolver scratch
  files stay out of the commit), commits the merge in the temporary worktree, removes that
  worktree, pushes the intent branch and records `mergeResolution` in the job result.
- If the resolver fails, times out (1800 seconds), leaves a marker or a binary conflict, or does not
  produce a merge commit, the runner aborts the merge, removes the worktree, leaves both branches
  untouched and fails the job with the conflicted files and the merge output in the error. The
  existing task rework path handles that failure.
- Merges of one intent are serialized while the resolver works with an async lock in the job
  manager. Git operations that do not carry an in-progress merge still use the process-wide git
  lock.
- The merge failure error now includes stdout as well as stderr. Git writes `CONFLICT ...` lines
  to stdout, which is why the old error ended after the colon with no detail.
- Stale temporary merge worktrees left on the integration branch by a stopped runner are removed
  before the next merge.

## Consequences

A conflict that an agent can resolve no longer stops the intent or asks a human for a merge fix.
The job takes the resolver's time and the result carries the conflict files, the resolver summary
and its usage. The resolver runs with the task's adapter and model; a runtime that cannot edit the
worktree fails the resolution and falls back to the existing rework path.

The automatic resolver does not fix a plan that assigns an acceptance criterion to a task whose
branch cannot contain its test. A merge conflict can still come from such a plan, and the resolver
only joins the branches; the plan validation remains a separate concern.

## Rejected alternatives

- Resolve conflicts by hand in every intent. That is the behaviour this decision replaces.
- Resolve with `git merge -X ours` or `-X theirs`. Either choice silently discards one side's work
  and tests, and the resulting branch can pass or fail for the wrong reason.
- Let the centre schedule a new conflict-resolution job. The centre does not hold the repository,
  and a new job kind would add protocol, stage and journal fields for an operation the runner can
  complete inside the merge it already owns.
- Cache resolutions with `git rerere`. It only replays a resolution a human already recorded and
  does not resolve a new conflict.

## Rollback

Call `Repo::integrate` from `JobManager::finish_job` again. That synchronous path aborts a conflict
and returns the merge error, which is the behaviour before this decision. Remove the
`mergeResolution` field from the result and revert the documentation row. No protocol, database or
job schema changed.
