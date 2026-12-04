# 2026-11-27: Pulse screen data flow

Status: accepted

File: `docs/adr/2026-11-27-pulse-screen-data-flow.md`

## Rollback

Revert the board branch: rollback writes no data, applies no migration and leaves every consumed
endpoint in place; the placeholder routes and the legacy project-scoped screens return with the
revert.

## Context

2026-11-27-read-model-contracts.md froze the read-model API contract: `GET /api/me/context`, `GET /api/today`,
`GET /api/intents`, `GET /api/runners`, `GET /api/runners/:id`,
`GET /api/projects/:key/runners` and `GET /api/search`, plus a user-scoped SSE stream on
`GET /api/events` without `?project=`. The web screens still rendered the legacy project-scoped
endpoints (one intent list per project, one runner list per accessible project) and the shell
resolved projects and roles from `GET /api/projects` plus a members request per project. The
entry-shell task left the project context in the URL only: the profile's `activeProject` was never
persisted and the command palette had no server search.

## Decision

1. **Read models only.** A screen consumes only the read-model DTOs above. It never calls a
   legacy project-scoped screen endpoint, and the shell never fans out one request per project:
   `GET /api/me/context` is the single source for the user, the accessible projects, the caller's
   role and the counts. The screens call the API through `src/api/readModels.ts` hooks, so a
   screen never imports the generated client directly.
2. **Per-surface SSE.** One `EventSource` per surface, never two: global surfaces (Today,
   `/intents` without `?project=`, `/runners`) use the user stream, project-owned surfaces use
   `/api/events?project=<key>`. The stream returns a connection status that drives one honest
   banner and the `#live-connectivity` live region; reconnection keeps the last event id.
3. **Profile plus URL context.** The active project is stored in the profile
   (`PATCH /api/auth/me`, `activeProject`) and carried in `?project=` on list routes. A URL value
   wins over the stored value; choosing a project in the switcher PATCHes the profile and re-reads
   the global read models without navigating away, while project-owned surfaces still navigate to
   `/projects/:key`.
4. **No API growth.** The contract, OpenAPI document, generated client and database migrations are
   unchanged by this increment; a missing field is shown as an honest gap (Today's memory card)
   rather than invented or added here.
5. **URL-addressable list state.** `/intents` keeps `project`, `status` and `stage` in validated
   search params, so a reload restores the filter and a link is shareable. The API order is
   newest-first with a cursor; there is no client-side sort. The no-client-side-sort half is
   superseded for the `/intents` index by 2026-11-30-intent-index-list-model.md (one client-side list model over the accumulated
   cursor pages); the URL-state half still stands.

## Consequences

- Screens are testable against the read-model shapes alone; an N+1 regression fails the per-page
  fetch assertions.
- The user stream is opened by each global surface today. When notifications need a bell on every
  route, the connection moves to the shell once and the per-surface calls are deleted.
- `Today` has no memory payload, so the memory section is an entry card linking to
  `/memory?project=`; the card renders contract data when `/api/today` gains a memory summary.
- The bundle budget (180 KB gzip initial JS, 30 KB all CSS) still applies; the new screen CSS lives
  in one `src/styles/screens.css` imported by the entry, and every screen stays a lazy route.
