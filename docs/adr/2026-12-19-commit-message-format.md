# 2026-12-19: Commit message format

Status: accepted

## Context

Intentra creates commits from agents in their worktrees and from the runner for leftover agent
changes, task merges, base sync merges and conflict resolutions. The previous runner format was
`intentra: <task label>` for agent changes and `intentra: merge <label>` for merges and base sync;
a resolved conflict reused the merge message with its `# Conflicts:` block. None of these messages
said what changed in the code, used the task identifier, or carried a trailer that marks the
commit as created by Intentra. `docs/reproduce/2026-12-19-commit-messages.md` records the
reproduction.

## Decision

1. **Subject.** A commit subject is `taskId: description` when the job has a non-empty task
   identifier. When the identifier is absent, empty or whitespace-only, the subject is the
   description alone, with no prefix and no leading colon. The description is in English and
   describes the actual change in the code. A pipeline stage name, a task label or `intentra` is
   not a valid description.
2. **Trailer.** Every Intentra commit ends with the exact trailer `Made-by: Intentra` as its last
   line. A commit message may carry a body between the subject and the trailer.
3. **Agent commits.** The rule is in `AGENTS.md` and applies to lead, teammate, subagent and
   board-task stage agents. They write the subject and the trailer for the commits they create.
4. **Runner commit messages.** `crates/runner-core/src/git.rs` owns construction of every runner
   commit message through `commit_message`. It trims the task identifier, omits the prefix when
   the identifier has no content, selects the first usable description line, strips legacy
   `intentra:` prefixes and conflict markers, drops `# Conflicts:` blocks, and appends the
   trailer.
5. **Description sources.** The runner picks the description in `crates/runner-core/src/job.rs`
   from the actual work:
   - agent changes and task merges use the job result change summary, with the changed-file
     description as the fallback when the summary is missing or is only a stage name, task label
     or `intentra`;
   - a base sync uses the base change summary of the base commit merged into the integration
     branch;
   - a conflict resolution uses the resolver summary, with a description of the conflicted files
     as the fallback.
6. **Enforcement and scope.** Enforcement is through agent instructions and runner code only: no
   git hook and no CI check is added, and the runner does not compare the message with the diff.
   The rule applies to new commits only, with no history rewrite; existing history is not
   amended or reformatted, and commits created by humans or other tools are not changed.

## Consequences

Commit subjects say what changed, the task identifier links a commit to its task when one exists,
and `Made-by: Intentra` identifies Intentra commits. Runner tests cover agent changes with and
without a task identifier, clean task merges, base sync, conflict resolution and legacy stage
subjects. A vague or empty agent summary still produces an imprecise subject until review
corrects it. Because there is no automatic check, future commits can violate the format; the
agent guide and runner tests are the available guard.

## Alternatives

- Adopt Conventional Commits. Rejected: the repository needs a task link and the Intentra
  trailer, not a type or scope convention, and the extra syntax would add rules without a
  consumer.
- Add a pre-commit hook or CI check. Rejected: the decision constrains Intentra's own commits,
  and a hook or CI check would block humans, other tools or legacy commits.
- Keep the stage label as the subject. Rejected: it does not describe the change.

## Rollback

Revert the runner commit message construction in `crates/runner-core/src/git.rs` and
`crates/runner-core/src/job.rs`, the `AGENTS.md` rule, the capability row and the architecture
note. Existing commits that already use the new format stay in history unchanged. No database
migration, protocol field or stored data changes.
