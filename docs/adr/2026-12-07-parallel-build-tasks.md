# 2026-12-07: Parallel build tasks in isolated worktrees

## Context

An intent build starts one job per plan task, but the dispatcher offered a runner connection at
most one job at a time, and every job of an intent committed to the same branch
`intentra/<intent>-task`. A runner advertised `maxConcurrentJobs` in its hello, the centre stored
it and the Runners screen displayed it, but nothing read it: the value described a capacity the
runner could not use. The live `intentra-local` runner reported 5 while running one job.

The serialization was not accidental. Git checks a branch out in one worktree at a time, and two
jobs on one branch would race on the ref: one job's commit would be lost when the other pushed.
Two tasks of one build whose `dependsOn` allows them to overlap therefore waited for each other.
On the live intent this cost more than half an hour per independent task (`api-setup-trigger`
held the only slot while `runner-clone-docs` waited; both depended only on `contracts-schema`).

Adding a second runner does not solve it either: both would use the same workspace and the same
branch names, and would still race.

## Decision

Every stage job gets its own branch and worktree off the intent branch, and the runner merges a
successful job back into the intent branch:

- The centre marks every job it creates with `isolation: "task"`; a job without the field keeps
  the old shared-branch behaviour, so an older centre and older payloads still work.
- The runner derives the intent branch `intentra/<intent>-task` and a job branch
  `intentra/<intent>-task--<taskLabel or stage>` from the offer.
- On accept the runner creates the intent branch from HEAD when the first job of the intent asks
  for it, then adds the job worktree on a fresh job branch from the intent branch.
- On success the runner merges the job branch into the intent branch with `--no-ff` in a
  temporary worktree, removes that worktree, pushes the intent branch and reports the merge
  commit and the compare link. A merge conflict aborts the merge, leaves the intent branch and
  the job branch untouched and fails the job; the retry starts from the current intent branch.
- A job that writes nothing (a review) skips the merge and the push.
- The runner advertises `parallelJobs: true` in its hello. The centre offers up to
  `min(maxConcurrentJobs, …)` jobs to such a connection and keeps one job in flight on any older
  runner, which would share one branch.
- The centre serializes its offer passes, so two passes cannot count one free slot twice, and it
  never runs two jobs of one intent at the same time when one of them works on the intent branch
  directly.

## Consequences

- Independent tasks of one build and the review lenses of one pass run at the same time, bounded
  by the runner's `max_concurrent_jobs`.
- The intent branch history gains a merge commit per finished job. The branch stays the single
  human-facing branch: the compare link and the evidence still point at it, and the job branches
  are local.
- Parallel tasks must touch disjoint files or accept a conflict: a conflicting merge fails the
  job, and the retry sees the other task's work in the intent branch. The plan's per-task `paths`
  are the contract that keeps this rare.
- Git operations in one runner process are serialized with a process-wide lock, because parallel
  jobs add worktrees, merge and push in the same repository.
- The default `max_concurrent_jobs` is now 3, with two batch slots and one interactive reserve slot
  at the default capacity and share; see
  [`2026-12-20: Default runner concurrency`](2026-12-20-default-runner-concurrency.md). Operators
  can lower it on a smaller machine. The dispatcher no longer ignores a value the runner
  configured above 1.
- Old runners keep working: they advertise no isolation capability, receive one job at a time
  and use the shared branch. Old payloads keep working on new runners for the same reason.
