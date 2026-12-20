# 2026-12-20: Shared pnpm store and offline worktree setup

## Status

Accepted.

## Context

The runner prepared each job worktree with a manual `node_modules` symlink and sometimes copied
the store to `/tmp`. Those steps could leave a `.pnpm-store` directory in the worktree, and a
cleanup rework on intent `79576195` removed one from the branch. Worktree setup also depended on
the host pnpm cache, so the same lockfile could install different package bytes or reach the
network during a job.

## Decision

- The runner keeps one shared pnpm store outside every worktree and outside committed repository
  paths. The default store is `.intentra/pnpm-store` under the repository root, and the runner
  rejects a store inside a worktree or a committed path.
- Before jobs run, the runner populates the shared store from the repository lockfile with an
  online `pnpm install --frozen-lockfile --store-dir <store>`. A ready marker keyed by the
  lockfile hash skips the online install when the store already matches the lockfile.
- Every worktree installs `node_modules` with
  `pnpm install --offline --frozen-lockfile --store-dir <store>`. The install runs in the
  worktree, uses only the shared store and creates a real `node_modules` directory.
- No manual symlink and no `/tmp` store copy is created. The runner rejects a pre-existing
  `node_modules` symlink or a `.pnpm-store` path in the worktree, and no store path enters the
  commit.
- If a lockfile change needs a package that the shared store does not contain, the offline
  install fails with an explicit missing-package error that names the store and the lockfile.
  There is no symlink fallback. Recovery is to refresh the shared store online from the lockfile
  and retry the job.

The runner-core store module owns the installs. The job manager prepares the shared store before
it creates the worktree and calls the worktree helper in `git.rs` to prepare `node_modules`.

## Consequences

A job install needs no network access after the shared store is ready and uses the exact package
bytes populated from the lockfile. Worktrees stay clean for the diff and commit, so a store
directory cannot enter a branch. A stale shared store fails the job with an actionable message
instead of silently falling back to a symlink or a network install.

## Alternatives

- Keep the manual symlink from the main checkout: rejected because the worktree then shares one
  `node_modules` tree with the host and with other worktrees, and cleanup leaves links behind.
- Copy the store into `/tmp` for each job: rejected because it duplicates the store and leaves
  an untracked path that can reach a diff or a commit.
- Run an online install in every worktree: rejected because each job would reach the network and
  the result would depend on the host cache.

## Rollback

Remove the `store` module and the worktree `prepare_node_modules` call, then restore the
previous worktree setup. No protocol, database or job payload fields change.
