# 2026-12-10: Light palette and token inventory

## Status

Status: accepted

Supersedes: docs/adr/2026-11-27-pulse-design-foundation.md decision 1 (the token inventory) only; the rest of that ADR stays accepted

## Context

The 2026-11-27 foundation shipped a dark-first token layer of 39 colour entries: 20 base names plus
19 dark twins, with `--color-accent-contrast` the only base without a twin
(`docs/adr/2026-11-27-pulse-design-foundation.md:26-41`). The approved DESIGN 2026-12-09 contract
changes the light palette and adds the layout and motion values the shell needs
(`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md:26-69`, `:445`). The light theme
stays a `[data-theme="light"]` replacement of the same names, not an alias layer, and the token
layer keeps no build step.

## Decision

**D1. 41 colour entries.** The light block carries 21 entries and the dark block 20 twins. The
light block gains `--color-surface-hover: #D5E0E7`; the dark block gains
`--color-surface-hover: #1A2026`. `--color-accent-contrast` stays the only base name without a
dark twin. The light values are the DESIGN 2026-12-09 frontmatter: `--color-bg: #E7EDF1`,
`--color-surface: #F7F9FA`, `--color-accent: #0C8F72` and `--color-accent-strong: #0A6C55`.

**D2. The light primary action uses accent-strong.** `[data-theme="light"] .p-button--primary`
sets `background: var(--color-accent-strong)` and `color: var(--color-surface)`. The dark
`.p-button--primary` keeps `--color-accent` with `--color-accent-contrast` as its label. The light
`accent/surface` pair is one of the three documented light exclusions, so the primary fill takes
the darker `accent-strong` and the `surface` label.

**D3. Thirteen added layout and motion tokens.** `tokens.css` gains
`--page-gutter-desktop: 40px`, `--page-gutter-tablet: 24px`, `--page-gutter-mobile: 16px`,
`--aside-width: 360px`, `--workspace-switcher-width: 360px`, `--back-row-height: 56px`,
`--sticky-action-height: 52px`, `--panel-width: 760px`, `--dialog-sm: 400px`,
`--dialog-md: 560px`, `--sheet-max-width: 560px`, `--content-max-width: 1200px` and
`--duration-route: 160ms`. Two runtime defaults, `--visual-viewport-height: 100dvh` and
`--keyboard-inset: 0px`, sit beside them and the shell hook writes them.

**D4. No token build step.** The CSS file stays hand-authored and is the runtime source. The
expected values are pinned in `apps/web/src/styles/tokens.test.ts`, so drift fails a test.

## Consequences

- The light theme passes the asserted contrast pairs in both themes, except the three documented
  light exclusions: `accent/surface` 3.83, `border/surface` 1.47 and `accent/surface-muted` 3.21.
  `apps/web/src/styles/tokens.test.ts` carries the full 41-entry map and these three ratios.
- The 2026-11-27 decision 1 values no longer describe the tree. The rest of that ADR, the Radix
  boundary, the dark default and the budget, stays accepted.
- A new colour or layout value is one hand edit plus one test expectation, never a generator run.

## Alternatives

- Keep the 39-entry 2026-11-27 palette and add only the light primary rule. Rejected: the surface
  hover state and the DESIGN 2026-12-09 values are part of the approved contract.
- Alias the light names to dark names with a `var()` indirection. Rejected: the light theme is a
  replacement of the same names, and an alias layer adds an indirection with no consumer.
- Generate the token file from the DESIGN frontmatter. Rejected: the layer has no build step, and
  the CSS file is the reviewed source.

## Rollback

Revert `apps/web/src/styles/tokens.css` and `apps/web/src/styles/primitives.css` with the rest of
the diff. The light theme loses `--color-surface-hover`, the thirteen layout and motion tokens and
the light primary override; the dark theme keeps the values it had and the 39-entry palette
returns. No persisted state and no migration depend on the token layer, so no data rollback is
needed.
