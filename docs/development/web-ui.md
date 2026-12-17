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
  redirect a signed-in visitor to `/overview`; `/login` carries `?returnTo=` into the Pocket ID link.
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
| `/` | public landing: hero with the illustrative product demo, problem, a new way to work, four steps, five ambition levels, trust and the final CTA | — (signed-in → `/overview`); no new API call |
| `/register` | public closed-registration surface: the honest notice, Pocket ID sign-in and a back link; no form and no endpoint | — (signed-in → `/overview`) |
| `/login` | Pocket ID sign-in with `returnTo` | `GET /api/auth/login?redirect=`, `returnTo` search param |
| `/auth/error` | callback error with retry and back links | `error` search param |
| `/$` | public not-found surface | — |
| `/today` (`?project=`) | legacy redirect to /overview, keeping `?project=` | — |
| `/intents` (`?q=`, `?status=`, `?project=`, `?stage=`, `?author=`) | global intents index: one list grouped В работе → В очереди → Завершённые (dropped rows count as done), a sticky panel with a title search, the three group filters, a project listbox, a stage listbox, an author listbox and «Новое намерение», and an 8+4 reveal from a scroll sentinel; `?status=` holds the three group ids; `?project=` scopes it to one project; `?author=` is `me` (canonicalized away), `all` or a user id and defaults to the current user; the queued group orders by priority rank descending, then `createdAt` and `id`; a row shows the priority badge and the author | `GET /api/intents` (all accessible projects; `?project=`/`?stage=` narrow; the cursor pages are accumulated client-side), `POST /api/projects/:key/intents` |
| `/overview` (`?project=`) | canonical authenticated home: «Требует внимания» (escalations and awaiting acceptance), «В работе» (building/verifying title + ten dots), «Состояние системы» (the four real runner states) and «Последние результаты» (the three latest accepted) | `GET /api/today` and one `GET /api/intents?status=accepted` |
| `/intents/:id` (`?office=1`) | intent workspace «Обзор»: breadcrumb «Намерения › …», `h1`, state badge, time-in-state, ten dots and the `statement`; «Текущее положение» with «Что уже установлено», «Что происходит сейчас», «Какой шаг ожидается», «Требует вашего решения», the link «Проверить результат» to the acceptance tab and the «Front Office» navigation to `/intents/:id/office`; a compact stage rail built from the intent workflow, with stage labels by kind and each step marked done, current or queued; `?office=1` is accepted and ignored: it opens the default «Обзор» tab and no dialog | intent detail, `GET /api/intents/:id/overview`, `/plan`, `/evidence`, `/me/context`, `GET /api/workflows`; spec accept and the rework/cancel/retry/resume mutations |
| `/intents/:id/context` | «Контекст» workspace tab: the request, objective and success signals, in-scope/out-of-scope bounds, clarifications and decisions, memory, the shared participants block (owner and participants, «Вы» for the viewer), the open-escalation count and the «Front Office» navigation to `/intents/:id/office`; no fabricated values | intent detail, `GET /api/intents/:id/evidence` (decisions), `/overview`, `/memory`, `/me/context` |
| `/intents/:id/execution` | «Исполнение» workspace tab: one hierarchy — intent root → plan tasks → each task's workflow steps — through the shared `IntentRow`, each task's catalog workflow title, collapse and a task-title link to the task page, the task's jobs ordered by that workflow and then `review`; the honest empty state when the plan has no tasks, and no universal Spec/Critic/Plan/Build list | intent detail, `GET /api/intents/:id/plan`, `/evidence` (jobs, verdicts, stages, gates), `/overview` (active job), `GET /api/workflows` |
| `/intents/:id/acceptance` | «Приёмка» workspace tab: DoD rows (time/duration first, one status column at the right), gates, verdicts, the spec version with its sha256 prefix chip and body disclosure, metrics and findings behind disclosures, the research result block with its summary, changed files, report path and optional PR link, and the only «Принять» action (a manager of an `awaiting_acceptance` intent); the DoD table is hidden when `Evidence.acceptance` is `null` | intent detail, `GET /api/intents/:id/evidence`, `/spec`, `/findings`, `/me/context`, `POST /api/intents/:id/accept` |
| `/intents/:id/tasks/:taskId` | standalone lazy task page: breadcrumb «Намерения › … › Исполнение › <задача>», `h1`, the task's catalog workflow title, «К исполнению», the task's workflow steps from its jobs in that workflow's order and then `review`, with the build diff summary behind a disclosure, its spec, dependencies, files, review lens, acceptance criteria and its review findings; a `research` task also shows its report path and the result link; an honest not-found state for an unknown task | intent detail, `GET /api/intents/:id/plan`, `/evidence` (jobs, verdicts), `/findings`, `GET /api/workflows` |
| `/intents/:id/office` | standalone Front Office page (a lazy sibling route, not inside the workspace chrome): its own breadcrumb «Намерения › … › Front Office», `h1` «Front Office», «К обзору» to `/intents/:id`, a header line with the status badge and, once chosen, the workflow title as «Pipeline: …»/«Пайплайн: …», the intent participants, every message with its author (`Intentra` for the assistant, «Автор не указан» for a legacy row with no author, «это я» on the viewer's own), the message time, the «Показать более ранние» cursor history with its honest end, an escalation answer form with «Свой вариант» and a 20 000-character composer; an editor gets the start action (`draft`/`clarifying`, no stage row, no active job) and the drop action with a required 1..2000-character reason, hidden on a terminal intent; a viewer gets a read-only history and browser Back returns to the workspace | intent detail (participants, open escalations), `GET /api/intents/:id/messages`, `POST /api/intents/:id/messages`, `POST /api/intents/:id/answer`, `POST /api/intents/:id/start`, `POST /api/intents/:id/drop`, `GET /api/workflows`, `/me/context` |
| `/intents/:id/spec`, `/intents/:id/critic`, `/intents/:id/plan`, `/intents/:id/build` | legacy tab URLs redirect (`replace`) to `/intents/:id/execution` | — |
| `/intents/:id/memory` | legacy tab URL redirects to `/intents/:id/context` | — |
| `/intents/:id/evidence` | legacy tab URL redirects to `/intents/:id/acceptance` | — |
| `/projects` | project list and creation from the shared context, with role and counts | `GET /api/me/context`, `POST /api/projects` |
| `/projects/:key` | project shell, overview tab | `GET /api/projects/:key` |
| `/projects/:key/members` | project members tab | `GET /api/projects/:key/members` |
| `/projects/:key/settings` | project settings tab | `GET/PATCH /api/projects/:key` |
| `/projects/:key/runners` | project runners tab grouped by owner with a collapsed «Отозванные» section | `GET /api/projects/:key/runners`, registration-token mutation |
| `/projects/:key/intents` | redirects to `/intents?project=:key` | — |
| `/projects/:key/memory` | redirects to `/memory?project=:key` | — |
| `/runners` (`?runner=`) | all runners available to the user grouped by owner with a collapsed «Отозванные» section; detail loads on demand; `?runner=<id>` opens that runner's sheet | `GET /api/runners` (summary with `ownerName` and telemetry), `GET /api/runners/:id`, `PATCH/DELETE /api/runners/:id`, registration-token mutation |
| `/notifications` | in-app inbox: «Все / Непрочитанные», date grouping, one shared row, optimistic mark-read with rollback, cached and offline states; authenticated shell route, lazy chunk | `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/{id}/read`, `POST /api/notifications/read-all`, user-scoped SSE |
| `/memory` (`?project=`) | memory entry: project rows through the shared `IntentRow`, then per-project search, the `StudyPanel` latest study run from `GET /api/projects/:key/study` with its state (`none`, `waiting_runner`, `researching`, `reviewing`, `awaiting_acceptance`, `accepted`, `rejected`, `failed` with the reason), current stage kind and status, the editor and owner study refresh control (`memory.study.refresh`, separate from the offline banner `memory.refresh`) that calls `POST /api/projects/:key/study/refresh` and is disabled while `canRefresh` is false or the mutation is pending with a visible list of every `refreshBlockedBy` reason (`no_runner`, `no_source`, `study_running`) and no tooltip, while a viewer sees the run state and the offline banner refresh without the study control, the `SourceSetEditor` source set with whole-repository, selected-path chip and empty states plus editor add, remove, save and whole-repository reset controls, the claim rows with their freshness/source and a «Почему так» detail sheet, and a breadcrumb «Память › проект» on the project detail | `GET /api/projects`, `GET /api/projects/:key` (the detail heading), `GET /api/projects/:key/memory/search`, `GET /api/projects/:key/study`, `POST /api/projects/:key/study/refresh`, `GET/PUT /api/projects/:key/sources` |
| `/settings` | profile, the IANA time zone, language, theme, the animation preference and the «Настройки уведомлений» link to `/settings/notifications` | `GET/PATCH /api/auth/me`, `GET /api/me/context` |
| `/settings/notifications` | notification settings: availability and browser-permission banners, four event groups with an event multi-select (locked in-app), quiet hours (switch, start/end, read-only effective zone) and the push device list | `GET/PATCH /api/channels`, `POST/DELETE /api/channels/push/subscriptions`, `POST/DELETE /api/channels/telegram/link` |
| `/agents` | instance-admin agent team catalogue: Agents/Skills tabs of shared `IntentRow` rows with an expandable detail (slug, stages, skills, description, goal or body) and a row enable switch, CRUD sheets and delete confirmation; a non-admin sees the forbidden panel and the page issues no admin request | `GET/POST /api/admin/agents`, `PATCH/DELETE /api/admin/agents/:id`, `DELETE /api/admin/agents/:id/skills/:slug`, `GET/POST /api/admin/skills`, `PATCH/DELETE /api/admin/skills/:id` |

The project subtree is `/projects/:key` plus `members`, `settings` and `runners`; `intents` and
`memory` moved to the global surfaces and keep old links alive through redirects: `/projects/:key/intents`
redirects to `/intents?project=:key` and `/projects/:key/memory` redirects to `/memory?project=` with
the project key.
The intent subtree is `/intents/:id` plus the three routed tabs `/intents/:id/context`,
`/intents/:id/execution` and `/intents/:id/acceptance` beside «Обзор», the standalone task route
`/intents/:id/tasks/:taskId`, and the standalone Front Office page `/intents/:id/office`. Stage
order and workflow titles come from `GET /api/workflows`; the client keeps no stage list. `dropped`
is the fourth terminal status: the shell hides the cancel action and the failure block, shows the
finished-time title, and the list keeps dropped rows in «Завершённые». Six legacy tab URLs stay alive
as `beforeLoad` redirects with `replace: true`: `/intents/:id/spec`, `/intents/:id/critic`,
`/intents/:id/plan` and `/intents/:id/build` redirect to `/intents/:id/execution`;
`/intents/:id/memory` redirects to `/intents/:id/context`; `/intents/:id/evidence` redirects to
`/intents/:id/acceptance`.

### Execution hierarchy and the task page

«Исполнение» renders one data-driven hierarchy: the intent root is the first `IntentRow`, each plan
task is a child row with its catalog workflow title, dots and time, and expanding a task appends the
steps of the jobs whose payload carries that `taskId`, ordered by the task's workflow and
then `review` (`reproduce` before `build` in `bugfix`, `tests` in `test-authoring`, `research` in
`research`, `docs` in `docs`). Collapse hides a task's steps and flips `aria-expanded`; dots are
computed from plan, jobs and verdicts with the four fixed states (a failed task is a status
subtitle, not a fifth dot). A task title opens the standalone `/intents/:id/tasks/:taskId` page
outside the workspace chrome: it reads the same plan, jobs and verdicts for that task and shows the
task's catalog workflow title, its workflow-ordered steps, spec, dependencies, files, review lens,
acceptance criteria and review findings, plus the report path and result link for a `research`
task; «К исполнению» and the browser Back button return to `/intents/:id/execution`. The plan is
flat — `PlanTask` has no parent/children field — so the third level is the task's own workflow and a
nested plan is the documented gap; `IntentRow.children` is already ready for it.

## Planned (owner)

No product route is planned: the notification inbox, the intent workspace and the Front Office
page are registered (see the route table above). The inbox is owned by
`pulse-notifications-inapp`; the four workspace tabs and the task page are delivered by
`pulse-intent-workspace`; the Front Office page is delivered by
`ux2-front-office-participants`.

## Read-model APIs

The screen data above is served by the read-model API contract (board task
`pulse-read-models`). Every response is scoped to the caller's accessible projects, an
inaccessible project or intent is a `403`, and archived projects never appear.

| Endpoint | Returns / use |
|---|---|
| `GET /api/me/context` | the user, every accessible project with the caller's role and counts, and one resolved `activeProject` |
| `GET /api/workflows` | the intent and task workflow catalog: each workflow's `id`, `title`, `scope` (`intent`/`task`) and ordered `stages` (`id`, `kind`, `title`, optional `maxRounds`); the web caches it under `["workflows"]` with `staleTime` 5 min and takes stage order and workflow titles from it |
| `GET /api/today` | the scoped project, `requiresYou`, `inMotion`, `runners` and a rolling 7-day accepted-intent week |
| `GET /api/intents` | intent summaries across all accessible projects; `?project=` and `?stage=` narrow, cursor paging. `/intents` sends neither `status` nor `q` and applies its groups, order, title search and author filter client-side |
| `GET /api/intents/:id/overview` | the ordered stages, the active job, the last persisted event and the next stage |
| `GET /api/intents/:id/messages` | the stored chat history, newest-first with a cursor |
| `GET /api/intents/:id/spec/versions` | spec versions newest-first as metadata only (no `bodyMd`) |
| `GET /api/runners` | one summary statement over the caller's runners: `ownerName`, caller-visible `projectKeys`/`activeJob`, `adapters` and the reported telemetry, plus one batched releases query |
| `GET /api/runners/:id` | runner detail scoped to the caller's projects with `ownerName`; `PATCH /api/runners/:id` renames it for the runner owner only |
| `GET /api/projects/:key/runners` | the runners bound to one project with their visible active job |
| `GET /api/search` | four accessible-only groups (`projects`, `intents`, `runners`, `memory`) over pg_trgm, `q` 2..200 |
| `PATCH /api/auth/me` | persists `locale`, `theme`, `timezone` and `activeProject`; `GET /api/auth/me` returns them |
| `GET /api/events` | user-scoped SSE: without `?project=` it streams all the user's projects; `?project=` keeps the project-scoped stream unchanged |
| `GET /api/notifications` | the caller's inbox, newest-first pages of 50 (max) with `nextCursor` and `unreadCount`; `?unread=true` filters, `sort=unread_first` serves the bell |
| `GET /api/notifications/unread-count` | the caller's unread count for the badge |
| `PATCH /api/notifications/{id}/read` | mark one owned row read; idempotent, a non-owner or hidden row is `404` |
| `POST /api/notifications/read-all` | mark every unread unresolved owned row read and return `updated` |
| `GET /api/projects/:key/memory/bundle` | the project claims (newest first, `?status=`/`?intent=` narrow) and the newest decisions |
| `GET /api/projects/:key/sources` | the resolved source set: whole repository, selected paths or empty (also served under `/api/projects/:key/memory/sources`) |
| `GET /api/projects/:key/study` | the latest study run state (`none`, `waiting_runner`, `researching`, `reviewing`, `awaiting_acceptance`, `accepted`, `rejected`, `failed` with the reason), current stage kind and status, failure reason, source set and `refreshBlockedBy` (`no_runner`, `no_source`, `study_running`) |
| `POST /api/projects/:key/study/refresh` | creates a new study intent over the saved source set for an editor or owner and returns 201 with the new intent and overview; 409 with `details.reasons` when the source set is empty or a study run is active |
| `PUT /api/projects/:key/sources` | replaces the source set for an editor or owner; `paths: null` restores the whole repository (also served under `/api/projects/:key/memory/sources`) |
| `GET /api/intents/:id/memory` | the claims and decisions attached to one intent |
| `GET /api/memory/health` | per-service `falkordb`/`qdrant`/`ollama` state behind `degraded` |

The screens consume only these read-model DTOs (never the legacy project-scoped screen endpoints),
and each render makes one call per read model: Today is `GET /api/today`, the intent list is one
`GET /api/intents` per filter/page, the project overview adds one `GET /api/intents?limit=5`,
the global runners page is one `GET /api/runners` and the project tab is one
`GET /api/projects/:key/runners`; the workflow catalog is one `GET /api/workflows` shared by every
intent surface and cached for 5 minutes. The active project is stored in the profile **and** carried in
`?project=` on list routes: a URL value wins over the stored `activeProject`, and choosing a
project PATCHes `/api/auth/me` and re-reads the global surfaces without navigating away. The shell
resolves the user, every accessible project, the caller's role and the counts from exactly one
`GET /api/me/context`.

Query budgets (inclusive statements per request, measured in the API tests): `/api/intents` 1..6,
`/api/today` 1..10, `/api/me/context` 1..4, `/api/runners/:id` 1..6, `/api/search` 1..7. The budget
is a statement count, not a latency SLO, and a per-row loop fails it.

## Shell and preferences

`AppShell` composes the full-width top bar (brand lockup, command palette trigger, notification
bell, account menu), the
sidebar (seven sections for an instance admin, six otherwise, plus «Новый интент»), the 72 px
rail with icon tooltips, the bottom bar with
five slots (Сегодня, Интенты, Runner’ы, Память, «Ещё») and three permanent polite live regions.
The command palette handles `⌘K`/`Ctrl+K`, groups «Действия» and «Перейти», arrow navigation,
`Ctrl+Enter` new-tab, `Escape` and a Tab trap; it stays closed while the «Ещё» sheet or the avatar
menu is open. The top bar carries the notification bell with the `99+` badge and a 360 px popover
at every breakpoint; on the phone the «Ещё» sheet also lists the inbox. The account menu holds the
project switcher, the settings link, the instance-admin «Команда агентов» entry and sign-out;
language and theme are configured on `/settings` only (see Notifications).

Preferences are local: `localStorage["intentra.theme"]` (`light`, `dark`, `system`; dark default,
written before paint), `localStorage["intentra.language"]` (`ru`, `en`) and
`localStorage["intentra.motion"]` (`on`, `off`, default `on`, applied as `data-motion` on `<html>`).
The OS `prefers-reduced-motion` rules take precedence over the preference.

## Memory

`/memory?project=` composes search (`GET /api/projects/:key/memory/search`, debounced 250 ms, kind
filter), the `SourceSetEditor` resolved project source set from `GET /api/projects/:key/sources`
(also served under `/api/projects/:key/memory/sources`), and the `StudyPanel` latest study run
state from `GET /api/projects/:key/study` with every state
(`none`, `waiting_runner`, `researching`, `reviewing`, `awaiting_acceptance`, `accepted`, `rejected`,
`failed` with the reason), the current stage kind and status, and the source set summary.
`SourceSetEditor` shows the mode `whole` for the whole repository, `paths` for removable path
chips or `empty` when no source is configured; a project with a repository and no stored set
resolves to `whole`, and a project without a repository resolves to `empty`. An editor or owner
adds a trimmed path, removes paths, saves through `PUT /api/projects/:key/sources` with
`{ paths: string[] | null }` and resets to the whole repository by saving `null`. It rejects an
empty path client side and shows the API validation message for a server 400. A viewer reads the
set without add, remove or save controls. A save
invalidates `["projects", "sources", key]` and `["study"]`, so the study refresh reasons update, and
a remount reads the saved set back. An editor or owner gets the study refresh control
`memory.study.refresh` which calls
`POST /api/projects/:key/study/refresh` and is disabled while `canRefresh` is false or the mutation
is pending, with a visible list of every `refreshBlockedBy` reason (`no_runner`, `no_source`,
`study_running`) and no tooltip; a viewer keeps the offline banner refresh `memory.refresh` and has
no study control. The study query key is `["study", key]`, a refresh success invalidates
`["study"]`, `["intents"]` and `["memory"]`, and `runner.updated`, `intent.updated`,
`stage.updated`, `job.updated` and `memory.updated` invalidate `["study"]`; the claim list from
`GET /api/projects/:key/memory/bundle` renders as shared `IntentRow`s (freshness,
source and conflict in the row, a «Почему так» detail sheet with the probe, expected result, verifier,
commit and code reference), and the bounded graph from `GET /api/projects/:key/memory/graph` with node
focus, a semantic list and the snapshot cap. The project list and the project detail use the same rows;
the detail carries a breadcrumb «Память › проект» and takes its heading from `GET /api/projects/:key`,
so a project outside the first page of `GET /api/projects` still gets its name; a blank `?project=`
falls back to the memory entry. `GET /api/memory/health` names the down service in a persistent banner while the Postgres
reads stay usable; offline keeps the TanStack Query cache and offers «Обновить», viewers see «Только
чтение и поиск». The «Контекст» tab (`/intents/:id/context`) renders the same claim list for one
intent through `IntentMemoryBlock`; the legacy `/intents/:id/memory` URL redirects there. Claims are
written only through the internal API, and `memory.updated` invalidates the `["memory"]` and
`["study"]` queries over the SSE stream.

## Roles

Roles come only from project membership (`GET /api/projects/:key/members` and the `projects` list
of `GET /api/me/context`): `owner`, `editor`, `viewer`. The instance-admin flag in
`GET /api/auth/me` (`isAdmin`) is not a project role and grants no project access; it labels the
instance profile on the settings screen and unlocks the `/agents` agent team catalogue, whose
`/api/admin/*` routes enforce the same rule with `requireAdmin` server-side. A non-admin who opens
`/agents` directly sees «Нужны права администратора интентра.» and the page makes no admin
request. `src/auth/permissions.ts` is the single source of
truth: viewers never get mutation controls, editors create intents, start them, drop them with a
reason, answer escalations, send messages and cancel; owners additionally accept, rework, manage
members, project settings and runner registration tokens; only the runner owner rotates, renames or
revokes a runner. The API
enforces the same rules server-side, so the UI hides controls but never relies on hiding for
authorisation. A `403` from `GET /api/projects/:key` renders «Нет доступа к проекту» with a link
back to `/projects` and no retry action, because retrying cannot grant membership.

## Realtime

`src/api/events.ts` opens one `EventSource` per tab and the shell owns it: every authenticated route
shares one user-scoped `GET /api/events` stream (no `project` query) and pages read its status from
the shell context instead of opening their own. The project-scoped hook `useProjectEvents` stays in
`src/api/events.ts` with its tests, but no page imports it. The stream listens to every contract
event type, invalidates the affected query prefixes (`intents*`, `today`, `runners`, `memory`,
`study`, `notifications`) and reconnects with exponential backoff from 1 s to 30 s, passing the last event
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
| `GET /api/notifications/unread-count` | `{ count }` for the bell |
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

The shell owns the single `EventSource` for the whole tab. The top bar renders the bell at every
breakpoint: badge `99+`, a 360 px popover of five `sort=unread_first` rows, «Отметить всё
прочитанным», «Все уведомления →» and `Esc` returning focus; on the phone the «Ещё» sheet also
lists the inbox. Arrival toasts
cover only `escalation` and `acceptance` (with «Открыть»); gate-failed and runner-offline arrivals
only move the badge, and the toast stack caps at 3.

The inbox renders a skeleton while loading, «Новых уведомлений нет…» when empty, an inline error
with «Повторить» on a cold failure, and the cached last page with «Журнал уведомлений недоступен —
показаны сохранённые данные» when a refetch fails. Offline it keeps the TanStack Query cache and
shows «Нет связи. Показаны последние загруженные данные.»; the inbox is never assembled from SSE
events.

## Notification channels

Three out-of-band channels extend the inbox: Web Push (VAPID), Telegram through one operator bot
and Email over SMTP. A notification is offered to every channel enabled for its kind;
`/settings/notifications` renders four event groups with an event multi-select of push, Telegram
and email, the in-app row locked on, a channel the deployment has not configured disabled, and
delivery never blocks the request that produced the decision. An app-owned worker ticks every 5 s: a transient failure
retries at `min(1000 * 2^attempts, 300000)` ms up to five attempts, a push endpoint answering
`410`, `404` or `403` is deleted and the delivery failed, and only pending rows whose notification
is still unread and unresolved are sent. A run of non-escalation rows is condensed into one 08:00
digest per enabled channel (count, `kind · project · title` lines, one `/notifications` link).
Details are in [`docs/adr/2026-11-28-notification-channels.md`](../adr/2026-11-28-notification-channels.md).

Quiet hours are `22:00–08:00` in the profile IANA zone (`users.timezone`, `UTC` fallback),
compared as a local `[start, end)` window that may cross midnight. An escalation passes through,
the other three kinds are held and delivered at 08:00, not at the quiet-hours end. The zone has
one writer, General settings: `PATCH /api/auth/me {timezone}` from `/settings`; the notification
settings page shows the effective zone read-only and `PATCH /api/channels` never stores it.

| Method/path | Returns / use |
|---|---|
| `GET /api/channels` | `ChannelSettings`: four preferences with defaults merged, quiet hours `{enabled,start,end,timezone}`, `digestHour:"08:00"`, channel availability, the VAPID public key and the caller's push subscriptions |
| `PATCH /api/channels` | `{preferences?, quietHours?}` (validated, no `timezone`) → merged `ChannelSettings`; never writes `users.timezone` |
| `POST /api/channels/push/subscriptions` | `{endpoint, keys, label?}` → the caller's subscription `201`; same-endpoint upsert, another user's endpoint moves to the caller and the cap is 20 |
| `DELETE /api/channels/push/subscriptions/{id}` | `{removed:true}`; another user's id is `404` |
| `POST /api/channels/telegram/link` | a single-use 8-character code, the `t.me/<bot>?start=<code>` deep link and `expiresAt`; invalidates the previous unconsumed code, three issues per hour |
| `DELETE /api/channels/telegram/link` | `{linked:false, username:null}`; delivery to the chat stops |
| `POST /api/webhooks/telegram` | the Bot API update with `X-Telegram-Bot-Api-Secret-Token`; `/start <code>` links the chat, always `200 {ok:true}` once the secret matches, `401` without it and 60 requests/minute |
| `GET /api/channels/email/unsubscribe?token=` | a session-less `text/html` confirmation page; turns all four `email_enabled` off idempotently |
| `POST /api/channels/email/unsubscribe?token=` | the RFC 8058 one-click target, `{emailDisabled:true}` without a session |

The channel configuration is optional and paired: an incomplete group is a startup `ConfigError`,
an absent group means the channel is unavailable, and Web Push needs no environment at all — the
first start generates and stores one VAPID pair.

| Variable | Rule |
|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | both or neither; the 87-character public and 43-character private base64url pair; the environment pair wins over the generated one |
| `VAPID_SUBJECT` | an `https:` or `mailto:` contact; defaults to `mailto:noreply@<PUBLIC_URL host>` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` | all three or none; username `[A-Za-z0-9_]{5,32}`; the 16–256 character secret is the `setWebhook` `secret_token`, compared in constant time |
| `SMTP_URL`, `EMAIL_FROM`, `EMAIL_UNSUBSCRIBE_SECRET` | all three or none; an `smtp:`/`smtps:` URL, the sender address, and a secret of at least 32 characters that signs the one-click unsubscribe token |

Payload privacy is one rule for all three channels: one builder emits the deep link, the kind, the
project name and the title only. A push payload is exactly `{kind, projectName, title, deepLink}`
(body `project · title`, at most 2048 bytes); the question, spec, answers, findings, paths, diffs,
logs and tokens are never included. Email and Telegram render the same fields, and the API never
serves the VAPID private key, the bot token, the webhook secret, the SMTP URL or the unsubscribe
secret.

`/settings/notifications` is a lazy route reached from the `/settings` link «Настройки уведомлений».
The authenticated shell registers `/sw.js` exactly once (with `?sw=1` in development or in a
production build) through `registerChannelWorker()`, and the sign-out path revokes this browser's
push subscription before the logout request through `revokeChannelPush()`, best-effort: the
sign-out completes even when the unsubscribe rejects. The worker shows the push notification with
its deep link and closes and focuses or opens the matching route on click.

## Diff summary and privacy

The task page's build step renders `diffSummary` from the stored job result behind a secondary
disclosure: file paths, statuses, additions and deletions, plus branch, commit, PR link and
artifact links. It never renders file content, patches, logs or test output. `src/api/results.ts`
parses that unknown JSON defensively and returns only those fields.

## Limits of this increment

Some screens stay reachable and explain the state where the control plane has no endpoint yet:

- **Overview.** `/overview` is project-scoped (`GET /api/today` answers one project); the four
  runner counters come from `today.runners` and the results are the 50 newest by `createdAt`
  accepted intents re-sorted by `acceptedAt` on the client, because `GET /api/intents` has no
  `acceptedAt` order.
- **Settings.** User and organisation management is delegated to Pocket ID; `/settings` shows
  identity, the IANA time zone, language, theme and animation, plus the «Настройки уведомлений»
  link to `/settings/notifications`, where the event multi-select, quiet hours and push devices
  live.
- **Artifacts.** There is no artifacts endpoint; diff summary and links are read from `job.result`.
- **Workflow catalog.** Stage order and workflow titles come from `GET /api/workflows`; a plan task
  without a `workflow` id reads as `feature-delivery`. Upgrade: a catalog write path and a plan
  that always names a task workflow.
- **AUTH_MODE=dev indicator.** `AUTH_MODE` is server-side only; `/api/auth/me` exposes no auth mode.

## Deploy and security

`infra/compose/nginx.conf` deploys the CSP. `style-src 'self' 'unsafe-inline'` is required by the
Radix overlay stack (`react-remove-scroll` injects a runtime `<style>`); `script-src` stays pinned
to the theme-bootstrap `sha256-` hash with no `'unsafe-inline'`. `img-src 'self' data:` stays, so
the avatar shows initials until a deploy decision names the IdP origin. The route split keeps the
authenticated shell out of the entry's static JavaScript; `scripts/route-split.test.mjs` checks the
built manifest and `scripts/check-budget.mjs` enforces 180 KB gzip JS, 30 KB CSS and four woff2.

## Tests

- Unit/component (Vitest + Testing Library): `src/router.test.tsx` (public surfaces, the
  `/register` route with its signed-in redirect, the single session probe from `/`, 401 guard with
  `returnTo`, boot error, pending screen, every authenticated route in the shell, legacy redirects,
  intent deep links, titles and `h1` focus), `src/auth/returnTo.test.ts`,
  `src/components/{SignedInRedirect,SessionExpiryRedirect}.test.tsx`,
  `src/pages/{LandingPage,RegistrationPage,LoginPage,AuthErrorPage,SettingsPage,NotificationsPage}.test.tsx`,
  `src/components/shell/{AppShell,TopBar,MoreSheet,CommandPalette,UserMenu,ProjectSwitcher,NotificationBell}.test.tsx`,
  `src/pages/AgentsPage.test.tsx`, `src/components/agents/{AgentFormSheet,SkillFormSheet}.test.tsx`,
  `src/pages/intentWorkflow.test.ts` (catalog workflow lookup, the rail states and the task step
  order), `src/motion/motion.test.tsx`, and the doc/design gates
  `src/docs/{docs,capabilities,deploy}.test.ts`,
  `src/styles/{landing,token-hygiene,tokens}.test.ts`.
  The landing unit suite holds one `h1`, both CTAs, the seven-section order, the 4/5/3 counts, the
  illustrative chip and footnote, the header controls, the landmarks and the zero `aria-live`.
- End-to-end (Playwright, mocked API and mocked Pocket ID redirect): `e2e/smoke.spec.ts` proves the
  public landing, the 401 `returnTo` round-trip, the shell at 1280/900/390 px, scroll restoration,
  language switch and logout; `e2e/landing.spec.ts` proves the hero and both CTAs, the seven
  sections, the 1280 container with a dominant hero, six viewport widths in both themes and
  languages (with the 24 `landing-<width>-<theme>-<locale>.png` attachments), the aligned header
  switches, `Get started` → `/register`, the signed-in redirects and reduced motion;
  `e2e/full-flow.spec.ts` covers login → `/intents?project=alpha` →
  intent creation → escalation answer → the four workspace tabs → accept on «Приёмка», the legacy
  URL redirect, and the viewer read-only checks, asserting no console errors and no password fields;
  `e2e/intent-workspace.spec.ts` proves the workspace at 390 px without horizontal overflow and the
  execution tree → task page → browser Back round-trip; `e2e/agents.spec.ts` covers the
  instance-admin catalogue at 390/768/1200 px in RU and EN: the zero-horizontal-scroll layout
  (including the phone create sheet) and the axe scan.

Commands: `pnpm --filter @intentra/web test`, `pnpm --filter @intentra/web e2e`,
`pnpm --filter @intentra/web build`, and `pnpm --filter @intentra/web budget` (run after `build`).

## PWA, offline and install

The SPA is installable: `/manifest.webmanifest` declares `Intentra`, `start_url: "/overview"`,
`scope: "/"`, `display: "standalone"`, both theme colours and one self-contained SVG icon declared
as `purpose: any` and `purpose: maskable`. `index.html` links the manifest and carries a default
`theme-color`; `applyTheme` rewrites it to `#F5F8FA`/`#05070A` when the resolved theme changes.

`public/sw.js` is the single worker for push (`pulse-channels`) and lifecycle (`pulse-pwa`). The
build injects the precache list from `dist/.vite/manifest.json`, the shell files and the four
woff2 fonts, and the build fails above 2097152 bytes. The worker also handles `SKIP_WAITING`,
`pushsubscriptionchange`, a network-first navigation fallback to the precached `/index.html`
(otherwise `/offline.html`), and a cache-first runtime cache for same-origin `/assets/` chunks.
`/api/*`, cross-origin and non-GET requests never come from the cache. Cache names are
`intentra-precache-<BUILD_ID>` and `intentra-runtime-<BUILD_ID>`, and activation removes every other
`intentra-*` cache.

Read data survives a reload through the persisted TanStack Query cache in IndexedDB
`intentra.read-cache`: allow-listed root reads only, TTL 604800000 ms, serialized cap 4194304 bytes
with oldest-query eviction, envelope `{buster, ownerId, createdAt, clientState}`. The snapshot is
restored before the router is created, and its `ownerId` is compared with the network `/api/auth/me`
id; another account's snapshot is discarded before the first authenticated render, a network failure
keeps it for the offline shell, a 401 clears it. Root screens keep their data and show
`Нет связи. Показаны последние загруженные данные.` when a refetch fails.

`readCache.clear()` writes `localStorage["intentra.read-cache.voided"] = "1"` synchronously, deletes
the snapshot, removes the marker only on success and disables further persistence; the marker blocks
the next restore and retries the deletion. Sign-out runs it together with the runtime Cache Storage
clear (precache and the worker registration stay), announces `{"type":"sign-out"}` on
`BroadcastChannel("intentra.session")` and only then calls logout; the other tabs clear their query
cache, persisted store and go to `/login`. A 401 query or boot request does the same clear. No IdP
avatar origin is allowed: `img-src 'self' data:` stays; `Avatar` renders a same-origin path or a
`data:image/…` URI and falls back to initials.

`/settings` and the «Ещё» sheet are the only install entries (no automatic banner):
`beforeinstallprompt` is captured at startup, iOS gets `Поделиться → На экран «Домой»`, and the
update toast `Доступна новая версия`/`Обновить` appears for a waiting worker, defers on a dialog or
dirty inline form, and stores its focus/scroll restore point in
`sessionStorage["intentra.pwa.update"]`. The nginx image serves `Cache-Control: no-cache` for `/`,
`/index.html`, the SPA routes, `/sw.js`, `/manifest.webmanifest`, `/offline.html` and
`public, max-age=31536000, immutable` for `/assets/*`, and its CSP carries `worker-src 'self'`,
`manifest-src 'self'` and `style-src-attr 'unsafe-inline'` with the unchanged hash-pinned
`script-src`.

The production proof runs on the built image: `pnpm -w e2e:pwa` builds the web Docker image, serves
it on localhost with Playwright stubbing `/api`, and asserts `CDP Page.getInstallabilityErrors`,
worker control, offline reload, header/CSP, the update toast and cross-tab sign-out; the actual
install remains a manual Chrome checklist. See `docs/adr/2026-11-28-pwa-offline-shell.md`.

## End-to-end and accessibility evidence

`pnpm -w e2e` starts the Vite dev server and runs the Playwright suite in `apps/web/e2e` with
`/api` stubbed inside each spec; no database or API process is required. The suite is:

| Spec | Proves |
|---|---|
| `e2e/pulse-flows.spec.ts` | the three acceptance flows: Anton answers an escalation on a 390 phone and accepts on a 1200 desktop, Marina lands publicly, signs in through the `returnTo` path, reads the spec and accepts, Viktor finds the failed `tests` gate on the runner and sends the intent to rework with the real `{reason, target}` body |
| `e2e/pulse-a11y.spec.ts` | axe on Overview, `/intents` and the intent screen at 390/768/1200 in both themes; reduced motion (the duration tokens collapse to `0.001ms` and the pending skeleton's shimmer computes to `animation-name: none`); WCAG text-spacing and 200 % zoom (640 CSS px) at 390/320 in RU and EN; skip link first with a 2 px ring, palette Tab trap, `Esc` returns focus, route change focuses the `h1`; three polite live regions with one connectivity announcement; forced-colors ring |
| `e2e/pulse-overview.spec.ts` | the three Overview zones from the today and accepted read models and the 390 px scroll containment |
| `e2e/pulse-navigation.spec.ts` | `/projects/:key/intents` → `/intents?project=key`, `/projects/:key/memory` → `/memory?project=key`, deep-linked intent tabs, the ignored `?office=1` parameter, and the public 404 |
| `e2e/pulse-states.spec.ts` | empty Overview with the create-project action, Overview error banner plus recovery on «Повторить», the `aria-busy` skeleton while the read model is pending, and the stale-data banner when a refresh fails |
| `e2e/pwa.spec.ts` | the built image (`pnpm -w e2e:pwa`): installability via CDP, worker-controlled page, offline reload from the precache/persisted cache, update toast and cross-tab sign-out |
| `e2e/pwa-push.spec.ts` | the built image: `@push` delivery of the privacy-bounded notification to the generated worker and its deep link; runs on the full Chromium channel because the headless shell denies the Notification permission |
| `e2e/channels.spec.ts`, `e2e/full-flow.spec.ts`, `e2e/memory.spec.ts`, `e2e/smoke.spec.ts` | the per-capability flows kept by earlier board tasks: push on the dev server, create/answer/workspace tabs/accept, viewer read-only, landing/login/logout and the 1280/900/390 shell; `e2e/memory.spec.ts` proves the latest study state and new claims arrive without a reload through a delayed SSE body with `stage.updated` and `memory.updated`, the awaiting-acceptance stage, the failed-with-reason cases (`the project has no repository` and `the repository has no readable file`), and memory phone parity at 390 and 320 px, with the study endpoints and source set mocked and no `page.reload`; `ProjectMemoryPage.test.tsx` proves the viewer and editor study control visibility and the disabled control with every `refreshBlockedBy` reason, and `events.test.tsx` proves `intent.updated`, `stage.updated`, `job.updated` and `runner.updated` invalidate `["study"]` |
| `e2e/intent-workspace.spec.ts` | the workspace surfaces (`/execution`, `/acceptance`, `/office`) inside a 390 px viewport with the bottom navigation, the Front Office page opened from the workspace and returned from with browser Back, and the task page opened from the execution tree and returned from with browser Back |

Screenshots of the scanned surfaces at every width and theme are attached to each axe test and
land in `apps/web/test-results`; the Playwright config also keeps `trace: on-first-retry` and
`screenshot: only-on-failure`. The failing spec must not log application console errors or
uncaught page errors; an intended unauthenticated boot 401 is the only browser resource error the
helper ignores, because the login redirect is asserted directly.

Token contrast is its own gate: `apps/web/src/styles/tokens.test.ts` computes the 26 AA pairs of
`tokens.css` bidirectionally in both themes (and the documented exclusions) and fails when a value
or a pair ratio moves; it reruns on every token change. CI carries two jobs: `web-e2e` runs the
contrast gate and `pnpm -w e2e` on Chromium and uploads `test-results`/`playwright-report`, and
`web-pwa` builds `infra/compose/Dockerfile.web` and runs `pnpm -w e2e:pwa`.

Known gaps, not claimed as passes: the 120 ms skeleton delay from `EXPERIENCE.md` is not
implemented (the skeleton is asserted while the request is pending, not its threshold), SSE
escalation throttling is covered by the shell unit tests rather than an e2e stream, and the
iOS install remains the documented manual checklist.

## Shell contract (UX refresh)

The authenticated shell keeps the Intentra brand at the top of the sidebar (desktop lockup, the
768–1199 px rail uses the mark), puts «Новое намерение» at the bottom of the sidebar and the rail,
and has no brand in the desktop topbar; the phone topbar carries the mark. The wide search trigger
shows the `/` shortcut (Ctrl+K stays an alias and is not displayed; `/` never hijacks an input or
textarea). The layout is proved at 390/768/1200 px by `apps/web/e2e/pulse-shell.spec.ts`.
