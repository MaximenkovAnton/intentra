# web-design-system

status: delivered
owner: pulse-foundation

## What it is

The Pulse design foundation every web screen consumes: the 39-entry colour token layer with
type/radius/spacing/motion/elevation scales, the public landing hero/section/lede type roles
(`--font-hero-*`, `--font-section-*`, `--font-lede-size`), the derived orb highlight,
self-hosted variable
fonts, the 27-icon set, the Intentra brand mark and horizontal lockup, and the presence orb, 31 presentational primitives with
keyboard and accessibility contracts, the AppShell skeleton with three polite live regions, and
the DEV-only `/design` gallery. The approved design contract stays tracked at
`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md` and `EXPERIENCE.md`; this map and
[2026-11-27: Pulse design foundation](../adr/2026-11-27-pulse-design-foundation.md) records how the
foundation implements it.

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
- apps/web/src/components/intent/IntentRow.tsx
- apps/web/src/i18n/time.ts

`apps/web/src/ui/primitives` holds the 31 primitives, `apps/web/src/components/shell` the
unmounted shell skeleton, and `apps/web/src/pages/DesignGalleryPage.tsx` is reachable only in
DEV through the `import.meta.env.DEV` guard in `src/router.tsx`.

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
- apps/web/src/ui/primitives/no-native-controls.test.ts
- apps/web/src/theme/*.test.ts
- apps/web/src/components/intent/IntentRow.test.tsx
- `apps/web/e2e/pulse-a11y.spec.ts`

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
