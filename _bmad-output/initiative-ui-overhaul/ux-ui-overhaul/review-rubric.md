# Spine Pair Review — Intentra

## Overall verdict

The pair is a disciplined, unusually concrete contract: token references resolve (265/265), all 36 stated contrast pairs recompute exactly, the canonical DESIGN order and the EXPERIENCE defaults are intact, and the three journeys are real. It is **not yet cleanly source-extractable**: the mobile scope contradicts three named sources without recording the supersession, the light/dark twin resolution lives only in a YAML comment (the default theme would resolve to light values), and the controls and surfaces that make up the shell, the plan board and the front office have no component-level visual spec. Fix the critical and high findings and this is a strong pair.

## 1. Flow coverage — adequate

Extracted `.agile/spec.md` §5.1–5.7 and the three journeys. Each has a named protagonist with project role, seven numbered steps, an explicit `**Кульминация:**` beat, and an `Ошибка:` failure paragraph; requirement citations sit in the flow preamble (`EXPERIENCE.md:372`, `386`, `400`). The front-office batch limit (≤3 questions, §5.1) is walked correctly in Flow 2.

### Findings

- **[medium]** `.agile/spec.md` **§5.5 (План) has no journey**. No requirement line cites §5.5 (`EXPERIENCE.md:372`, `386`, `400`); the plan board (≤10 build-задач, `после #2` dependencies, drag forbidden) exists only as a table row (`EXPERIENCE.md:235`). The escalation classes **E1–E4** also have no beat — only E5 appears, in Flow 3 (`EXPERIENCE.md:410`). (`.agile/spec.md` §5.2, §5.5). *Fix:* add a fourth flow (owner opens «План», reads dependency and status, reworks a build task) or a plan beat inside Flow 2/3, and state that E1–E4 reuse the same card.
- **[low]** Flow 1 cites notifications to `§10`, but `.agile/spec.md` §10 (UI) never mentions notifications; the channel decision is in the memlog. (`EXPERIENCE.md:372`). *Fix:* cite `(memlog: notification channels)` or the events section.

## 2. Token completeness — adequate

Parsed 473 leaf token paths (39 colors, 8 type roles, 6 radii, 17 spacing keys). Resolved 31 DESIGN body references, 30 EXPERIENCE body references (19 unique) and 204 references inside component values: **0 unresolved**, 4 group-level (below). Recomputed all 36 contrast pairs from the stated values: every one matches to ≤0.01. The reconciled facts (1200, 56, 4 s, sheet <768) hold everywhere except the toast duration token. Spot-checked unstated pairs used by components: `text-muted`/`surface` 6.18/8.74, `text-faint`/`surface` 5.09/5.35 — all pass.

### Findings

- **[high]** The toast token contradicts all three prose statements. `components.toast.duration: '6000ms'` (`DESIGN.md:428`) vs «авто-скрытие 4 s» (`DESIGN.md:765`), «[ASSUMPTION] Toast: 4 s» (`DESIGN.md:815`) and «4 с» (`EXPERIENCE.md:250`); the reconciled decision in `.memlog.md:27` is 4 s. A consumer reading the frontmatter implements 6 s. *Fix:* `duration: '4000ms'`.
- **[high]** The dark-twin resolution rule exists only as a YAML comment: «База = светлая тема; суффикс `-dark` = тёмная» (`DESIGN.md:8`), while the body says dark is the product default (`DESIGN.md:541`). Every component token references base names only — `card.background: '{colors.surface}'` (`DESIGN.md:248`), `button-primary.background: '{colors.accent}'` (`DESIGN.md:179`). A mechanical extractor rendering the default (dark) theme gets `#FFFFFF` surfaces and the light accent; nothing in the body says to substitute `-dark`. *Fix:* state the resolution rule in a Theme subsection and/or emit explicit per-theme values in the component tokens.
- **[medium]** Six of 39 color tokens are `rgba()`, not hex: `surface-glass`, `surface-glass-dark` (`DESIGN.md:17-18`), `border-dark` (`20`), `border-strong-dark` (`23`), `overlay`, `overlay-dark` (`49-50`). `design-md-spec.md:15` types color values as hex strings, so a validating extractor rejects or drops them. *Fix:* 8-digit hex (`#FFFFFFB8`, `#FFFFFF17`, `#FFFFFF5C`, `#0C16208C`, `#000000A6`) or a documented typed exception.
- **[medium]** Load-bearing layout values are absent from the token table: top bar 56 px (`DESIGN.md:666`), bottom-bar base 64 px (`EXPERIENCE.md:100`) vs `bottom-bar-height: 84px` (`DESIGN.md:130`) with no statement whether safe-area is included (implementing both yields 104 px), front-office drawer 420 px (`EXPERIENCE.md:120`), project-switcher popover 320 px (`EXPERIENCE.md:110`), and dialog `md` 560 px (`DESIGN.md:761`, `EXPERIENCE.md:231`) vs the token's 480 (`DESIGN.md:409`). *Fix:* add `top-bar-height`, `front-office-width`, `project-switcher-width`, `dialog-md`, and define whether the 84 includes the 20 px inset.
- **[medium]** Motion timings disagree three ways: DESIGN's motion bullet puts «палитра» in slow 320 ms (`DESIGN.md:702`), but the palette token and section say `enter: '200ms'` (`DESIGN.md:494`, `777`), and EXPERIENCE says «Шторки/листы: 200 мс слайд + fade; палитра/поповеры/тосты — 120 мс fade» (`EXPERIENCE.md:337`) while the sheet token is `enter: '320ms'` (`DESIGN.md:405`). *Fix:* one transition table in DESIGN; EXPERIENCE cites it instead of restating.
- **[medium]** Component tokens are uneven: only `button-primary` carries `font-size`, `font-weight`, `loading` and `motion` (`DESIGN.md:191-200`); `button-secondary`, `button-ghost`, `button-danger`, `button-memory` omit all four (`DESIGN.md:201-246`), so the 13/600 label and the loading arc exist only in prose. *Fix:* add the keys or state `inherits: button-primary`.
- **[low]** Four EXPERIENCE references target token groups, not leaves: `{typography.body-sm}` (`EXPERIENCE.md:23`), `{typography.label}` (`100`), `{components.badge}` (`129`), `{typography.mono-sm}` (`200`). A strict resolver returns an object, not a value. *Fix:* use leaf paths (`{typography.body-sm.fontSize}`) or define alias tokens.
- **[low]** Eight component tokens hold prose rather than values: `toast.error-duration: 'persistent until dismissed'` (`DESIGN.md:429`), `focus-ring.radius: 'object radius + 2px'` (`518`), `sheet/dialog/status-dot/orb.reduced-motion` (`407`, `418`, `305`, `177`), `skeleton.reduce` (`435`), `button-primary.loading` (`199`). *Fix:* move the guidance to a `note:` field and keep the token a CSS value.

## 3. Component coverage — thin

Enumerated 19 `DESIGN.md.Components` subsections, 33 component keys (two are token groups), and 31 EXPERIENCE `Component Patterns` rows, in both directions. The base set (buttons, card, badge, dot, rail, input, tabs, table, sheet, dialog, toast, skeleton, empty, palette, bell) is specified well in DESIGN, and the behavioural rows are substantive.

### Findings

- **[high]** Base controls have no visual spec anywhere: **Switch** (`role="switch"`, `EXPERIENCE.md:253`, `308`; the approved mock already renders one — `mockups/pulse-mobile.html`, «Тихие часы»), **Checkbox** and **Radio** (`EXPERIENCE.md:231`, `308`, `356`; only the word «чекбоксов» in `DESIGN.md:549`), **Menu** (`role="menu"`, `EXPERIENCE.md:254`), **Tooltip** (`DESIGN.md:679`, layer 60; `EXPERIENCE.md:97`), **Popover** (only the bell's 360 px, `DESIGN.md:511`), **Avatar** (one sentence in Shapes, `DESIGN.md:694`), **Banner/Alert** (all the offline/SSE/degraded banners, `EXPERIENCE.md:280-293`). None has a Components subsection or a token, so story-dev must invent their appearance. *Fix:* spec them (anatomy, states, tokens) or declare them explicit compositions of existing components.
- **[high]** Core composites have behaviour but no anatomy: nav shell (sidebar item, rail icon, bottom-bar slot, counters), breadcrumbs, project switcher, plan board, front-office chat, spec/AC list, memory results, escalation option rows, PWA prompt (`EXPERIENCE.md:93-104`, `110`, `212-221`, `234-239`). *Fix:* add anatomy to `DESIGN.md.Components`, or one composition line per composite naming its base components.
- **[medium]** The visual/behavioural split leaks both ways. DESIGN-only components have no behavioural row — **Card**, **Panel glass**, **Buttons**, **Progress bar**, **Logo/orb** (`DESIGN.md:705-737`) — and `panel-glass` is never named in EXPERIENCE at all, so no surface says it gets glass. Conversely EXPERIENCE specifies visuals: nav active «заливка `{colors.accent}` с прозрачностью плюс левая полоска» (`EXPERIENCE.md:97`), active slot pill (`100`), chat bubble fill (`123`). *Fix:* add behaviour rows for the DESIGN components; move the visual rules into DESIGN.
- **[medium]** Error-toast semantics conflict. DESIGN: an error toast is `role="alert"`, «ошибки — assertive» (`DESIGN.md:765`). EXPERIENCE: toasts are `role="status"` (`EXPERIENCE.md:250`, `358`) and assertive is «только в форме, не глобально» (`329`). Same component, opposite screen-reader behaviour. *Fix:* choose one policy (global errors `role="alert"`, everything else `role="status"`) and use it in both.
- **[low]** The palette empty state has two different strings: «Ничего не нашлось — попробуйте другими словами» (`DESIGN.md:777`) vs «Ничего не нашлось. Начните с названия интента или проекта.» (`EXPERIENCE.md:116`). *Fix:* keep microcopy in EXPERIENCE and reference it, or make the strings identical.

## 4. State coverage — adequate

Walked all 27 IA surfaces against the 13-row `surface × state` matrix plus 14 global states. All 13 state classes required by `finalize-brief.md` («States to cover») are present, and the per-surface empty/offline/read-only cells are concrete, not placeholders.

### Findings

- **[medium]** The matrix has no row for IA surfaces **15 Участники**, **16 Настройки проекта**, **17 Раннеры проекта**, **24 Колокол**, **25 «Ещё»**, **26 Подтверждение**, **27 Тосты** (`EXPERIENCE.md:260-274` vs the map at `74-86`). 15–17 are substantive RBAC/form surfaces, not overlays, and «Проект» does not state that its sub-tabs inherit its states. *Fix:* add the rows, or one explicit inheritance sentence for project sub-surfaces and overlays.
- **[medium]** Q16 promises a degraded notification inbox («строится из последних событий и честно это подписывает», `EXPERIENCE.md:502`), but the «Уведомления» row has `—` under Degraded (`EXPERIENCE.md:271`). *Fix:* add the degraded cell with its banner and copy.

## 5. Visual reference coverage — adequate

All six files in `mockups/` are referenced somewhere in both spines and none is orphaned. Checked the surface→frame map against the mock HTML: desktop has 3 frames (landing, dashboard, intent), mobile has 6 phones (landing, today, intent, escalation, runners, notification settings).

### Findings

- **[low]** The Mock coverage table maps the **«Уведомления» inbox** row to `pulse-mobile.html` кадр 06, but frame 06 is notification **settings** — «Каналы», «Тихие часы 22:00–08:00», push permission (`EXPERIENCE.md:452`); the same frame is also claimed by «Настройки, профиль, PWA/push» (`460`). The inbox itself is spine-only. *Fix:* move frame 06 to Settings and mark the inbox spine-only.
- **[low]** References are lumped rather than inline: DESIGN lists all six files in one Brand & Style sentence and names no individual surface for the four PNGs (`DESIGN.md:537`); only three PNGs recur inline (`733`, `757`). The conflict rule is stated twice, although the brief asks once: `DESIGN.md:539` and `EXPERIENCE.md:27`. *Fix:* link each mock at the section it illustrates and state the rule once.

## 6. Bloat & overspecification — adequate

Scanned for duplicated values, ticket restatement, prose that a table would carry, and sections no consumer would read. DESIGN's editorial voice is appropriate; EXPERIENCE stays behavioural (the visual leaks are counted in §3). The ticket restatement is limited to one orientation paragraph (`EXPERIENCE.md:31`).

### Findings

- **[medium]** Token values are duplicated between frontmatter and Components prose: Stage rail restates node 20/16, track 2, gap 8 and the node colours (`DESIGN.md:733` vs `306-340`); Buttons restates 32/40/46/44/52 and paddings (`DESIGN.md:719-721` vs `178-200`); Tabs and Sheet do the same. This duplication already produced the toast drift — two sources, two values. *Fix:* prose references `{components.stage-rail.node}` etc.; keep one numeric source.
- **[low]** Two appendix sections restate decisions already made inline and read as change history: «Contrast: fixes and rationale» (`DESIGN.md:606-617`) and «Assumptions» (`DESIGN.md:808-823`), which repeats the inline `[ASSUMPTION]` markers. Not wrong, but ~40 lines a consumer reads to learn nothing new. *Fix:* keep the decisions; move the rationale/history to git or the memlog.

## 7. Inheritance discipline — thin

Checked all 13 `sources` (they resolve in this workspace), every `§` citation (all numbers exist, but the notifications one points at the wrong section — §1), the interface glossary against `.agile/spec.md` §17 and the role table against `docs/development/web-ui.md`.

### Findings

- **[critical]** Mobile scope contradicts three named sources without recording the supersession. EXPERIENCE asserts «Телефон — первоклассная поверхность с полным паритетом, не режим просмотра» (`EXPERIENCE.md:25`), but `sources` includes `.working/directions-brief.md`: «Desktop web SPA only (no mobile v1)» (line 23), `.agile/spec.md` §10: «мобильный — read-only» (line 522), and `AGENTS.md`: «do not add a mobile UI (out of scope for v1)» (line 57). The overriding decision exists only in `.memlog.md:16`. A story-dev or coding agent following the repo guide builds the opposite of the mobile column in the surface map. *Fix:* add a short «Supersedes» note naming the memlog decision and mark those source lines stale.
- **[medium]** The provenance chain is not durable: `sources` points at `.agile/spec.md` (`EXPERIENCE.md:17`), which is gitignored (`.gitignore:6`), and at `.working/*` (`6-7`), which is scratch. It resolves only in this workspace. *Fix:* commit the spec (or a frozen copy) and/or inline the § citations with a source commit/date.
- **[medium]** The glossary diverges from the ticket. `.agile/spec.md` §17 defines «Intent — намерение, единица работы»; the interface glossary splits it into «Интент | Intent» (unit) and «Намерение | Intent statement» (`EXPERIENCE.md:179-180`), and renames «FO — продуктовый агент» to «Фронт-офис» (`190`). The split is defensible, but unstated, so field/route naming can drift. *Fix:* add a mapping row (`FO`/intent card → «Фронт-офис»/«намерение») or align the wording.
- **[medium]** Component names cannot be joined across the pair: DESIGN headings are English (`Card`, `Stage rail`, `Sheet`, `Dialog`), EXPERIENCE rows are Russian (`Карточка`, `Стадийный рельс`, `Лист/диалог ответа`), and no mapping is given — a name-matching extractor gets 0/19 matches. *Fix:* add an English component key to each EXPERIENCE row, or a mapping table.
- **[medium]** RBAC is incomplete and partly contradictory. The roles table grants admin «управлять пользователями» (`EXPERIENCE.md:39`), but there is no user-management surface in the 27-surface map, and `docs/development/web-ui.md` says user/org management is delegated to Pocket ID. The runner card exposes Rename/Rotate/Revoke/Delete (`EXPERIENCE.md:237`), but the roles table only covers «токены регистрации раннеров» (`40`), while `web-ui.md` limits rotate/revoke to the runner owner or an admin. *Fix:* add an action × role matrix covering rename/delete, rotate/revoke and admin user management.
- **[low]** Invented constants are presented as sourced: 30-min escalation expiry (`EXPERIENCE.md:230`, `289`; the spec only has `expiresAt`), 32 KB message limit (`122`, `239`), 150/250 ms debounce and 12/50 result limits (`115`, `238`), quiet hours 22:00–08:00 (`426`), 45 s offline (`237`) — none tagged `[ASSUMPTION]`, unlike toast 4 s (`DESIGN.md:815`). *Fix:* tag them or cite the source.

## 8. Shape fit — strong

DESIGN has all eight canonical sections in the locked order (Brand & Style → Colors → Typography → Layout & Spacing → Elevation & Depth → Shapes → Components → Do's and Don'ts), plus three legitimate H3 subsections under Colors. EXPERIENCE has all eight required defaults in order (Foundation, IA, Voice and Tone, Component Patterns, State Patterns, Interaction Primitives, Accessibility Floor, Key Flows) plus the required-when-applicable Responsive and Inspiration, then Mock coverage and Open questions. Nothing was dropped.

### Findings

- **[low]** Two titles overpromise. DESIGN appends «Assumptions» after Do's and Don'ts (`DESIGN.md:808`) although every assumption is already marked inline; EXPERIENCE's «Open questions» contains no open questions — A1–A13 are fixed and Q1–Q16 are «Real gaps» with their current contract behaviour (`EXPERIENCE.md:463-502`). *Fix:* retitle («Decisions & gaps») or add the genuinely open items.

## Mechanical notes

- **Reference resolution:** 265/265 token references resolve (31 DESIGN body, 30 EXPERIENCE body, 204 inside component values). The only non-leaf refs are the four listed in §2.
- **Contrast:** all 36 stated pairs recompute exactly. Extra load-bearing pairs used by components (`text-muted`/`surface` 6.18 / 8.74; `text-faint`/`surface` 5.09 / 5.35) pass. `accent-strong`/`bg` light is 4.97 (passes). The badge claim «минимум 4.83:1 (свет)» (`DESIGN.md:725`) is conservative — computed minimum is 4.90 (mint). Primary hover/active claims (≥5.08) confirmed: 6.41 hover, 5.08 active.
- **Broken/stale cross-refs:** `DESIGN.md:537` says «значения токенов берутся из контракта **этой таблицы**», but there is no table in that paragraph (it means the frontmatter). The same line says the mocks use hairlines `0.075/0.14` instead of `0.09/0.16`, but `0.16` is not a contract value — `border-strong-dark` is `0.36` (`DESIGN.md:23`), so the note is stale after the contrast fix.
- **Internal inconsistency:** Shapes lists the mock radii as `8/10/12/14/16/20` (`DESIGN.md:683`) and as `8/11/12/16/20` (`DESIGN.md:798`). `logo.wordmark-size` 18 has no 16 px compact variant token (`DESIGN.md:161`, prose `707`). Project avatar is «квадрат 8–10 px» (`694`) — off the radius scale it says is closed.
- **Overflow conventions:** the badge is capped at «9+» (`DESIGN.md:725`, `781`) while sidebar counters show «99+» (`EXPERIENCE.md:93`); no separate nav-counter component exists to carry the different rule.
- **Frontmatter typing:** `updated` is a quoted string in DESIGN (`DESIGN.md:5`) and an unquoted YAML date in EXPERIENCE (`EXPERIENCE.md:18`); `accent-contrast` intentionally has no `-dark` twin (`DESIGN.md:36`).
- **Component count:** `components` includes `elevation` and `motion` (self-described as «не компоненты», `DESIGN.md:134`) plus three `stage-node-*` variants, so `.memlog.md:26`'s «33 components» is 31 components + 2 token groups; 19 have prose specs.
- **Sources:** all 13 paths resolve today; `.agile/spec.md` is gitignored and `_bmad-output/` is untracked (§7 finding).
- **Mocks:** all six files exist and are referenced; no orphans; the frame↔surface map is correct except the notifications row (§5).
- **No TBD/TODO/placeholder** text found in either spine; assumptions are consistently tagged `[ASSUMPTION]` except the invented constants in §7.
