# 2026-12-10: Runner binding from the runner config and intent runner groups

## Status

Accepted.

## Context

A runner works only in the project directories listed in its local configuration. The configuration
maps a project key to a local checkout. The runner sends those keys in the `hello` message. The
centre ignores them today: registration creates one `project_runners` row for the project whose
token was used.

An intent can span several projects. Per-project dispatch is automatic today: the dispatcher picks
an online runner bound to the job's project. The UX contract also carried a vague "default runner
policy" and a "default runner" field in project create, which suggested that a runner could be
chosen or moved between projects. That is wrong: a runner cannot work on a project whose directory
it does not have, and the centre must not expose the runner's file system.

Some work still needs a specific machine: an OS or toolchain that only one runner has, a licence
bound to a machine, a network or data boundary, or a deliberate reproduction on the same machine.
A hard pin that waits forever is dangerous, so it needs a visible escape.

## Decision

1. **Bindings come from the runner config.** On `hello`, the centre adds `project_runners` rows for
   the declared project keys where the runner owner has editor or owner role in the project's
   workspace. A key that disappears from the declaration marks its row stale (`stale_at`) instead of
   deleting it: the row stays for the read model and is excluded from dispatch and group eligibility.
   A returned key clears the mark. A row is deleted only when the runner owner loses access, the
   runner is revoked or the project is deleted. The web shows project names and a stale flag from
   these bindings; it never receives a path, a directory listing or any other runner file
   information.
2. **No workspace runner policy.** There is no auto/manual setting and no "default runner" on
   project create. Project creation offers "connect a runner now" or "later". Dispatch is automatic
   among the online runners bound to the job's project.
3. **Intent runner groups.** An intent may split its project scope into groups. Each project belongs
   to exactly one group; the default is one group "Авто" with the whole scope. A group may pin one
   runner that is bound to every project in the group. The control lives in the intent's "Детали"
   advanced block, not in the main flow. Owner and editor change it; a viewer reads it; changes are
   intent events.
4. **A pinned runner is not replaced silently.** When the pinned runner is offline or no longer
   bound to every project of the group, the affected jobs wait. The intent shows the reason and the
   advanced block offers "Продолжить на авто", "Выбрать другой раннер" and "Разбить группу". The
   other groups continue.
5. **A missing local workspace is visible.** A job for a project the runner has not configured is
   declined with "offer names no workspace"; the binding is shown as stale and the pin follows rule
   4.

## Consequences

- `project_runners` gains `stale_at` (nullable). Active rows have `stale_at = null`; the
  migration backfills every existing row as active and deletes nothing.
- The runner's own configuration is the consent: it can only receive work for projects it has
  locally. The code never leaves the machine, and the centre cannot inspect the machine.
- Binding sync runs on every `hello`, so a reconfigured runner adds or loses bindings on its next
  connection. The human is responsible for the local configuration; the UI makes the consequence
  visible.
- The data model adds `intent_runner_groups` and the group-project relation; dispatch resolves the
  job's project to its group and then to the pinned runner or the automatic set.
- A pin can delay one group indefinitely. That is acceptable because it is deliberate, visible and
  escapable; no timer switches it silently.
- Tests must cover the role check on sync, the stale mark on a missing key and its clearing on
  return, group validation (one group per project, runner bound to all group projects), the pinned
  waiting path and the continue-on-auto action.

## Alternatives

- **Per-project pin only.** Simpler, but a three-project intent pinned to one machine cannot be
  expressed; the group is the natural unit.
- **Workspace auto/manual policy.** Rejected: it duplicates the pin and adds a setting whose only
  effect is to make a single runner mandatory, with no clear benefit.
- **Manual binding editor in the web.** Rejected: the runner config is already the consent, and a
  second editable list creates a split source of truth.
- **No pin at all.** Rejected: a job that only one machine can run would be impossible to express.
- **Automatic fallback after a timeout.** Rejected: a pin is deliberate; a silent move to another
  machine can send work to an environment the human did not choose.
