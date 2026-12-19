# 2026-12-09: Notifications and the Journal

## Status

Accepted.

## Context

The contract separates active attention from history. Active attention is a read model over
unresolved events grouped by intent. The Journal lists the same event rows once they resolve or are
read. "Seen" and "resolved" are different states
(`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:799`, `:818`, `:824`).

The feasibility review found that one table cannot hold both an aggregate per intent and a history
row per event without a view or a second row kind, and the current table creates one row per
escalation source (F3). The contract also fixes the runner-offline target. `/runners?runner=<id>`
already opens the runner detail sheet on load (`docs/capabilities/web-runners.md:53-55`,
`apps/web/src/pages/RunnersPage.test.tsx:430`); D10 replaces that behaviour with the scroll and
highlight on the row itself.

The decisions below fix the model and the notification target. The decision table in
`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:795-806` stays the source; this
record states the trade-off and the rejected alternatives.

## Decision

**D3.** The active notification is a read model over unresolved events grouped by intent; the
Journal lists the same event rows once resolved or read. Opening marks events seen; resolving marks
them resolved.

**D10.** A runner-offline notification targets the runner row: `/runners?runner=<id>` scrolls the
row into view and highlights it. There is no runner sheet.

## Consequences

- One table, no second row kind. The active read model and the Journal read the same event rows.
  The active model groups them by intent and carries the project list and the open-question count
  (A6).
- Opening marks events seen. Resolving marks them resolved. The bell badge is the unseen count, and
  the Work attention count is the unresolved decisions, so the two counts can differ (A7).
- The Journal is workspace-scoped and keeps the 90-day retention (A13).
- A runner-offline notification opens `/runners?runner=<id>`, scrolls the row into view and
  highlights it. No runner sheet is built for this case, and the row owns the actions.

## Alternatives

- Use two row kinds, or a view over the table, for active rows. Rejected: the contract keeps one
  table and no second row kind; grouping by intent is a read model, not a stored duplicate.
- Keep one active row per escalation source. Rejected: the active card groups by intent and carries
  the project list and the open-question count, which per-source rows cannot answer without a
  second aggregation (A6).
- Store "seen" separately from "resolved" in a second table. Rejected: the decision keeps both
  states on the event row, and a second table duplicates the lifecycle (A7).
- Open the runner detail sheet from the runner-offline notification. Rejected: the row is the
  target; the notification scrolls to it and highlights it, and no new sheet is built.
