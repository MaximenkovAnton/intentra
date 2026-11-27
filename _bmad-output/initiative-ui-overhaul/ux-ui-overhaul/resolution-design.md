# Resolution — DESIGN.md (Pulse contract)

Scope: `DESIGN.md` only, per the task. `EXPERIENCE.md`, mockups and sources were read but not
edited. Findings whose home is behaviour (EXPERIENCE) are marked **deferred — EXPERIENCE-owned**
with the reason; everything visual/token-level is fixed here.

Validation at the end: YAML frontmatter parses, 426 `{token}` references (318 unique) resolve,
0 unresolved, no TBD/TODO, stale values `6000`, `1280`, `520 px`, `32 КБ`, `0.075/0.14`,
`9+` (except the intentional `99+`) are gone. Recomputed contrast pairs are listed below.

## Accessibility review

| Finding | Status | Location in DESIGN.md |
|---|---|---|
| C1 mobile scope contradicts spec/AGENTS | **deferred — EXPERIENCE-owned** | The supersession note and the «Телефон — первоклассная поверхность» sentence live in EXPERIENCE Foundation; DESIGN only carries mobile layout values and does not restate the scope claim. Editing EXPERIENCE was explicitly out of scope. |
| H1 dark user chat bubble with transparency fails | **fixed** | Colors → `accent-contrast` bullet (solid `accent` bubble, no transparency); Components → Compositions → Фронт-офис (`bubble-user-background`/`foreground`); contrast table row `accent-contrast` / `accent` (solid user bubble). |
| H2 active nav `accent` fill with transparency | **fixed** | Frontmatter `components.nav-item` (`active-background` = surface-muted, `active-foreground` = text, `active-icon`/`active-bar` = accent-strong); Colors → `accent-strong`; Components → Compositions → Навигационный каркас; Do's/Don'ts; contrast rows `text` / `surface-muted` and `accent-strong` / `surface-muted`. |
| H3 `/` and `?` single-character shortcuts | **deferred — EXPERIENCE-owned** | Shortcuts are behavioural (EXPERIENCE Interaction Primitives + Settings) and have no DESIGN surface. |
| H4 language markup (`lang`) | **deferred — EXPERIENCE-owned** | Accessibility Floor rule; not visual. |
| H5 skeletons / rail track invisible | **fixed** | Frontmatter `skeleton.border`, `skeleton.forced-colors`, `stage-rail.track-border`, `progress-bar.track-border`; Components → Skeleton, Stage rail, Progress bar; Do's/Don'ts; contrast row `border-strong` / `surface-muted`. |
| H6 text spacing / 200 % clipping | **fixed** | Layout & Spacing → rules (`min-height`, no `overflow:hidden`, text-spacing values); Components intro → «Размеры и текст»; Do's/Don'ts row. |
| M1 three toast lifetimes | **fixed** | Frontmatter `components.toast` (`duration: 4000ms`, `action-duration`/`error-duration: persistent`, roles `status`/`alert`); Components → Toast; Decisions & open assumptions. |
| M2 offline/reconnect/degraded status announcements | **deferred — EXPERIENCE-owned** | `role="status"` banners are stated in EXPERIENCE; DESIGN specifies the Banner component `role`/states but the live-region inventory is behavioural. |
| M3 5-second throttle can swallow escalation | **deferred — EXPERIENCE-owned** | Region split belongs to EXPERIENCE Interaction Primitives. |
| M4 palette `Tab` closes vs focus trap | **fixed** | Components → Command palette (Tab stays between input and footer, does not close; Esc closes and returns focus). |
| M5 row one-link vs per-row menu | **fixed** | Components → List row (title link + stretched link + sibling 44×44 menu with documented `pointer-events` exception); Data table (no row click). |
| M6 sheet has no close button | **fixed** | Frontmatter `components.sheet.close-size`/`dialog.close-size` = 44px; Components → Sheet anatomy + every sheet including «Ещё» and answer sheet; Dialog. |
| M7 orb decorative vs trigger | **fixed** | Components → Logo and orb (decorative `aria-hidden` orb, separate `aria-label="Открыть фронт-офис"` 44px trigger). |
| M8 colour-only mobile counters | **fixed** | Frontmatter `components.nav-item.counter-*`, `badge.count-*`, `badge.count-cap: 99+`; Components → Badge, Notification bell, Compositions; Do's/Don'ts. |
| M9 badge on tinted card fails | **fixed** | Frontmatter `badge.on-tint-*`; Components → Card and Badge (neutral `text-muted` on `surface-muted` + semantic dot); contrast row `text-muted` / `surface-muted`; Do's/Don'ts. |
| M10 no checkbox/radio/switch spec | **fixed** | Frontmatter `components.switch`, `checkbox`, `radio`, `menu`, `tooltip`, `popover`, `avatar`, `banner`; Components → Switch, Checkbox and radio, Menu, Tooltip, Popover, Avatar, Banner and alert. |
| M11 focus obscured by sticky top bar | **fixed** | Layout & Spacing → sticky paragraph (`scroll-padding-top` = top bar + safe-area + ring offset; `scroll-padding-bottom`); acceptance test stated. |
| M12 PWA update guard/focus/scroll | **partly fixed — behaviour deferred** | Components → Compositions → PWA-промпт records the defer-on-any-dirty-form/modal rule and focus/scroll restoration; the actual flow, Settings affordance and live-region behaviour are EXPERIENCE-owned. |
| M13 `accent` on `surface-muted` 2.97 | **fixed** | Frontmatter `tab.indicator`, `progress-bar.fill-to`/`head-color`, `status-dot.live-on-muted`, `stage-rail.progress-to`/`current-border`, `nav-item.active-*`; contrast rows `accent` / `surface-muted` (fail in light) and `accent-strong` / `surface-muted`. |
| L1 `text-faint` on glass / glass over cards | **fixed** | Colors → `surface-glass`; Elevation & Depth → `glass-blur`; Components → Panel glass; Do's/Don'ts (glass only over bg/gradient, sticky bars opaque; `text-faint` on glass over muted forbidden). |
| L2 chart with no referent | **fixed** | Frontmatter `components.week-pulse`; Components → Week pulse (`role="img"`, `aria-label`, sr-only data table, «Показать таблицей»). |
| L3 raw `rgba()`/literals in tokens | **partly fixed** | Six colour tokens converted to 8-digit hex; `button-primary.border`, `inner-highlight`, `panel-glass.inner-highlight` converted to 8-digit hex. Shadow strings and the orb gradient remain CSS effect values (not colour tokens); promoting every shadow stop to a token is a broader token-layer change and is deferred. |
| L4 two counter caps / label in name | **fixed** | `badge.count-cap: 99+`; Badge/Notification bell/Compositions: one cap for nav + bell, content width, `aria-label` includes the visible string («Уведомления, 99+ новых»). |
| L5 pull-to-refresh has no visible alternative | **deferred — EXPERIENCE-owned** | Gesture and «Обновить» on stale/offline lists are behavioural (EXPERIENCE Touch / State Patterns). |
| L6 ambient pulses have no off switch | **partly fixed — behaviour deferred** | Components → Motion states Settings → «Анимация» (persisted), orb static on landing unless enabled, status pulses essential; the Settings control itself is EXPERIENCE-owned. |
| L7 menu `aria-expanded`/focus return | **fixed** | Components → Menu (`aria-expanded` + `aria-controls`, focus returns to trigger); Compositions (nav/project switcher/PWA) restate the rule. |

## Rubric review

| Rubric finding | Status | Location in DESIGN.md |
|---|---|---|
| §2 high — toast `6000ms` contradicts 4 s | **fixed** | `components.toast.duration: 4000ms`; Toast spec; Decisions. |
| §2 high — dark-twin rule only in a YAML comment | **fixed** | Colors → Theme resolution (base = light, `-dark` substitution, component tokens use base names, dark default, System option). |
| §2 medium — six `rgba()` colour tokens | **fixed** | Frontmatter colours: `#FFFFFFB8`, `#FFFFFF0D`, `#FFFFFF17`, `#FFFFFF5C`, `#0C16208C`, `#000000A6`; prose updated. |
| §2 medium — layout values absent / 84 ambiguity / dialog 480 | **fixed** | Frontmatter spacing tokens (`top-bar-height`, `bottom-bar-height` 64 + `bottom-bar-height-safe` 84, `front-office-width`, `project-switcher-width`, `dialog-sm`/`dialog-md`, `sheet-max-width`); Layout table/prose; dialog `max-width` now `{spacing.dialog-md}`. |
| §2 medium — motion timings disagree three ways | **fixed** | Components → Motion table (fast 120, base 200, slow 320, shimmer 2400, pulses 3100–4400, orb 4400); palette is base; dialog enter is slow; sheet enter slow; component tokens reference motion tokens. |
| §2 medium — button variants lack typography/loading/motion | **fixed** | `button-secondary`/`ghost`/`danger`/`memory` declare `inherits: button-primary`; Buttons prose states the inheritance. |
| §2 low — group-level EXPERIENCE references | **deferred — EXPERIENCE-owned** | `{typography.body-sm}` etc. are in EXPERIENCE; not editable. |
| §2 low — tokens holding prose | **partly fixed** | Toast values are now CSS/timing values plus a `note:`; `focus-ring.radius`, `sheet/dialog/status-dot/orb.reduced-motion`, `skeleton.reduce` remain descriptive by design (they describe behaviour, not a single CSS value). Moving them to `note:` is mechanical follow-up. |
| §3 high — no base-control specs | **fixed** | Switch, Checkbox and radio, Menu, Tooltip, Popover, Avatar, Banner and alert (+ Week pulse) specs and tokens. |
| §3 high — composites have no anatomy | **fixed** | Components → Compositions table: nav shell, breadcrumbs, project switcher, plan board, front-office chat, spec/AC list, memory result, escalation option row, PWA prompt. |
| §3 medium — visual/behaviour split leaks | **partly fixed** | New components carry anatomy + states + a11y in DESIGN; the existing split (EXPERIENCE owns behaviour) is intentional and unchanged. Panel glass is now named in Compositions/surfaces. |
| §3 medium — error toast semantics conflict | **fixed** | `toast.role-error: alert`, `role-success-info: status`; Toast spec; Decisions. |
| §3 low — two palette empty strings | **fixed** | Command palette uses one string: «Ничего не нашлось. Попробуйте название интента, проекта или действие.» (microcopy referenced to EXPERIENCE). |
| §4 medium — state matrix missing rows | **partly fixed — matrix deferred** | Decisions & open assumptions records the ownership: project sub-surfaces 15–17 inherit «Проект», overlays 24–27 own states, «Уведомления» degraded cell. The full matrix is EXPERIENCE State Patterns (not edited). |
| §4 medium — degraded notifications cell | **deferred — EXPERIENCE-owned** | Same reason. |
| §5 low — frame 06 mapped to inbox | **fixed** | Brand & Style: frame 06 is notification settings; `/notifications` inbox is spine-only. |
| §5 low — mock references lumped / rule stated twice | **partly fixed** | Frame-06 mapping corrected; existing inline mock links for stage rail/sheet remain. Per-section linking of all six mocks is editorial and was not expanded beyond the corrected mapping. |
| §6 medium — token values duplicated in prose | **fixed for named offenders** | Stage rail, Buttons, Tabs, Sheet, Dialog, Badge, Skeleton, List row, Data table, Input, Card, Progress bar, Empty state, Command palette, Notification bell now reference `{components.*}` / `{spacing.*}`. A few illustrative constants (icon 16, minimum card 280, skeleton 120) remain as context. |
| §6 low — extra appendix sections | **partly fixed** | «Assumptions» renamed «Decisions & open assumptions»; contrast rationale kept as the evidence log (it carries the measured fixes). |
| §7 critical — mobile scope | **deferred — EXPERIENCE-owned** | See C1. |
| §7 medium — provenance not durable | **fixed** | Brand & Style → Провенанс: sources workspace-local; `.agile/spec.md` is gitignored and was read at `f5006b9`; § citations pinned to that commit. |
| §7 medium — glossary diverges | **fixed** | Brand & Style → Терминология (`FO` → «Фронт-офис», Intent unit → «Интент», intent statement → «Намерение»). |
| §7 medium — component names cannot join | **fixed** | Components → Component keys table (English key ↔ Russian name). |
| §7 medium — RBAC incomplete | **partly fixed — full matrix EXPERIENCE-owned** | Components intro → «Права действий»: rename/delete/rotate/revoke owner/admin, project settings owner, user/org management delegated to Pocket ID. The full action × role matrix belongs to EXPERIENCE. |
| §7 low — invented constants untagged | **partly fixed** | DESIGN's own invented values are tagged in Decisions (tooltip delays, switch/checkbox sizes, menu item, banner tint, palette 8 rows). The 30-min expiry, debounce 150/250, 12/50 results, quiet hours and 45 s offline are EXPERIENCE constants; tagging them is deferred with EXPERIENCE. |
| §8 low — overpromising titles | **fixed for DESIGN** | «Assumptions» → «Decisions & open assumptions». EXPERIENCE «Open questions» → «Decisions & gaps» is EXPERIENCE-owned. |
| Mechanical — `0.075/0.14` stale note | **fixed** | Brand & Style mock note rewritten; values removed. |
| Mechanical — radii `8/11/12/16/20` leftovers | **fixed** | Shapes rewritten to the token scale only; Do's/Don'ts no longer enumerate old mock radii. |
| Mechanical — `logo.wordmark-size` lacks 16 compact token | **fixed** | `components.logo.wordmark-size-sm: 16px`; Logo prose uses it. |
| Mechanical — project avatar off scale | **fixed** | `components.avatar.project-radius = {rounded.sm}`. |
| Mechanical — counter caps disagree | **fixed** | One `99+` cap (nav + bell). |
| Mechanical — `updated` quoted vs unquoted | **not changed** | DESIGN keeps quoted `'2026-11-27'`; EXPERIENCE uses an unquoted YAML date. Same date, different style; the pending EXPERIENCE pass can normalise it. |

## Feasibility review (DESIGN-side only)

| Finding | Status | Location |
|---|---|---|
| 32 KB message limit vs 20 000 `SubmitMessageInput` | **fixed** | `components.front-office.message-max-chars: 20000`; Compositions → Фронт-офис; Decisions line says no other limit. 32 KB is not present in DESIGN. |
| Invented constants untagged | **partly fixed** | DESIGN tags its own; EXPERIENCE constants deferred (see §7 low above). |
| Landing live block / public stats | **fixed** | Brand & Style: landing live block is static in v1 until a public stats endpoint is approved. |
| Mobile scope / API/DB/notifications/PWA gaps | **outside DESIGN** | Not visual/token contract; deferred to EXPERIENCE and implementation increments. |
| Theme default / System | **fixed (visual side)** | Theme resolution states dark default, light and System; implementation persistence is a separate increment. |

## Brief checklist (DESIGN-side items)

| # | Brief item | Status |
|---|---|---|
| 1 | Mobile-scope supersession (C1) | deferred — EXPERIENCE-owned |
| 2 | Active nav: surface-muted + text + accent-strong bar/icon | fixed — `nav-item`, Colors, Compositions, Do's, contrast |
| 3 | Solid user bubble 5.72/13.27 | fixed — Colors, Compositions, contrast |
| 4 | Toast 4000ms; action persists; error alert | fixed — toast tokens, Toast, Decisions |
| 5 | Live regions inventory (M2/M3) | deferred — EXPERIENCE-owned |
| 6 | Palette Tab focus trap | fixed — Command palette |
| 7 | Rows: title link + stretched link + sibling menu; tables no row click | fixed — List row, Data table |
| 8 | Every sheet has 44×44 close | fixed — Sheet, Dialog, tokens |
| 9 | Orb: decorative + separate trigger | fixed — Logo and orb |
| 10 | Counters 99+, content width, aria-label | fixed — Badge, Bell, Compositions |
| 11 | Badge on tinted card neutral + dot | fixed — Card, Badge, contrast |
| 12 | New base controls (Switch…Banner) + WeekPulse | fixed — tokens + specs |
| 13 | Compositions anatomy | fixed — Compositions table |
| 14 | Focus not obscured (`scroll-padding-top`) | fixed — Layout |
| 15 | Text spacing / 200 % (`min-height`, no overflow hidden) | fixed — Layout, Components, Do's |
| 16 | Skeletons/tracks: surface-muted + border-strong + forced-colors | fixed — Skeleton, Stage rail, Progress bar, tokens |
| 17 | accent-strong for indicators/progress on muted | fixed — tab, progress, status dot, nav, stage rail + contrast |
| 18 | Glass only over bg/gradient; sticky bars opaque | fixed — Colors, Elevation, Panel glass, Do's |
| 19 | One motion table + Settings «Анимация» | fixed (visual); Settings behaviour EXPERIENCE-owned — Motion |
| 20 | PWA update defer/focus/scroll + Settings affordance | partly fixed — PWA prompt composition; behaviour EXPERIENCE-owned |
| 21 | Pull-to-refresh visible «Обновить» | deferred — EXPERIENCE-owned |
| 22 | Menus `aria-expanded`/`aria-controls` + focus return | fixed — Menu, Compositions |
| 23 | `/` and `?` off/remappable | deferred — EXPERIENCE-owned |
| 24 | `lang` follows locale; user-content `lang` | deferred — EXPERIENCE-owned |
| 25 | AA evidence subsection | contrast annex fixed here; acceptance evidence EXPERIENCE-owned |
| 26 | Theme resolution + 8-digit hex | fixed — Colors/Theme resolution, frontmatter |
| 27 | Layout tokens / dialog 480→560 | fixed — spacing tokens, Layout, Dialog |
| 28 | Button `inherits: button-primary` | fixed — Buttons tokens/prose |
| 29 | State matrix inheritance note | partly fixed — ownership note in Decisions; matrix EXPERIENCE-owned |
| 30 | Frame 06 is notification settings, not inbox | fixed — Brand & Style |
| 31 | Provenance / glossary / component keys | fixed — Brand & Style, Component keys |
| 32 | RBAC action × role matrix | partly fixed — compact note in Components; full matrix EXPERIENCE-owned |
| 33 | 20 000 chars; remove 32 KB; tag invented constants | fixed in DESIGN (20 000); EXPERIENCE constants deferred |
| 34 | One palette empty string | fixed — Command palette |
| 35 | Radii scale only | fixed — Shapes, Do's |
| 36 | Rename assumptions appendix | fixed — Decisions & open assumptions |
| 37 | Landing live block static in v1 | fixed — Brand & Style |

## Contrast figures (recomputed, WCAG 2.x sRGB)

| Pair | Light | Dark | Verdict |
|---|---:|---:|---|
| `accent` / `bg` (UI) | 3.14 | 14.00 | passes 3:1 (light is tight) |
| `accent` / `surface` (UI) | 3.34 | 12.94 | passes 3:1 |
| `accent` / `surface-muted` (UI) | **2.97** | 12.03 | fails light — use `accent-strong` |
| `accent-strong` / `surface-muted` | 4.70 | 8.34 | passes 4.5 |
| `text` / `surface-muted` (active nav) | 16.17 | 14.83 | passes 4.5 |
| `text-muted` / `surface-muted` (badge on tint) | 5.48 | 8.13 | passes 4.5 |
| `border-strong` / `surface` (skeleton/track) | 3.61 | 3.33 | passes 3:1 |
| `border-strong` / `surface-muted` | 3.20 | 3.09 | passes 3:1 |
| `accent-contrast` / `accent` (solid bubble) | 5.72 | 13.27 | passes 4.5 |
| `text` on 8% semantic banner tint | 16.05–16.67 | — | passes 4.5 |
| `warning` on 7% badge over 8% warning tint | **4.43–4.44** | — | fails 4.5 — semantic badge on tint forbidden |
| `text-faint` / `surface-glass` (glass over bg) | 5.00 | 5.33 | passes 4.5 |
| `focus` / `surface-muted` | 3.26 | 12.03 | passes 3:1 |

Note on dark `border-strong` / `surface-muted`: the doc's table convention uses the `#65686C`
composite (border-strong over `surface`) against the muted surface, giving 3.09:1. If the rgba/8-digit
token is composited directly over `surface-muted` (no fixed composite), the ratio is 3.33:1. Both
pass 3:1; 3.09 is the conservative figure and is the one in the table.

## Validation

- **YAML:** frontmatter parses with the cached `yaml` parser (39 colours, 25 spacing keys, 51
  component groups).
- **Token references:** 426 in body, 318 unique, **0 unresolved**.
- **Stale values:** `6000`, `1280`, `520 px`, `32 КБ`, `0.075`, `0.14` (except the new margin
  statement, removed), `9+` (only `99+` remains) — no contradictory duplicates.
- **No TBD/TODO/FIXME.**
- **Motion:** one table; palette 200 ms, dialog/sheet 320 ms, fast 120 ms; pulses 3.1–4.4 s;
  `duration-current` aligned to 3.1 s so no 2.6 s outlier remains.
- **Layout:** top bar 56, bottom bar 64 base / 84 total including 20 px inset, front office 420,
  project switcher 320, dialog md 560, sheet max 560; dialog token no longer 480.
- **Status:** `status: draft` retained (human approval after).

## Deferred items (with reason)

1. **C1 / mobile-scope supersession and every EXPERIENCE-only behaviour** (live regions, shortcuts,
   language, pull-to-refresh, state matrix, RBAC matrix, PWA flow, AA acceptance plan, invented
   constants in EXPERIENCE) — the task says edit only `DESIGN.md`; these are `EXPERIENCE.md`'s home.
2. **L3 shadow/alpha literals** — the six colour tokens and the three component alpha values are
   converted; shadow strings and the orb gradient are effect values, and promoting every shadow
   stop to a token is a token-layer decision beyond this resolution.
3. **§5 per-section mock links** — frame-06 mapping is corrected; expanding every mock reference
   inline is editorial.
4. **§2 prose-as-token values** — toast now has values + `note`; the remaining reduced-motion /
   focus-radius tokens are descriptive by design.
5. **Feasibility API/DB/notification/PWA gaps** — outside DESIGN; they are implementation increments.
