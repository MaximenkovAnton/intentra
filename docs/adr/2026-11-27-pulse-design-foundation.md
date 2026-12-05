# 2026-11-27: Pulse design foundation

- Status: accepted
- Date: 2026-11-27
- Task: board task `pulse-foundation` of task `d8d951bf-e000-47b3-9b8f-df226e7e031e`
- Supersedes: the "no ADRs in this increment" note (A19) of the UX overhaul questions
- Source contract: [`DESIGN.md`](../../_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md)
  and [`EXPERIENCE.md`](../../_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md)
  (both `status: final`, tracked)

## Context

The web SPA is one deployable React 19 application. Its current design layer is 15 colour
tokens plus a 745-line `app.css`; it has no primitive layer, no self-hosted fonts, no icon set
and only one responsive rule. The approved Pulse contract defines 39 colour entries, eight type
roles, six radii, a 4–64 spacing scale, eight motion durations, six elevation entries and a
seven-node stage rail, and the product needs a mobile web and PWA target with full parity
between desktop and phone.

The foundation had to ship the contract every later board task consumes without rewriting the
existing screens in the same change (agreement `daffadcf`) and without touching API, DB, DTO or
OpenAPI contracts. This ADR records the four decisions that shape that foundation.

## Decision

### 1. One hand-authored token layer, with a marked legacy compatibility block

`apps/web/src/styles/tokens.css` is the only colour/type/radius/spacing/motion/elevation
source. It holds the 39 contracted colour entries — 20 base names on `:root, [data-theme="light"]`
plus 19 dark twins under `[data-theme="dark"]`; `--color-accent-contrast` is the only base
without a twin — the eight type roles, six radii, the 4–64 spacing scale, eight durations with
two easings, and exactly three consumption elevation tokens (`--shadow-1`, `--shadow-2`,
`--glow-live`, redefined by name in the dark block). The contract's raw white orb highlight is
tokenised as the derived `--color-orb-highlight: #FFFFFFF2`.

There is no token build step: the CSS file is hand-authored and is the runtime source.
`src/styles/tokens.test.ts` carries the expected map and values, so drift fails a test. A
marked legacy compatibility block at the end of the file defines the names the existing
`app.css` still consumes (`--color-accent-hover`, `--font-size-*`, `--shadow-card`,
`--transition-fast`, …); on collision the Pulse value wins, and each owning screen task deletes
the legacy names it no longer uses.

### 2. Radix hybrid: eight headless packages, only inside the primitives

We own the presentational primitives and use Radix only for the behaviour that is expensive to
get right: `@radix-ui/react-{dialog,popover,tooltip,tabs,dropdown-menu,switch,checkbox,radio-group}`
(eight packages, 37,525 bytes gzip together). Nine primitives wrap them — Sheet reuses Dialog —
and `@radix-ui/*` may be imported only under `apps/web/src/ui/primitives/**`; the boundary test
enforces that. Primitives receive every user-facing string as a prop, never read `api/`,
`pages/`, the router or `i18n`, and expose `p-*` class names styled by the design-system CSS, so
later board tasks never see a Radix API.

### 3. Dark default, with system mode, written before paint

The product default is dark. The mode is `light | dark | system` stored under
`localStorage["intentra.theme"]`; a first visit with no stored mode resolves to `dark`, and
`system` follows `(prefers-color-scheme: dark)`. One inline script in `index.html` sets
`data-theme` before paint (the only pre-paint writer); `ThemeProvider` is the only post-mount
writer. Because the deployed nginx CSP is `script-src 'self'` with no `'unsafe-inline'`, the
same change adds the exact `sha256-` of that script to `script-src` in
`infra/compose/nginx.conf`.

### 4. No route-level splitting now, with a measured budget and an upgrade condition

The foundation does not split authenticated routes: the shell is not mounted and the `/design`
gallery is DEV-only, so no primitive enters the production entry. The budget is enforced from
the built bundle:

- initial JS ≤180 KB gzip (184320 bytes): the entry plus its recursive static `imports` from
  `dist/.vite/manifest.json`, excluding `dynamicImports`;
- all emitted CSS ≤30 KB gzip (30720 bytes);
- exactly 4 self-hosted variable woff2 files totalling ≤180 KB (184320 bytes) — variable
  subsets, because per-weight statics would be 340.5 KB and fail the budget;
- the `data-design-gallery` sentinel absent from every emitted JS file.

`apps/web/scripts/check-budget.mjs` owns the measurement and exits 1 on any violation;
`scripts/budget.test.mjs` proves the manifest walk on fixtures, and the real built entry is
measured after every build. Upgrade condition: the first board task that imports the primitives
or the shell into the production entry must either split authenticated routes (lazy route
components) or keep the initial JS graph within the same 180 KB gzip budget. No route-level
splitting is a deliberate deferral, not a standing exemption.

## Consequences

- One token layer and one set of primitives for every screen; later board tasks extend rather
  than restyle, and a design change is a token edit.
- The existing screens keep their markup and `app.css` (via the legacy block), so the migration
  is incremental; the cost is a temporary compatibility block that each screen task must shrink.
- Radix is confined to nine wrappers: the accessible behaviour of dialogs, menus, tooltips,
  tabs, switches, checkboxes and radios is not re-implemented, and the boundary test keeps the
  dependency from leaking into pages.
- Dark is the default and is applied before paint, so there is no light flash; the CSP hash
  couples the theme bootstrap to the deploy config, and both change in the same diff.
- The budget is measured on the real bundle rather than estimated, which is what makes the
  "no splitting yet" deferral safe; if a later task breaks 180 KB the gate fails immediately.
- Self-hosted variable fonts keep the font budget and avoid a runtime request to
  `fonts.gstatic.com`.

## Alternatives considered

- **Route-level splitting now.** Rejected: nothing new enters the entry yet, so splitting would
  add lazy boundaries and loading states for no measured gain; the upgrade condition keeps it as
  the first response to a budget failure.
- **A token build step (Style Dictionary or similar).** Rejected: the token layer is one CSS
  file and a test carries the expected values; a generator would add a build stage and a second
  source of truth for no runtime benefit.
- **Per-weight static fonts.** Rejected: 340.5 KB against a 180 KB budget; variable subsets
  total 104.8 KB.
- **Build every primitive from scratch (no Radix).** Rejected: focus traps, roving tab indexes
  and overlay dismissal are exactly the behaviour the project would get wrong; the eight
  packages cost 37,525 bytes gzip and are confined to the primitive layer.
- **Light-first theme with an opt-in dark mode.** Rejected by the approved contract: dark is the
  product default and light is an equal mode.
- **A second `app.css` rewrite in this change.** Rejected by agreement `daffadcf`: the screens
  keep their structure and the compatibility block absorbs the token rename.

## References

- Specification: `.agile/tasks/d8d951bf-e000-47b3-9b8f-df226e7e031e/board-tasks/pulse-foundation/spec.md`
  and the fact ledger `spec-facts.md` (F2, F3, F5, F8, F9, F12, F15, F16, F17, F22, F23, F27).
- Routes and memory endpoints: [`docs/development/web-ui.md`](../development/web-ui.md).
- Capability map: [`docs/capabilities/index.md`](../capabilities/index.md), row
  [`web-design-system`](../capabilities/web-design-system.md).
- Design contract and its implementation spec:
  `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/{DESIGN,EXPERIENCE}.md` and `impl-spec.md`.
