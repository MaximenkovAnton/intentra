# 2026-12-06: Intent index priority and author

Status: accepted
Extends: 2026-12-05-intent-priority-queue.md (intent priority in the runner queue)
Supersedes: 2026-11-30-intent-index-list-model.md decision 3 (the `queued` order) and decision 5
(the URL contract) only; the rest of that ADR stays accepted

## Context

The intent priority contract added `IntentSummary.priority` and `IntentSummary.author`, and the
dispatcher serves queued runner jobs of a higher intent priority first
(`apps/api/src/orchestrator/jobs.ts`). The index still ordered the `queued` group by `createdAt`
ASC only, listed every author with no filter, and its rows showed neither field. The URL contract
had four parameters and the filter note claimed people were absent from the data.

## Decision

1. **The `queued` group mirrors the dispatcher rank.** `compareWithin("queued")` orders by
   `INTENT_PRIORITY_RANK` descending (an unknown level ranks as `normal`), then `createdAt` ASC,
   then `id` ASC. The rank comes from `@intentra/contracts`, not a local table, so the scale and
   the rank have one source. The list cannot mirror the dispatcher's queued-job timestamp tie,
   because `IntentSummary` carries no queued-since field; equal-priority intents can therefore
   order differently in the list and at dispatch, and exact mirroring needs that field.
2. **The index filters by author client-side.** The page already accumulates every cursor page of
   the `project`/`stage` set before it renders, so `matchesAuthor` runs over the loaded summaries
   and `GET /api/intents` gains no parameter. The author listbox offers «Мои» (the default), «Все»
   and one option per distinct loaded author id sorted by name in the current locale. «Мои» is a
   view, not a hard cut of the work: the dispatcher never reads the author.
3. **The URL contract gains `author`.** `/intents?q=&status=&project=&stage=&author=`; `author` is
   `me` (canonicalized away), `all` or a user id. The reveal key includes the author, so Back
   restores the filter and the per-author reveal height.
4. **The row and the header show the priority.** An index row shows the priority `StatusBadge`
   (urgent danger, high warning, normal and low neutral), the author `Avatar` with the name, and
   the kept status badge on done-group rows. The intent header shows the priority badge; an editor
   gets an immediate `PATCH /api/intents/{id}` listbox with no confirm dialog, disabled while the
   request is pending. The mutation writes the returned `Intent` into the detail cache and
   invalidates `["intents"]`, which matches the list and the open detail by prefix. The priority is
   chosen when the intent is created; the default is `normal`.
5. **The empty list has three branches.** «У вас пока нет намерений» with a «Все» action when
   «Мои» is the only filter and other authors are loaded; «Ничего не найдено» with «Сбросить
   фильтры» under any search, state, project, stage or author filter; «Пока ни одного намерения.»
   otherwise.

## Consequences

The index joins the intent triage journey: create with a priority, see the priority and the author,
narrow by author, change the priority in the header. No API, contract, migration, primitive, tone or
token changes; the existing `StatusBadge`, `Listbox`, `Avatar`, `Popover`, `EmptyState` and tokens
are reused. The rank import lives inside the lazy `/intents` route, so the initial bundle is
unchanged while the lazy chunk grows by the contracts module. The filter sees only loaded pages, so
a member with no accessible intents cannot be picked from the listbox.

## Rejected alternatives

- A server-side `author` query parameter on `GET /api/intents`: it changes the endpoint for every
  client and separates the filter from the sort rule.
- A local rank table in the web: it is a third copy of the scale and drifts from the contract.
- Rewriting the old index ADR in place: it erases the decision the file recorded. A successor keeps
  decisions 3 and 5 superseded and the rest of the file accepted.

## Rollback

Revert the web branch. The API contract is unchanged; an older web build drops the unknown
`author` key at its `validateSearch` boundary and renders without the new badges, and no data is
lost.
