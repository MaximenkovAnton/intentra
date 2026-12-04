# 2026-11-30: UX-refresh foundation: shared row, dots, shell and reserved routes

- Status: accepted
- Date: 2026-11-30
- Extends the scope of 2026-11-27-pulse-design-foundation.md (design foundation) and 2026-11-27-public-authenticated-routing.md (routing); supersedes neither.

## Context

The UX-refresh pages (Overview, Intents, the four-tab workspace, Front Office, Notifications,
Runners) share one anatomy: a row with a title, ten progress dots, a time-in-state value and
collapse, plus a code chip with copy, breadcrumbs, a custom listbox and card controls. The approved
mock is `docs/mockups/ux-refresh-v2.html`; its nine post-review additions are implemented in the
pages, not in a v3 mock. Building each piece per page would duplicate the dots semantics, the
keyboard contract of the controls and the shell layout.

## Decisions

1. **Dots semantics are fixed as `done | live | queued | regressed`** on a ten-element `states`
   array. `ProgressDots` renders only what it is given and owns the accessible name and the legend
   trigger; the page that owns the evidence computes the states and the label. `regressed` uses the
   existing `--color-warning` token, so the 39-entry token layer is unchanged.
2. **The shell layout is the mock's**: sidebar with the brand at the top and «Новое намерение» at
   the bottom, the 768–1199 px rail with the mark and an icon-only action, the desktop topbar
   without a brand, the phone topbar with the mark, and the wide search trigger that displays `/`.
   `/` opens the palette outside an editable field; Ctrl+K remains an alias and is not displayed.
3. **The Listbox is hand-rolled** as a controlled disclosure (`aria-haspopup="listbox"`, a local
   `role="listbox"` menu of focusable options, Arrow/Home/End/Enter/Escape/Tab handling, one
   document `pointerdown` listener, no portal). `@radix-ui/react-select` is not installed and a new
   dependency is not justified for one inline disclosure. Upgrade to Radix Select if the control
   grows filtering, typeahead or multi-select. A test (`no-native-controls.test.ts`) keeps the
   authenticated source free of native select/checkbox/date outside the two public-entry controls.
4. **Reserved routes, not rewrites.** `/overview` and the four `/intents/:id/{context,execution,acceptance,office}`
   routes render an honest placeholder and reserve their URLs and titles; the legacy seven tabs and
   the `?office=1` drawer stay until `ux2-intent-workspace` and `ux2-front-office-participants` adopt
   the new surfaces. The canonical URL switch and the `/today → /overview` redirect belong to
   `ux2-overview-page`.
5. **No contract change.** The foundation consumes the existing read models, adds no API field,
   DTO, schema, migration, event or permission, and adds no dependency. The shared layer stays
   presentational and is only reachable through lazy page chunks; the gallery keeps its DEV-only
   sentinel.
6. **The row uses a plain `<a href>`** until typed task-detail routes exist; the workspace task
   supplies the typed link renderer. A plain anchor reloads the document and loses scroll
   restoration, which is acceptable while the reserved routes carry no data.

## Consequences

The five page board tasks consume one row, one dots vocabulary, one time formatter, one code chip
and one control contract. The cost is a thin shared layer plus route stubs that are dead URLs until
their owners ship; that is the intended seam. Rollback is a revert of the merged board branch: no
runtime state was written, and every existing route, redirect and drawer stays live.
