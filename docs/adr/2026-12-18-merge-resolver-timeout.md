# 2026-12-18: Merge resolver timeout

## Status

Accepted.

## Context

On 2026-12-18 a verify job on intent `78c28775-894e-4d42-9747-38d387bdc27f` synced base
`945c7ec4` into the long-lived task branch. The base sync conflicted in 28 files. The resolver
session ran for 152 steps in ten minutes: it resolved every conflict, regenerated the OpenAPI
artifacts, and was fixing type errors and running the narrow checks when the 600-second limit
cancelled it. The runner aborted the merge and failed the job.

The resolver was making progress on ordinary conflict work when the time limit stopped it. The
600-second limit came from [2026-12-14: Automatic merge conflict resolution](2026-12-14-automatic-merge-conflict-resolution.md)
and had not been tested by a base sync of a long-lived branch.

The failed job also showed only the tail of the git merge output. `MergeConflict::failure` cut the
whole message to 512 bytes from the front, so the resolver reason and the complete conflicted-file
list were lost.

## Decision

- The merge resolver has 1800 seconds for a task merge and for a base sync. The rest of the
  2026-12-14 decision stays the same.
- A failed merge keeps the reason and the complete conflicted-file list in the job error. Only the
  git output is shortened, from the front, so the summary fits in a 1024-byte failure detail.

## Consequences

A large base sync can wait up to 30 minutes for the resolver before the runner aborts it. The
runner still serializes merges per intent, and the resolver still runs one non-interactive
session. The failure reason and the conflicted files stay readable in the job error without
reading runner logs.

## Rollback

Set `MERGE_RESOLUTION_TIMEOUT_SECONDS` in `crates/runner-core/src/job.rs` back to 600. Restore the
single `tail` of the failure message in `crates/runner-core/src/git.rs` to return to the old error
shape. No protocol, database or job schema changes.
