# 2026-11-27: Read-model contracts, preferences and the user-scoped event stream

- Status: accepted
- Date: 2026-11-27
- Task: board task `pulse-read-models` of task `d8d951bf-e000-47b3-9b8f-df226e7e031e`
- Source contract: `.agile/tasks/d8d951bf-e000-47b3-9b8f-df226e7e031e/board-tasks/pulse-read-models/spec.md`
  and its appendices A.1–A.5 and A.8
- Naming: the board task's specification numbers this decision after the routing decision;
  2026-11-27-public-authenticated-routing.md already records the public/authenticated routing
  split, so this decision keeps its own name and both stand.

## Context

The Pulse screens need data the API does not serve today: a project context (user, roles, counts,
resolved active project), a Today payload, an intent list across every accessible project, an intent
overview with its stages, active job, last event and next stage, stored chat history and spec
versions, runner detail, project runner lists, and cross-entity search. The API had a
single-project `GET /api/projects/:key/intents`, one project-scoped `GET /api/events`, no
preference persistence (`users` only had `locale`; the theme lived in `localStorage`), a verify
report that carried no per-AC result, and no search at all.

Three forces shape the design. First, the projection of a "what the user sees" row is the same
between Today and `/api/intents`; two copies would drift and each would need its own N+1 fix.
Second, the screens decide scope: a request without `?project=` means *all accessible projects*,
never "no data", and an archived project is invisible everywhere. Third, the centre is one API
container with an in-process event bus, so realtime has to be extended without building a
distributed stream. The data layer is also the contract boundary: every response is serialized
through the route schema, the generated web client must compile against it, and the change has to
stay reversible.

## Decision

### D1. The read-model SQL lives in `apps/api/src/read-models/`, not inline in routes

`context.ts`, `intents.ts`, `runners.ts`, `today.ts` and `search.ts` own the SQL and the
projections; routes only validate, guard and map. One `IntentSummary` implementation serves both
Today and `/api/intents`. An architecture test keeps Fastify and `routes/` out of the module.

*Cost of the rejected option:* inline Drizzle in each route is fewer files for a two-endpoint
change, but duplicates the summary projection and the pagination/scope logic, so the two surfaces
can disagree and a per-row query can slip into one of them unnoticed. The cost of this decision is
five small modules plus an architecture test, and a **query budget** owned by that module.

### D2. Preferences are three additive columns on `users`

`theme` (`light|dark|system`, default `dark`, check constraint), `timezone` (IANA zone or null) and
`active_project_id` (FK to `projects`, `ON DELETE SET NULL`) live on `users`; `GET /api/auth/me` and
`PATCH /api/auth/me` read and write them and `GET /api/me/context` resolves the active project.

*Cost of the rejected option:* a 1:1 `user_preferences` table avoids widening the per-request
session query by three columns and one left join, but adds a table, a second write path and a join
on every authenticated request for no independence — preferences are strictly per user. This
decision locks in a self-describing profile whose rollback is `DROP COLUMN`.

### D3. One optional `project` on `GET /api/events`; user-scoped SSE

`GET /api/events` keeps its project-scoped behaviour byte-identical when `?project=` is present and
gains a user-scoped SSE mode when it is absent: the route loads the caller's accessible project
set at connect, filters replay and live frames by it, reloads the set and re-validates the session
on every frame and heartbeat, and closes the stream when the session is invalid or a project's
membership is removed. `lastEventId` replay works identically in both modes.

*Cost of the rejected option:* a second `/api/events/user` endpoint duplicates the auth, replay and
heartbeat code and doubles the connections per tab for one boolean; a user stream also has to be
filtered anyway. This decision locks in that a later notification task extends `EventTypeSchema`,
not the endpoint.

### D4. Acceptance facts are written from the verify report, not derived at read time

A succeeded verify job applies its `dodRows`, keyed by `dodRowId` inside the current spec, in the
same transaction as the terminal job update; a touched requirement becomes `met` only when all its
reported rows pass, `waived` is never overwritten, `skipped` leaves the row unchanged, and rework
resets non-waived rows. Evidence exposes the resulting `acceptance` block (or `null` without a
spec) as statuses and refs only.

*Cost of the rejected option:* deriving at read time needs no write path but is unprovable — the
verify report's gates carry no AC id, so the UI would have to guess. This decision extends the
runner-facing contract by a defaulted field (`dodRows` defaults to `[]`, so old runner reports stay
valid) and locks in that the acceptance card is persisted, not inferred.

### D5. Search is pg_trgm GIN with bound `ILIKE` patterns

One query per group over the accessible non-archived projects: projects, intents, runners and
memory claims; each group applies the allowed-project ids in SQL, `ILIKE` uses an escaped bound
`$pattern`, `similarity()` appears only in `ORDER BY`, and results merge to a total `limit`.
The migration adds six `gin_trgm_ops` indexes; the `pg_trgm` extension is already installed.

*Cost of the rejected option:* `tsvector` or a search service needs dictionaries or generated
columns, gives no substring match for "find by name", and adds a component to operate. This
decision locks in no ranking service, a limit of 50 results in total, and memory search as its own
contract; `trgm` indexes are written with the explicit `gin_trgm_ops` operator class because
Postgres rejects a plain GIN index on `text`.

### D6. One transactional migration, applied before the new image, with a rehearsed rollback

The additive `users` columns plus the eleven indexes ship in one transactional `0005` migration
starting with `SET lock_timeout = '10s';`; it is generated with the journal and snapshot in the
same commit and applied before the new API image starts, because the new session query selects the
new columns. `CREATE INDEX CONCURRENTLY` is unavailable inside drizzle-orm 0.45.4's
single-transaction migrator, so the lock window is bounded by `lock_timeout` and accepted.

*Cost of the rejected option:* an online index build would need a custom migration runner and a
separate migration story for a schema this small. This decision locks in the AC-RM-18 rollback
rehearsal; a future online-index need gets its own ADR.

## Consequences

- One summary projection and one scope implementation; the **query budget** (intents 1..6, today
  1..10, me/context 1..4, runner detail 1..6, search 1..7 statements) is measured, and a per-row
  loop fails it rather than degrading silently.
- Every read model filters the accessible project set in SQL, so `?project=` narrows while the
  default widens to all accessible projects, and archived projects never leak.
- Responses are serialized through the route schemas, so the contracts package stays the source of
  the generated `schema.d.ts`.
- The server owns `elapsedMs`/`heartbeat.ageMs`, the diff stays an aggregate (no file paths), and
  `prUrl` is the sanitising boundary (an `http(s)` URL or `null`); no file content, patch, log or
  test output crosses a read-model contract.
- **Documented single-instance limitation:** SSE replay remains an in-process 200-event ring
  buffer (`apps/api/src/events/bus.ts`), not an `events` table. A second API replica does not
  deliver another replica's frames and a restart loses replay; crossing that boundary needs an
  events table or a broker and its own ADR, not a change to these contracts.
- Only preference values written after the deploy are lost in a rollback; existing rows read
  `dark`/`NULL`/`NULL`.

## Alternatives considered

- **Inline Drizzle in the routes.** Rejected: duplicate `IntentSummary` and pagination logic, and
  no single place to hold the query budget (D1).
- **A `user_preferences` table.** Rejected: a per-request join and a second write path for data
  that is strictly per user (D2).
- **A separate `/api/events/user` route.** Rejected: duplicated auth/heartbeat/replay and doubled
  connections; the project stream would still need filtering (D3).
- **Deriving acceptance at read time from gates and claims.** Rejected: unprovable, no AC id in the
  gate payload, so the case file would be a UI guess (D4).
- **`tsvector`/`ILIKE`-only or an external search service.** Rejected: no substring matching or an
  extra service to run; the trigram route uses the extension already installed (D5).
- **`CREATE INDEX CONCURRENTLY` / an online migration runner.** Rejected: a custom runner and a
  second migration path for eleven indexes on small tables; the transactional migration with
  `lock_timeout` is the cheaper, rehearsable option (D6).

## Rollback order

Rollback is committed and rehearsed by the migration test, and it runs in this order:

1. **Stop the new API** (or deploy the previous image). The new image must not run once the columns
   are gone, because `findSession` selects them.
2. **Run the committed down SQL** `apps/api/drizzle/rollback/0006_pulse.down.sql`
   (`SET lock_timeout = '10s'`, then `DROP INDEX IF EXISTS` for the eleven indexes, then the check
   and FK constraints and the `active_project_id`, `timezone` and `theme` columns). The Pulse
   migration is the combined `0006` after the release line took `0005`; the down SQL also removes
   the notification and channel tables, so run it last in that order.
3. **Keep the previous image running.** It never selects the new columns, so it is valid before and
   after the drop.

Only preference values set after the deploy are lost. The previous web bundle does not call the new
endpoints, and the new bundle is only deployed together with the new API.

## References

- Specification: `.agile/tasks/d8d951bf-e000-47b3-9b8f-df226e7e031e/board-tasks/pulse-read-models/spec.md`,
  appendices A.1–A.5 and A.8 in `spec-appendix.md`.
- Documents: [`docs/development/web-ui.md`](../development/web-ui.md).
- Related decisions: [`2026-11-27-pulse-design-foundation.md`](2026-11-27-pulse-design-foundation.md),
  [`2026-11-27-public-authenticated-routing.md`](2026-11-27-public-authenticated-routing.md).
- Capability rows that consume these read models: [`web-settings`](../capabilities/web-settings.md),
  [`web-runners`](../capabilities/web-runners.md),
  [`web-intent-workspace`](../capabilities/web-intent-workspace.md).
