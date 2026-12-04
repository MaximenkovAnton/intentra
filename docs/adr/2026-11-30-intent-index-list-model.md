# 2026-11-30: Intent index list model

Status: accepted
Extends: 2026-11-30-ux-refresh-foundation.md (UX-refresh foundation), 2026-11-27-pulse-screen-data-flow.md (Pulse screen data flow)
Supersedes: 2026-11-27-pulse-screen-data-flow.md decision 5 (the "no client-side sort" rule), for `/intents` only

## Context

The approved UX-refresh mock (`docs/mockups/ux-refresh-v2.html`) turns `/intents` into one continuous
list: three groups В работе → В очереди → Завершённые, a sticky panel with a title search and the
only filters the data can prove (state, project, stage), rows of title + ten dots + time-in-state,
and progressive loading that never reorders what is already visible. 2026-11-27-pulse-screen-data-flow.md decision 5 fixed a
flat, API-ordered table with `project`/`status`/`stage` in the URL and no client-side sort.

The read model (`IntentSummary`, `GET /api/intents`) carries `status`, `stage{kind,status}`,
`activeSince`, `elapsedMs`, `createdAt` and `acceptedAt`; it has no group, sort, `q`, task counts,
active job or `completedAt`. The API accepts one `status`, not a group.

## Decision

1. **One client-side list over the existing read model.** `useIntentPages` wraps
   `useInfiniteQuery` over `GET /api/intents?project=&stage=&limit=50&cursor=`, accumulating every
   page of the current `project`/`stage` set before the list renders. Rows are a stable prefix of
   one fully ordered array; a late cursor page cannot insert a row above a visible one. No contract,
   schema, OpenAPI, migration, event or permission change.
2. **Groups are phase-based.** `active` = `building`, `verifying`, `awaiting_acceptance` (executing
   or waiting for the human; «Ждёт приёмки» stays in the working group as the mock fixes);
   `queued` = `draft`, `clarifying`, `specified`, `critiqued`, `planned` (created, not executing);
   `done` = `accepted`, `rejected`, `cancelled` (terminal). Every status is in exactly one group.
3. **Order inside a group comes from real fields.** `active` by `activeSince` DESC, `queued` by
   `createdAt` ASC, `done` with accepted rows first by `acceptedAt` DESC and then rejected/cancelled
   by `createdAt` DESC; `id` is the tie-break. The API order is not used for the list.
4. **Ten dots are an honest aggregate.** Indices 0..9 are the ten phases; `dotsFor` maps the status
   and the last stage to `done|live|queued` and never claims `regressed` (the list DTO carries no
   per-task evidence) or `live` on a terminal row. The label is «Прогресс {{done}} из 10» with the
   in-progress phase counted, plus «, есть работа в процессе» when a dot is live.
5. **URL contract.** `/intents?q=&status=&project=&stage=`; `q` is trimmed, `status` holds the
   canonical group ids in `active,queued,done` order and drops unknown tokens and old single-status
   values, `project` and `stage` are validated as before. Writes use `replace`, `q` is debounced by
   180 ms, a filter toggle writes immediately; Back restores the input and the filters. The
   `/projects/:key/intents → /intents?project=:key` redirect is unchanged.
6. **Progressive reveal.** `REVEAL_INITIAL = 8`, `REVEAL_STEP = 4`; the count is kept per canonical
   search string in a module-level map so a route change and Back restore the content height the
   router's `scrollRestoration` needs. A filter/search change resets the next selection to 8.
7. **Search is local and title-based.** `/api/search` is a different global surface with its own
   50-hit cap; the index labels its search honestly.

The rules live in `apps/web/src/pages/intentList.ts` as plain functions with no React, so
`ux2-overview-page` reuses the same status→group and status→dots tables.

## Shortcuts and upgrades

1. Full cursor accumulation: upgrade at ~300 accessible intents / six pages, or when
   `GET /api/intents` gains `group`/`sort`/`q`.
2. «В очереди» is pre-execution, not "a queued job": upgrade with `activeJob` on `IntentSummary`.
3. The 4–7 dots are one aggregate live dot: upgrade with a task-count summary on `IntentSummary`.
4. Search is title only: upgrade with `q` on the list read model, not `/api/search`.
5. Completion time exists only for accepted intents: rejected/cancelled show an honest `—`;
   upgrade with a recorded terminal-transition timestamp.
6. The reveal map is per SPA session: upgrade to `sessionStorage` or a `shown` URL param.
7. The panel uses text actions, no new `filter` icon, until the icon set grows.

## Consequences

- The read model stays unchanged; the screen owns presentation order, which is allowed to differ
  from the API cursor order.
- An account with a very large accessible set pays one request per 50 intents before the list
  renders; the shortcut names the measurement that would move this work to the server.
- `/intents` and its sibling `ux2-overview-page` share one status→group/status→dots table.
