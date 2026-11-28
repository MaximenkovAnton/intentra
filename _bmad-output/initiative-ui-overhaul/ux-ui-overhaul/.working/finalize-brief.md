# Finalize brief — Intentra UX spines

Produce the two peer contracts for the approved Pulse direction. They are contracts for
implementation, not mood boards: concrete, testable, no TBD.

- `DESIGN.md` — visual identity, Google Labs `design.md` spec (YAML frontmatter tokens +
  canonical markdown body). Owns *how it looks*.
- `EXPERIENCE.md` — information architecture, behavior, states, interactions, accessibility,
  journeys. Owns *how it works*. Cross-references DESIGN.md tokens as `{path.to.token}`.

Both live in this folder. Headings in English (per the spec/examples); prose in Russian; UI
strings in Russian, with EN localisation kept possible. `status: draft`, `updated: 2026-11-27`.
Dark is the default theme; the light theme is a full peer, not an afterthought.

## Read before writing

- `.memlog.md` — canonical decision log.
- `.working/directions-brief.md` — product and direction brief.
- `mockups/pulse-desktop.html` — approved desktop direction (landing, dashboard, intent).
- `mockups/pulse-mobile.html` — approved mobile screens (6 frames).
- `mockups/*.png` — flattened keys.
- `/root/.agents/skills/bmad-ux/references/design-md-spec.md` (DESIGN.md only).
- `/root/.agents/skills/bmad-ux/assets/design-example-{shadcn,editorial,mobile}.md` (DESIGN.md shape).
- `/root/.agents/skills/bmad-ux/assets/experience-example-{shadcn,mobile}.md` (EXPERIENCE.md shape).
- Repo facts: `docs/architecture/overview.md`, `docs/development/web-ui.md`, `AGENTS.md`.
- Product spec: `.agile/spec.md` (skim; Russian).

## Fixed decisions — do not reopen

- Product: Intentra, intent-driven delivery orchestrator. Control plane + local runner;
  privacy boundary: the centre never sees code, diffs, logs, model keys.
- Audience: professional developers **and** people with no programming background.
- Progressive disclosure: human-first surface; engineering depth behind «Детали», the command
  palette, and secondary tabs.
- Character: «живая система» — living statuses, calm AI presence, motion only as meaning.
- Scope: full product UI — landing, dashboard, intent workspace, projects, runners, memory,
  notifications, settings, command palette, PWA, mobile, full parity.
- Mobile: responsive web + PWA, first-class surface, full parity (progress, escalations,
  accept/reject, diff summary, settings, runner management), 390 px reference width.
- Notifications: Web Push, Telegram, Email, in-app; quiet hours; per-event toggles.
- RU/EN, light/dark, WCAG 2.2 AA, desktop web + phone + tablet; no native app in this phase.
- Intent workspace: hybrid — overview case file + detail tabs (Спека, Критик, План,
  Исполнение, Память, Доказательства).
- Navigation: desktop sidebar + top bar; tablet icon rail; mobile bottom bar (Сегодня,
  Интенты, Раннеры, Память, Ещё). Front office = global drawer with per-intent thread.
- Auth: Pocket ID only, no passwords.

## Token contract (use these names in both docs)

DESIGN.md frontmatter defines the values; EXPERIENCE.md references them by path.

Colors (base = light, `-dark` = dark):
`bg`, `bg-elevated`, `surface`, `surface-muted`, `surface-glass`, `border`, `border-strong`,
`text`, `text-muted`, `text-faint`, `accent`, `accent-strong`, `accent-contrast`, `info`,
`memory`, `warning`, `danger`, `success`, `focus`, `overlay`, each with a `-dark` twin where
the value differs.

Approved values (validate AA; adjust only if a pair fails contrast, and say so):

| token | light | dark |
|---|---|---|
| bg | `#F5F8FA` | `#05070A` |
| bg-elevated | `#FFFFFF` | `#090D12` |
| surface | `#FFFFFF` | `#0E131A` |
| surface-muted | `#EDF2F5` | `#141B24` |
| surface-glass | `rgba(255,255,255,.72)` | `rgba(255,255,255,.05)` |
| border | `#D8E1E8` | `rgba(255,255,255,.09)` |
| border-strong | `#A9B8C4` | `rgba(255,255,255,.16)` |
| text | `#0C1620` | `#E8EEF5` |
| text-muted | `#55636F` | `#A6B3C2` |
| text-faint | `#7C8A96` | `#7C8B9C` |
| accent | `#0E9F7E` | `#4FF0C2` |
| accent-strong | `#0B7A5E` | `#1FCBA0` |
| accent-contrast | `#FFFFFF` | `#04120E` |
| info | `#0B6FA4` | `#56D8F2` |
| memory | `#6A4FD1` | `#A995FF` |
| warning | `#9A5B00` | `#F2B35E` |
| danger | `#B3261E` | `#FF7C90` |
| success | `#12734A` | `#4FF0C2` |
| focus | `#0E9F7E` | `#4FF0C2` |
| overlay | `rgba(12,22,32,.55)` | `rgba(0,0,0,.65)` |

Typography: `font-sans` = Inter, "Segoe UI", system-ui, sans-serif; `font-mono` = "JetBrains
Mono", ui-monospace, monospace. Sizes: `display` 48/1.05/700, `h1` 32/1.15/600, `h2` 24/1.25/600,
`h3` 18/1.35/600, `body` 15/1.55/400, `body-sm` 13/1.5/400, `label` 11/1.3/600 uppercase
tracking .04em (mono), `mono-sm` 12/1.4/400.

Rounded: `xs` 6, `sm` 10, `md` 14, `lg` 18, `xl` 24, `full` 999. Spacing scale: 4, 8, 12, 16,
24, 32, 48, 64. Elevation: `shadow-1` (cards), `shadow-2` (sheets/dialogs), `glow-live` (mint
halo around live elements only). Blur: `glass-blur` 14px.

Components to specify: button-primary/secondary/ghost/danger; card; panel-glass; stage-rail with
node-done/current/next; badge; status-dot; input/textarea/select; tab; sheet; dialog; toast;
skeleton; empty-state; list-row; data-table; logo/orb.

## Brand

- Wordmark `intentra` lowercase; mark = orb: concentric ring with a mint core (SVG, no raster).
- Landing tagline: «Скажите, что нужно. Получите проверенный код.»
- Product stance: precision instrument with a pulse. No robots, brains, magic sparkles, emoji
  as icons, neon for neon's sake, or dashboard clichés. Motion encodes state (live, progress,
  arrival), never decoration.
- Trust: privacy is visible at the point of doubt, not only on the landing.

## Surface map (EXPERIENCE.md Information Architecture)

Public: `/` landing (redirects signed-in users to `/today`), `/login`, `/auth/error`.
App: `/today`, `/intents`, `/intents/:id` (+ `/spec`, `/critic`, `/plan`, `/build`, `/memory`,
`/evidence` deep links), `/projects`, `/projects/:key` (overview, members, settings, runners),
`/runners`, `/memory`, `/notifications`, `/settings`.
Overlays: command palette (⌘K / Ctrl+K, mobile search sheet), front-office drawer, notification
bell popover, confirm dialogs, toasts.

Desktop: 240 px sidebar (Сегодня, Интенты, Проекты, Раннеры, Память, Настройки) + project
switcher at its top; top bar with search/palette, bell, avatar. Tablet: 72 px icon rail.
Mobile: bottom bar with 5 slots; detail screens replace it with a back row.

Intent overview: breadcrumb, title, status, 7-stage rail, statement, «Требует вас» (open
escalations), «Сейчас» (live stage/job with elapsed time, files, +/−), front-office preview,
decisions/memory highlights, «Дальше»; tabs for detail. Mobile: same content stacked, tabs
horizontally scrollable, sticky primary action.

## Voice and tone

Product: calm, precise, second person, active verbs; no exclamation marks, no «успешно»,
no raw error codes, no internal ids on the default surface. Explain consequence in one line
(«Ответ запомнится как правило проекта»). Non-technical first mention: «раннер — машина, где
выполняется работа»; «изменённые файлы» instead of «diff» until «Детали». Landing: shorter,
bolder, still honest. EN mirrors the tone.

## States to cover

Loading (skeletons, not spinners, except auth), empty (each surface with a CTA and a human
explanation), error (inline, retry, 401 → login), SSE offline/reconnect banner, degraded memory,
push permission denied, PWA offline shell, viewer read-only, long-running job (elapsed, can
leave, notification later), no runners, stale data, success/accept.

## Accessibility floor

WCAG 2.2 AA; 4.5:1 text, 3:1 large text and UI; visible focus in both themes; keyboard-complete
palette, sheets, dialogs; focus trap + restore; `aria-live` for job/stage changes; status never
color-only (dot + text); ≥44 px touch targets on phone; `prefers-reduced-motion` disables pulse,
shimmer and drift; RU/EN length tolerance; screen-reader labels for icon buttons.

## Key flows (named protagonists, climax beat)

1. **Антон, 34, тимлид.** В дороге получает push «Нужен ответ: экспорт Markdown», открывает
   эскалацию с телефона, отвечает за 20 секунд, видит, что сборка продолжилась; вечером с
   ноутбука проверяет изменённые файлы и принимает. Climax: решил, не открывая ноутбук.
2. **Марина, 41, продакт без кода.** Формулирует намерение «Хочу выгрузку интентов в Markdown»,
   отвечает на два вопроса фронт-офиса, позже читает спеку человеческим языком, принимает
   результат. Climax: поняла спеку без разработчика.
3. **Виктор, 29, разработчик.** Подключает раннер на удалённой машине, видит упавший гейт,
   открывает «Детали» и находит причину. Climax: диагностировал без чтения логов центра.

## Constraints

React 19 SPA, Vite 7, TanStack Router/Query, react-i18next (ru/en), CSS tokens (no raw hex or
px for colors/fonts in code), a11y, no passwords, SSE. PWA: installable, offline shell, web push.
Mobile full parity. Landing is public and must work for a non-technical visitor. Motion respects
reduced motion. No external font/image dependencies in the spec; self-hosting Inter + JetBrains
Mono is allowed.

## Output rules

- DESIGN.md: YAML frontmatter (`name`, `description`, `colors`, `typography`, `rounded`,
  `spacing`, `components`) + body in canonical order: Brand & Style, Colors, Typography,
  Layout & Spacing, Elevation & Depth, Shapes, Components, Do's and Don'ts. Omit no section.
  Token values quoted; document light/dark; include contrast notes.
- EXPERIENCE.md: frontmatter (`name`, `status`, `sources`, `updated`) + sections: Foundation,
  Information Architecture, Voice and Tone, Component Patterns, State Patterns, Interaction
  Primitives, Accessibility Floor, Key Flows, Responsive & Platform, Inspiration &
  Anti-patterns (optional), plus a Mock coverage table and Open questions.
- Every behavioral table row must be implementable and testable; every AC-like statement concrete.
- Cross-reference DESIGN tokens by `{path.to.token}`; do not duplicate visual values.
- No TBD. Mark assumptions `[ASSUMPTION]` and collect them under Open questions.
- Reference the mocks inline: `mockups/pulse-desktop.html`, `mockups/pulse-mobile.html`,
  `mockups/pulse-mobile-today.png`, etc. State once: spines win on conflict.

Return: absolute paths, a 10-line summary of the contracts, and the open questions you had to
mark. Do not modify any other file.
