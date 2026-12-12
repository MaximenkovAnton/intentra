# 2026-12-12: Project-bound planning, dispatch and runner groups

## Status

Accepted.

## Context

An intent can span several projects, but the plan task, the job payload and the intent anchor were
the only project identity available. The dispatcher offered any queued job of an intent to a
runner bound to the intent anchor, so a runner that had only a non-anchor project never received
the task, and a task of a non-anchor project could be declined for a workspace the runner does not
have. Acceptance built one intent-level block, so a project whose tasks never ran looked equal to
a project with no tasks.

The 2026-12-10 ADR decided the binding source and the intent runner groups; this ADR records the
concrete shape that implements decisions 3 and 4 of that ADR. It does not supersede it.

## Decision

1. **Project identity travels with the task and the job.** `PlanTaskSchema` and
   `JobPayloadSchema` gain an optional `projectId`, and `ProjectRef` gains a required `id`, so a
   read model maps a task, a job or a project list entry to a project without a second query.
   Optional is the deploy-window and old-plan fallback; a new plan from the prompt always sets it,
   and an old plan dispatches by the intent anchor.
2. **The partition is enforced where it cannot be skipped.** Two tables hold it:
   `intent_runner_groups (id, intent_id, runner_id, position, created_at)` and
   `intent_runner_group_projects (intent_id, group_id, project_id)`. The relation has a composite
   foreign key to `intent_projects (intent_id, project_id)` and a unique `(intent_id, project_id)`,
   so a group can hold only scope projects and a project belongs to exactly one group of its
   intent. `runner_id` is `ON DELETE SET NULL`; a revoked runner keeps its row and the group
   reports the reason until a human continues on auto.
3. **One operation replaces the partition.** `PUT /api/intents/{id}/runner-groups` replaces the
   whole partition atomically under the intent row lock and validates that every scope project
   appears once, that no project is outside the scope and that a pin is actively bound to every
   project of its group. `GET` returns the partition with each group's projects, pin, computed
   state and reason and the eligible runner ids. `POST /api/intents/{id}/runner-groups/{groupId}/
   continue-on-auto` is the only way a pin is cleared. A group change publishes the existing
   `intent.updated` event and an audit row; it adds no SSE type.
4. **The dispatcher is the one place that resolves eligibility.** It selects queued jobs of
   intents with a bound scope project or anchor (up to 50, filtered in the application), resolves
   the job's project (`payload.projectId`, else the anchor), reads that intent's partition once
   and offers only when the project's group has no pin and the runner is bound to the project, or
   the session is the pinned runner and its active bindings cover every group project. A project
   without a runner therefore offers nothing and keeps its job queued. An absent group (a scope
   written by the previous API during the deploy window) behaves as auto.
5. **The offer names the job's project.** The offer merges `projectKey` of the job's project into
   the payload instead of the intent anchor key; a job without a project names the anchor when
   that is bound, else the first bound scope project by position. The runner protocol is
   unchanged.
6. **Acceptance keeps one decision.** `Acceptance.projects` carries one check per scope project
   with its state and reason, the tasks attributed to it and their verify state. The project
   check runs under the same condition as the per-task verify loop (at least one task verify
   report) and refuses with `CONFLICT "Accept is blocked by a project check"` and the blocked
   project keys, states and reasons. A task without `projectId` is attributed to the anchor when
   the anchor is in the scope. An intent with no scope rows keeps an empty project list and the
   previous intent-level rule.
7. **The scope writer reconciles the partition.** `replaceIntentScope` still deletes and
   re-inserts the scope, so the writer captures the partition first and reconciles after the
   insert: a surviving project keeps its group, a project that disappeared loses its relation, a
   group that lost every project is deleted, a new project joins the first unpinned group by
   position (or a new auto group when every group is pinned) and positions are renumbered. A pin
   whose group lost a project is never cleared silently; it becomes visibly ineligible.
8. **Rollout and rollback.** Migration 0018 creates the two tables and backfills one default auto
   group per intent that has scope rows; it adds no NOT NULL column to an existing table, so the
   previous API keeps writing during the deploy window. The rollback drops the two tables and
   loses only group pins, which re-applying 0018 reconstructs as one auto group.

## Consequences

- A plan now groups by project and a project without a runner is visible instead of failing the
  intent.
- A pin can delay one group deliberately; the read model explains the wait and
  continue-on-auto is the escape.
- The evidence payload grows by the per-project summary. No new read route, event type, module,
  port or service is added.
- The dispatcher reads up to 50 candidates and filters them in the application; slice 7 owns the
  queue read model and can replace that window with an eligibility view.
- A pinned runner that dies without closing its socket can look online in the read model for one
  heartbeat; slice 7 owns the offline threshold.

## Alternatives

- **A project map in the plan artifact and one jsonb column for groups.** No foreign key and no
  unique partition; dispatch would parse jsonb on every offer and a second source could disagree
  with the accept decision. Rejected.
- **Per-group POST, PATCH and DELETE.** Five operations and a cross-row check on every call, for a
  rare deliberate edit. Rejected; the whole-partition replace is the named shortcut until the UI
  needs concurrent edits.
- **A separate `GET /api/intents/{id}/checks`.** A fourth operation and a second source for the
  state the accept action reads. Rejected; the summary rides inside `Acceptance`.
- **A silent fallback from an ineligible pin to another runner.** Sends work to an environment the
  human did not choose. Rejected; continue-on-auto is explicit.
- **A heartbeat sweeper that marks stale runners offline.** A new timer and a new failure mode in
  this slice; slice 7 owns the queue reason and the offline threshold. Rejected for now.
