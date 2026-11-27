# UX Design Validation — Intentra (Pulse)

- **DESIGN.md:** `/root/projects/intentra/_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md`
- **EXPERIENCE.md:** `/root/projects/intentra/_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md`
- **Run at:** `2026-11-27T17:10:00+03:00`

## Overall verdict

The Pulse direction is approved. After the resolution pass the pair is a clean, source-extractable contract: every `{token}` reference resolves, the documented contrast pairs recompute within ±0.03, the canonical DESIGN section order and the EXPERIENCE defaults are intact, and the journeys are real — now four, with a plan-board flow and E1–E5 on one escalation card. It remains a large product change, not a UI-only overhaul: Today, global intents, notifications over four channels, PWA/offline, palette search and first-class mobile each need contracts, migrations and API work.

The one critical scope contradiction — mobile full parity versus the v1 spec's read-only mobile and `AGENTS.md`'s “no mobile UI” — is resolved by the human decision of 2026-11-27. EXPERIENCE records the supersession in Foundation and pins the sources; the repository docs must be amended in increment 0, before mobile-shell code. WCAG 2.2 AA is no longer a bare claim: DESIGN carries a contrast annex and EXPERIENCE carries a 14-item AA acceptance plan, each item a test that fails on regression.

Every critical and high finding is fixed or fixed-in-contract, and the remaining deferred items are implementation-scoped: the AGENTS/spec amendment, the notification and PWA backend with its read models, raw shadow literals, the group-level refs / alias-token decision, and behaviour rows for purely visual primitives. Feasibility is conditional but positive: buildable on the existing React 19/TanStack stack in increments 0–8, with phase 1 (increments 0–3) recommended.

## Category verdicts

- **Flow coverage** — adequate. Four journeys now cover the plan board and E1–E5; before the pass, §5.5 had no flow and only E5 had a beat.
- **Token completeness** — strong. 424 body references (316 unique) resolve, colour tokens are 8-digit hex, theme resolution is explicit, one motion table and the load-bearing layout tokens are present.
- **Component coverage** — strong. Switch, Checkbox/Radio, Menu, Tooltip, Popover, Avatar, Banner/Alert and WeekPulse now have anatomy, states and tokens; nine composites have a Compositions line mapping them to base components.
- **State coverage** — adequate. The 13-row matrix is concrete, and project sub-surfaces 15–17 plus overlays 22 and 24–27 now state inheritance or their own states; the degraded notifications cell was added.
- **Visual reference coverage** — adequate. All six mocks are referenced, none orphaned; frame 06 is corrected to notification settings and the inbox is spine-only.
- **Bloat & overspecification** — adequate. The named token duplication is replaced by token references; the contrast rationale stays as the evidence log and a few illustrative constants remain.
- **Inheritance discipline** — adequate. Sources and provenance are pinned to `f5006b9`, the glossary and component keys map across the pair, and an action × role matrix replaces the vague RBAC rows; the spec/AGENTS amendment itself is increment 0.
- **Shape fit** — strong. The canonical DESIGN order and all eight EXPERIENCE defaults are intact; “Assumptions” and “Open questions” are retitled to “Decisions…” sections.

## Findings by severity

Consolidated counts: **1 critical / 10 high / 25 medium / 16 low**. Reviewer counts are 1/4/14/9 (rubric), 1/6/13/7 (accessibility) and 5/8/6/3 (feasibility). C1 is merged from all three reviews; the accessibility mediums M1 (toast) and M10 (switch/checkbox) are merged into their High cards. Feasibility's four non-scope criticals are implementation gaps, tracked in the Feasibility section, not UX findings.

### Critical (1)

#### Mobile scope contradicts spec and AGENTS.md (C1)
- **Reviewer:** Rubric · Inheritance / Accessibility · Scope / Feasibility · Mobile
- **Location:** `EXPERIENCE.md:25, 99–102, 420–426`; `DESIGN.md:131`; `.agile/spec.md:84,522`; `AGENTS.md:56–57`
- **Note:** All 27 surfaces are available on М (19 at full parity, 8 one level deeper), with PWA install/push, while spec §10 says mobile is read-only and AGENTS says no mobile UI; the supersession lived only in the memlog. The same C1 finding was raised by all three reviews and is merged here.
- **Resolution:** Fixed in the contract — the human decision of 2026-11-27 is recorded in EXPERIENCE Foundation (“Суперсессия”) and “Источники”. Source amendment deferred: `.agile/spec.md` §10 and `AGENTS.md:56–57` must be amended in increment 0, before mobile-shell code.

### High (10)

#### Dark user chat bubble with transparency fails 4.5:1
- **Reviewer:** Accessibility · Contrast/composites
- **Location:** `EXPERIENCE.md:123`
- **Note:** `accent-contrast` on `accent` at 50/35/25/15 % over `surface` is 4.11 / 2.64 / 1.94 / 1.44 in dark; the approved mock uses a 7.5 % fill with light ink, so the contract text is the broken side of the contradiction.
- **Resolution:** Fixed — solid `accent` bubble with `accent-contrast` (5.72 / 13.27), tokens `bubble-user-background` / `bubble-user-foreground`, plus the contrast row.

#### Active navigation accent fill with transparency has no passing alpha
- **Reviewer:** Accessibility · Contrast/composites
- **Location:** `EXPERIENCE.md:97`; `DESIGN.md:552`
- **Note:** `accent-strong` labels on `accent` at 8/12/18/25 % over `bg` = 4.57 / 4.37 / 4.09 / 3.79; the icon is 2.88–2.39 (needs 3:1). No alpha a designer would pick passes in light, and the mock is a third answer.
- **Resolution:** Fixed — active nav is `surface-muted` background + `text` label (16.17 / 14.83) + `accent-strong` icon/bar (4.70 / 8.34); the translucent accent fill is forbidden.

#### `/` and `?` global single-character shortcuts unmet (2.1.4)
- **Reviewer:** Accessibility · Keyboard
- **Location:** `EXPERIENCE.md:299, 304, 313, 365`
- **Note:** Suppressing shortcuts inside text fields is required but not sufficient: 2.1.4 needs an off/remap mechanism or focus-scoped activation, and the AA list omitted it.
- **Resolution:** Fixed — Settings → «Горячие клавиши» toggle (persisted) plus scoped activation; stated as AA evidence item 2.

#### No language markup: no `<html lang>`, no per-block `lang`
- **Reviewer:** Accessibility · Language/i18n
- **Location:** `EXPERIENCE.md:44, 204, 500`
- **Note:** 3.1.1 needs the page language to follow the RU/EN switch; 3.1.2 needs `lang` on every untranslated user block. Neither spine mentioned `lang`, and accessible names were hardcoded Russian.
- **Resolution:** Fixed — `document.documentElement.lang` follows the locale; user-content containers carry `lang`; all aria-label/alt/live strings are i18n keys with RU plural forms; AA evidence item 3.

#### Skeletons and stage-rail track invisible; blank under reduced motion
- **Reviewer:** Accessibility · Contrast/states
- **Location:** `DESIGN.md:432–436, 310, 733`; `EXPERIENCE.md:350`
- **Note:** `surface-muted` on `surface` is 1.13 / 1.08; on `bg` 1.06 / 1.16. With shimmer removed under reduced motion the region is empty, and forced-colors replaces the fill 1:1.
- **Resolution:** Fixed — 1 px `border-strong` outline on skeleton/track (`skeleton.border`, `stage-rail.track-border`, `progress-bar.track-border`) plus a forced-colors fallback; AA evidence item 9.

#### Text Spacing (1.4.12) unaddressed; fixed heights clip labels
- **Reviewer:** Accessibility · Forms/zoom
- **Location:** `DESIGN.md:342, 380–382, 178–189, 266–271`; `EXPERIENCE.md:360, 362`
- **Note:** 40 px input/tab heights, 32–52 px buttons and a 16 px count badge with 12 px mono text cannot contain two lines at 200 % or with user text-spacing overrides; no acceptance criterion existed.
- **Resolution:** Fixed — controls use `min-height`, label boxes have no `overflow:hidden`, text-spacing values are stated; AA evidence item 8 (Playwright at 390 px and 200 % zoom).

#### Toast token contradicts all three prose statements (6000ms vs 4 s)
- **Reviewer:** Rubric · Token completeness / Accessibility · Feedback
- **Location:** `DESIGN.md:428`; prose 765, 815; `EXPERIENCE.md:250`; `.memlog.md:27`
- **Note:** The frontmatter said 6000 ms while the prose said 4 s in two places and the memlog decision was 4 s; a consumer reading the token implements 6 s. Accessibility M1 is merged here: the same three-way lifetime, plus the PWA update toast losing its only action when it auto-hides.
- **Resolution:** Fixed — `components.toast.duration: 4000ms`; action toasts and errors persist; success/info `status`, errors `alert`; the update action is also in Settings.

#### Dark-twin resolution rule exists only as a YAML comment
- **Reviewer:** Rubric · Token completeness
- **Location:** `DESIGN.md:8 vs 541`
- **Note:** Base names hold light values and `-dark` twins are substitutions, but the rule lived in a comment; a mechanical extractor rendering the default dark theme got `#FFFFFF` surfaces and the light accent.
- **Resolution:** Fixed — Colors → Theme resolution: base = light, `-dark` substitution, dark default, System option; component tokens keep base names only.

#### Base controls have no visual spec anywhere
- **Reviewer:** Rubric · Component coverage / Accessibility · Forms/touch
- **Location:** `EXPERIENCE.md:253, 308, 231, 356, 254, 97`; `DESIGN.md:549`
- **Note:** Switch, Checkbox, Radio, Menu, Tooltip, Popover, Avatar and Banner/Alert had no Components subsection or token, so story-dev had to invent them. Accessibility M10 is merged here: the checkbox/radio/switch subset also needed target size, focus, checked colour and group naming.
- **Resolution:** Fixed — new tokens and Components subsections for all eight, plus WeekPulse; the accessibility states (focus, hit area, checked colour pair, group naming) are included.

#### Core composites have behaviour but no anatomy
- **Reviewer:** Rubric · Component coverage
- **Location:** `EXPERIENCE.md:93–104, 110, 212–221, 234–239`
- **Note:** Nav shell, breadcrumbs, project switcher, plan board, front-office chat, spec/AC list, memory results, escalation rows and the PWA prompt had behaviour but no base-component anatomy.
- **Resolution:** Fixed — Components → Compositions maps each composite to its base components, states and accessibility rules.

### Medium (25)

#### §5.5 (План) has no journey; E1–E4 have no beat
- **Reviewer:** Rubric · Flow coverage
- **Location:** `.agile/spec.md` §5.2, §5.5; `EXPERIENCE.md:235, 410`
- **Note:** No requirement line cited §5.5 and only E5 appeared in a flow; the plan board (≤10 tasks, `после #2` dependencies, drag forbidden) and E1–E4 had no narrative.
- **Resolution:** Fixed — new Flow 4 (owner reads the plan before work starts) and E1–E5 on one escalation card.

#### Six of 39 colour tokens are rgba(), not hex
- **Reviewer:** Rubric · Token completeness
- **Location:** `DESIGN.md:17–18, 20, 23, 49–50`; `design-md-spec.md:15`
- **Note:** A validating extractor types colour values as hex strings and rejects or drops `rgba()`.
- **Resolution:** Fixed — 8-digit hex: `#FFFFFFB8`, `#FFFFFF0D`, `#FFFFFF17`, `#FFFFFF5C`, `#0C16208C`, `#000000A6`.

#### Load-bearing layout values absent; 84 px ambiguity; dialog 480 vs 560
- **Reviewer:** Rubric · Token completeness
- **Location:** `DESIGN.md:666, 761, 409`; `EXPERIENCE.md:100, 120, 110, 231`
- **Note:** Top bar 56, bottom bar 64/84 with no statement whether 84 includes the inset, front-office 420, switcher 320, dialog 560 vs token 480.
- **Resolution:** Fixed — `top-bar-height`, `bottom-bar-height` 64 + `bottom-bar-height-safe` 84 (includes the 20 px inset), `front-office-width` 420, `project-switcher-width` 320, `dialog-sm`/`dialog-md` 560.

#### Motion timings disagree three ways
- **Reviewer:** Rubric · Token completeness
- **Location:** `DESIGN.md:702, 494, 777, 405`; `EXPERIENCE.md:337`
- **Note:** Palette slow 320 vs token 200; EXPERIENCE 200/120 vs sheet token 320.
- **Resolution:** Fixed — one Motion table (fast 120, base 200, slow 320, shimmer 2400, pulses 3100–4400, orb 4400); EXPERIENCE cites it.

#### Component tokens uneven; button variants lack typography/loading/motion
- **Reviewer:** Rubric · Token completeness
- **Location:** `DESIGN.md:191–200 vs 201–246`
- **Note:** Only `button-primary` carried font-size, font-weight, loading and motion; the other four variants omitted them.
- **Resolution:** Fixed — `inherits: button-primary` on secondary/ghost/danger/memory; prose states the inheritance.

#### Visual/behavioural split leaks both ways
- **Reviewer:** Rubric · Component coverage
- **Location:** `DESIGN.md:705–737`; `EXPERIENCE.md:97, 100, 123`
- **Note:** DESIGN-only components had no behaviour rows; EXPERIENCE specified nav fill, slot pill and bubble fill. Panel glass was never named in EXPERIENCE.
- **Resolution:** Partly fixed — new components carry anatomy + states + a11y; Panel glass is named in Compositions; the intentional split is unchanged and pure-visual behaviour rows are deferred.

#### Error-toast semantics conflict (role=alert vs role=status)
- **Reviewer:** Rubric · Component coverage
- **Location:** `DESIGN.md:765`; `EXPERIENCE.md:250, 358, 329`
- **Note:** Same component, opposite screen-reader behaviour; assertive was limited to forms in EXPERIENCE.
- **Resolution:** Fixed — global errors `alert`, success/info `status`; tokens `role-error` / `role-success-info` and matching prose.

#### State matrix missing rows for surfaces 15–17 and 24–27
- **Reviewer:** Rubric · State coverage
- **Location:** `EXPERIENCE.md:260–274 vs 74–86`
- **Note:** Participants, project settings, project runners, bell, «Ещё», confirmation and toasts had no rows; project sub-tabs did not state inheritance.
- **Resolution:** Fixed — State Patterns sentence: 15–17 inherit «Проект»; overlays 22 and 24–27 own loading/empty/error states.

#### Q16 degraded notification inbox has no degraded cell
- **Reviewer:** Rubric · State coverage
- **Location:** `EXPERIENCE.md:502, 271`
- **Note:** Q16 promised an inbox built from recent events and honestly labelled, but the row's Degraded cell was `—`.
- **Resolution:** Fixed — degraded cell with banner and copy; the degraded inbox is honest.

#### Token values duplicated between frontmatter and Components prose
- **Reviewer:** Rubric · Bloat & overspecification
- **Location:** `DESIGN.md:733 vs 306–340; 719–721 vs 178–200`
- **Note:** Stage rail, Buttons, Tabs and Sheet restated token values; the duplication had already produced the toast drift.
- **Resolution:** Fixed for the named offenders — Stage rail, Buttons, Tabs, Sheet, Dialog, Badge, Skeleton, List row, Data table, Input, Card, Progress bar, Empty state, Command palette and Bell reference `{components.*}` / `{spacing.*}`; a few illustrative constants remain.

#### Provenance chain not durable (gitignored spec, scratch .working)
- **Reviewer:** Rubric · Inheritance discipline
- **Location:** `EXPERIENCE.md:17`; `.gitignore:6`; 6–7
- **Note:** Sources resolved only in this workspace; `.agile/spec.md` is gitignored and `_bmad-output/` is untracked.
- **Resolution:** Fixed — EXPERIENCE “Источники” and the frontmatter note pin the spec at `f5006b9`; DESIGN provenance is pinned to the same commit. The spec itself is still gitignored, so the chain is documented, not self-contained.

#### Glossary diverges from the ticket's §17
- **Reviewer:** Rubric · Inheritance discipline
- **Location:** `EXPERIENCE.md:179–180, 190`
- **Note:** The interface splits Intent into unit vs statement and renames FO to «Фронт-офис» without mapping.
- **Resolution:** Fixed — terminology mapping (`FO` → «Фронт-офис», Intent → «Интент», intent statement → «Намерение») and “Сопоставление со спекой §17”.

#### Component names cannot be joined across the pair
- **Reviewer:** Rubric · Inheritance discipline
- **Location:** `EXPERIENCE.md` Component Patterns vs `DESIGN.md` Components
- **Note:** DESIGN headings are English, EXPERIENCE rows Russian; a name-matching extractor got 0/19.
- **Resolution:** Fixed — an `EN key` column in every Component Patterns table plus the DESIGN Component keys table.

#### RBAC incomplete and partly contradictory
- **Reviewer:** Rubric · Inheritance discipline
- **Location:** `EXPERIENCE.md:39, 40, 237`; `docs/development/web-ui.md`
- **Note:** Admin user management and runner rename/delete/rotate/revoke were not covered; `web-ui.md` delegates user management to Pocket ID.
- **Resolution:** Fixed — roles table plus action × role matrix covering accept/rework, members/settings, runner tokens, rename/delete/rotate/revoke, with Pocket ID delegation recorded.

#### Offline/reconnect/degraded/stale transitions have no announcement
- **Reviewer:** Accessibility · Screen readers/4.1.3
- **Location:** `EXPERIENCE.md:280, 281, 283, 269–271, 290, 266`
- **Note:** These are 4.1.3 status messages; a screen-reader user keeps reading stale data with no notice.
- **Resolution:** Fixed — one polite connectivity/mode region with terse templates; banners `role=status`; AA evidence item 4.

#### 5 s aria-live throttle can swallow the escalation
- **Reviewer:** Accessibility · Screen readers
- **Location:** `EXPERIENCE.md:329`; `DESIGN.md:729, 733`
- **Note:** One throttled region lets a job tick suppress or coalesce “Нужен ответ: {вопрос}”.
- **Resolution:** Fixed — three regions: progress throttled ≤1/5 s, escalation unthrottled, connectivity separate; action failures `alert` in context.

#### Command palette Tab behaviour self-contradictory
- **Reviewer:** Accessibility · Keyboard
- **Location:** `EXPERIENCE.md:116 vs DESIGN.md:777`
- **Note:** One says Tab closes the palette, the other says focus trap; both cannot be true, and Tab would become destructive.
- **Resolution:** Fixed — Tab stays between input and footer and does not close; Esc closes and returns focus.

#### Row activation contradicts itself; one-link row vs per-row menu
- **Reviewer:** Accessibility · Keyboard/touch
- **Location:** `DESIGN.md:753, 749, 721`; `EXPERIENCE.md:246, 228, 254`
- **Note:** A row that is one link cannot contain a menu button without a nested interactive in a link or a stretched overlay swallowing pointer events.
- **Resolution:** Fixed — title link + stretched link + sibling 44×44 menu with a documented `pointer-events` exception; tables have no row click.

#### Mandatory sheet close button missing from «Ещё» and Sheet anatomy
- **Reviewer:** Accessibility · Touch/motor
- **Location:** `EXPERIENCE.md:322, 220`; `DESIGN.md:757`
- **Note:** On touch-only phones Esc does not exist; «Ещё» could only be closed by gesture, contrary to the contract's own rule and 2.5.7.
- **Resolution:** Fixed — 44×44 «Закрыть» icon button in every sheet header, including «Ещё» and the answer sheet; tokens `close-size`.

#### Orb is decoration but is the front-office trigger
- **Reviewer:** Accessibility · Screen readers
- **Location:** `EXPERIENCE.md:357, 82, 120, 115`; `DESIGN.md:709`
- **Note:** A focusable control with `aria-hidden` content and no name is unreachable; if the orb is not a control, the rail has no visible trigger.
- **Resolution:** Fixed — decorative orb `aria-hidden`, always paired with text status; separate 44 px trigger with `aria-label="Открыть фронт-офис"`.

#### Mobile counters degrade to colour-only dots
- **Reviewer:** Accessibility · Screen readers/1.4.1
- **Location:** `EXPERIENCE.md:100 vs 93, 214`
- **Note:** Slot labels are static, so new/unread is conveyed only by a 5–6 px dot; 1.4.1 and the dot+word rule are violated.
- **Resolution:** Fixed — accessible names include state/count; counters use one `99+` cap; changes are announced through the status region.

#### Badge contrast proven only on plain surface; tinted-card composite fails 4.44
- **Reviewer:** Accessibility · Contrast
- **Location:** `DESIGN.md:725, 281–288, 256–257, 713`
- **Note:** `warning` on a 7 % warning badge over an 8 % warning-tinted card = 4.44 light; mint over live tint = 4.51, a 0.01 margin.
- **Resolution:** Fixed — a badge inside a tinted card is neutral `text-muted` on `surface-muted` (5.48 / 8.13) plus a semantic dot; semantic text on tint is forbidden.

#### Focus obscured by the 56 px sticky top bar not accounted for
- **Reviewer:** Accessibility · Keyboard/2.4.11
- **Location:** `DESIGN.md:666`; `EXPERIENCE.md:355`
- **Note:** Only `scroll-padding-bottom` was specified; Tab/End/anchor navigation can park the focus ring behind the sticky header.
- **Resolution:** Fixed — `scroll-padding-top` = header + `env(safe-area-inset-top)` + ring offset; AA evidence item 6.

#### PWA update flow has no focus/scroll restoration; guard covers only the answer form
- **Reviewer:** Accessibility · PWA
- **Location:** `EXPERIENCE.md:284, 424, 336`
- **Note:** After a service-worker reload focus resets and scroll is lost; dialogs, sheets, palette and unsaved settings could be destroyed.
- **Resolution:** Fixed — defer the update for any dirty form/modal; restore focus and scroll; persistent “Доступно обновление” in Settings; AA evidence item 13.

#### `accent` on `surface-muted` is 2.97:1 for indicators
- **Reviewer:** Accessibility · Contrast
- **Location:** `DESIGN.md:390, 520–524, 297–299, 614`
- **Note:** The focus token was fixed for this surface, but the tab indicator, progress fill end and status dot were not re-checked.
- **Resolution:** Fixed — `accent-strong` for 2 px indicators/fills on muted surfaces; contrast rows `accent`/`surface-muted` (fail) and `accent-strong`/`surface-muted` added.

### Low (16)

#### Flow 1 cites notifications to §10, which never mentions notifications
- **Reviewer:** Rubric · Flow coverage
- **Location:** `EXPERIENCE.md:372`
- **Note:** The channel decision is in the memlog, not spec §10.
- **Resolution:** Fixed — Flow 1 cites `memlog: notification channels`.

#### Four EXPERIENCE refs target token groups, not leaves
- **Reviewer:** Rubric · Token completeness
- **Location:** `EXPERIENCE.md:23, 100, 129, 200`
- **Note:** `{typography.body-sm}`, `{typography.label}`, `{components.badge}`, `{typography.mono-sm}` resolve to objects.
- **Resolution:** Fixed — leaf paths (`.fontSize` etc.); the final EXPERIENCE has 0 group-level refs. The alias-token decision remains a low token-layer note.

#### Eight component tokens hold prose rather than values
- **Reviewer:** Rubric · Token completeness
- **Location:** `DESIGN.md:429, 518, 407, 418, 305, 177, 435, 199`
- **Note:** Values like “persistent until dismissed”, “object radius + 2px”, “static surface-muted, no shimmer” are not CSS values.
- **Resolution:** Partly fixed — toast values moved to timing values + `note:`; reduced-motion/focus-radius tokens remain descriptive by design; moving them to `note:` is mechanical follow-up.

#### Palette empty state has two different strings
- **Reviewer:** Rubric · Component coverage
- **Location:** `DESIGN.md:777 vs EXPERIENCE.md:116`
- **Note:** Two strings for the same state; microcopy should live in one place.
- **Resolution:** Fixed — one string, microcopy referenced to EXPERIENCE.

#### Notifications inbox mapped to frame 06, which is settings
- **Reviewer:** Rubric · Visual reference coverage
- **Location:** `EXPERIENCE.md:452, 460`
- **Note:** Frame 06 is notification settings (channels, quiet hours, push); the inbox is spine-only, and the frame was claimed twice.
- **Resolution:** Fixed — frame 06 = notification settings; `/notifications` inbox marked spine-only.

#### Mock references lumped; conflict rule stated twice
- **Reviewer:** Rubric · Visual reference coverage
- **Location:** `DESIGN.md:537, 539`; `EXPERIENCE.md:27`
- **Note:** DESIGN lists all six files in one sentence; the spines-win rule appears in both files.
- **Resolution:** Partly fixed — frame 06 corrected and the conflict rule is stated once (EXPERIENCE references DESIGN); per-section inline linking of all six mocks is editorial and not expanded.

#### Two appendix sections restate decisions / change history
- **Reviewer:** Rubric · Bloat & overspecification
- **Location:** `DESIGN.md:606–617, 808–823`
- **Note:** The contrast rationale and Assumptions restate inline decisions; ~40 lines a consumer reads to learn nothing new.
- **Resolution:** Partly fixed — “Assumptions” renamed “Decisions & open assumptions”; the contrast rationale stays as the AA evidence log, so it is no longer pure history.

#### Invented constants presented as sourced, untagged
- **Reviewer:** Rubric · Inheritance discipline
- **Location:** `EXPERIENCE.md:230, 289, 122, 239, 115, 238, 426, 237`
- **Note:** 30-min expiry, 32 KB message limit, 150/250 ms debounce, 12/50 results, quiet hours 22:00–08:00 and 45 s offline were untagged.
- **Resolution:** Fixed — `[ASSUMPTION]` tags at debounce/limits, expiry, offline, quiet hours and palette 50; the 32 KB limit was replaced by 20 000 chars.

#### Two titles overpromise (Assumptions; Open questions)
- **Reviewer:** Rubric · Shape fit
- **Location:** `DESIGN.md:808`; `EXPERIENCE.md:463–502`
- **Note:** Assumptions were already inline; Open questions contained no open questions.
- **Resolution:** Fixed — “Decisions & open assumptions” and “Decisions & gaps”.

#### `text-faint` has no headroom; glass claim tests the wrong worst case
- **Reviewer:** Accessibility · Contrast
- **Location:** `DESIGN.md:604, 582, 677`
- **Note:** `text-faint` on `surface-muted` = 4.52 light; on dark glass over `surface-muted` = 4.36; the sticky top bar is glass over content, contradicting “never over cards”.
- **Resolution:** Fixed — glass only over `bg`/gradient, sticky bars opaque; `text-faint` on glass over muted forbidden; contrast rows added.

#### Accessibility floor requires a text alternative for an undefined chart
- **Reviewer:** Accessibility · States/SR
- **Location:** `EXPERIENCE.md:359`
- **Note:** A requirement with no referent is untestable and will be skipped.
- **Resolution:** Fixed — WeekPulse component with `role=img`, `aria-label`, sr-only table and “Показать таблицей”.

#### Component tokens use raw rgba()/cubic-bezier literals
- **Reviewer:** Accessibility · Conventions
- **Location:** `DESIGN.md:562 vs 181–182, 263, 136–141`; `AGENTS.md:56`
- **Note:** Button border, inner highlight and elevation shadows use literals, contradicting the color-mix derivation rule and the repo token convention.
- **Resolution:** Partly fixed — six colour tokens and button/panel alpha values are 8-digit hex; shadow strings and the orb gradient remain effect values, and promoting every shadow stop is deferred.

#### Counter caps disagree (9+ vs 99+); label-in-name edge
- **Reviewer:** Accessibility · i18n/SR
- **Location:** `DESIGN.md:725, 781, 822`; `EXPERIENCE.md:93`
- **Note:** Bell caps at 9+, nav at 99+, while the accessible name carries the exact number; two caps mean two pluralisation keys.
- **Resolution:** Fixed — one `99+` cap for nav and bell; content width; `aria-label` includes the visible string.

#### Pull-to-refresh path gesture has no visible single-pointer alternative
- **Reviewer:** Accessibility · Touch/2.5.1
- **Location:** `EXPERIENCE.md:324, 264–272`
- **Note:** Refresh is a convenience, not essential, so 2.5.1 requires a single-pointer alternative on stale lists.
- **Resolution:** Fixed — «Обновить» on stale/offline root lists; the gesture is an optional enhancement.

#### Indefinite ambient pulses have no in-product off switch
- **Reviewer:** Accessibility · Motion/2.2.2
- **Location:** `DESIGN.md:702, 709, 729`
- **Note:** `prefers-reduced-motion` is the only control; the landing orb is decorative and the status pulses are essential, but there was no page-level switch.
- **Resolution:** Fixed — Settings → «Анимация» (persisted); landing orb static unless enabled; status pulses stay as essential indicators with a static fallback.

#### Menus declare aria-haspopup but not aria-expanded; focus return unspecified
- **Reviewer:** Accessibility · SR/keyboard
- **Location:** `EXPERIENCE.md:254, 110, 220`
- **Note:** Without `aria-expanded` a screen-reader user cannot tell whether the menu is open; closing a popover could strand focus.
- **Resolution:** Fixed — `aria-expanded` + `aria-controls` on every disclosure/menu trigger; closing any popover returns focus to its trigger.

## Reviewer sections

### Rubric walker

**Source:** `review-rubric.md`

Reviewed the pair as the contract for architecture and story-dev. Mechanical coverage: 424 body token references (316 unique) resolve, all stated contrast pairs recompute, the canonical DESIGN order and EXPERIENCE defaults are intact, and the journeys are real. Before fixes the pair was not cleanly source-extractable: the mobile scope contradicted three sources, the dark-twin rule lived in a YAML comment, and the shell, plan board and front office had no component-level visual spec.

**Counts:** 1 critical, 4 high, 14 medium, 9 low. **Original walk verdicts:** Flow coverage adequate; Token completeness adequate; Component coverage thin; State coverage adequate; Visual reference coverage adequate; Bloat & overspecification adequate; Inheritance discipline thin; Shape fit strong. **Post-resolution:** Token completeness strong, Component coverage strong, Inheritance discipline adequate — the remaining inheritance gap is the spec/AGENTS amendment in increment 0.

### Accessibility review

**Source:** `review-accessibility.md`

**Verdict before fixes: not approvable as WCAG 2.2 AA — approve the direction, block the conformance claim.** The token-level contrast work was strong: all 18 originally documented rows (36 theme pairs) recomputed within ±0.03 and the five fixes were real. What failed was everything the token table did not enumerate — composed surfaces (accent fills with alpha, tinted cards, glass, skeletons, the rail track), four unmentioned AA criteria (2.1.4, 3.1.2, 1.4.12, 2.4.11) and status announcements outside toasts and forms (4.1.3).

**Counts raised:** 1 critical, 6 high, 13 medium, 7 low. In the consolidated list, M1 (toast) and M10 (switch/checkbox) are merged into the corresponding High findings — the same root cause at the higher severity — leaving 11 of the 13 mediums as standalone cards. After the resolution pass the claim is a plan: DESIGN carries the contrast annex and EXPERIENCE carries 14 testable AA acceptance items, each a test that fails on regression. The remaining accessibility work is implementation evidence, not contract text.

### Feasibility review

**Source:** `review-feasibility.md`

**Verdict: conditionally feasible — buildable as a multi-increment product change, not one UI overhaul.** The visual/behavioural shell fits the existing stack: React 19.3, TanStack Router 1.170, TanStack Query 5.108, react-i18next 18, CSS tokens, `openapi-fetch`, Vite 7; nested layouts, `validateSearch`, `HeadContent`, `scrollRestoration`, the optimistic escalation answer and SSE reconnect/backoff already exist. The contract as a whole is a product expansion — Today, global intents, notifications over four channels, PWA/offline, palette search and first-class mobile — and five domains do not exist in the API/DB today (Today/inbox aggregation, the notification read model and delivery, chat history + spec versions, AC/DoD completion status, and user/project settings).

**Counts:** 5 critical, 8 high, 6 medium, 3 low. **Recommendation:** approve increments 0–3 (scope decision, shell/IA, read-model APIs, Today/Intents/Intent workspace); defer the later increments — memory, in-app notifications, channels/settings, PWA/offline and palette/hardening (4–8) — until the unresolved product decisions and the notification threat model settle. Phase 1 = increments 0–3 recommended; increments 0–8 total.

The five criticals: (1) the mobile scope contradiction — C1, merged into the Critical findings; (2) the notification subsystem missing end-to-end (no tables, contracts, routes, config or dependencies); (3) Today and the global Intents list have no read model; (4) the acceptance card cannot show truthful AC/DoD status because `requirements`/`dod_rows` are inserted but never updated; (5) realtime is project-scoped and ephemeral while the new shell is global. The last four are implementation gaps, tracked as increments 1–7, not UX-contract contradictions.

The eight highs: router/auth split absent; front-office history not persisted; PWA infrastructure absent with CSP conflicts; accessibility primitives and test harness absent; runner surfaces lack fields/scope; profile/settings read-only and the theme model contradicts the dark default; notification security/privacy unspecified; secondary read-model gaps (spec versions, memory claims, palette search, project settings). All are deferred to the implementation increments; none changes the approved direction.

### Resolutions summary

**Changed in the final docs.** Theme resolution is explicit (base = light, `-dark` substitution, dark default, System option), and the six `rgba()` colour tokens are 8-digit hex. The toast is `4000ms`, action/error toasts persist, errors are `alert` and success/info are `status`. Active navigation is `surface-muted` + `text` + `accent-strong` bar/icon; the user bubble is solid `accent` + `accent-contrast`. New controls (Switch, Checkbox/Radio, Menu, Tooltip, Popover, Avatar, Banner/Alert, WeekPulse) and a Compositions table give the shell, plan board and front office anatomy. The live regions split into progress (≤1/5 s), escalation (unthrottled) and connectivity/mode; `lang` follows the locale and user content carries its own `lang`; the AA evidence is a 14-item plan plus DESIGN's contrast annex. Also landed: one motion table, the 56/64/84/420/320/560 layout tokens, the `99+` cap, a 44×44 close on every sheet, `scroll-padding-top`, neutral badges on tints, skeleton/track outlines, the glass rule, state inheritance, frame-06 correction, provenance/glossary/component keys/RBAC, the 20 000-character message limit and the static v1 landing.

**Deferred to implementation / residual.** (1) The AGENTS/spec amendment — increment 0. (2) The notification/PWA backend and read models — increments 1–7. (3) Raw shadow literals and full token promotion (L3 partial). (4) Group-level refs / alias-token decision — the four EXPERIENCE references are now leaf paths, so the only residual is whether to introduce alias tokens (low). (5) Behaviour rows for purely visual primitives (Card, Panel glass, Buttons, Progress bar, Logo), kept in DESIGN/Compositions by design to avoid duplicating the split the rubric called out. The 32 KB→20 000-character alignment, spec versions, graph `?focus=`, the test/route rewrite and the mobile/PWA spikes are also implementation work.

## Reviewer files

- `review-rubric.md` — rubric walker, eight categories, 1 critical / 4 high / 14 medium / 9 low.
- `review-accessibility.md` — WCAG 2.2 AA lens, contrast tables and 14 acceptance additions, 1 critical / 6 high / 13 medium / 7 low.
- `review-feasibility.md` — implementation feasibility, API/DB/contracts gaps, increments 0–8, 5 critical / 8 high / 6 medium / 3 low.
- `resolution-design.md` — DESIGN-side fixes, contrast recomputation and deferred token work.
- `resolution-experience.md` — EXPERIENCE-side fixes, token validation and deferred behaviour work.
- `.memlog.md` — decision log; the 2026-11-27 human decision on mobile scope and the reconciled facts (1200, 56, 84, 4 s).

## Mechanical notes

- **Consolidated counts:** 1 critical / 10 high / 25 medium / 16 low. Reviewer counts are 1/4/14/9 (rubric), 1/6/13/7 (accessibility) and 5/8/6/3 (feasibility); C1 is merged from all three reviews, and M1/M10 are merged into their High cards.
- **Token resolution:** the final DESIGN has 424 body references / 316 unique / 0 unresolved; EXPERIENCE has 22 unique references (52 occurrences), 0 missing, 0 group-level after the leaf-path fix.
- **Contrast:** all 18 originally documented rows (36 theme pairs) recompute within ±0.03; the annex adds the new composites (active nav, the solid bubble, `accent-strong` on muted, skeleton/track, badge on tint and glass).
- **Stale cross-refs removed:** the `0.075/0.14` mock note, the non-existent “this table” pointer, `6000`, `1280`, `520 px`, `32 КБ` and `9+` (only `99+` remains).
- **Internal consistency:** radii use the token scale only, the wordmark has a 16 px compact token, and the project avatar uses `rounded.sm`.
- **Frontmatter:** YAML parses (39 colours, 25 spacing keys, 51 component groups); `updated` is a quoted string in both spines; `status: draft` is retained pending human approval.
- **Component count:** 33 keys = 31 components + 2 token groups; the 19 prose-spec'd components are joined by the eight base controls and WeekPulse.
- **Sources:** all 13 paths resolve today; `.agile/spec.md` is gitignored and `_bmad-output/` is untracked, so provenance is documented rather than self-contained.
- **Mocks:** all six files exist and are referenced, none orphaned; frame 06 is notification settings and the inbox is spine-only.
- **No TBD/TODO/placeholder** remains; assumptions are tagged `[ASSUMPTION]`, including the new debounce/expiry/offline/quiet-hours constants.
- **AA evidence:** 14 acceptance items in EXPERIENCE; DESIGN's contrast annex is the measurement half. The claim is a plan, not a badge.

---

- **DESIGN.md:** `/root/projects/intentra/_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md`
- **EXPERIENCE.md:** `/root/projects/intentra/_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md`
- **Rubric:** `/root/projects/intentra/_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/review-rubric.md`
- **Generated:** `2026-11-27T17:10:00+03:00`
