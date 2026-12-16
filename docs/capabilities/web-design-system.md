# web-design-system

status: delivered
owner: pulse-foundation

## What it is

The Pulse design foundation every web screen consumes: the 41-entry colour token layer with the
2026-12-09 light palette and the layout, logo, layer and motion tokens beside the
type/radius/spacing/motion/elevation scales, the shared display, h1 and h2 type roles the landing
uses, the derived orb highlight, self-hosted
variable fonts, the 27-icon set, the Intentra brand mark and horizontal lockup, and the presence
orb, the presentational primitives with keyboard and accessibility contracts, the AppShell skeleton
with three polite live regions, and the DEV-only `/design` gallery with 42 sections. The approved
design contract stays tracked at `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md` and
`EXPERIENCE.md`; this map,
[2026-11-27: Pulse design foundation](../adr/2026-11-27-pulse-design-foundation.md) and
[2026-12-10: Light palette and token inventory](../adr/2026-12-10-light-palette-and-token-inventory.md)
record how the foundation implements it.

The light palette is a `[data-theme="light"]` replacement of the same token names, not alias
tokens: 21 light entries plus 20 dark twins, including `--color-surface-hover`. The light primary
action reads `accent-strong` fill with a `surface` label; the dark rule stays `accent` with
`accent-contrast`. The layout, logo and layer tokens cover the three page gutters
(`--page-gutter-desktop`, `--page-gutter-tablet`, `--page-gutter-mobile`), the aside
(`--aside-width`), the workspace switcher (`--workspace-switcher-width`), the back row
(`--back-row-height`), the sticky action (`--sticky-action-height`), the panel (`--panel-width`),
both dialogs (`--dialog-sm`, `--dialog-md`), the sheet (`--sheet-max-width`, `--sheet-side-width`),
the logo lockup and mark sizes (`--logo-lockup-width`, `--logo-lockup-height`,
`--logo-lockup-width-sm`, `--logo-lockup-height-sm`, `--logo-mark-size`, `--logo-mark-size-sm`),
the content width (`--content-max-width`), the overlay stack (`--layer-content`, `--layer-sticky`,
`--layer-popover`, `--layer-scrim`, `--layer-sheet`, `--layer-dialog`, `--layer-toast`,
`--layer-panel`, `--layer-palette`, `--layer-tooltip`, `--layer-top-overlay`,
`--layer-top-dialog`) and `--duration-route`. There is no token build step: the CSS file is
hand-authored and is the runtime source. The slice-4 acceptance criteria are AC-1 (tokens and
theme), AC-7 (the 42-section gallery), AC-11 (Segmented, Combobox, InlineEdit and the Priority
menu) and AC-12 (Panel, BackRow and StickyAction).

## Entry points

entry points:
- apps/web/src/styles/tokens.css
- apps/web/src/styles/fonts.css
- apps/web/src/styles/base.css
- apps/web/src/styles/primitives.css
- apps/web/src/styles/shell.css
- apps/web/src/ui/primitives
- apps/web/src/ui/icons
- apps/web/src/ui/brand
- apps/web/src/components/shell
- apps/web/src/pages/DesignGalleryPage.tsx
- apps/web/src/ui/primitives/ProgressDots.tsx
- apps/web/src/ui/primitives/StageRail.tsx
- apps/web/src/ui/primitives/CodeChip.tsx
- apps/web/src/ui/primitives/Breadcrumbs.tsx
- apps/web/src/ui/primitives/Listbox.tsx
- apps/web/src/ui/primitives/PriorityIcon.tsx
- apps/web/src/ui/primitives/PriorityChip.tsx
- apps/web/src/ui/primitives/PriorityMenu.tsx
- apps/web/src/ui/primitives/Segmented.tsx
- apps/web/src/ui/primitives/Skeleton.tsx
- apps/web/src/ui/primitives/Panel.tsx
- apps/web/src/ui/primitives/Combobox.tsx
- apps/web/src/ui/primitives/InlineEdit.tsx
- apps/web/src/ui/primitives/ProjectChip.tsx
- apps/web/src/ui/primitives/ProjectFilter.tsx
- apps/web/src/ui/primitives/BackRow.tsx
- apps/web/src/ui/primitives/StickyAction.tsx
- apps/web/src/ui/primitives/ConfirmDialog.tsx
- apps/web/src/ui/primitives/WorkspaceSwitcher.tsx
- apps/web/src/ui/primitives/CountBadge.tsx
- apps/web/src/ui/primitives/useFocusReturn.ts
- apps/web/src/components/intent/IntentRow.tsx
- apps/web/src/hooks/useVisualViewport.ts
- apps/web/src/hooks/useMediaQuery.ts
- apps/web/src/i18n/time.ts
- apps/web/e2e/pulse-layout.spec.ts

`apps/web/src/ui/primitives` holds the 44 primitives, `apps/web/src/components/shell` the shell and
`apps/web/src/pages/DesignGalleryPage.tsx` is reachable only in DEV through the
`import.meta.env.DEV` guard in `src/router.tsx`.

## Tests

tests:
- apps/web/src/styles/*.test.ts
- apps/web/src/ui/primitives/*.test.tsx
- apps/web/src/ui/icons/icons.test.tsx
- apps/web/src/ui/brand/brand.test.tsx
- apps/web/src/components/shell/*.test.tsx
- apps/web/src/pages/DesignGalleryPage.test.tsx
- apps/web/src/ui/primitives/ProgressDots.test.tsx
- apps/web/src/ui/primitives/StageRail.test.tsx
- apps/web/src/ui/primitives/PriorityIcon.test.tsx
- apps/web/src/ui/primitives/Priority.test.tsx
- apps/web/src/ui/primitives/Segmented.test.tsx
- apps/web/src/ui/primitives/Panel.test.tsx
- apps/web/src/ui/primitives/Combobox.test.tsx
- apps/web/src/ui/primitives/InlineEdit.test.tsx
- apps/web/src/ui/primitives/ProjectChip.test.tsx
- apps/web/src/ui/primitives/ProjectFilter.test.tsx
- apps/web/src/ui/primitives/BackRow.test.tsx
- apps/web/src/ui/primitives/StickyAction.test.tsx
- apps/web/src/ui/primitives/no-native-controls.test.ts
- apps/web/src/theme/*.test.ts
- apps/web/src/hooks/useVisualViewport.test.ts
- apps/web/src/hooks/useMediaQuery.test.ts
- apps/web/src/components/shell/WorkspaceSwitcherHost.test.tsx
- apps/web/src/components/intent/IntentRow.test.tsx
- apps/web/src/ui/primitives/Skeleton.test.tsx
- apps/web/e2e/pulse-a11y.spec.ts
- apps/web/e2e/pulse-layout.spec.ts

The bundle budget that belongs to the same foundation is measured by
`apps/web/scripts/check-budget.mjs` (`pnpm --filter @intentra/web budget`, after `build`) and
proved on fixtures by `apps/web/scripts/budget.test.mjs`. The UX-refresh layer is part of the same foundation: `ProgressDots` renders the ten-dot row with
the `done | live | queued | regressed` states and its legend, `StageRail` renders an ordered
`items` array of `{ kind, label, state }` with the `done | current | queued` state contract,
its shell sets `--stagerail-count` and `--stagerail-progress`, and its progress bar carries
`aria-valuemax={items.length}`; the intent overview mounts the compact variant from the catalog
workflow, while the workspace header keeps the ten aggregate `ProgressDots`. `CodeChip` copies a
full value while showing a prefix, `Breadcrumbs` marks the current item, `Listbox` replaces the
native select behind a `role="listbox"` keyboard contract, the card presentation of
Checkbox/Switch/RadioGroup uses `.p-control--card`, and `IntentRow` composes the row anatomy
(`components/intent/IntentRow.tsx`). `i18n/time.ts` owns the elapsed clock and the localized
relative time.

The design-foundation layer adds the controls the contract names. `PriorityIcon` draws the four
16 px glyphs with a 2 px stroke; `PriorityChip` is a 32 px chip on desktop and a 44 px one on phone
(radius sm, 8 px inline padding, 4 px gap, 600 label weight) that pairs the glyph with the level
word and a chevron and opens `PriorityMenu`. The menu is a 280 px desktop popover with 40 px
options, and a bottom sheet with 48 px options on phone; the four `menuitemradio` options run
Срочный, Высокий, Обычный, Низкий and carry the label and its consequence. `Segmented` is the one
`role="group"` control for two to five exclusive choices; its 36 px track uses radius sm and xs
items, a compliant gap above the 8 px interactive-layout minimum, a surface active fill and a 1 px
`border-strong` ring, and phone items reach 44 px. `Panel`
is a Radix Dialog on the right, 760 px from `--panel-width` and full screen with
the back row below 768 px. `Combobox` reuses the `Listbox` disclosure and adds the filter input,
the active option and the empty label. `InlineEdit` saves a single field in place with `Enter`,
cancels with `Escape` and keeps the input and an inline error when the write rejects. `ProjectChip`
and `ProjectFilter` render the project key as text with an `accent-strong` selected border.
`BackRow` is the 56 px phone detail row with a 44 px back button, the `Breadcrumbs` slot and one
overflow action, and `StickyAction` is the fixed bottom zone above the safe area and the keyboard.
`ConfirmDialog` wraps the shared dialog, focuses the safe action and passes pending and error to
the caller. Dialogs use `--dialog-sm` (400 px) and `--dialog-md` (560 px); the command palette is its
own 640 px surface. A sheet is a bottom sheet with a handle below 768 px, a centered 560 px sheet
on tablet, and a 480 px side sheet at 1200 px and above. The placement is resolved before the first
paint, and the phone priority sheet starts on the current option so the arrow keys work immediately.
Status
rendering is a dot plus a word plus the semantic tone, shared by `StatusBadge` and `StatusDot`; the
dot tone modifiers sit after the base rule so the tone and size win. On the phone the shared
buttons, segmented items, progress legend trigger and code-chip copy reach the 44 px target.

The UX audit pass closed the remaining design-system gaps. Menu items keep a 2 px `:focus-visible`
ring and no primitive removes the outline; `.p-progress` and `.p-skeleton` carry a
`border-strong` outline that becomes `CanvasText` under forced colors; the overlay layers read the
`--layer-*` tokens, with the top confirmation above an open panel; and route, panel, dialog, sheet,
palette and toast motion read the duration and easing tokens, with the reduced-motion block
including `--duration-route`. Page gutters are applied once on `.p-screen`, `.p-intent-shell` and
the legacy `.page`; the shell adds no padding. The brand uses the `--logo-*` tokens, and the skip
link reads "К содержимому". No hero, section or lede font token remains: the landing uses the
shared display, h1 and h2 roles. `useMediaQuery` keeps the phone priority sheet and the
three-mode sheet placement in one place.
`CountBadge` is the single count badge for the bell, navigation counters and the «Требует внимания»
heading: `warning` background, `bg` foreground, mono-sm text, a 16 px minimum block size, a `99+`
cap and no render at zero. `WorkspaceSwitcher` is a presentational primitive: the trigger's
accessible name carries the avatar, name, key, role and project count. The host shows the full
trigger in the sidebar, the avatar in the rail and the name and chevron on phone, with the project
count, key and role kept in the accessible name and the popover.
The layer is a searchable `role="listbox"`; the component imports no `api`, page, router or
`i18n` module; its search, selection and focus-return contract is proved through
`apps/web/src/ui/primitives/WorkspaceSwitcher.test.tsx`, and the data-aware host is proved through
`apps/web/src/components/shell/WorkspaceSwitcherHost.test.tsx`; `useFocusReturn` moves the
duplicated opener/focus-restore effect out of `Dialog`, `Sheet` and `Panel`. `apps/web/src/hooks/useVisualViewport.ts` writes `--visual-viewport-height`
and `--keyboard-inset` from `window.visualViewport`; the data-aware host that binds the switcher to
`GET /api/me/context` lives in `apps/web/src/components/shell/WorkspaceSwitcherHost.tsx` and is
recorded in
[`web-app-shell.md`](web-app-shell.md).
`apps/web/e2e/pulse-layout.spec.ts` audits the Work shell at six widths for page scroll,
overlap and the 8 px gap between interactive elements.

The workspace extends `IntentRow` additively instead of adding a second row component: `href` is
optional, and the row accepts a pre-rendered typed `link` node (the component stays router-free), a
`subtitle`, `children`, `hasChildren` (default `true`) and an optional `states` (absent means no
dots slot). The intent root, a plan task and a workflow step all render through the same anatomy,
and the existing callers keep compiling. The extension adds no token, no primitive and no
dependency, so the capability count stays at 12 and the row header fields — title, dots, time,
collapse — keep their contract (`apps/web/src/components/intent/IntentRow.test.tsx`).

The truth of this capability map and of the development docs is checked by
`apps/web/src/docs/docs.test.ts` and `apps/web/src/docs/capabilities.test.ts`.

`Avatar` renders an image only for a same-origin path or a `data:image/…` URI and falls back to
initials otherwise, so the pinned `img-src 'self' data:` CSP is never widened by a remote avatar
URL; the rule is proved by `apps/web/src/ui/primitives/Avatar.test.tsx`.

The 120 ms skeleton gate belongs to the same foundation. `Skeleton` returns `null` until 120 ms
have passed since mount and then renders; the caller keeps `aria-busy` on its container from the
first render. `apps/web/src/ui/primitives/Skeleton.test.tsx` proves the absent placeholder at
119 ms and the present one at 120 ms, so AA item 16 is a pass. No token, primitive count or bundle
budget changes.

## Acceptance

The gate ships with AC-4 (the AA evidence run, item 16) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
