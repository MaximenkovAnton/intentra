# UX overhaul prototype: round 2 handoff

The live prototype is `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/.working/ux-overhaul.html`. It runs from `file://`, has no build step, and uses local CSS, JS and brand PNGs. The `mockups/` copy was not edited.

## Stage A

The priority control is a chip plus menu. The intent header and composer show `[glyph] Обычный` with a chevron. Work rows show the glyph only, with a 44 px hit on phone. Both open four options with a label, a consequence, a check on the current level, keyboard movement and focus return. The four-segment control is gone.

The scope default is `Ассистент определит`. The menu order is assistant, workspace projects, then `Все проекты (N)` as an explicit choice. The intent header shows `Проекты: определит ассистент` until the scope is confirmed. Plan, execution and checks are hidden until then, and the plan distributes tasks after confirmation. The Work browse filter and its project filter say `Все`; `Все проекты (N)` is reserved for the composer scope.

The workspace switcher is at the bottom of the desktop sidebar, at the bottom of the tablet rail, and in the phone top bar. The Work header is a non-interactive context label. The Projects page has no change-workspace button.

The light palette uses a cool-gray canvas, off-white surfaces and stronger borders. No page or card is pure white. Primary actions use the darker `accent-strong` fill with a `surface` label, which removes the dark-on-mint primary buttons. The final tokens and measured pairs are in `light-theme.md`.

The demo menu is now six grouped sections in a three-column panel at review widths. All sections are visible without scrolling at 1440 and 1024. The depth panels confirm the intent scope before opening, the intent variants route to their screens, and the service links open the public and CLI screens.

New surfaces are in place: workspace settings with name, key, members, roles, invite, projects, runner policy, reserved share and danger zone; project create; invite member; runner connect; memory `Почему так`; journal filters; public register, auth error and public 404; admin-only agents; and role states for owner, editor, viewer, instance admin and non-member.

## Stage B

Every screen now uses the Work-level pattern: page header with context, title, purpose and actions; shared rows, cards and tables; status dot plus words; workspace and project context; loading, empty, error, offline, stale, read-only and success states; and 1440, 1024 and 390 layouts. Controls are 44 px on touch except inline table links.

The state matrix is available through `?state=loading|empty|error|offline|stale|readonly|success` and the demo menu. Roles are available through `?role=owner|editor|viewer|admin|nonmember` and the demo menu. The Work scenario still supports empty, error and offline.

## Verification

- `node --check ux-overhaul.js` passes.
- Priority control test: 20 of 20 checks pass, including chip, icon row, popover, bottom sheet, clean close, focus return and keyboard arrows.
- Functional round-2 test: 56 of 56 checks pass, including scope confirmation, project create, roles, light tokens, states, memory sheet, agent edit and the lifecycle.
- Demo menu check: all six sections visible at 1440; variant, plan, execution, checks, acceptance and CLI selections route to real content.
- Layout audit: 229 checks across 49 states at 1440, 1280, 1024, 768, 390 and 720. 0 overlapping control pairs, 0 gaps below 8 px, 0 horizontal overflow. Report: `audit-overlap-report.json`.
- Light contrast pairs are in `light-theme.md`. Text pairs are at least 4.5:1; UI pairs are at least 3:1.
- No native `<select>` elements. No external URLs. Brand assets are local.

## Screenshots

The round-2 set is in `shots/round2/` and contains 239 screenshots. The required prior names are also refreshed in `shots/`. The manifest is `shots/round2/manifest.json`.

Normal surfaces at 1440, 1024 and 390: Work, intent, projects, project create, project detail overview, access, settings and runners, workspace settings, runners, memory, journal, settings, notification settings, agents, CLI, landing, login, register, auth error, public 404, non-member access, editor workspace and viewer workspace.

Priority screenshots: `priority-composer-*`, `priority-intent-*`, `priority-row-*`. Open menu at 1440 and 1024; bottom sheet at 390.

Overlays: workspace switcher, scope menu, Work project filter, bell, palette, user menu, More, connect runner, invite member, memory why, agent edit, time zone, accept, cancel, drop and toast.

States: `shots/round2/states/` contains loading, empty, error, offline, stale, read-only and success for projects, workspace, runners, memory, journal, settings, notification settings, agents, project create and project detail. Work and intent state samples and phone project states are in the same folder.

## Mock coverage

| Surface | 1440 | 1024 | 390 | States | Roles |
|---|---|---|---|---|---|
| Work | yes | yes | yes | empty, error, offline, loading | owner, editor, viewer |
| Intent | yes | yes | yes | loading, error, offline, read-only | owner, editor, viewer |
| Projects | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer |
| Project create | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor |
| Project detail | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer |
| Workspace settings | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer, admin |
| Runners | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer |
| Memory | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer |
| Journal | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer |
| Settings | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer, admin |
| Notification settings | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer |
| Agents | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | instance admin, owner gate |
| CLI | yes | yes | yes | loading, empty, error, offline, stale, read-only, success | owner, editor, viewer |
| Public pages | yes | yes | yes | auth error, public 404 | public |
| Overlays | yes | yes | yes | focused, open, selected | owner, editor, viewer, admin |

## Limitations

- The prototype state is in memory and resets on reload. There is no API or persistence.
- Assistant scope detection uses the prepared candidate set. It does not infer from language.
- Runner connect and the created project are simulated. Registration ends at the Pocket ID step.
- The state screens use a shared shell template. Each surface chooses its own title, empty action and content for the normal and read-only variants.
- The 200 percent check is a 720 CSS px layout emulation, not a real browser zoom session.
- Some inline table links are smaller than 44 px. Buttons, chips and standalone controls are 44 px on touch.
- Source `DESIGN.md` and `EXPERIENCE.md` are not edited here. Contract handoffs are `priority-icon.md`, `light-theme.md` and `design-deltas-round2.md`.


## Final handoff (2026-12-09)

The contract is final after the UX, accessibility and feasibility reviews. `HANDOFF.md` is the
development handoff. The canonical mock is `mockups/ux-overhaul.html`; `mockups/screens.html` lists
every screen and `mockups/tests/run.mjs` is the automated check (163/163 cases, 37/37 contrast pairs,
405/405 links). The round-2 notes above describe the design work; where they disagree with
`EXPERIENCE.md`/`DESIGN.md`, the contract wins.
