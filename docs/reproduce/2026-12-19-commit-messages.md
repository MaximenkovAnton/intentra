# 2026-12-19: Intentra commit messages

## Observed

The runner creates these commit messages from `crates/runner-core/src/git.rs`:

- `Worktree::commit_all("api setup")`: `intentra: api setup`
- `Repo::integrate_begin(..., "api")`: `intentra: merge api`
- `Repo::integrate_begin(..., "base")`: `intentra: merge base`
- `Repo::finish_conflict` after resolving the conflict: `intentra: merge web` followed by `# Conflicts: README.md`

None of these messages has a `<taskId>: ` prefix or a `Made-by: Intentra` trailer. The residual conflict lines are the unstripped merge message from `git merge --no-ff -m` reused by `git commit -q --no-edit`.

`Worktree::commit_all` at `crates/runner-core/src/git.rs:594` prefixes the first line of its argument with `intentra: `. `JobManager::finish_job` at `crates/runner-core/src/job.rs:691` passes `accepted.task`, which comes from `taskLabel` or the stage slug at `crates/runner-core/src/job.rs:385-400`, not from the task id or changed content. `Repo::integrate_begin` at `crates/runner-core/src/git.rs:325` builds `intentra: merge <label>`, so a task merge and a base sync use the same stage-label wording. A resolved conflict at `crates/runner-core/src/git.rs:407` commits with that merge message unchanged.

`AGENTS.md` has no commit message rule for agents, so agent-authored commits are not covered either.

## Reproduction

Create a temporary integration test in `crates/runner-core/tests` that uses only public API and isolated repositories from `tempfile::tempdir()`:

1. Initialize a repository with `git init -b main`, set a test user, and make one initial commit.
2. Open it with `Repo::open` and add a worktree with `Repo::worktree_add`. Write a file and call `Worktree::commit_all("api setup")`. Read the result with `git log -1 --format=%B`.
3. Create an integration branch with `Repo::ensure_branch`, add a task worktree, commit a file, and merge it with `Repo::integrate(job_id, integration, branch, "api")`. Advance `main` and call `Repo::integrate(job_id, integration, base_head, "base")`. Read both integration branch messages.
4. Add two worktrees that edit the same file. Merge the first with `Repo::integrate`, start the second with `Repo::integrate_begin` to get `MergeAttempt::Conflict`, resolve the file, and call `Repo::finish_conflict`. Read the resulting message.

Run the test with:

```bash
export PATH="$HOME/.cargo/bin:$PATH"
cargo test -p intentra-runner-core --test repro_commit_messages -- --nocapture
```

The run produced:

```text
AGENT COMMIT: "intentra: api setup"
MERGE COMMIT: "intentra: merge api"
BASE SYNC COMMIT: "intentra: merge base"
CONFLICT COMMIT: "intentra: merge web\n\n# Conflicts:\n#\tREADME.md"
test result: ok. 1 passed; 0 failed
```

## Expected

A commit with a task id has the form `<taskId>: <English description>` and a `Made-by: Intentra` trailer. A commit without a task id keeps only the English description and the trailer. The description states what changed in the code, not the pipeline stage or the branch label. The merge, base sync and conflict resolution commits follow the same rule and describe the merged or resolved change instead of the stage label.
