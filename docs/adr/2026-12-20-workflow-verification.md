# 2026-12-20: Workflow verification

## Status

Accepted. Revises
[2026-12-17: Light task verify and full intent verify](2026-12-17-light-task-verify-and-full-intent-verify.md)
for the origin/main sync, mechanical-edit whitelist, commit contract and plan split validation.
Related decisions:
[2026-12-20: Shared pnpm store and offline worktree setup](2026-12-20-shared-pnpm-store.md),
[2026-12-20: Gate result cache](2026-12-20-gate-cache.md) and
[2026-12-20: Default runner concurrency of three](2026-12-20-default-runner-concurrency.md).

## Context

Task 9b285ca3-b755-4239-9710-ba54c421bd36 showed seven defects in the Intentra workflow. A plan
could assign a DoD test to a task that did not own it or split a small change into a separate tests
or docs task. Intent verify could change unrelated code and tests, ran against a local base
instead of the current origin/main, and committed through a fragile git contract while the build
agent had to run `git commit`. The runner prepared worktrees with manual symlinks and store copies,
the full suite ran sequentially, and independent task verify jobs defaulted to one concurrent job.

The accepted decisions keep task ownership of DoD files, reject unnecessary splitting in the plan
validator, limit intent verify to mechanical cross-task edits from a strict whitelist, sync the
intent branch with origin/main through the existing resolver, move the commit to the runner with a
structured `commitMessage`, prepare worktrees from a shared pnpm store with an offline locked
install, cache and parallelize gates, and raise the default `max_concurrent_jobs` to 3.

## Decision

- **Task ownership and plan granularity.** Each task owns its DoD files: the DoD files its task
  verify checks must lie inside its task paths and not in a dependency task's paths, otherwise
  plan validation returns a blocking finding. The plan validator rejects a dependent docs,
  research or tests task when it depends on another task and its acceptance criteria or DoD cover
  that dependency's changed behaviour; an independent task, or a dependent task that depends only
  on setup and does not cover the changed behaviour, stays valid. The planner prompt requires
  each task to own its DoD tests and forbids needless splitting of small dependent docs and tests
  work. The planner recommends one reviewer for small docs, research and test-authoring tasks;
  the validator sets no hard reviewer cap.
- **Intent verify mechanical whitelist and ownership routing.** Intent verify may change only the
  mechanical whitelist: files produced by a documented project generator command run during
  verify and files changed by resolving a merge conflict. A snapshot or e2e asset counts only
  when the documented generator produced it; a hand edit is a test edit and is rejected. Any
  other edit fails verify, leaves the intent branch tip unchanged and routes the rejected edit to
  the owning plan task. When no plan task owns the rejected file, verify fails without task
  routing and returns the whole plan. A failing e2e gate is retried once and both attempts are
  recorded in the verify report without changing timeout settings or timeout files.
- **Origin/main sync before intent verify.** Before intent verify the runner fetches origin/main
  and merges it into the intent branch through the existing resolver. Verify then runs on the
  merged tree. A fetch or merge failure fails verify for retry with no fallback to the local base.
- **Runner commit contract.** The runner commits the worktree. A job result carries a structured
  `commitMessage`; a non-empty structured message wins over the trimmed summary, and the task
  label is the fallback only when both are blank. Older payloads without the structured field use
  their summary. Every stage prompt requires no git commit and no other git write command, and the
  agent sandbox rejects writes to `.git`.
- **Shared-store offline worktree setup.** The runner keeps the pnpm store outside the worktree
  and populates it from the lockfile with an online install before jobs start. Every worktree
  installs `node_modules` with `pnpm install --offline --frozen-lockfile` from that shared pnpm
  store. No manual symlink or `/tmp` store copy is created, and no `.pnpm-store` enters the
  commit. If a lockfile change needs a package missing from the store, the offline install fails
  with an explicit missing-package error and no symlink fallback; recovery is to refresh the
  store online from the lockfile and retry.
- **Gate cache and affected-gate rule.** The gate cache lives outside the worktree, is not
  committed and persists across verify jobs, retries and runner restarts until replaced or
  removed. The gate cache key is the hash of files in the gate's declared input paths, the
  command, the working directory and the exact environment passed to the gate. A passing gate
  with a matching key is reused without running the command; failed gates always rerun. After a
  tree change, only gates whose declared input paths contain a changed file and gates with no
  declared input paths rerun. A command, directory or passed-environment change invalidates that
  gate.
- **Parallel test packages.** Full intent verify runs independent test packages in parallel with
  isolated ports and databases. The verify report records each package's start and end time, at
  least two packages overlap in time, no two simultaneously running packages share a port or
  database, and the combined result equals the sequential result.
- **Runner concurrency.** The default `max_concurrent_jobs` is 3 and the runner advertises it to
  the centre in hello. With the default 20% workspace reservation the centre keeps two batch
  slots and one interactive reserve slot, so two independent task verify jobs of one build pass
  run at once while a dependent task verify waits for its dependency.
- **Repository gates and affected e2e checks.** The gate set is `pnpm -w typecheck`,
  `pnpm -w lint`, `pnpm -w test`, `pnpm -w build`, `cargo fmt --check`,
  `cargo clippy -- -D warnings`, `cargo test` and the affected e2e checks. An e2e check is
  affected when the diff changes a browser-visible surface, a mocked API response consumed by a
  web e2e spec or an e2e spec: run `pnpm -w e2e`. Add `pnpm -w e2e:visual` when a visual surface
  or baseline changes, and `pnpm -w e2e:pwa` when PWA assets, the service worker, the manifest or
  push behaviour changes. When no such file changes, the affected e2e set is empty.

## Consequences

Plans assign each DoD test to the task that owns it, and small dependent docs or tests changes
stay in the behavior task instead of multiplying build, review and verify sessions. Independent
docs, research and test-authoring tasks remain allowed, and small ones still get the one-reviewer
recommendation.

Intent verify stays read-only for code and test edits except for documented generated output and
merge-conflict resolution. A rejected edit does not move the intent branch tip and returns to the
task that owns the file, or returns the whole plan when no task owns it. The verifier proves its
work against the current origin/main, and a failed fetch or unresolved merge fails verify for
retry instead of hiding behind a stale local base.

Task prompts no longer ask agents to commit, and a structured `commitMessage` survives where an
older summary-only result still falls back to the trimmed summary or the task label. Worktrees
install from one shared pnpm store without symlinks or store copies in the tree. Repeated verifies
reuse unchanged passing gates, affected gates rerun after a tree change, independent test packages
overlap with isolated ports and databases, and a default runner runs two independent task verify
jobs while keeping one slot for interactive work.

## Alternatives

- Keep DoD ownership and split checks only in the planner prompt: rejected because a rejected
  plan is cheaper than a build that later discovers a task does not own its proof or a dependent
  docs task covers another task's behavior.
- Let intent verify fix any small integration change: rejected because unrelated code and test
  edits hide ownership and make the verification diff unpredictable.
- Sync intent verify with the workspace checkout HEAD: rejected because the local base can lag
  origin/main and the proof would not match the branch other people see.
- Keep commits in stage prompts and let the runner only report status: rejected because agents
  need `.git` write access and a failed commit command is a fragile transport concern.
- Keep manual `node_modules` symlinks or copy the store into `/tmp`: rejected because links and
  store copies leak into worktrees, conflicts and commits, and each worktree then depends on the
  host checkout.
- Rerun every gate on every verify: rejected because file-hash, command, directory and
  environment inputs identify the gates a change affects; failed gates still rerun.
- Run the full suite sequentially in one process: rejected because independent test packages can
  overlap with isolated ports and databases and produce the same combined result.
- Keep the default `max_concurrent_jobs` at 1: rejected because independent task verify jobs wait
  by default; 3 leaves two batch slots and one interactive reserve slot at the default share.

## Rollback

Restore the previous plan validator rules in `apps/api/src/spec/plan.ts`, the previous planner
prompt lines in `apps/api/src/orchestrator/prompts.ts`, and the previous stage prompt commit
instructions. In `crates/runner-core/src/job.rs`, restore the pre-whitelist intent verify
behavior, the local-base sync, the old commit fallback, the manual worktree setup and sequential
package runs; set `DEFAULT_MAX_CONCURRENT_JOBS` back to 1 and remove the gate cache lookup. The
related rollback steps are in the shared pnpm store, gate cache and default concurrency ADRs. No
database migration or protocol field removal is required; keep the optional `commitMessage` in
the runner protocol so older and newer runners stay compatible.
