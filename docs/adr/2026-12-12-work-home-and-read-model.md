# 2026-12-12: Work home and the workspace read model

## Status

Accepted.

## Context

The UX contract makes `/work` the authenticated home and the entry for four jobs: create an intent,
see where intents stand, open a notification and answer, and find a failure and recover. Before this
slice the web had no Work surface. `/overview` was a project-scoped dashboard read from
`GET /api/today` and `GET /api/intents`, `/intents` was a global index with its own create dialog,
and each screen composed several reads on the client.

`docs/adr/2026-11-27-read-model-contracts.md` decision 1 keeps read-model SQL in
`apps/api/src/read-models/` and lets routes only validate, guard and map.
`docs/adr/2026-12-09-notifications-and-journal.md` D3 decided that active attention is a read model
over unresolved events grouped by intent, and D10 decided that a runner-offline notification
targets `/runners?runner=<id>`. No Work surface implemented either decision. The queue read model,
the notification read model, the intent summary projection and the workspace guard already exist,
so the issue is the read shape, not the write path.

## Decision

1. **One workspace-scoped Work read model.** `GET /api/workspaces/{key}/work` is guarded by
   `workspaceAccess('viewer')` and takes `project?`, `segment?`, `cursor?` and `limit?`. One
   `WorkView` response carries the workspace, its projects, the attention cards, the five segment
   counts, one page of `IntentSummary` rows, the queue and the system health. The web composes no
   block from another endpoint and keeps no duplicate count.
2. **`/api/today` becomes the CLI read model.** The released `intentra` CLI reads it, so
   `read-models/today.ts` and the route stay. The web stops calling it, and the `useToday` hook and
   its call sites are deleted. Upgrade condition: the first change that needs the CLI today shape
   moves the CLI to the Work read model and deletes `today.ts`.
3. **Attention is a read-time projection.** One card per decision, ordered `question`,
   `acceptance`, `gate_failed`, `runner_offline`, `missing_runner`, then `createdAt desc` and `id`.
   The card id is stable: `<kind>:<intentId>`, `runner_offline:<runnerId>` or
   `missing_runner:<projectKey>`. A question card reads open `escalations` in the intent-detail
   order, so the card and the intent screen open the same question. The acceptance, gate-failure
   and runner-offline cards read the viewer's unresolved notification rows, and the gate-failure
   card takes `jobs.payload.taskId` when it is present. A missing-runner card is derived from a
   queue item whose reason is `no_runner`. The list is capped at 50 and not paginated. The Work
   count is the unresolved decisions and the bell badge is the unseen count, so the two may differ
   (`docs/adr/2026-12-09-notifications-and-journal.md` A7).
4. **Five segments with server counts.** `all`, `mine`, `active`, `queued` and `done`. The counts
   and the page share one predicate, and the web never recomputes a count.
5. **The queue is reused and extended, not copied.** The Work model nests `workspaceQueue(...)` with
   the workspace `reservedInteractiveShare` and the optional project filter, so the strip and the
   queue endpoint report the same order and reason. Slot totals gain `capacity`, `free` and
   `reserved`, where `free = capacity - active jobs on that runner` and
   `reserved = reservedSlots(capacity, share)`. Order, reason and reservation stay in
   `apps/api/src/orchestrator/queue-rules.ts`.
6. **The bell and search are workspace-scoped.** `GET /api/notifications`,
   `/api/notifications/unread-count` and `/api/search` accept `workspace=<key>`. The route resolves
   membership and answers `403 FORBIDDEN` for a non-member. The parameter is additive: without it
   the CLI keeps the unscoped read.
7. **Four legacy URLs redirect.** `/overview`, `/today` and `/intents` replace to `/work` and keep
   `?workspace=` and `?project=`. `/projects/:key/intents` replaces to `/work?project=:key`. The
   redirects run in `beforeLoad` with `replace: true`, and an unknown `workspace` or `project` falls
   back to the effective workspace with the URL replaced.

## Consequences

- The web home is one request and one consistent snapshot. It no longer shows a stale combination
  of two reads.
- The server owns every count and target. A 50-row page cannot under-count a segment, and a card
  target is frozen in one place.
- The workspace is the access boundary. The Work route, the queue strip, the bell and the palette
  read the same effective workspace, which `useRouteWorkspace` resolves from `?workspace=` or
  `me/context.activeWorkspace`.
- The old `OverviewPage`, `IntentsPage`, `IntentCreateDialog`, their tests, the two e2e specs and
  the `p-overview__*` and `p-intents-*` CSS blocks are deleted. `intentList.ts` keeps only the pure
  helpers the Work row calls.
- `GET /api/today` stays as a second read model for one client. The overlap is a named shortcut
  with an upgrade condition; it does not fork the queue or the notification rules.
- The contract is additive. The API and the web deploy together, so no wire version bump is
  needed.
- The Work list, the attention list and the health block are read-only projections. Opening a card
  mutates nothing; resolving a decision removes its card on the same read.

## Shortcuts and upgrade conditions

1. **`/api/today` stays for the CLI.** Upgrade: the first change to the CLI today shape.
2. **The attention destination UI is the next slice.** This slice freezes `?q=`, `?panel=` and
   `?task=` on the intent route and links to them; focus and panel rendering are the intent
   screen's work. Upgrade: the intent screen consumes the preserved parameters and a test asserts
   the focus and the panel.
3. **Missing-runner derives from the queue reason `no_runner`.** Upgrade: when the dispatcher gains
   a first-class `no_runner` event, the card reads the event.
4. **The attention list is capped at 50 and unpaginated.** Upgrade: a paged attention read when one
   workspace has more than 50 open decisions.
5. **The bell attributes a row by its project or intent.** An owner-only runner-offline row with no
   project is not attributable to a workspace, so no workspace bell counts it. Upgrade: a
   `notifications.workspace_id` column, or the Journal in the next slice.
6. **The Work search filters the loaded page title only.** Upgrade: `q` on the Work read model
   using `intents_title_trgm_idx` when a workspace needs server-side search; never `/api/search`.
7. **The title is derived when the optional field is empty.** Upgrade: make the title explicit and
   required if the product owner asks for a separate field.
8. **The e2e gate is one Playwright copy because Vite owns port 4173.** Upgrade: a per-worker port
   allocator if the e2e time becomes the bottleneck.

## Alternatives

- **Compose the page on the client over four endpoints.** The page would call `/api/me/context`,
  `/api/intents?workspace=`, `/api/notifications?workspace=`,
  `/api/workspaces/{key}/queue` and `/api/runners`. Rejected: four or five requests give no
  consistent snapshot, `GET /api/intents` has no workspace parameter and no exact segment counts,
  and the attention grouping, the missing-runner derivation and the health summary still need a
  server home. The option grows into the chosen design plus a second, weaker path.
- **Extend and rename `GET /api/today`.** Rejected: the released CLI reads the route, so the
  response would have to keep the Today fields and add the Work fields, or the CLI breaks. Today is
  also project-scoped and its `week` block has no place in Work.
- **Add a second attention table or a view.** Rejected: `docs/adr/2026-12-09-notifications-and-journal.md`
  keeps one table and no second row kind, and a read-time grouping already answers the card.

## Rollback

Revert the board-task branch. There is no stored state to undo: the slice adds no table and no
migration, and the contract fields are additive. An old web ignores the new route. A new web
against an old API shows the Work error state for one request and corrupts nothing. The generated
`packages/contracts/openapi.json` and `apps/web/src/api/schema.d.ts` revert with the diff.
`docs/adr/2026-12-09-notifications-and-journal.md` and the queue ADR stay accepted.

This ADR supersedes no ADR. It implements `docs/adr/2026-12-09-notifications-and-journal.md` D3 and
D10 for the Work surface.
