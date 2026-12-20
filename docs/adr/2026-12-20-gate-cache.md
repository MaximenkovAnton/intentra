# 2026-12-20: Gate result cache

## Status

Accepted.

## Context

Intent verify reruns every project gate after each builder stage and retry. When the tree and
gate specification did not change, those runs repeated the same commands, and a change in a
documentation directory still reran unrelated checks. Gate runs also have to reflect the exact
inputs a gate depends on, because a stale passing result would hide a regression.

## Decision

- The runner caches passing gate results outside every worktree. The default cache directory is
  `.intentra/gate-cache` under the repository root; `.intentra/` is ignored by git, so the cache
  never enters a worktree diff or a commit.
- Each cache key is the SHA-256 hash of the declared gate input paths, the gate command, the
  worktree-relative working directory and the exact environment passed to the gate command. The
  input hash covers file contents, directory entries and the contents of symlink targets that
  resolve inside the worktree; a symlink input that escapes the worktree is rejected. A gate with
  no declared input paths hashes the whole worktree. Claim command probes execute without the
  cache because they observe a command result at claim verification time.
- A passing result with a matching key is reused without running the command. Failed results are
  never stored, so a failed gate always reruns.
- After a tree change, only gates whose declared input paths contain a changed file rerun, plus
  gates that declare no input paths. A change in the command, working directory or passed
  environment invalidates that gate.
- The cache persists across verify jobs, retries and runner restarts until an entry is replaced
  or the cache directory is removed. Entries are JSON files named by key and written through a
  temporary file and rename.

The gate specification carries `inputPaths` and `env`, and the `gate_run` MCP tool schema exposes
both fields. `verify::run_gate` computes the key, looks up the cache before execution and stores
only a passing outcome. The runner exposes the gate cache in `crates/runner-core/src/cache.rs`.

## Consequences

A repeated intent verify with an unchanged tree and gate specification reuses passing gate
results, and a tree change reruns only affected gates or gates without declared inputs. A failed
gate still runs every time. Because the cache lives in `.intentra/gate-cache`, removing that
directory clears all cached results without touching committed files.

## Alternatives

- Store gate results in memory only: rejected because the cache must persist across verify jobs,
  retries and runner restarts.
- Store gate results in the worktree: rejected because the cache would appear in git status and
  could enter a commit.
- Key by git commit only: rejected because a gate can declare a narrower input path, and a gate
  with no declared inputs must follow any tree change. The key also has to cover the command,
  working directory and passed environment.

## Rollback

Remove the cache module and the lookup/store calls in `verify::run_gate`, then delete the
`.intentra/gate-cache` directory. No protocol field is removed from existing payloads; older gate
specifications without `inputPaths` or `env` use the whole tree and the inherited environment.
