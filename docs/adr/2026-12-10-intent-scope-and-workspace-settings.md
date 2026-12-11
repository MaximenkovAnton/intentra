# 2026-12-10: Intent scope as a project set, invitations and workspace settings

## Status

Accepted.

## Context

The UX overhaul moves three surfaces from the project to the workspace. An intent can touch several
projects of one workspace, while the tree stores one anchor project (`intents.project_id`) and every
read model, notification and dispatch path reads that anchor. Workspace settings hold only a name
and a key, with nothing reserved for interactive work. Invitations do not exist: an owner adds a
member by email from the member list, and the project member routes are the last write path.

Three constraints drive the decision:

- The six read models, SSE and dispatch must resolve the whole scope, and a JSON list cannot be
  joined or constrained by a foreign key.
- The deploy runs migrations before the api rollout (`scripts/deploy.sh` runs the migrate step
  first), so the previous api keeps writing during the window. A migration that adds `NOT NULL`
  columns breaks it.
- Both proxies log the request path and the `Referer`, so a raw invitation token in either reaches
  the logs.

## Decision

**D-1. The intent scope is a project set.** `intents.workspace_id` names the workspace and
`intent_projects (intent_id, project_id, position)` stores the ordered scope. `intents.project_id`
stays as an optional anchor and `decisions.project_id` becomes nullable, because an intent without a
project can be dropped. One workspace create stores the intent and its ordered scope in one
transaction, and the first seeded project is the anchor. Every read path resolves the workspace as
`coalesce(intents.workspace_id, projects.workspace_id)` and returns the anchor as a one-element
scope when `intent_projects` has no row, so a row the previous api wrote still reads.

**D-5. Invitations are email-bound or link, hashed, single use and valid for 7 days.**
`workspace_invitations` stores `token_hash = sha256(rawToken)`, an optional `email`, the role,
`expires_at` and `accepted_at`. An email invitation is accepted only by that email; a link
invitation is a bearer token for any signed-in user. Accept claims the row with one
`UPDATE ... WHERE accepted_at IS NULL ... RETURNING` and creates the membership in the same
transaction.

**D-7. Member changes live on the workspace routes with the last-owner guard.** The owner changes a
role and removes a member with `PATCH` and `DELETE /api/workspaces/:key/members/:userId`. Removing
or demoting the only owner answers `409 CONFLICT`. The project member `GET` keeps reading the
derived `project_members` view; its `POST` and `DELETE` answer `403 FORBIDDEN`, write no membership
and stay in the OpenAPI document as deprecated until slice 10.

**D-8. The owner renames the workspace key.** `PATCH /api/workspaces/:key` accepts
`{name?, key?, reservedInteractiveShare?}`. A key that another workspace holds answers
`409 CONFLICT`, and the old key stops resolving.

**D-10. "Connect now" is create the project, then call the registration-token endpoint.** The
existing endpoint returns the token the runner uses for `intentra daemon register`. Registration
writes no binding: the binding comes from the runner hello.

**D-11. The raw token lives only in the accept body and the link fragment.** The email link is
`<publicUrl>/invite#<rawToken>`. The fragment keeps the token out of both proxies' access logs. No
audit row, log line, list response or path carries it.

**D-12. The authoritative project set for an offer is the current `project_runners` state.** The
dispatcher reads the active bindings at offer time, not the connect-time set, so a binding removed
after connect stops offers at once. A declared key the runner no longer carries is marked stale in
`project_runners.stale_at`, excluded from `projectKeys` and dispatch and shown in `staleProjectKeys`;
the mark clears when the key returns. Lost access to the project deletes the row.

**Expand, then contract.** 0016 is additive and nullable inside one transaction that starts with
`SET lock_timeout = '10s';`. Above one million intents or decisions, or a measured window over the
agreed budget, `apps/api/drizzle/pre/0016_intent_scope_precreate.sql` creates the indexes
concurrently before the deploy. 0017 re-runs the position-0 backfill, backfills `workspace_id`, sets
`NOT NULL` on both columns and removes the anchor fallback.

## Consequences

- An intent belongs to one workspace and spans zero or more of its projects. Detail, list, today,
  overview, notifications, search, memory and SSE carry `workspaceId`, `workspaceKey` and the
  ordered `projects`. The assistant asks the scope question first, and a project-less intent is
  created only on purpose.
- The runner hello is the only binding write path. A runner binds a project only while its owner
  keeps the editor or owner role there, and a key it stops declaring keeps its row as stale instead
  of losing its history.
- Project keys stay globally unique in this phase. Per-workspace keys need the workspace on every
  lookup and a later migration.
- Between 0016 and 0017 the previous api can write rows with `workspace_id = NULL` and no scope row.
  Every read path keeps the anchor fallback until 0017. A start is refused with `400 VALIDATION`
  only when the intent has neither an anchor nor a scope row.
- 0016 holds an `ACCESS EXCLUSIVE` lock on `intents` and `decisions` until its transaction commits,
  so reads and writes on both tables queue for the whole file. `lock_timeout = '10s'` bounds the wait
  for the lock, not the window. `docs/operations/deploy.md` and `CHANGELOG.md` state the window and
  the large-table pre-create trigger.
- The old project member write routes stay in the tree as deprecated read-only paths for one slice,
  so an old client gets `403` instead of silently writing a membership.
- The rehearsal of 0016 and its rollback lives in `apps/api/test/migrate.test.ts`; the acceptance
  tests are named in the capability row of `docs/capabilities/index.md`.

## Alternatives

- **A `jsonb` scope on the intent.** Rejected: the six read models and dispatch need a join, and a
  JSON list cannot carry a foreign key or keep a deleted project out of an old scope.
- **`NOT NULL` columns in 0016.** Rejected: the deploy migrates before the api rollout, so the
  previous api would fail its inserts for the length of the window.
- **Two invitation tables, one for email and one for link.** Rejected: a nullable `email` states
  both kinds without a discriminator and keeps one claim path.
- **Keep the project member routes as the write path.** Rejected: membership has one write path on
  the workspace routes, and two writers would each need the last-owner guard.
- **Push an invalidation from the member service to the runner hub.** Rejected: it adds a second
  writer and a dependency from the service to the hub, and the cached set can be stale for a moment.
  The offer-time read of the active rows is one query and always current.

## Rollback

`apps/api/drizzle/rollback/0016_intent_scope.down.sql` restores each anchored intent's `project_id`
from its position-0 row, drops `intent_projects`, `workspace_invitations` and the new columns, and
restores the cascade foreign keys. It restores no `NOT NULL` constraint on `intents.project_id` or
`decisions.project_id`: an intent without a position-0 row keeps `project_id = NULL`, and a decision
with a null project survives. The rehearsal is `apps/api/test/migrate.test.ts`.
