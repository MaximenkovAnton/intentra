# Web UI (React SPA)

The SPA in `apps/web` renders the Intentra control plane behind a public entry. Public surfaces
(landing, sign-in, callback errors, not-found) render without a session; every product surface
renders inside the Pulse `AppShell` after `/api/auth/me` resolves. It talks to the API only through
the generated `openapi-fetch` client (`src/api/schema.d.ts`), keeps server state in TanStack Query
and subscribes to `/api/events` for live updates.

Mobile web and the PWA are first-class targets: every screen ships with full parity between
desktop and phone. The shell switches at 767/768 px (bottom bar instead of sidebar/rail) and at
1199/1200 px (72 px icon rail instead of the 240 px sidebar), with the top bar at 56 px and
`env(safe-area-inset-bottom)` under the bottom bar.

## Layouts and routing

The router (`src/router.tsx`) has exactly two layout branches:

- **public** (`PublicLayout`): `/`, `/login`, `/auth/error`, `/$` (public 404). `/` and `/login`
  redirect a signed-in visitor to `/today`; `/login` carries `?returnTo=` into the Pocket ID link.
- **authenticated** (`AuthenticatedShell`, guarded by `beforeLoad` on `GET /api/auth/me`): every
  product route. A `401` becomes `/login?returnTo=<path+search+hash>`; a non-auth failure renders
  the boot error screen on the same path.

Authenticated pages are lazy route components; the public pages stay eager. `staticData.titleKey`
feeds one `RouteMetadata` component that writes `«{Поверхность} — Intentra»`, moves focus to the
surface `h1` (`tabindex="-1"`) and restores scroll (`scrollRestoration: true`).

## Screens and routes

These are the routes registered in `src/router.tsx`:

| Route | Screen | Data |
|---|---|---|
| `/` | public landing: hero, static live card, three steps, trust and privacy | — (signed-in → `/today`) |
| `/login` | Pocket ID sign-in with `returnTo` | `GET /api/auth/login?redirect=`, `returnTo` search param |
| `/auth/error` | callback error with retry and back links | `error` search param |
| `/$` | public not-found surface | — |
| `/today` | daily pulse placeholder (owner `pulse-today-intents`) | — |
| `/intents` (`?project=`) | global intents surface; `?project=` scopes it to one project | `GET /api/projects/:key/intents` |
| `/intents/:id` (+ `/spec`, `/critic`, `/plan`, `/build`, `/memory`, `/evidence`) | intent workspace, seven tabs | intent detail, spec, findings, plan, jobs, evidence |
| `/projects` | project list and creation | `GET/POST /api/projects` |
| `/projects/:key` | project shell, overview tab | `GET /api/projects/:key` |
| `/projects/:key/members` | project members tab | `GET /api/projects/:key/members` |
| `/projects/:key/settings` | project settings tab | `GET/PATCH /api/projects/:key` |
| `/projects/:key/runners` | project runners tab | `GET /api/runners`, registration-token mutation |
| `/projects/:key/intents` | redirects to `/intents?project=:key` | — |
| `/projects/:key/memory` | redirects to `/memory?project=:key` | — |
| `/runners` | all runners available to the user | `GET /api/runners` |
| `/memory` (`?project=`) | memory entry: project list, then per-project search | `GET /api/projects`, `GET /api/projects/:key/memory/search` |
| `/settings` | profile, language, theme and the animation preference | `GET /api/auth/me` |

The project subtree is `/projects/:key` plus `members`, `settings` and `runners`; `intents` and
`memory` moved to the global surfaces and keep old links alive through redirects: `/projects/:key/intents`
redirects to `/intents?project=:key` and `/projects/:key/memory` redirects to `/memory?project=` with
the project key.
The intent subtree is `/intents/:id` plus `/intents/:id/spec`, `/intents/:id/critic`,
`/intents/:id/plan`, `/intents/:id/build`, `/intents/:id/memory` and `/intents/:id/evidence`.

## Planned (owner)

These routes are not registered yet; each row names the board task that owns it:

| Route | Surface | Owner |
|---|---|---|
| `/notifications` | in-app notification centre, bell and unread counters | `pulse-notifications-inapp` |

The intent overview case file and the `?office=1` drawer remain with `pulse-intent-workspace`; the
index of `/intents/:id` keeps the current intent body until that task ships.

## Shell and preferences

`AppShell` composes the top bar (project switcher, command palette trigger, avatar menu), the
sidebar (six sections plus «Новый интент»), the 72 px rail with icon tooltips, the bottom bar with
five slots (Сегодня, Интенты, Runner’ы, Память, «Ещё») and three permanent polite live regions.
The command palette handles `⌘K`/`Ctrl+K`, groups «Действия» and «Перейти», arrow navigation,
`Ctrl+Enter` new-tab, `Escape` and a Tab trap; it stays closed while the «Ещё» sheet or the avatar
menu is open. Bell and unread counters are intentionally absent until the read models exist.

Preferences are local: `localStorage["intentra.theme"]` (`light`, `dark`, `system`; dark default,
written before paint), `localStorage["intentra.language"]` (`ru`, `en`) and
`localStorage["intentra.motion"]` (`on`, `off`, default `on`, applied as `data-motion` on `<html>`).
The OS `prefers-reduced-motion` rules take precedence over the preference.

## Memory

The memory endpoints exist and are wired: the project memory surface calls
`GET /api/projects/:key/memory/search`, and `GET /api/projects/:key/memory/graph` serves the graph
snapshot. The intent Memory tab and the graph view are owned by `pulse-memory`, which replaces the
current notice with the finished surface.

## Roles

Roles come from `GET /api/projects/:key/members` (`owner`, `editor`, `viewer`); organisation
admins are treated as `admin` from `GET /api/auth/me`. `src/auth/permissions.ts` is the single
source of truth: viewers never get mutation controls, editors create intents, answer escalations,
send messages and cancel; owners additionally accept, rework, manage members, project settings and
runner registration tokens; only the runner owner or an admin rotates or revokes a runner. The API
enforces the same rules server-side, so the UI hides controls but never relies on hiding for
authorisation.

## Realtime

`src/api/events.ts` opens `EventSource("/api/events?project=<key>")`, listens to every contract
event type, invalidates the affected query prefixes (`intents*`, `runners`, `memory`) and
reconnects with exponential backoff from 1 s to 30 s, passing the last event id. The stream is
opened once per project-scoped surface: the project shell, the intent workspace and
`/intents?project=`.

## Diff summary and privacy

The Build tab renders `diffSummary` from the stored job result: file paths, statuses, additions
and deletions, plus branch, commit, PR link and artifact links. It never renders file content,
patches, logs or test output. `src/api/results.ts` parses that unknown JSON defensively and returns
only those fields.

## Limits of this increment

Some screens stay reachable and explain the state where the control plane has no endpoint yet:

- **Today.** `/today` is an honest placeholder until `pulse-today-intents` ships the read model.
- **Intent overview.** The `/intents/:id` index keeps the current card, escalations and session chat;
  the overview case file and `?office=1` drawer belong to `pulse-intent-workspace`.
- **Chat history.** `POST /api/intents/:id/messages` exists, `GET` is missing: the Office tab shows
  messages sent in the current session and says so.
- **Spec versions.** `GET /api/intents/:id/spec` returns the latest spec only.
- **Settings.** User and organisation management is delegated to Pocket ID; settings shows
  identity, language, theme and animation only.
- **Artifacts.** There is no artifacts endpoint; diff summary and links are read from `job.result`.
- **AUTH_MODE=dev indicator.** `AUTH_MODE` is server-side only; `/api/auth/me` exposes no auth mode.

## Deploy and security

`infra/compose/nginx.conf` deploys the CSP. `style-src 'self' 'unsafe-inline'` is required by the
Radix overlay stack (`react-remove-scroll` injects a runtime `<style>`); `script-src` stays pinned
to the theme-bootstrap `sha256-` hash with no `'unsafe-inline'`. `img-src 'self' data:` stays, so
the avatar shows initials until a deploy decision names the IdP origin. The route split keeps the
authenticated shell out of the entry's static JavaScript; `scripts/route-split.test.mjs` checks the
built manifest and `scripts/check-budget.mjs` enforces 180 KB gzip JS, 30 KB CSS and four woff2.

## Tests

- Unit/component (Vitest + Testing Library): `src/router.test.tsx` (public surfaces, 401 guard with
  `returnTo`, boot error, pending screen, every authenticated route in the shell, legacy redirects,
  intent deep links, titles and `h1` focus), `src/auth/returnTo.test.ts`,
  `src/components/{SignedInRedirect,SessionExpiryRedirect}.test.tsx`,
  `src/pages/{LandingPage,LoginPage,AuthErrorPage,SettingsPage}.test.tsx`,
  `src/components/shell/{AppShell,TopBar,MoreSheet,CommandPalette,UserMenu,ProjectSwitcher}.test.tsx`,
  `src/motion/motion.test.tsx`, and the doc/design gates `src/docs/{docs,capabilities,deploy}.test.ts`,
  `src/styles/token-hygiene.test.ts`.
- End-to-end (Playwright, mocked API and mocked Pocket ID redirect): `e2e/smoke.spec.ts` proves the
  public landing, the 401 `returnTo` round-trip, the shell at 1280/900/390 px, scroll restoration,
  language switch and logout; `e2e/full-flow.spec.ts` covers login → `/intents?project=alpha` →
  intent creation → escalation answer → spec → build diff summary → accept, the legacy URL
  redirect, and the viewer read-only checks, asserting no console errors and no password fields.

Commands: `pnpm --filter @intentra/web test`, `pnpm --filter @intentra/web e2e`,
`pnpm --filter @intentra/web build`, and `pnpm --filter @intentra/web budget` (run after `build`).
