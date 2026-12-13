# Review round 2: deltas for the mock and the contract (2026-12-09)

The human reviewed the workspace prototype. Five changes follow. The visual identity stays Pulse;
the UX depth is the point.

## 1. Priority icon: Jira-style, not signal bars

Replace the four-bar "network level" glyph with a Jira-like set. Four levels:

| Level | Glyph | Colour |
|---|---|---|
| Urgent | double chevron up | `{colors.danger}` |
| High | single chevron up | `{colors.warning}` |
| Normal | equals sign (two horizontal lines) | `{colors.text-muted}` (or `{colors.info}` if the separation is better) |
| Low | single chevron down | `{colors.text-faint}` (or a muted `{colors.success}`) |

- The glyph shape encodes the level; colour reinforces it. The full word is in the tooltip and
  `aria-label`; a change is announced.
- Rows, cards, the intent header and the composer use the glyph, never the full word.
- The control is four icon segments with a selected ring and a tooltip per segment; 44 px on phone.
- Update `DESIGN.md` `priority-icon` / `priority-control`, the Do's/Don'ts and the mock.

## 2. Scope: the assistant determines it

"Все проекты" is not the default. The default is **"Ассистент определит"**:

- The composer scope chip is "Ассистент определит" by default. Its menu offers "Ассистент
  определит", the workspace's projects, and "Все проекты" only as an explicit choice.
- The assistant determines the projects from the statement and the workspace, and confirms the
  scope as the first question in the batch ("Какие проекты затронуть?" with the detected set
  recommended, not preselected). The human confirms or adjusts.
- The Work project filter may still be "Все проекты (N)" for browsing; it is a list filter, not the
  intent scope. If the wording still confuses, call it "Все" in the filter and reserve "Все
  проекты" for the explicit intent choice.
- The intent header shows the confirmed scope; before confirmation it shows "Проекты: определит
  ассистент". The plan distributes the tasks only after the scope is confirmed.
- Update A15, the composer, the intent scope, the plan/execution/checks grouping and the mock.

## 3. Workspace switcher placement

- Desktop: the workspace switcher is a button at the **bottom of the sidebar**, above the live
  status footer. The sidebar top is the brand; the create action and nav follow. The bottom button
  shows the workspace avatar, "Пространство: Платформа", the project count and a chevron; it opens
  the same switcher.
- Tablet: the same button at the **bottom of the icon rail**, above the account/settings slots; a
  tooltip and `aria-label` name the workspace.
- Phone: keep the current top-bar workspace chip; it works.
- The Work header chip becomes a non-interactive context label (no chevron) or is removed; the
  bottom button / phone top bar is the only switcher. The Projects page's top "Сменить
  пространство" button is removed; the menu switcher is the one place. The workspace settings page
  may offer "Сменить" as a secondary link.
- Update the navigation and Work/Projects sections, the mock and the screenshots.

## 4. Light theme: softer, not white

The human finds the light theme too bright: pure white burns, and the other colours blend into it.
Redesign the light palette while keeping the dark theme unchanged:

- No pure `#FFFFFF` page or card. Use a muted cool-gray canvas (about `#E7EDF1`), off-white raised
  surfaces (about `#F7F9FA`), and a slightly deeper `surface-muted` (about `#DEE6EC`).
- Strengthen borders (`#C5D1DA` or darker) and text/accents so every surface separates without a
  shadow. The mint accent must be darker on light (`accent-strong` around `#0A6C55`) and text on
  light uses `accent-strong`, not `accent`.
- Keep AA: text >=4.5:1, UI >=3:1 against the actual surface; compute the pairs and write the
  contrast table. The dark theme is unchanged.
- The mock's light theme must show the new palette; the DESIGN.md token layer and contrast annex
  must carry the same values. A short `.working/light-theme.md` with the final tokens, the pairs and
  the measured ratios is the handoff between the mock and the contract.

## 5. Every screen gets the "Work" level of design

The human's words: "only the Work screens are designed; the rest is not." The mock has the other
screens, but they read as lists and forms, not as designed surfaces. Bring every surface to the same
bar:

For each surface, deliver:
- a page header (context/eyebrow, title, one-line purpose, primary action, secondary actions);
- real content with the shared row/card/table patterns, workspace and project context, priority
  icons, status dot + words;
- the states: loading, empty, error, offline, stale, read-only, success;
- the role variants: owner, editor, viewer, instance admin, runner owner;
- tablet and phone layouts, no horizontal scroll, 44 px controls;
- focus/transition behavior;
- a screenshot at 1440, 1024 and 390 where the surface is not inherently desktop-only.

Surfaces:
1. **Projects** (workspace repositories): search/filter, "Создать проект" (owner), rows or cards with
   branch, runner, open intents, last activity, role, health; empty state; phone cards.
2. **Workspace settings** (`/workspace`): name, key, members and roles, invite, project list, default
   runner policy and reserved interactive share, danger zone; owner-only and non-owner states; the
   invite sheet.
3. **Project detail**: overview, members/inherited access, settings, runners; each tab designed, not
   a placeholder; the project has no duplicate membership if the workspace owns it.
4. **Runners**: workspace total and per-project capacity, queue, reserved lane, connect sheet,
   pause, offline, no-runner project; phone.
5. **Memory**: search, type filter, claim rows, freshness, source, "Почему так" detail sheet, empty
   and degraded states; phone.
6. **Journal**: history, filters, empty, date groups; phone.
7. **Settings**: profile, time zone combobox, theme, language, motion, density, PWA install;
   notification settings: event matrix, channels, quiet hours, devices, permission states.
8. **Agents**: catalogue rows, enable, edit sheet, skills, create, admin-only state; phone.
9. **Public**: landing, login, register, auth error, public 404; the landing uses the real brand
   assets and the new product story; responsive.
10. **Overlays**: command palette, bell, user menu, workspace switcher, More, connect-runner sheet,
    accept/cancel/drop dialogs, invite member, agent edit, time-zone combobox, toasts.
11. **CLI**: the transcript page with `work`, `open`, `answer`, `retry`, `runners`, `memory`, help,
    `--json`; human-first output; no passwords.
12. **States**: every surface above gets its empty/error/offline/read-only/loading shots; the shell
    gets the global SSE/offline/PWA/auth states.

The Work and Intent screens stay as the reference; do not regress them.

## Verification

- `node --check`; the lifecycle, state, scroll, filter and panel checks; the overlap audit at
  1440/1280/1024/768/390/720; the light theme contrast pairs; no native selects; all local assets.
- Screenshots per surface at 1440/1024/390, including the new workspace settings, project create,
  invite, runner connect, memory detail, agent edit, settings, notification settings, public and
  CLI.
- Update the mock's handoff report and the doc's Mock Coverage.
