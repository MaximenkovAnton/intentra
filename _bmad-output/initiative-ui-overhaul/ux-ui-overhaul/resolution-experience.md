# Resolution — EXPERIENCE.md

Scope: EXPERIENCE-side items of `.working/fix-brief.md` and the findings in
`review-rubric.md`, `review-accessibility.md`, `review-feasibility.md`. The only file changed
outside `EXPERIENCE.md` is the one supersession note in `.working/directions-brief.md`.
`DESIGN.md` and the mockups were not edited here (DESIGN was changed in parallel; see
"Residual DESIGN-side checks" at the end).

Method: targeted edits only; structure, section order, table style and the Russian editorial
voice preserved. No TBD, no new canonical sections, no invented numbers beyond those already in
the brief.

## Status summary

| Finding | Status | Location in `EXPERIENCE.md` |
|---|---|---|
| **C1** mobile scope contradicts v1/spec/AGENTS | fixed (contract); source amendment deferred to implementation increment 0 | Foundation "Суперсессия" (`:31`), "Источники" (`:37`), intro (`:25`); `.working/directions-brief.md` |
| **H1** user chat bubble contrast | fixed | Front office (`:136`, `:141`), Front-office chat row (`:259`), AA evidence 1 (`:424`) |
| **H2** active navigation contrast | fixed | Navigation model (`:115`, `:118`); DESIGN carries the contrast pair |
| **H3** `/` and `?` single-character shortcuts | fixed | Keyboard intro + table (`:346`), Settings surface (`:98`), AA evidence 2 (`:425`) |
| **H4** no language markup | fixed | Foundation UI-система (`:62`), Voice EN (`:222`), Accessibility Floor "Язык документа" (`:417`), AA evidence 3 (`:426`) |
| **H5** invisible skeletons / rail track | fixed | Loading row (`:269`), Stage rail row (`:247`), Reduced motion (`:397`), AA evidence 9 (`:432`) |
| **H6** text spacing / 200 % | fixed | RU/EN and Масштаб bullets (`:411`, `:413`), AA evidence 8 (`:431`) |
| **M1** toast lifetime / actionable toast | fixed | Toast row (`:270`), PWA install & update (`:241`), global update state (`:333`), AA evidence 13 (`:436`) |
| **M2** offline/SSE/degraded announcements | fixed | Live updates (`:375`), Banner/Alert control (`:286`), SSE/PWA offline rows (`:329`–`:332`) |
| **M3** escalation swallowed by throttle | fixed | Live-region inventory (`:378`), Now card (`:249`), AA evidence 4 (`:427`) |
| **M4** palette Tab contradiction | fixed | Command palette (`:130`), keyboard row (`:356`), AA evidence 5 (`:428`) |
| **M5** row activation vs per-row menu | fixed | Intent row (`:248`), Data table (`:266`), Menu control (`:282`) |
| **M6** sheets have no close button | fixed | Touch (`:369`), «Ещё» (`:240`), Answer sheet (`:251`), Project switcher (`:128`), Front office (`:140`) |
| **M7** decorative orb vs trigger | fixed | Front office (`:139`), Surface map 23 (`:100`), Accessibility "Скринридеры" (`:408`) |
| **M8** mobile counters colour-only dots | fixed | Desktop counters (`:111`), mobile slots (`:118`), Bell (`:145`), AA evidence 4 |
| **M9** badge on tinted card | fixed | Status dot & badge (`:272`), Accessibility (`:410`); DESIGN contrast pair |
| **M10** no Switch/Checkbox/Radio specs | fixed | Controls subsection (`:275`–`:288`), AA evidence 7 (`:430`) |
| **M11** focus obscured by sticky header | fixed | Accessibility "Фокус виден всегда" (`:406`), AA evidence 6 (`:429`); DESIGN `scroll-padding-top` |
| **M12** PWA update guard/focus/scroll | fixed | PWA install & update (`:241`), global update (`:333`), Responsive PWA (`:509`), AA evidence 13 |
| **M13** accent on `surface-muted` | fixed | Intent tabs (`:253`), Status dot & badge (`:272`); DESIGN pair added |
| **L1** glass over surfaces | fixed | General shell rules (`:122`), Reduced motion/glass prose; DESIGN rule |
| **L2** undefined week chart | fixed | WeekPulse control (`:287`), Accessibility "Статус не только цветом" (`:409`) |
| **L3** raw rgba component tokens | deferred | DESIGN-only token literals; EXPERIENCE references tokens, not literal values |
| **L4** counter caps disagree | fixed | `99+` cap in nav (`:111`), bell (`:145`), bell component (`:236`) |
| **L5** pull-to-refresh path only | fixed | Touch (`:371`), Responsive phone (`:505`), stale/offline matrix cells (`:314`–`:318`) |
| **L6** ambient pulses without switch | fixed | Character (`:66`), Reduced motion (`:401`), Settings surface (`:98`), landing static (`:222`) |
| **L7** menus without `aria-expanded`/focus return | fixed | Menu (`:282`), Project switcher (`:128`), Bell (`:146`), Focus order (`:364`) |

### Rubric findings

| Finding | Status | Location / note |
|---|---|---|
| §1 medium: no §5.5 plan journey; E1–E4 have no beat | fixed | New Flow 4 (`:483`); E1–E5 same card also in Escalation card (`:250`) |
| §1 low: Flow 1 cites notifications to §10 | fixed | Flow 1 preamble now cites `memlog: notification channels` (`:443`) |
| §2 high: toast token 6000 ms vs 4 s | fixed | Toast row cites `{components.toast.duration}`; DESIGN token now `4000ms` (verified) |
| §2 high: dark-twin resolution only in a YAML comment | deferred | DESIGN-only theme-resolution subsection |
| §2 medium: rgba color tokens | deferred | DESIGN-only; EXPERIENCE has no rgba values |
| §2 medium: missing layout tokens / dialog 480 | deferred (DESIGN); EXPERIENCE numbers aligned | `56`, `64`/`84`, `420`, `320`, `560` in IA/Responsive; DESIGN has `top-bar-height`, `bottom-bar-height`, `front-office-width`, `project-switcher-width`, `dialog-md` |
| §2 medium: three motion timings | fixed | Transitions cite the single `DESIGN.md` motion table (`:386`) |
| §2 medium: uneven component tokens | deferred | DESIGN-only `inherits`/component keys |
| §2 low: four non-leaf EXPERIENCE refs | fixed | Intro (`:23`), mobile label (`:118`), bell (`:147`), Numbers (`:218`) now use leaf paths |
| §3 high: no base control specs | fixed | Controls (`:275`) |
| §3 high: composites lack anatomy | fixed | Compositions (`:289`) |
| §3 medium: visual/behaviour split leaks | partly fixed | Visual rules that carry semantic tokens (active nav, bubble, tab indicator) are in the brief and stay; no new pure-visual rows added. Behaviour rows for DESIGN-only Card/Buttons/Progress bar were not added — see "Deferred" |
| §3 medium: error toast semantics conflict | fixed | Toast (`:270`), Accessibility announcements (`:409`), Live updates (`:381`) |
| §3 low: palette empty string | fixed | Command palette (`:134`), state matrix (`:320`) |
| §4 medium: no rows for surfaces 15–17 / 24–27 | fixed | State Patterns inheritance sentence (`:307`) |
| §4 medium: «Уведомления» degraded cell missing | fixed | State matrix (`:322`) |
| §5 low: frame 06 mapped to inbox | fixed | Mock coverage: inbox spine-only, frame 06 = notification settings (`:537`, `:545`) |
| §5 low: conflict rule stated twice / mocks lumped | partly fixed | EXPERIENCE now references the DESIGN rule instead of restating it (`:27`); per-surface mock mapping already existed |
| §6 medium: token values duplicated in prose | deferred | DESIGN-only single-source cleanup; EXPERIENCE keeps only semantic values |
| §6 low: appendix titles overpromise | partly fixed | EXPERIENCE `Open questions` → `Decisions & gaps` (`:548`); DESIGN `Assumptions` renaming is DESIGN-side |
| §7 critical: mobile scope | fixed (contract) / deferred (spec + AGENTS amendment) | Supersession note and provenance (`:31`, `:37`); amendment belongs to implementation increment 0 |
| §7 medium: provenance chain not durable | fixed | Foundation "Источники" (`:37`) + frontmatter note (`:18`) |
| §7 medium: glossary diverges from spec §17 | fixed | "Сопоставление со спекой §17" (`:216`) |
| §7 medium: component names cannot be joined | fixed | `EN key` column in all Component Patterns tables (`:230`–`:288`) |
| §7 medium: RBAC incomplete/contradictory | fixed | Roles table (`:46`) + action × role matrix (`:50`–`:60`); Pocket ID delegation recorded |
| §7 low: invented constants untagged | fixed | `[ASSUMPTION]` tags at search debounce/limits (`:133`, `:238`, `:258`), 30-min expiry (`:250`, `:338`), 45 s offline (`:257`, `:318`, `:481`), quiet hours (`:511`), palette 50 (`:266`) |
| §8 low: EXPERIENCE title overpromises | fixed | `Decisions & gaps` (`:548`) |
| Mechanical: frontmatter `updated` unquoted | fixed | `updated: '2026-11-27'` (`:20`) |

### Feasibility findings

| Finding | Status | Note |
|---|---|---|
| Critical: mobile scope reverses v1 | fixed in the contract; source amendment deferred | Supersession note names `AGENTS.md:56–57` and spec §10 as stale to amend in the first increment |
| Critical: notification subsystem missing | deferred (implementation) | UI contract keeps inbox/bell/channels; delivery is increments 5–6 (Q18). The degraded inbox cell is now honest |
| Critical: Today / global Intents read model | deferred (implementation) | No UX change required; aggregates are API work |
| Critical: acceptance card cannot be truthful | deferred (implementation) | AC/DoD status write path is API work; contract keeps the truthful status rules |
| Critical: realtime project-scoped | deferred (implementation) | Contract keeps SSE scope; user-level stream is API work |
| Medium: 32 KB vs 20 000 chars | fixed | Front office (`:140`), Front-office chat (`:259`) — 20 000 characters |
| Medium: IA redirects break tests | deferred (implementation) | Contract already defines redirects; test rewrite is implementation |
| Low: landing live block unspecified | fixed | Static in v1, `[ASSUMPTION]` (`:222`, `:309`), Q4 |
| Low: unresolved component library choice | fixed as a recorded gap | Q17 (`:588`) |
| Low: cost unit/precision | unchanged (already A6/Q15) | no contract change needed |

## Token validation

All `{path.to.token}` references in `EXPERIENCE.md` were resolved against the current
`DESIGN.md` frontmatter: **22 unique references (52 occurrences), all leaves, 0 missing, 0 group
level**:

`colors.accent`, `colors.accent-contrast`, `colors.accent-strong`, `colors.bg`,
`colors.bg-elevated`, `colors.border`, `colors.border-strong`, `colors.danger`, `colors.focus`,
`colors.memory`, `colors.overlay`, `colors.success`, `colors.surface`, `colors.surface-muted`,
`colors.text`, `colors.warning`, `components.notification-bell.badge-height`,
`components.toast.duration`, `rounded.lg`, `rounded.md`, `rounded.sm`, `rounded.xl`.

Newly required layout/theme tokens now present in DESIGN: `top-bar-height: 56px`,
`bottom-bar-height: 64px` (+ `bottom-bar-height-safe: 84px` including the 20 px inset),
`front-office-width: 420px`, `project-switcher-width: 320px`, `dialog-md: 560px`,
`sheet-max-width: 560px`. No token was invented in EXPERIENCE.

## Residual DESIGN-side checks (reported, not edited here)

These are in `DESIGN.md`, outside this file's scope. Re-checked after the parallel DESIGN edit:

1. **Resolved in DESIGN:** one «99+» cap in the bell prose and Assumptions; tab indicator
   `accent-strong`; List row now uses title link + stretched link + sibling menu; Sheet has the
   44×44 «Закрыть» button in every sheet; Skeleton prose now names the `border-strong` outline.
2. **Remaining:** the full contrast matrix exists, but under the heading «Contrast: key pairs,
   both themes» — there is no section literally titled "AA evidence". EXPERIENCE item 14 now
   points to the actual heading, so no reference is dangling; if the review gate requires the
   literal section, DESIGN needs only a rename.
3. **Remaining:** L3 (`rgba()` literals inside button shadows/highlights) is still a DESIGN token
   concern. EXPERIENCE does not repeat those literals.
4. **Token parity nit:** the brief specifies neutral `{colors.text}` for a badge inside a tinted
   card; DESIGN implements the neutral as `text-muted` on `surface-muted` (5.48:1 / 8.13:1, also
   passing). EXPERIENCE follows the brief and says `{colors.text}`. Both are neutral and AA-safe;
   pick one token in the DESIGN pass for exact cross-doc parity.

If the parallel DESIGN edit closes item 2 or 3, only this report changes; EXPERIENCE needs no
further edit because it already encodes the corrected behaviour.

## Deferred items and why

- **DESIGN-only token work** (L3, dark-twin resolution, rgba → hex, `inherits`, one numeric
  source, AA contrast annex): `EXPERIENCE.md` must not restate visual values; the fixes belong to
  the token layer.
- **Spec / `AGENTS.md` mobile amendment**: the supersession is recorded and dated, but amending
  `.agile/spec.md` §10 and `AGENTS.md:56–57` is an implementation-increment action (increment 0),
  not a UX contract edit. Doing it here would fork the repository contract from the UX pair.
- **Behaviour rows for pure visual primitives** (Card, Panel glass, Buttons, Progress bar, Logo):
  the fix brief assigns these to DESIGN's Components and to the new Compositions lines; adding
  behavioural duplicates to EXPERIENCE would recreate the duplication the rubric called out. The
  composites that need behaviour are covered in Compositions.
- **Notification/PWA backend and read models** (feasibility criticals): the UX contract now
  describes the honest degraded states and persistent update affordance; endpoints, tables and
  delivery workers are implementation increments 1–7, as the feasibility review recommends.
- **9+ → 99+ and tab-indicator corrections in DESIGN prose**: reported above; not edited because
  this task is EXPERIENCE-only.
