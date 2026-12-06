# 2026-12-05: Intent priority in the runner queue

- Status: accepted
- Date: 2026-12-05
- Extends: 2026-12-05-orchestrator-work-type-pipelines.md (the job and stage model)
- Supersedes: nothing

## Context

The runner queue was strict first-in-first-out. `nextQueuedJob`
(`apps/api/src/orchestrator/jobs.ts`) selected queued jobs ordered by `jobs.created_at` and
`jobs.id` and never read the intent. A team that shared runners could not say which intent had to
run first, and an urgent intent waited behind every older queued job of the same project set.

The intent also did not carry its author in the read models, so the intent index could not offer a
filter by author. The web list is one client-side list over the accumulated pages
(`docs/adr/2026-11-30-intent-index-list-model.md`), and the intent summary was the missing data.

## Decision

**D1: priority is a text column with a TypeScript union.** `intents.priority` is
`text NOT NULL DEFAULT 'normal'` with `$type<IntentPriority>()`, matching every existing status
column and keeping the Zod contract the single source of truth. The scale is
`low | normal | high | urgent`, default `normal`; `IntentPrioritySchema` and
`INTENT_PRIORITY_RANK` live in `packages/contracts/src/intent.ts`. No Postgres enum and no `CHECK`
constraint: Zod rejects an out-of-scale value at the boundary, and the queue rank catches a row
written directly.

**D2: the queue rank is one SQL `CASE` in `nextQueuedJob`.** The order becomes
`case intents.priority when 'urgent' then 3 when 'high' then 2 when 'normal' then 1 when 'low' then 0 else 1 end`
descending, then `jobs.created_at`, then `jobs.id`; the where clause, the 50-row window and the
`isTaskReady` scan are unchanged. The `ELSE 1` branch gives every value outside the scale the rank
of `normal`. The rank must sit in SQL before `LIMIT`: sorting the fetched 50 rows in JavaScript
would preserve the FIFO window and never surface a high-priority job created after 50 lower-priority
ones. A raise applies at the next dispatch without a write to `jobs`, and a requeue reads the
intent's current value.

**D3: the priority write lives in `setIntentPriority` next to `createIntent`.** The route validates,
guards through `intentAccess('editor')` and maps; the service updates the row, records the
`intent.priority` audit entry with `{ previous, priority }` from the row the guard loaded and
publishes `intent.updated`. The PATCH accepts any status, including the four terminal ones, and a
no-op change still writes the audit row and the event, so one code path covers every accepted
request.

**D4: `createIntent` takes a required priority.** The default exists once, in
`CreateIntentInputSchema`; the service trusts its input and an internal caller cannot create an
intent without a level. The POST passes the Zod-defaulted body value, and the create audit row
carries `meta.priority`.

**D5: the author joins the existing summary query.** `listIntents` and the `intents` query of
`buildToday` add one `innerJoin(users, eq(intents.createdBy, users.id))` and project
`author { userId, name, avatarUrl }`; `summaryOf` emits both the priority and the author. The join
adds no statement and `createdBy` is a not-null FK with `onDelete: restrict`, so it cannot lose a
row. The read-model query budgets are unchanged.

**D6: the author filter stays client-side.** The core supplies `author` in
`IntentSummary`; the list filter and the priority sort are the `priority-web` surface, as the
intent index ADR already orders groups in the client. The API gains no `author` query parameter.

## Consequences

- One additive migration (`apps/api/drizzle/0013_third_lightspeed.sql`): existing rows read
  `normal`, the generated file carries the repository's `SET lock_timeout = '10s';` prefix, and the
  down file `apps/api/drizzle/rollback/0013_intent_priority.down.sql` drops the column. Deploy order
  is migrate, then api; the compose `api` service waits for the `migrate` service.
- The queue sort now reads and sorts the accessible queued rows before `LIMIT`. At the current
  queue depth the sort is cheap; the 50-row window bounds the `isTaskReady` checks, not the sort.
  Upgrade trigger: measured p95 dispatch latency or a queue depth that regularly exceeds the window
  — move the rank to a stored, indexed column or widen the window; never index the text value.
- The rank lives twice, in `INTENT_PRIORITY_RANK` (contract, used by the web and the tests) and in
  the SQL `CASE`. The queue tests derive the expected order from the TypeScript constant, so a drift
  fails a test.
- A priority change is last-write-wins and never preempts an `offered` or `running` job: it applies
  to jobs still `queued` at the next dispatch. A terminal intent accepts the change but no longer
  affects the queue.
- The PATCH publishes `intent.updated` with the current status and writes `intent.priority` with
  `{ previous, priority }`; no new metric and no feature flag.

## Rejected alternatives

- A Postgres enum for the scale: a second type system to migrate and keep in sync with Zod, for one
  column.
- A denormalised `jobs.priority_rank` with an index: a second write on enqueue and on every PATCH,
  a backfill and a drift window if one write is missed, for an index-ordered scan the current queue
  depth does not need.
- Sorting the fetched 50 rows in TypeScript: it preserves the FIFO window and hides a
  high-priority job created after 50 lower-priority queued jobs.
- A server-side `author` query parameter: it changes `GET /api/intents` for every client and
  separates the filter from the client-side accumulation the index ADR chose.
- Inline `update` + `recordAudit` + `publishIntent` in the route handler: it copies the
  audit-and-publish unit and gives the write path a second home.
- A no-op guard on the PATCH: it adds a second path for a request the audit should show anyway.

## Rollback

Stop the new API or deploy the previous image, then run
`apps/api/drizzle/rollback/0013_intent_priority.down.sql` (it drops `intents.priority`). The old
image never selects the column, so it is valid before and after the drop. Levels set after the
deploy are lost; no other data is affected. The mixed-version drain window orders mixed for one
rolling deploy, which is accepted because the change is additive.
