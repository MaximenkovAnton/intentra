# 2026-12-20: Default runner concurrency of three

## Status

Accepted.

## Context

The runner and the centre already support parallel task jobs. Each job runs in its own worktree
on its own branch, the runner advertises `parallelJobs: true`, and the dispatcher offers jobs up
to the advertised capacity. The default `max_concurrent_jobs` was still 1, so a fresh runner
advertised one slot and independent task verify jobs of one build pass ran one after another.

The workspace interactive reservation uses
`min(capacity - 1, max(1, floor(capacity * share / 100)))` slots with a default share of 20%.
With capacity 3 that rule gives one reserved slot and two slots for batch work.

## Decision

- The default runner `max_concurrent_jobs` is 3 in `crates/runner-core/src/config.rs`.
- The runner advertises the configured value as `maxConcurrentJobs` in its hello message, together
  with `parallelJobs: true`.
- The centre reads the advertised value as the connection capacity. With the default capacity of
  3 and the default 20% interactive share, the centre keeps two batch verify slots and one
  interactive reserve slot.
- Two independent task verify jobs of one build pass run at the same time. A dependent task verify
  waits for its dependency, and an interactive job can use the reserve slot while the two batch
  jobs run.
- An explicit `max_concurrent_jobs` value in the runner configuration still overrides the default.
  A runner that does not advertise `parallelJobs` still receives one job at a time.

## Consequences

A runner with the default configuration runs independent task verify jobs in parallel and leaves
one slot for interactive work. Build and data dependencies still keep dependent jobs queued until
their dependencies finish. Operators on smaller machines can set `max_concurrent_jobs` to 1 or 2
in the runner configuration.

The `defaults max_concurrent_jobs to three and advertises it in hello` config test proves the
default and the hello payload. The `runs two independent task verify jobs at once with default
concurrency three` orchestrator test proves the two batch slots, the preserved dependency and the
interactive reserve.

## Alternatives

- Keep the default at 1: rejected because independent task verify jobs wait on each other by
  default, even on a machine that can run several sessions.
- Raise the default to a higher number: rejected because the centre reserves only one interactive
  slot at 20% share, so a larger default adds more batch load than the current risk review covers.
- Reserve two interactive slots at capacity 3: rejected because it would leave one batch slot and
  defeat parallel task verify.

## Rollback

Set `DEFAULT_MAX_CONCURRENT_JOBS` back to 1. The hello field, the centre capacity handling and the
reservation rule need no code change because they read the advertised value.
