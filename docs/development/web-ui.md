# Web UI (React SPA)

The SPA in `apps/web` renders the Intentra control plane behind a public entry. Public surfaces
(landing, sign-in, callback errors, not-found) render without a session; every product surface
renders inside the Pulse `AppShell` after `/api/auth/me` resolves. It talks to the API only through
the generated `openapi-fetch` client (`src/api/schema.d.ts`), keeps server state in TanStack Query
and subscribes to `/api/events` for live updates.

Mobile web and the PWA are first-class targets: every screen ships with full parity between
desktop and phone. At 1200 px and above the shell shows the 240 px sidebar as a full-height column
and the top bar starts at the content column under `"sidebar topbar" "sidebar main"`; at 768 to
1199 px the 72 px icon rail sits in the left grid area (rail x 0 with width 72, main column x 72 and
the `"rail topbar" "rail main"` template); below 768 px the bottom bar replaces both with five slots
(«Работа», «Проекты», «Раннеры», «Память», «Ещё») on root surfaces. A detail surface hides the
bottom bar on the phone and shows a back control in the top bar; the intent detail also has a
sticky bar with the state primary action and «Детали». The workspace switcher is the primary context
control and appears once per breakpoint: the bottom of the sidebar, the bottom of the rail and the
phone top bar. The top bar is 56 px and `env(safe-area-inset-bottom)` sits under the bottom bar.
The phone layout follows the keyboard through `apps/web/src/hooks/useVisualViewport.ts`, which
writes `--visual-viewport-height` and `--keyboard-inset` on the document root.

## Layouts and routing

The router (`src/router.tsx`) has exactly two layout branches:

- **public** (`PublicLayout`): `/`, `/register`, `/login`, `/auth/error`, `/invite`, `/$`
  (public 404). `/` and `/login`
  redirect a signed-in visitor to `/work`; `/login` carries `?returnTo=` into the Pocket ID link.
- **authenticated** (`AuthenticatedShell`, guarded by `beforeLoad` on `GET /api/auth/me`): every
  product route, including `/cli`. A `401` becomes `/login?returnTo=<path+search+hash>`; a non-auth
  failure renders the boot error screen on the same path.

Authenticated pages are lazy route components. The landing, registration, login and callback error
pages stay eager; `/invite` and the public 404 load on demand, and `/invite` is registered before
the `/$` catch-all. `staticData.titleKey`
feeds one `RouteMetadata` component that writes `«{Поверхность} — Intentra»`, moves focus to the
surface `h1` (`tabindex="-1"`) and restores scroll (`scrollRestoration: true`).

## Screens and routes

These are the routes registered in `src/router.tsx`:

| Route | Screen | Data |
|---|---|---|
| `/` | public one-screen landing: hero with the Pocket ID sign-in, the three guarantees and the illustrative product demo, followed by the four-step explanation in four columns on desktop and a stack on phone | — (signed-in → `/work`); no new API call |
| `/register` | public closed-registration surface: the honest notice, Pocket ID sign-in and a back link; no form and no endpoint | — (signed-in → `/work`) |
| `/login` | Pocket ID sign-in with `returnTo` | `GET /api/auth/login?redirect=`, `returnTo` search param |
| `/auth/error` | callback error with retry and back links | `error` search param |
| `/invite` (`#<token>`) | public invitation accept page, registered before `/$`: moves the token from the link fragment to `sessionStorage["intentra.invite.token"]`, clears the fragment with `history.replaceState`, redirects to `/login?returnTo=%2Finvite` when the session probe answers `401`, accepts, switches the workspace and opens `/work`; invalid, wrong-address and already-member answers render the matching message and no retry loop | `GET /api/auth/me`, `POST /api/invitations/accept`, `PATCH /api/me/context` |
| `/cli` | authenticated CLI transcript page in the app shell: the four-job transcript of `intentra work --workspace platform`, `intentra intent show <id>`, `intentra intent answer <id> --escalation <id> --option <option>` (or `--text`) and `intentra intent retry <id>` with status words and colours, the command cards for create, see, answer, recover, remember, more and machine use, the exit codes and the exact web targets; the copyable examples use fixed UUID-shaped intent and escalation IDs; the page imports no API module and makes no request of its own | — |
| `/$` | public not-found surface | — |
| `/work` (`?workspace=`, `?project=`, `?segment=`) | workspace-scoped Work home: the header with the workspace context line, the status line and the create action; the composer («Что нужно сделать?», the optional title, the scope chip, the priority chip and «Создать»); the filter bar with five segments and their server counts (Все, Ждёт меня, В работе, В очереди, Завершённые), the project chip row and a title search of the loaded page; the attention rail of decision cards with exact targets; the intent list of `IntentSummary` rows with project chips, the priority glyph and the time; the queue strip with per-project counts, the slot line and «Открыть очередь» to `/runners`; and the system health block (latest results, checks in the last day, runners online, «Обновить»); loading, error, empty and offline states; `/work#create` and the header action focus the composer | one `GET /api/workspaces/{key}/work` (server counts, targets, queue and health), `POST /api/workspaces/{key}/intents`, `PATCH /api/intents/{id}` |
| `/overview` | redirect to `/work` with `replace`, keeping `?workspace=` and `?project=` | — |
| `/today` | redirect to `/work` with `replace`, keeping `?workspace=` and `?project=` | — |
| `/intents` | redirect to `/work` with `replace`, keeping `?workspace=` and `?project=`; the old `?q=`, `?status=`, `?stage=` and `?author=` are dropped | — |
| `/intents/:id` (`?panel=`, `?task=`, `?q=`) | one intent screen: the header with the workspace breadcrumb, static scope text, the priority chip, compact participants and the lifecycle actions; the statement card carrying the statement, author and creation date; the warning reply banner with a plural count while questions are open; the timeline (the batch question card, the collapsible conversation with the full-width composer inside its open card, the plan summary grouped by project, the progress card, the checks summary, the acceptance summary with the changed files); the «Сейчас» aside with the stage (falling back to the workflow rail), the active project and task, what is happening, the next step, the time in state, the queue position and reason, the interactive-lane promise, the primary action and panel links; and the «Детали» sheet with the six panel links, the applicable lifecycle and cancel/drop actions, and the advanced runner groups. `?panel=` takes `spec`, `plan`, `execution`, `checks`, `files` or `acceptance`; `?task=<id>` renders one task inside the execution panel; `?q=<id>` scrolls to one question. Opening a panel from the screen pushes history, so Back closes it; the close button replaces the URL without `panel` and `task`; a viewer gets disabled question options, read-only runner groups and «Вы наблюдатель: можно смотреть, но не менять.» with no mutation | intent detail, `GET /api/intents/:id/overview`, `/messages`, `/spec`, `/findings`, `/plan`, `/evidence`, `/memory`, `/runner-groups`, `/me/context`, `GET /api/workflows`, `GET /api/workspaces/{key}/queue`; the answer, start, pause, resume, retry, accept, rework and drop mutations; `PUT /api/intents/:id/runner-groups` |
| `/projects` | project list and creation from the shared context: role, counts, last activity and read-model health per project, with repository path and branch from the project list | `GET /api/me/context`, `GET /api/projects`, `POST /api/projects` |
| `/projects/:key` | project shell with the last activity and read-model health in the header, overview tab | `GET /api/projects/:key` |
| `/projects/:key/members` | project members tab | `GET /api/projects/:key/members` |
| `/projects/:key/settings` | project settings tab | `GET/PATCH /api/projects/:key` |
| `/projects/:key/runners` | project runners tab grouped by project with a collapsed «Отозванные» section | `GET /api/projects/:key/runners`, registration-token mutation |
| `/projects/:key/intents` | redirects to `/work?project=:key` | — |
| `/projects/:key/memory` | redirects to `/memory?project=:key` | — |
| `/workspace` | workspace settings: the header, three `InlineEdit` forms for the name, the key and `reservedInteractiveShare`, the member table with role change and removal under the last-owner guard, the invitation list with status, expiry and the owner's revoke action on pending rows, the project list from `GET /api/projects` filtered by `workspaceKey`, the invite button that opens `InviteMemberSheet`, and the danger zone: any member can leave after naming the loss of access, an owner can delete after typing the workspace key and reading the full consequence; the last-owner leave answers `409` in the dialog and both actions return to `/work` | `GET /api/workspaces/{key}`, `GET /api/workspaces/{key}/members`, `GET /api/workspaces/{key}/invitations`, `GET /api/projects`, `PATCH /api/workspaces/{key}`, `POST /api/workspaces/{key}/invitations`, `DELETE /api/workspaces/{key}/invitations/{id}`, `PATCH/DELETE /api/workspaces/{key}/members/{userId}`, `POST /api/workspaces/{key}/leave`, `DELETE /api/workspaces/{key}` |
| `/runners` (`?workspace=`, `?project=`, `?runner=`) | all runners available to the user grouped by project with a collapsed «Отозванные» section; each runner row shows the working, free and reserved slots from the workspace queue; the capacity hero from `QueueView.totals`, one queue table section per project with position, reason, wait or unknown and lane, the active `projectKeys` and the `staleProjectKeys` with a stale mark on each runner row, and the owner-only batch pause with the legend «сборки на паузе · ответы идут»; detail loads on demand from the card's «Детали»; `?runner=<id>` scrolls that runner row into view and highlights it, and does not open the sheet | `GET /api/runners` (summary with `ownerName`, `projectKeys` and `staleProjectKeys`, and telemetry), `GET /api/runners/:id`, `GET /api/workspaces/{key}/queue`, `PUT /api/runners/:id/batch-pause`, `PATCH/DELETE /api/runners/:id`, registration-token mutation |
| `/notifications` | the Journal: only read or resolved rows, the filters «Все / Решённые / Прочитанные», date grouping, the final state on every row and the exact target, no action and no mark-read mutation; workspace from `?workspace=`; authenticated shell route, lazy chunk | `GET /api/notifications` with `status=history|resolved|read`, `workspace` and `limit=50`; the bell reads the grouped active route; user-scoped SSE |
| `/memory` (`?workspace=`, `?project=`) | workspace memory by default: the workspace eyebrow, the project chip row with «Все» and each accessible project, workspace claims and decisions from the workspace reads, claim dates, freshness, conflict and source link, the freshness legend and a «Почему так» detail sheet; the type filter offers «Все типы / Решения / Правила / Факты / Эпизоды»; `?project=` shows the project view with the breadcrumb «Память › проект», the project claim list, search and the graph, the `StudyPanel` latest study run from `GET /api/projects/:key/study` with its state (`none`, `waiting_runner`, `researching`, `reviewing`, `awaiting_acceptance`, `accepted`, `rejected`, `failed` with the reason) and current stage kind and status, the editor and owner study refresh control (`memory.study.refresh`, separate from the offline banner `memory.refresh`) that calls `POST /api/projects/:key/study/refresh` and is disabled while `canRefresh` is false or the mutation is pending with a visible list of every `refreshBlockedBy` reason (`no_runner`, `no_source`, `study_running`) and no tooltip, while a viewer sees the run state and the offline banner refresh without the study control, and the `SourceSetEditor` source set with whole-repository, selected-path chip and empty states plus editor add, remove, save and whole-repository reset controls. Search shows at most 12 hits with project labels; the search input carries `data-surface-search` | `GET /api/projects` filtered by `workspaceKey`, `GET /api/workspaces/{key}/memory`, `GET /api/workspaces/{key}/memory/search`, `GET /api/projects/:key/memory/bundle`, `GET /api/projects/:key/memory/search`, `GET /api/projects/:key/memory/graph` on the project view, `GET /api/projects/:key/study`, `POST /api/projects/:key/study/refresh`, `GET/PUT /api/projects/:key/sources`, `GET /api/memory/health` |
| `/settings` | settings header with «Профиль из Pocket ID», the shared «Общие / Уведомления» navigation, profile, the IANA time zone, language, theme, the animation preference, the account-backed density preference (`MeSchema.density`, cached in `localStorage["intentra.density"]`, `data-density`), the «Клавиатура» card with the persisted «Сочетания клавиш» switch (`localStorage["intentra.shortcuts"]`; off disables `/` and `?`, `Cmd/Ctrl+K` stays) and the «Настройки уведомлений» link to `/settings/notifications` | `GET/PATCH /api/auth/me`, `GET /api/me/context` |
| `/settings/notifications` | notification settings in the same shared navigation with the context eyebrow «Настройки / уведомления»: availability and browser-permission banners, four event groups with an event multi-select (locked in-app), quiet hours (switch, start/end, read-only effective zone) and the push device list | `GET/PATCH /api/channels`, `POST/DELETE /api/channels/push/subscriptions`, `POST/DELETE /api/channels/telegram/link` |
| `/agents` | instance-admin «Агенты» catalogue with the eyebrow «Каталог · только администраторы» and the purpose «Кто выполняет работу и какие навыки включены.»: Agents/Skills tabs of shared `IntentRow` rows showing name, role, description, stages, skill titles, run count, the enabled switch, the updated time and the «Изменить» action, with an expandable detail (slug, role, runs, stages, skills, goal or body), CRUD sheets and delete confirmation; the agent form requires a role, and `runs` comes from jobs whose payload records the agent slug; a non-admin sees the forbidden panel and the page issues no admin request | `GET/POST /api/admin/agents`, `PATCH/DELETE /api/admin/agents/:id`, `DELETE /api/admin/agents/:id/skills/:slug`, `GET/POST /api/admin/skills`, `PATCH/DELETE /api/admin/skills/:id` |

The project subtree is `/projects/:key` plus `members`, `settings` and `runners`; `intents` and
`memory` moved to the global surfaces and keep old links alive through redirects: `/projects/:key/intents`
redirects to `/work?project=:key` and `/projects/:key/memory` redirects to `/memory?project=` with
the project key.
The intent subtree is the one screen `/intents/:id`; no child route remains. Stage order and workflow
titles come from `GET /api/workflows`; the client keeps no stage list. `dropped` is the fourth
terminal status: the screen hides the cancel action and the failure block, shows the finished-time
title, and the list keeps dropped rows in «Завершённые».

### Intent redirects

Every old intent URL is a `beforeLoad` redirect with `replace: true`, so the old URL never enters
history and Back always leaves the intent:

| Old URL | Target |
|---|---|
| `/intents/:id/office` | `/intents/:id` |
| `/intents/:id/spec` | `?panel=spec` |
| `/intents/:id/critic` | `?panel=spec`, `hash: "spec-check"` |
| `/intents/:id/plan` | `?panel=plan` |
| `/intents/:id/build` | `?panel=execution` |
| `/intents/:id/execution` | `?panel=execution` |
| `/intents/:id/acceptance` | `?panel=acceptance` |
| `/intents/:id/memory` | `?panel=spec` |
| `/intents/:id/context` | `?panel=spec` |
| `/intents/:id/evidence` | `?panel=acceptance` |
| `/intents/:id/tasks/:taskId` | `?panel=execution&task=:taskId` |

An unknown route stays the public 404.

### Intent screen panels

The «Детали» sheet links one panel per question; opening one from the screen pushes history, so Back
closes it, and the close button replaces the URL without `panel` and `task`. The sheet also carries
the secondary lifecycle actions and the confirmation-backed cancel and drop actions, which keeps
them reachable on the phone where the header actions are hidden; it excludes the current primary
action. A panel never imports another panel, and the registry covers every `INTENT_PANELS` key.

| `?panel=` | Content | Data |
|---|---|---|
| `spec` | the spec body with version and sha256, acceptance criteria grouped by project with counts, the «Что должно быть готово» block with test references and probes, findings and verdicts under `id="spec-check"`, decisions and versions | `useSpec`, `useSpecVersions`, `useFindings`, `useEvidence`, `usePlan` |
| `plan` | tasks grouped by `projectId` with the anchor fallback, progress and check counts per group, dependencies, statuses and runner | `usePlan`, `useEvidence`, `useMeContext`, `useWorkflows` |
| `execution` | tasks and jobs grouped by project with progress and check counts, live statuses, changed files and task links; `?task=` renders `TaskView` | `usePlan`, `useEvidence`, `useIntentOverview` |
| `checks` | per-project checks and task verify states, gates grouped by the API `projectId`/`projectKey` with a fallback, and jobs grouped by project with relative timestamps | `useEvidence`, `usePlan` |
| `files` | an alias for the execution panel at its changed-files block | `execution` |
| `acceptance` | summary stats, per-project checks, criteria and changed files, gates grouped by the API `projectId`/`projectKey` with a fallback, verdicts, the spec version, the privacy line, the single «Принять» action for a workspace owner, and rework | `useEvidence`, `useMeContext`, `usePlan` |

Criteria and DoD rows receive `projectIds`/`projectKeys` from the API, computed from
`plan.tasks[].acceptance` and `plan.tasks[].projectId`; a shared criterion lists every project
that names it. The panels use those fields first and keep the plan-task mapping as the fallback
for rows without them, so criteria no plan task names fall under «Без проекта». Changed files
group through `job.payload.projectId`/`taskId`. Gates are grouped by the API `projectId`/`projectKey`
on `GateStatus`, filled by the evidence read model from the job payload and the plan; gates
without that mapping and evidence-level gates fall under «Общие проверки». Runner reports carry no
project field. `GET /api/intents/:id/messages` returns the newest page with a `nextCursor` and no
total, so the collapsed conversation counts the loaded messages and adds «+» when older pages exist.

### Conversation and questions

The timeline starts with the statement card carrying the statement, its author and creation date,
then the batch question card while questions are open and the conversation through
`FrontOfficePanel`. Creating an intent opens the front office immediately: it answers in chat and
may ask the first structured batch, with the project scope question first and project chips that
accept several projects when the intent has no scope. The header carries the compact participants
list instead of the conversation card. The conversation renders oldest-first in a bounded scroll
region that opens at the newest message, follows new messages and keeps the reading position when
«Показать более ранние» loads an older cursor page. The viewer's own messages align right with no
author name, avatar or badge, the assistant stays left as `Intentra`, another user stays left with a
name and avatar, and «Автор не указан» covers a legacy row with no author. It collapses to a one-line
summary with the message count and the last time on a working intent; a draft keeps it open. The
`IntentComposer` sits inside the open discussion card below the scrolling messages and spans the
card width: Enter or Cmd/Ctrl+Enter sends, Shift+Enter adds a newline, a failed send keeps the text
with «Повторить», and a viewer gets the viewer line. The batch card answers every open question of one batch with one submit: numbered
questions, the progress line, 2 to 4 options with consequence lines, one «Рекомендация» with its
reason, the scope question as project chips, «Свой вариант» and «Не знаю, решите сами», and one
«Ответить все» enabled only when every question is answered. The non-scope options support roving
tabindex with arrow keys and Space; the open batch also offers «Позже» and keeps the draft in
`localStorage`. Nothing is preselected, there is no per-question submit, and one success sends one
`POST /api/intents/:id/answers` with the whole batch and replaces the card with «Ответы отправлены ·
этап продолжается». The reply banner is the warning `Banner` with an icon and a plural question
count. Start stays available once the scope is set while only a stage-less front-office job is
active. Below 1200 px the aside precedes the timeline in DOM order, matching the visual order; from
1200 px the timeline precedes the aside in a two-column grid. The composer stays inside the
discussion card in both layouts. A viewer sees the options disabled and gets no submit.

### Execution hierarchy and the task page

The execution panel renders one data-driven hierarchy: the intent root is the first `IntentRow`,
each plan task is a child row with its catalog workflow title, dots and time, and expanding a task
appends the steps of the jobs whose payload carries that `taskId`, ordered by the task's workflow
and then `review` (`reproduce` before `build` in `bugfix`, `tests` in `test-authoring`, `research` in
`research`, `docs` in `docs`). Collapse hides a task's steps and flips `aria-expanded`; dots are
computed from plan, jobs and verdicts with the four fixed states (a failed task is a status
subtitle, not a fifth dot). A task row opens the task inside the same panel with
`/intents/:id?panel=execution&task=:taskId`: `TaskView` shows the task's catalog workflow title, its
workflow-ordered steps, spec, dependencies, files, review lens, acceptance criteria and review
findings, plus the report path and result link for a `research` task. «К исполнению» removes `task`
with `replace: true`, and a deep link to the same URL opens the same view, so Back returns to the
screen. An unknown task shows «Здесь ничего нет. Возможно, ссылка устарела.» with «К работе». The
plan is flat — `PlanTask` has no parent/children field — so the third level is the task's own
workflow and a nested plan is the documented gap; `IntentRow.children` is already ready for it.

## Planned (owner)

No product route is planned: the Journal, the intent screen and the Runners deep link are registered
(see the route table above). The Journal is owned by `pulse-notifications-inapp`; the intent screen,
its panels, the batch card and the runner groups are delivered by `pulse-intent-workspace`; the
runner surfaces belong to `pulse-today-intents`.

## Read-model APIs

The screen data above is served by the read-model API contract (board task
`pulse-read-models`). Every response is scoped to the caller's accessible projects, an
inaccessible project or intent is a `403`, and archived projects never appear.

| Endpoint | Returns / use |
|---|---|
| `GET /api/me/context` | the user, every accessible project with the caller's role, counts, `lastActivityAt` and read-model `health` (`state`, `onlineRunners`, `totalRunners`, `activeJobs`, `failedChecks`), and one resolved `activeProject` |
| `GET /api/workflows` | the intent and task workflow catalog: each workflow's `id`, `title`, `scope` (`intent`/`task`) and ordered `stages` (`id`, `kind`, `title`, optional `maxRounds`); the web caches it under `["workflows"]` with `staleTime` 5 min and takes stage order and workflow titles from it |
| `GET /api/workspaces/{key}/work` | the Work read model: `workspace`, `projects`, `attention[]`, the five `segments` counts, one `intents` page with `nextCursor`, `queue` and `health`; `?project=`, `?segment=`, `?cursor=` and `?limit=` narrow it, and the route requires `workspaceAccess('viewer')` |
| `GET /api/today` | the CLI read model after this slice: the scoped project, `requiresYou`, `inMotion`, `runners` and a rolling 7-day accepted-intent week. The released `intentra` CLI reads it; the web no longer calls it |
| `GET /api/intents` | intent summaries across all accessible projects; `?project=` and `?stage=` narrow, cursor paging. The Work list reads one page from the Work model and the intent workspace reads this endpoint |
| `GET /api/projects` | accessible projects with `lastActivityAt` and read-model `health` (`state`, `onlineRunners`, `totalRunners`, `activeJobs`, `failedChecks`), ordered newest first with a cursor |
| `GET /api/projects/:key` | one accessible project with the same `lastActivityAt` and `health` fields for the shell header |
| `GET /api/intents/:id/overview` | the ordered stages, the active job, the last persisted event and the next stage |
| `GET /api/intents/:id/messages` | the stored chat history, newest-first with a cursor |
| `GET /api/intents/:id/spec/versions` | spec versions newest-first as metadata only (no `bodyMd`) |
| `GET /api/runners` | one summary statement over the caller's runners: `ownerName`, caller-visible `projectKeys`, `adapters` and the reported telemetry, plus one batched releases query |
| `GET /api/runners/:id` | runner detail scoped to the caller's projects with `ownerName` and the caller-visible `activeJobs` list; `PATCH /api/runners/:id` renames it for the runner owner only |
| `GET /api/projects/:key/runners` | the runners bound to one project, without active jobs; the card reads the runner's working, free and reserved slots from the workspace queue |
| `GET /api/search` | four accessible-only groups (`projects`, `intents`, `runners`, `memory`) over pg_trgm, `q` 2..200; `?workspace=<key>` narrows all four groups and answers `403` for a non-member |
| `PATCH /api/auth/me` | persists `locale`, `theme`, `timezone` and `activeProject`; `GET /api/auth/me` returns them |
| `GET /api/events` | user-scoped SSE: without `?project=` it streams all the user's projects; `?project=` keeps the project-scoped stream unchanged |
| `POST /api/workspaces/{key}/leave` | removes the caller's membership, runner bindings in the workspace and active workspace/project references; any member may call it, and the last owner gets `409`; the action is audited |
| `DELETE /api/workspaces/{key}` | owner-only transactional delete of the workspace and all owned rows; runners stay with their owners, affected active references are cleared, and the action is audited |
| `GET /api/workspaces/{key}/notifications/active` | the `ActiveNotificationList` for the bell: one item per intent, runner or loose row, with `id` `intent:<id>`, `runner:<id>` or `notification:<id>`, the leading kind in the order escalation, acceptance, gate_failed, runner_offline, the sorted union of `projectKeys`, the oldest `createdAt` and its `ageMs`, the first `questionId` with its `questionCount`, the first `taskId`, the `runnerId` and the underlying `notificationIds`; `total` is `items.length` and `generatedAt` is the read time, so the count is unseen decisions and not unread rows; the route requires `workspaceAccess('viewer')` |
| `GET /api/notifications` | the caller's inbox, newest-first pages of 50 (max) with `nextCursor` and `unreadCount`; `?unread=true` filters, `sort=unread_first` keeps the unread-first order, `?workspace=<key>` scopes the list and answers `403` for a non-member; the bell reads the active route instead |
| `GET /api/notifications/unread-count` | the caller's unread count for the badge; `?workspace=<key>` scopes it |
| `PATCH /api/notifications/{id}/read` | mark one owned row read; idempotent, a non-owner or hidden row is `404` |
| `POST /api/notifications/read-all` | mark every unread unresolved owned row read and return `updated` |
| `GET /api/projects/:key/memory/bundle` | the project claims (newest first, `?status=`/`?intent=` narrow) and the newest decisions |
| `GET /api/projects/:key/sources` | the resolved source set: whole repository, selected paths or empty |
| `GET /api/projects/:key/study` | the latest study run state (`none`, `waiting_runner`, `researching`, `reviewing`, `awaiting_acceptance`, `accepted`, `rejected`, `failed` with the reason), current stage kind and status, failure reason, source set and `refreshBlockedBy` (`no_runner`, `no_source`, `study_running`) |
| `POST /api/projects/:key/study/refresh` | creates a new study intent over the saved source set for an editor or owner and returns 201 with the new intent and overview; 409 with `details.reasons` when the source set is empty or a study run is active |
| `PUT /api/projects/:key/sources` | replaces the source set for an editor or owner; `paths: null` restores the whole repository |
| `GET /api/intents/:id/memory` | the claims and decisions attached to one intent |
| `GET /api/memory/health` | per-service `falkordb`/`qdrant`/`ollama` state behind `degraded` |

The screens consume only these read-model DTOs (never the legacy project-scoped screen endpoints),
and each render makes one call per read model: the Work home is one
`GET /api/workspaces/{key}/work` (counts, targets, queue and health), the intent workspace reads
`GET /api/intents` per page, the global runners page is one `GET /api/runners` and the project tab
is one `GET /api/projects/:key/runners`; the workflow catalog is one `GET /api/workflows` shared by
every intent surface and cached for 5 minutes. The composer creates through
`POST /api/workspaces/{key}/intents` and a success opens `/intents/{id}`. The active project is stored in the profile **and** carried in
`?project=` on list routes: a URL value wins over the stored `activeProject`, and choosing a
project PATCHes `/api/auth/me` and re-reads the global surfaces without navigating away. The shell
resolves the user, every accessible project, the caller's role and the counts from exactly one
`GET /api/me/context`.

Query budgets (inclusive statements per request, measured in the API tests): `/api/intents` 1..6,
`/api/workspaces/{key}/work` 1..24, `/api/today` 1..10, `/api/me/context` 1..4, `/api/runners/:id`
1..6, `/api/search` 1..7. The budget is a statement count, not a latency SLO, and a per-row loop
fails it.

## Shell and preferences

`AppShell` composes the top bar aligned with the content column (the compact «Поиск или команда»
trigger, notification bell and account menu), the 240 px sidebar with the brand lockup in its top
row, «Новый интент» above the sections, the Work, Projects, Runners, Memory and Settings sections
plus «Агенты» for an instance admin, and the workspace switcher pinned at its bottom above the
live-status footer; the 72 px rail with icon tooltips in the left grid area carrying the same
sections, its settings and account slots and the switcher at the bottom; the bottom bar with five
slots («Работа», «Проекты», «Раннеры», «Память», «Ещё»); and three permanent polite live regions.
Navigation count badges use the shared `CountBadge`: Work shows `WorkView.attention.length` and
Runners show the offline runners from `WorkView.queue.runners`, hidden at zero and refreshed when
SSE invalidates `["work"]`. The workspace switcher is the primary context control: exactly one
visible trigger per breakpoint (the bottom of the sidebar, the bottom of the rail and the phone top
bar). Its accessible name carries the workspace avatar, name, key, role and project count from
`GET /api/me/context` (`WorkspaceRef.projectCount`) in the visible order for each placement; the
sidebar trigger shows all of them, the phone chip keeps the name and chevron visible, names that
name first and keeps the hidden project count, key and role in the accessible name and popover,
while the rail keeps the avatar and its accessible label carries the full name, key, role and
project count. A choice is persisted
with `PATCH /api/me/context` `{ workspaceKey }`, replaces the cached context, closes the layer and
returns focus to the trigger. On `/work` the choice is written into `?workspace=`, and the Work
home, the bell and the palette read the effective workspace through `useRouteWorkspace`. The
command palette handles `⌘K`/`Ctrl+K`, groups «Действия» and «Перейти», arrow navigation,
`Ctrl+Enter` new-tab, `Escape` and a Tab trap; `/` focuses the visible `[data-surface-search]`
input on the current surface when one exists and otherwise opens the palette. The top bar carries
the notification bell with the shared count badge (and the matching overflow accessible name above
99) and a 360 px popover at every breakpoint; bell rows name the active workspace, show a kind
icon and call an escalation «Вопрос». On the phone the
«Ещё» sheet lists Work, Projects and Journal (with the bell's unseen count), Settings,
«Пространство», «Агенты» for admins, language, theme, install and sign-out. The account menu holds
the settings link, «Пространство», the admin entry, language and theme controls and sign-out; it
does not carry a project switcher, because the project filter stays inside Work.

Theme, language and animation are local: `localStorage["intentra.theme"]` (`light`, `dark`,
`system`; dark default, written before paint), `localStorage["intentra.language"]` (`ru`, `en`) and
`localStorage["intentra.motion"]` (`on`, `off`, default `on`, applied as `data-motion` on `<html>`).
The OS `prefers-reduced-motion` rules take precedence over the animation preference. Density is
account-backed: `MeSchema.density` is loaded into the existing density store from
`GET /api/me/context` on context load, changes persist through `PATCH /api/auth/me` `{ density }`,
and `localStorage["intentra.density"]` remains the cache and offline fallback. A valid non-default
local value migrates to the default account once; an explicit account value wins over a stale local
value. The default is `comfortable`.

## Memory

`/memory?project=` composes search (`GET /api/projects/:key/memory/search`, debounced 250 ms, kind
filter), the `SourceSetEditor` resolved project source set from `GET /api/projects/:key/sources` and
its mode summary (whole repository, selected paths or empty), and the `StudyPanel` latest study run
state from `GET /api/projects/:key/study` with every state
(`none`, `waiting_runner`, `researching`, `reviewing`, `awaiting_acceptance`, `accepted`, `rejected`,
`failed` with the reason) and the current stage kind and status. The caller's project role comes
from `GET /api/me/context`, so it is complete regardless of the member count.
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
чтение и поиск». The `spec` panel of the intent screen renders the same claim list for one intent
through `IntentMemoryBlock`; the legacy `/intents/:id/memory` URL redirects there. Claims are written
only by the runner through the internal API, and `memory.updated` invalidates the `["memory"]` and
`["study"]` queries over the SSE stream.

## Roles

Roles come from workspace membership (`GET /api/me/context`, the workspace members route and the
project members list as the inherited view over `project_members`): `owner`, `editor`, `viewer`.
The project member `GET` reads the inherited list and no project-level member write exists after
this change. The instance-admin flag in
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
event type, invalidates the affected query prefixes (`intents*`, `today`, `work`, `runners`, `memory`,
`study`, `notifications`) and reconnects with exponential backoff from 1 s to 30 s, passing the last event
id. Replay and live delivery apply the same server-side filters, including the recipient filter for
the two notification types. The stream status drives the honest «live updates paused» banner and
the `#live-connectivity` live region; the offline banner comes from `window` `online`/`offline`
events. The stream is not cached across a project change.

## Notifications

A notification row is a durable per-user pointer to four decisions: escalation opened, acceptance
ready, gate failed, runner offline. Recipients are the acting roles — escalation and gate failed:
project `owner` + `editor`; acceptance: project `owner`; runner offline: the runner owner plus the
owners of the attached projects — the actor is never notified of their own action, and viewers get
nothing. Rows survive a restart, resolve on their decision (answered or expired escalation, accepted
or reworked acceptance) and stay in the Journal after they leave the unread count. Retention is a
fixed 90-day window cleaned up once per UTC day.

`/notifications` is the Journal: it lists only read or resolved rows, grouped by date («Сегодня»,
«Вчера», then the date), with the filters «Все / Решённые / Прочитанные» mapped to
`status=history|resolved|read`, the workspace from `?workspace=` or the active workspace, and
`limit=50`. Every row is an anchor to its exact target through `notificationTargetPath`, with the
kind, `workspace · project(s)` and the final state «Решённое» or «Прочитанное». The page renders no
action and calls no mark-read mutation; the empty state reads «Здесь пусто. В журнал попадают
решённые уведомления.» with a link back to the active work.

| Method/path | Returns / use |
|---|---|
| `GET /api/notifications?cursor&limit&unread&status&sort&workspace` | `NotificationList` (`items`, `nextCursor`, `unreadCount`), newest-first pages of 50 (max); the Journal sends `status=history`, `resolved` or `read` with `workspace` and `limit=50`; `?unread=true` filters, `sort=unread_first` keeps the unread-first order and never pages, `?workspace=<key>` scopes the list; the web bell reads the active route instead |
| `GET /api/notifications/unread-count?workspace` | `{ count }` for the unread rows; `?workspace=<key>` scopes it; the bell badge uses the active route total instead |
| `PATCH /api/notifications/{id}/read` | `NotificationReadAck`; the bell calls it for every id of an opened active group, the Journal never does; idempotent (an already read row keeps its `readAt`), `404` for another user's row or a hidden project |
| `POST /api/notifications/read-all` | `{ updated, unreadCount }`; the mark-all action, a repeated call is `updated: 0` |

`NotificationItem` carries nullable `questionId` and `taskId`, and `notificationTargetPath` in
`packages/contracts/src/notifications.ts` is the one target rule: an `escalation` opens
`/intents/{id}?q={questionId}`, an `acceptance` opens `/intents/{id}?panel=acceptance`, a
`gate_failed` opens `/intents/{id}?panel=execution` with `&task={taskId}` when it has one, and a
`runner_offline` opens `/runners?runner={runnerId}`. A missing pointer falls back to
`/notifications`. The bell row, the Journal row and the API channel renderer call the same helper.
`/runners?runner=<id>` scrolls the runner row into view and highlights it without opening the sheet.

All four require a session; there is no project role on an inbox row. Every read applies the
recipient predicate and the 90-day window, so another user's row and an inaccessible project's row
are both `404`, never `403`. The Journal sends `workspace=<effective key>` to the list and the bell
sends the key in the active route path, so both answer for the active workspace; a zero total hides
the badge and a workspace the caller does not belong to answers `403 FORBIDDEN`. The parameter is
additive and the CLI keeps the unscoped read. The Work attention count is the unresolved decisions
and the bell badge is the number of unseen decision groups, so the two may differ by design
([2026-12-09: Notifications and the Journal](../adr/2026-12-09-notifications-and-journal.md) A7).

The bell reads `GET /api/workspaces/{key}/notifications/active`, not the unread-first list. The
read model groups the unresolved rows by intent, runner or loose row, so one intent with three open
questions is one `intent:<id>` row with `questionCount: 3`. `ActiveNotificationRow` renders the
group with its kind, title, project chips, count and age, links through `notificationTargetPath`
and marks every `notificationIds` entry read when it opens. The bell refetches the active route
every 30 s beside the SSE invalidation.

The two SSE types are `notification.created` and `notification.read`. Notification frames are
recipient-addressed: they carry `recipientUserId` and `projectId: null` (the row may point at a
project, but the frame is not project-scoped), so the user stream delivers them only to their
recipient — live and on SSE replay, fail-closed when `recipientUserId` is absent — and the
project-scoped stream never carries them. `notification.read` is published only when a mark-read
actually changed `readAt`, and resolving a row publishes no frame; the four state-changing types
(`escalation.answered`, `intent.updated`, `job.updated`, `stage.updated`) invalidate
`["notifications"]` instead.

The shell owns the single `EventSource` for the whole tab. The top bar renders the bell at every
breakpoint: badge `99+`, a 360 px popover of up to five grouped unseen decisions from the active
route, «Все уведомления →» and `Esc` returning focus; opening a row marks every underlying id read
and closes the popover, and the popover has no mark-all action because the badge counts decisions.
On the phone the «Ещё» sheet also lists the bell. Background events do not toast: a
`notification.created` frame moves the bell and the badge only, and the toast stack serves
user-initiated feedback alone (max 3, 4 s for a success or info message without an action).

The Journal renders a skeleton while loading, «Здесь пусто. В журнал попадают решённые
уведомления.» when empty, an inline error with «Повторить» on a cold failure, and the cached last
page with «Журнал уведомлений недоступен — показаны сохранённые данные» when a refetch fails.
Offline it keeps the TanStack Query cache and shows «Нет связи. Показаны последние загруженные
данные.»; the Journal is never assembled from SSE events.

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

The execution panel's build step renders `diffSummary` from the stored job result behind a
secondary disclosure: file paths, statuses, additions and deletions, plus branch, commit, PR link
and artifact links. It never renders file content, patches, logs or test output.
`src/api/results.ts` parses that unknown JSON defensively and returns only those fields.

## Limits of this increment

Some screens stay reachable and explain the state where the control plane has no endpoint yet:

- **Work.** The Work home reads one workspace-scoped model. The attention list is capped at 50 and
  unpaginated, the title search filters the loaded page only, and an owner-only runner-offline row
  with no project is not attributable to any workspace bell. The CLI keeps `GET /api/today`; the
  web no longer reads it ([2026-12-12: Work home and the workspace read model](../adr/2026-12-12-work-home-and-read-model.md)).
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
  `src/pages/{WorkspaceSettingsPage,InvitePage,CliPage}.test.tsx`,
  `src/pages/WorkHomePage.test.tsx`, `src/pages/workHome.test.ts`,
  `src/pages/workHome.boundary.test.ts`,
  `src/components/shell/{AppShell,TopBar,BottomBar,WorkspaceSwitcherHost,MoreSheet,CommandPalette,UserMenu,ProjectSwitcher,NotificationBell}.test.tsx`,
  `src/hooks/useVisualViewport.test.ts`,
  `src/ui/primitives/{Segmented,Combobox,InlineEdit,Priority,Panel,BackRow,StickyAction,overlayHistory}.test.tsx`,
  `src/pages/AgentsPage.test.tsx`, `src/components/agents/{AgentFormSheet,SkillFormSheet}.test.tsx`,
  `src/pages/intentWorkflow.test.ts` (catalog workflow lookup, the rail states and the task step
  order), `src/pages/intentWorkspace.test.ts`, `src/pages/intentList.test.ts`,
  `src/pages/IntentShellPage.test.tsx`, `src/pages/intentScreen.boundary.test.ts`,
  `src/components/intent/{BatchQuestionCard,RunnerGroupsBlock}.test.tsx`,
  `src/components/shell/NotificationRow.test.tsx`, `src/motion/motion.test.tsx`, and the
  doc/design gates `src/docs/{docs,capabilities,deploy}.test.ts`,
  `src/styles/{landing,token-hygiene,tokens}.test.ts`.
  The landing unit suite holds one `h1`, the sign-in CTA, the one-screen order, the four steps, the
  illustrative chip, the header controls, the landmarks and the zero `aria-live`.
- End-to-end (Playwright, mocked API and mocked Pocket ID redirect): `e2e/smoke.spec.ts` proves the
  public landing, the 401 `returnTo` round-trip, the shell at 1280/900/390 px, scroll restoration,
  language switch and logout; `e2e/landing.spec.ts` proves the one-screen landing with the sign-in
  CTA and four steps, the 1280 container with a dominant hero, six viewport widths in both themes
  and languages (with the 24 `landing-<width>-<theme>-<locale>.png` attachments), the aligned
  header switches, the sign-in redirect to `/work`, the signed-in redirects and reduced motion;
  `e2e/full-flow.spec.ts` covers login → `/intents?project=alpha` →
  intent creation → escalation answer → the one intent screen and its panels → accept on the
  acceptance panel, the legacy URL redirect, and the viewer read-only checks, asserting no console
  errors and no password fields;
  `e2e/intent-workspace.spec.ts` proves the one screen at 390 px without horizontal overflow, the
  batch answer, a deep-linked panel and Back, and the execution tree → task view → browser Back
  round-trip; `e2e/pulse-notifications.spec.ts` proves the Journal grouped by date and an exact
  question target from the bell; `e2e/pulse-work.spec.ts` proves the Work
  home, the composer create and the attention target, while `src/pages/WorkHomePage.test.tsx` and
  `apps/api/test/work-home.test.ts` prove the project filter; `e2e/agents.spec.ts`
  covers the instance-admin catalogue at 390/768/1200 px in RU and EN: the zero-horizontal-scroll
  layout (including the phone create sheet) and the axe scan.

Commands: `pnpm --filter @intentra/web test`, `pnpm --filter @intentra/web e2e`,
`pnpm -w e2e:visual`, `pnpm --filter @intentra/web build`, and `pnpm --filter @intentra/web budget`
(run after `build`).

## PWA, offline and install

The SPA is installable: `/manifest.webmanifest` declares `Intentra`, `start_url: "/work"`,
`scope: "/"`, `display: "standalone"`, both theme colours and one self-contained SVG icon declared
as `purpose: any` and `purpose: maskable`. `index.html` links the manifest and carries a default
`theme-color`; `applyTheme` rewrites it to `#E7EDF1`/`#05070A` when the resolved theme changes.
An installed app starts at `/work`, the Work home.

`public/sw.js` is the single worker for push (`pulse-channels`) and lifecycle (`pulse-pwa`). The
build injects the precache list from `dist/.vite/manifest.json`, the shell files and the four
woff2 fonts, and the build fails above 2097152 bytes. The worker also handles `SKIP_WAITING`,
`pushsubscriptionchange`, a network-first navigation fallback to the precached `/index.html`
(otherwise `/offline.html`), and a cache-first runtime cache for same-origin `/assets/` chunks.
`/api/*`, cross-origin and non-GET requests never come from the cache. Cache names are
`intentra-precache-<BUILD_ID>` and `intentra-runtime-<BUILD_ID>`, and activation removes every other
`intentra-*` cache.

Read data survives a reload through the persisted TanStack Query cache in IndexedDB
`intentra.read-cache`: allow-listed root reads only (the Work key `["work"]` is one), TTL
604800000 ms, serialized cap 4194304 bytes with oldest-query eviction, envelope
`{buster, ownerId, createdAt, clientState}`. The snapshot is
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
| `e2e/pulse-a11y.spec.ts` | axe on the Work home and the intent screen at 390/768/1200 in both themes; reduced motion (the duration tokens collapse to `0.001ms` and the pending skeleton's shimmer computes to `animation-name: none`); WCAG text-spacing and 200 % zoom (640 CSS px) at 390/320 in RU and EN; skip link first with a 2 px ring, palette Tab trap, `Esc` returns focus, route change focuses the `h1`; three polite live regions with one connectivity announcement; forced-colors ring |
| `e2e/pulse-work.spec.ts` | the Work home from the work read model: the header status, the composer creates an intent and opens `/intents/{id}`, and the attention card opens its exact question target; the project filter is proved in `src/pages/WorkHomePage.test.tsx` and `apps/api/test/work-home.test.ts`, the layout audit in `e2e/pulse-layout.spec.ts` |
| `e2e/pulse-navigation.spec.ts` | `/overview`, `/today` and `/intents` → `/work` with the search preserved, `/projects/:key/intents` → `/work?project=key`, `/projects/:key/memory` → `/memory?project=key`, every legacy intent URL → the one screen with its panel, and the public 404 |
| `e2e/pulse-states.spec.ts` | the empty Work home with the create action, the Work error banner plus recovery on «Повторить», the `aria-busy` skeleton while the read model is pending, and the stale-data banner when a refresh fails; the `120` ms gate is proved in `src/ui/primitives/Skeleton.test.tsx` |
| `e2e/pulse-layout.spec.ts` | the layout audit on the Work home at 1440, 1280, 1024, 768, 390 and 720 px: no page-level horizontal scroll, no overlapping interactive elements and at least 8 px between neighbouring interactive elements |
| `e2e/pulse-surfaces.spec.ts` | the surface proof matrix: every owned surface and overlay at 1440, 1024 and 390 px in both themes, the owner, editor and viewer controls, no page-level horizontal scroll, no overlapping interactive elements and at least 8 px between neighbouring interactive elements |
| `e2e/pulse-invite.spec.ts` | the public `/invite` accept page: the fragment token moves to `sessionStorage` and leaves the URL, the `returnTo` login round-trip, the accept with the workspace switch, and the invalid-invitation message with no token in the page |
| `e2e/pulse-cli.spec.ts` | the authenticated `/cli` transcript: the four job commands, the command cards, the copy button of a command, the exit codes and the exact web targets, with no memory or project request from the page |
| `e2e/pwa.spec.ts` | the built image (`pnpm -w e2e:pwa`): installability via CDP, worker-controlled page, offline reload from the precache/persisted cache, update toast and cross-tab sign-out |
| `e2e/pwa-push.spec.ts` | the built image: `@push` delivery of the privacy-bounded notification to the generated worker and its deep link; runs on the full Chromium channel because the headless shell denies the Notification permission |
| `e2e/channels.spec.ts`, `e2e/full-flow.spec.ts`, `e2e/memory.spec.ts`, `e2e/smoke.spec.ts` | the per-capability flows kept by earlier board tasks: push on the dev server, create/answer/the one screen and its panels/accept, viewer read-only, landing/login/logout and the 1280/900/390 shell; `e2e/memory.spec.ts` proves the workspace search, the latest study state and new claims arrive without a reload through a delayed SSE body with `stage.updated` and `memory.updated`, the awaiting-acceptance stage, the failed-with-reason cases (`the project has no repository` and `the repository has no readable file`), and memory phone parity at 390 and 320 px, with the study endpoints and source set mocked and no `page.reload`; `ProjectMemoryPage.test.tsx` proves the viewer and editor study control visibility and the disabled control with every `refreshBlockedBy` reason, and `events.test.tsx` proves `intent.updated`, `stage.updated`, `job.updated` and `runner.updated` invalidate `["study"]` |
| `e2e/intent-workspace.spec.ts` | the one intent screen at 390 px with the bottom navigation, a deep-linked panel opened on load and closed by browser Back, the batch answered in one submit, and the execution tree → task view → browser Back round-trip |
| `e2e/overlay-history.spec.ts` | browser Back closes a dialog, a sheet, and a confirmation above a sheet without leaving the route; the command palette navigates and Back returns to the previous route with no extra overlay entry |
| `e2e/pulse-notifications.spec.ts` | the Journal grouped by date with no action, the exact question target opened from the bell, and the runner deep link that highlights the row without opening the sheet |

The visual gate is separate from the dev-server suite. `apps/web/playwright.visual.config.ts`
starts `vite preview` on the production build and runs `apps/web/e2e/visual/surfaces.visual.ts`
with `installPulseApi`; the dev-server config ignores that directory. The 56 committed Linux
baselines in `apps/web/e2e/visual/__screenshots__/linux/` cover Work, Intent, Runners, Workspace,
Projects, Project detail and Settings at 1440x1000, 1024x1000 and 390x844, both themes for the
main surfaces, Work empty and error, Intent building and accepted, the spec, plan, execution,
checks and acceptance panels, the accept dialog, priority menu and phone priority sheet, command
palette at desktop and phone, workspace delete confirmation, connect-runner, runner detail,
invite, project create and phone More sheets, landing, CLI, Agents admin and Memory in workspace
scope. `pnpm -w e2e:visual` builds the contracts and web app,
then runs the suite; `pnpm --filter @intentra/web visual:update` regenerates baselines after a
build. The baselines represent the reviewed accepted state: the final mock is the visual target and
differences follow the contract and the UX audit. A UI change without a reviewed baseline update
fails the `web-visual` CI job. See
`apps/web/e2e/visual/README.md`.

Screenshots of the scanned surfaces at every width and theme are attached to each axe test and
land in `apps/web/test-results`; the Playwright config also keeps `trace: on-first-retry` and
`screenshot: only-on-failure`. The failing spec must not log application console errors or
uncaught page errors; an intended unauthenticated boot 401 is the only browser resource error the
helper ignores, because the login redirect is asserted directly.

Token contrast is its own gate: `apps/web/src/styles/tokens.test.ts` computes the 26 AA pairs of
`tokens.css` bidirectionally in both themes (and the documented exclusions) and fails when a value
or a pair ratio moves; it reruns on every token change. CI carries `web-e2e`, which runs the
contrast gate and `pnpm -w e2e` on Chromium and uploads `test-results`/`playwright-report`;
`web-visual`, which builds the contracts and web app, runs the visual suite and uploads the same
paths; and `web-pwa`, which builds `infra/compose/Dockerfile.web` and runs `pnpm -w e2e:pwa`.

Known gaps, not claimed as passes: SSE escalation throttling is covered by the shell unit tests
rather than an e2e stream, and the iOS install remains the documented manual checklist. The 120 ms
skeleton gate is delivered, so the state matrix is a pass and not a gap.

## Shell contract (UX refresh)

The authenticated shell keeps the Intentra brand lockup in the sidebar top row (the 768–1199 px
rail and the phone topbar use the mark); the phone topbar also shows the workspace chip. The top
bar starts at the content column, is 56 px high and carries the compact «Поиск или команда»
trigger with the ⌘K hint, the bell and the account menu; it has no brand on desktop. «Новый
интент» sits above the sections in the sidebar and the rail. The sections are Work, Projects,
Runners, Memory and Settings, plus «Агенты» for an instance admin; `/overview`, `/today` and
`/intents` redirect to `/work` and leave the primary navigation. The workspace switcher sits at the
bottom of the sidebar, at the bottom of the rail above the account and settings slots, and in the
phone top bar, rendered from `apps/web/src/components/shell/WorkspaceSwitcherHost.tsx` with the
presentational `apps/web/src/ui/primitives/WorkspaceSwitcher.tsx`; exactly one is visible per
breakpoint. At 1200 px and above the grid is `"sidebar topbar" "sidebar main"`; at 768–1199 px the
rail occupies the left grid area: rail x 0 with width 72 and the main column at x 72 under
`grid-template-areas: "rail topbar" "rail main"`. The sidebar and rail are viewport-height sticky
columns. The phone bottom bar has five slots («Работа», «Проекты», «Раннеры», «Память», «Ещё») on
root surfaces; detail surfaces hide it and show the back control in the top bar, and the intent
detail adds the sticky bar. A background event updates the bell and the badge only, with no toast.
The phone layout follows the keyboard through `apps/web/src/hooks/useVisualViewport.ts`, which
writes `--visual-viewport-height` and `--keyboard-inset`. `/` focuses the visible
`[data-surface-search]` input on the current surface and otherwise opens the palette; it never
hijacks an input, textarea, select, contenteditable or an open menu or combobox, and ⌘K/Ctrl+K
opens the palette from anywhere. `?` opens the «Сочетания клавиш» dialog from the same guard, and
the «Сочетания клавиш» switch on `/settings` turns both single-letter shortcuts off and survives a
reload. The More sheet lists Work, Projects and Journal with the bell's unseen count, Settings,
«Пространство», «Агенты», search, language, theme, install and sign-out. The account menu carries
language and theme controls, not a project switcher. The design foundation is recorded in
[`docs/adr/2026-12-10-light-palette-and-token-inventory.md`](../adr/2026-12-10-light-palette-and-token-inventory.md),
the toast removal in
[`docs/adr/2026-12-10-arrival-toasts-removed.md`](../adr/2026-12-10-arrival-toasts-removed.md)
and the PWA start in
[`docs/adr/2026-11-28-pwa-offline-shell.md`](../adr/2026-11-28-pwa-offline-shell.md). The layout is
proved at 390/768/1200 px by `apps/web/e2e/pulse-shell.spec.ts` and at the six audit widths by
`apps/web/e2e/pulse-layout.spec.ts`.
