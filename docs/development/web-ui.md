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
| `/today` (`?project=`) | daily pulse: greeting, «Требует вас», «В движении», «Раннеры», a memory entry card and the week pulse | today read model, user-scoped SSE |
| `/intents` (`?project=`, `?status=`, `?stage=`) | global intents surface with URL filters and table→cards; `?project=` scopes it to one project | `GET /api/intents` (all accessible projects; `?project=` narrows), `POST /api/projects/:key/intents` |
| `/intents/:id` (+ `/spec`, `/critic`, `/plan`, `/build`, `/memory`, `/evidence`) | intent workspace, seven tabs | `GET /api/intents/:id/overview`, `GET /api/intents/:id/messages`, `GET /api/intents/:id/spec/versions`, intent detail, spec, findings, plan, jobs, evidence with its `acceptance` block |
| `/projects` | project list and creation from the shared context, with role and counts | `GET /api/me/context`, `POST /api/projects` |
| `/projects/:key` | project shell, overview tab | `GET /api/projects/:key` |
| `/projects/:key/members` | project members tab | `GET /api/projects/:key/members` |
| `/projects/:key/settings` | project settings tab | `GET/PATCH /api/projects/:key` |
| `/projects/:key/runners` | project runners tab | `GET /api/projects/:key/runners`, registration-token mutation |
| `/projects/:key/intents` | redirects to `/intents?project=:key` | — |
| `/projects/:key/memory` | redirects to `/memory?project=:key` | — |
| `/runners` (`?runner=`) | all runners available to the user; detail loads on demand; `?runner=<id>` opens that runner's sheet | `GET /api/runners`, `GET /api/runners/:id`, `PATCH/DELETE /api/runners/:id`, registration-token mutation |
| `/notifications` | in-app inbox: «Все / Непрочитанные», date grouping, one shared row, optimistic mark-read with rollback, cached and offline states; authenticated shell route, lazy chunk | `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/{id}/read`, `POST /api/notifications/read-all`, user-scoped SSE |
| `/memory` (`?project=`) | memory entry: project list, then per-project search | `GET /api/projects`, `GET /api/projects/:key/memory/search` |
| `/settings` | profile, language, theme and the animation preference | `GET/PATCH /api/auth/me`, `GET /api/me/context` |

The project subtree is `/projects/:key` plus `members`, `settings` and `runners`; `intents` and
`memory` moved to the global surfaces and keep old links alive through redirects: `/projects/:key/intents`
redirects to `/intents?project=:key` and `/projects/:key/memory` redirects to `/memory?project=` with
the project key.
The intent subtree is `/intents/:id` plus `/intents/:id/spec`, `/intents/:id/critic`,
`/intents/:id/plan`, `/intents/:id/build`, `/intents/:id/memory` and `/intents/:id/evidence`.

## Planned (owner)

No product route is planned: the notification inbox is registered (see the route table above) and
owned by `pulse-notifications-inapp`. The intent overview case file and the `?office=1` drawer
remain with `pulse-intent-workspace`; the index of `/intents/:id` keeps the current intent body
until that task ships.

## Read-model APIs

The screen data above is served by the read-model API contract (board task
`pulse-read-models`). Every response is scoped to the caller's accessible projects, an
inaccessible project or intent is a `403`, and archived projects never appear.

| Endpoint | Returns / use |
|---|---|
| `GET /api/me/context` | the user, every accessible project with the caller's role and counts, and one resolved `activeProject` |
| `GET /api/today` | the scoped project, `requiresYou`, `inMotion`, `runners` and a rolling 7-day accepted-intent week |
| `GET /api/intents` | intent summaries across all accessible projects; `?project=` narrows, `?status=`/`?stage=` filter, cursor paging |
| `GET /api/intents/:id/overview` | the ordered stages, the active job, the last persisted event and the next stage |
| `GET /api/intents/:id/messages` | the stored chat history, newest-first with a cursor |
| `GET /api/intents/:id/spec/versions` | spec versions newest-first as metadata only (no `bodyMd`) |
| `GET /api/runners/:id` | runner detail scoped to the caller's projects; `PATCH /api/runners/:id` renames it for the owner or an admin |
| `GET /api/projects/:key/runners` | the runners bound to one project with their visible active job |
| `GET /api/search` | four accessible-only groups (`projects`, `intents`, `runners`, `memory`) over pg_trgm, `q` 2..200 |
| `PATCH /api/auth/me` | persists `locale`, `theme`, `timezone` and `activeProject`; `GET /api/auth/me` returns them |
| `GET /api/events` | user-scoped SSE: without `?project=` it streams all the user's projects; `?project=` keeps the project-scoped stream unchanged |
| `GET /api/notifications` | the caller's inbox, newest-first pages of 50 (max) with `nextCursor` and `unreadCount`; `?unread=true` filters, `sort=unread_first` serves the bell |
| `GET /api/notifications/unread-count` | the caller's unread count for the badge |
| `PATCH /api/notifications/{id}/read` | mark one owned row read; idempotent, a non-owner or hidden row is `404` |
| `POST /api/notifications/read-all` | mark every unread unresolved owned row read and return `updated` |
| `GET /api/projects/:key/memory/bundle` | the project claims (newest first, `?status=`/`?intent=` narrow) and the newest decisions |
| `GET /api/intents/:id/memory` | the claims and decisions attached to one intent |
| `GET /api/memory/health` | per-service `falkordb`/`qdrant`/`ollama` state behind `degraded` |

The screens consume only these read-model DTOs (never the legacy project-scoped screen endpoints),
and each render makes one call per read model: Today is `GET /api/today`, the intent list is one
`GET /api/intents` per filter/page, the project overview adds one `GET /api/intents?limit=5`,
the global runners page is one `GET /api/runners` and the project tab is one
`GET /api/projects/:key/runners`. The active project is stored in the profile **and** carried in
`?project=` on list routes: a URL value wins over the stored `activeProject`, and choosing a
project PATCHes `/api/auth/me` and re-reads the global surfaces without navigating away. The shell
resolves the user, every accessible project, the caller's role and the counts from exactly one
`GET /api/me/context`.

Query budgets (inclusive statements per request, measured in the API tests): `/api/intents` 1..6,
`/api/today` 1..10, `/api/me/context` 1..4, `/api/runners/:id` 1..6, `/api/search` 1..7. The budget
is a statement count, not a latency SLO, and a per-row loop fails it.

## Shell and preferences

`AppShell` composes the top bar (project switcher, command palette trigger, avatar menu), the
sidebar (six sections plus «Новый интент»), the 72 px rail with icon tooltips, the bottom bar with
five slots (Сегодня, Интенты, Runner’ы, Память, «Ещё») and three permanent polite live regions.
The command palette handles `⌘K`/`Ctrl+K`, groups «Действия» and «Перейти», arrow navigation,
`Ctrl+Enter` new-tab, `Escape` and a Tab trap; it stays closed while the «Ещё» sheet or the avatar
menu is open. Above the phone breakpoint the top bar carries the notification bell with the `99+`
badge and a 360 px popover; below it the Today header carries the inbox link and the «Ещё» sheet
lists the inbox (see Notifications).

Preferences are local: `localStorage["intentra.theme"]` (`light`, `dark`, `system`; dark default,
written before paint), `localStorage["intentra.language"]` (`ru`, `en`) and
`localStorage["intentra.motion"]` (`on`, `off`, default `on`, applied as `data-motion` on `<html>`).
The OS `prefers-reduced-motion` rules take precedence over the preference.

## Memory

`/memory?project=` composes search (`GET /api/projects/:key/memory/search`, debounced 250 ms, kind
filter), the claim list from `GET /api/projects/:key/memory/bundle` (freshness, source, conflict, a
detail sheet with the probe, expected result, verifier, commit and code reference), and the bounded
graph from `GET /api/projects/:key/memory/graph` with node focus, a semantic list and the snapshot
cap. `GET /api/memory/health` names the down service in a persistent banner while the Postgres
reads stay usable; offline keeps the TanStack Query cache and offers «Обновить», viewers see «Только
чтение и поиск». `/intents/:id/memory` renders the same claim list for one intent through
`IntentMemoryBlock`. Claims are written only by the runner through the internal API, and
`memory.updated` invalidates the `["memory"]` queries over the SSE stream.

## Roles

Roles come from `GET /api/projects/:key/members` (`owner`, `editor`, `viewer`); organisation
admins are treated as `admin` from `GET /api/auth/me`. `src/auth/permissions.ts` is the single
source of truth: viewers never get mutation controls, editors create intents, answer escalations,
send messages and cancel; owners additionally accept, rework, manage members, project settings and
runner registration tokens; only the runner owner or an admin rotates or revokes a runner. The API
enforces the same rules server-side, so the UI hides controls but never relies on hiding for
authorisation.

## Realtime

`src/api/events.ts` opens one `EventSource` per tab and the shell owns it: every authenticated route
shares one user-scoped `GET /api/events` stream (no `project` query) and pages read its status from
the shell context instead of opening their own. The project-scoped hook `useProjectEvents` stays in
`src/api/events.ts` with its tests, but no page imports it. The stream listens to every contract
event type, invalidates the affected query prefixes (`intents*`, `today`, `runners`, `memory`,
`notifications`) and reconnects with exponential backoff from 1 s to 30 s, passing the last event
id. Replay and live delivery apply the same server-side filters, including the recipient filter for
the two notification types. The stream status drives the honest «live updates paused» banner and
the `#live-connectivity` live region; the offline banner comes from `window` `online`/`offline`
events. The stream is not cached across a project change.

## Notifications

The inbox is a durable per-user pointer to four decisions: escalation opened, acceptance ready,
gate failed, runner offline. Recipients are the acting roles — escalation and gate failed: project
`owner` + `editor`; acceptance: project `owner`; runner offline: the runner owner plus the owners of
the attached projects — the actor is never notified of their own action, and viewers get nothing.
Rows survive a restart, resolve on their decision (answered or expired escalation, accepted or
reworked acceptance) and leave the unread count while staying in «Все». Retention is a fixed 90-day
window cleaned up once per UTC day.

| Method/path | Returns / use |
|---|---|
| `GET /api/notifications?cursor&limit&unread&sort` | `NotificationList` (`items`, `nextCursor`, `unreadCount`), newest-first pages of 50 (max); `?unread=true` filters, `sort=unread_first` serves the bell and never pages |
| `GET /api/notifications/unread-count` | `{ count }` for the bell and the Today badge |
| `PATCH /api/notifications/{id}/read` | `NotificationReadAck`; idempotent (an already read row keeps its `readAt`), `404` for another user's row or a hidden project |
| `POST /api/notifications/read-all` | `{ updated, unreadCount }`; a repeated call is `updated: 0` |

All four require a session; there is no project role on an inbox row. Every read applies the
recipient predicate and the 90-day window, so another user's row and an inaccessible project's row
are both `404`, never `403`.

The two SSE types are `notification.created` and `notification.read`. Notification frames are
recipient-addressed: they carry `recipientUserId` and `projectId: null` (the row may point at a
project, but the frame is not project-scoped), so the user stream delivers them only to their
recipient — live and on SSE replay, fail-closed when `recipientUserId` is absent — and the
project-scoped stream never carries them. `notification.read` is published only when a mark-read
actually changed `readAt`, and resolving a row publishes no frame; the four state-changing types
(`escalation.answered`, `intent.updated`, `job.updated`, `stage.updated`) invalidate
`["notifications"]` instead.

The shell owns the single `EventSource` for the whole tab. Above 768 px the top bar renders the
bell: badge `99+`, a 360 px popover of five `sort=unread_first` rows, «Отметить всё прочитанным»,
«Все уведомления →» and `Esc` returning focus. On the phone the top bar omits the bell; the Today
header links to `/notifications` with the count and the «Ещё» sheet lists the inbox. Arrival toasts
cover only `escalation` and `acceptance` (with «Открыть»); gate-failed and runner-offline arrivals
only move the badge, and the toast stack caps at 3.

The inbox renders a skeleton while loading, «Новых уведомлений нет…» when empty, an inline error
with «Повторить» on a cold failure, and the cached last page with «Журнал уведомлений недоступен —
показаны сохранённые данные» when a refetch fails. Offline it keeps the TanStack Query cache and
shows «Нет связи. Показаны последние загруженные данные.»; the inbox is never assembled from SSE
events.

## Diff summary and privacy

The Build tab renders `diffSummary` from the stored job result: file paths, statuses, additions
and deletions, plus branch, commit, PR link and artifact links. It never renders file content,
patches, logs or test output. `src/api/results.ts` parses that unknown JSON defensively and returns
only those fields.

## Limits of this increment

Some screens stay reachable and explain the state where the control plane has no endpoint yet:

- **Today.** `/today` renders the read-model sections; the `Today` contract carries no memory
  items, so the memory card links to `/memory?project=` instead of inventing data.
- **Intent overview.** The `/intents/:id` index keeps the current card, escalations and session chat;
  the overview case file and `?office=1` drawer belong to `pulse-intent-workspace`.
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
  `src/pages/{LandingPage,LoginPage,AuthErrorPage,SettingsPage,NotificationsPage}.test.tsx`,
  `src/components/shell/{AppShell,TopBar,MoreSheet,CommandPalette,UserMenu,ProjectSwitcher,NotificationBell}.test.tsx`,
  `src/motion/motion.test.tsx`, and the doc/design gates `src/docs/{docs,capabilities,deploy}.test.ts`,
  `src/styles/token-hygiene.test.ts`.
- End-to-end (Playwright, mocked API and mocked Pocket ID redirect): `e2e/smoke.spec.ts` proves the
  public landing, the 401 `returnTo` round-trip, the shell at 1280/900/390 px, scroll restoration,
  language switch and logout; `e2e/full-flow.spec.ts` covers login → `/intents?project=alpha` →
  intent creation → escalation answer → spec → build diff summary → accept, the legacy URL
  redirect, and the viewer read-only checks, asserting no console errors and no password fields.

Commands: `pnpm --filter @intentra/web test`, `pnpm --filter @intentra/web e2e`,
`pnpm --filter @intentra/web build`, and `pnpm --filter @intentra/web budget` (run after `build`).
