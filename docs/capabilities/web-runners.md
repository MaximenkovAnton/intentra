# web-runners

status: delivered
owner: pulse-today-intents

## What it is

The runners surface: every runner the user can see, registration tokens, token rotation and
revocation, live runner status, the workspace capacity and per-project queue, the owner-only batch
pause and the project bindings of each runner. Both the global page and the project tab group the
runners by project and keep a collapsed "Отозванные" section; each runner row names its owner. The
global page opens a runner's detail sheet on demand, and `/runners?runner=<id>` deep-links one row
without opening the sheet.

## Entry points

entry points:
- `apps/web/src/pages/RunnersPage.tsx`
- `apps/web/src/pages/ProjectRunnersPage.tsx`
- `apps/web/src/components/RunnerCard.tsx`
- `apps/web/src/components/RunnerOwnerGroups.tsx`
- `apps/web/src/components/RunnerDetailSheet.tsx`
- `apps/web/src/components/ConnectRunnerDialog.tsx`
- `apps/web/src/components/runners/CapacityHero.tsx`
- `apps/web/src/components/runners/QueueTable.tsx`
- `apps/web/src/api/readModels.ts`
tests:
- `apps/web/src/pages/RunnersPage.test.tsx`
- `apps/web/src/pages/ProjectRunnersPage.test.tsx`
- `apps/web/src/components/RunnerCard.test.tsx`
- `apps/web/src/components/RunnerDetailSheet.test.tsx`
- `apps/web/src/components/ConnectRunnerDialog.test.tsx`
- `apps/web/src/components/runners/CapacityHero.test.tsx`
- `apps/web/src/components/runners/QueueTable.test.tsx`
- `apps/web/e2e/pulse-surfaces.spec.ts`

## Data and RBAC

The shared `RunnerOwnerGroups` module exports `RunnerProjectGroups`: it groups runner rows by
project, shows each project's name, key, branch and state badge («Раннер есть», «Раннер офлайн»,
«Нужен раннер»), and leaves a project without runners visible with a connect action for its owner.
Each runner row names its owner (`ownerName`) as well as its status, heartbeat and working, free and
reserved slots from `GET /api/workspaces/{key}/queue`. The global page
reads one `GET /api/runners` summary list (`RunnerSummary`: `ownerName`, caller-visible
`projectKeys` and `staleProjectKeys`, `adapters` and the reported telemetry
`maxConcurrentJobs`, `cpuCores`, `cpuLoadPercent`, `memoryUsedBytes`, `memoryTotalBytes`) and loads
`GET /api/runners/:id` only when the detail sheet opens; it reads `GET /api/projects` to list the
workspace projects, including those without a runner. The project tab reads one
`GET /api/projects/:key/runners` summary list that carries the same fields; that tab row belongs to
`web-project-workspace`. The detail lists every caller-visible active job of the runner as a link to
its intent, inside one scrollable region, and shows the owner, the reported telemetry with "Пока
недоступно" for any missing value, the adapter labels under "Среды" and the "Когда какой агент" memo
(codex, Claude, DeepSeek). Revoked runners stay out of the project groups: one collapsed "Отозванные" section
at the bottom lists them read-only, so a revoked runner is read-only even for its owner. The card
and the detail offer rename, token rotation, revocation and the "Обновление" disclosure (version pin
and auto-update); no job-transfer or separate disable control exists. Revoking a runner from the
row or the detail sheet opens the "Отозвать раннер?" confirmation dialog and focuses "Оставить";
only the confirm sends `DELETE /api/runners/{id}`. Rename, token rotation, revocation and the update
policy follow `manageRunner` (the runner owner only), which is stricter
than the project role; registration tokens require the project `owner` role and use
`POST /api/projects/:key/runners/registration-token`. The connect sheet is a 480 px side sheet on
desktop and a bottom sheet on the phone. After the token is created it shows the token, its
expiry, the real command `intentra daemon register --server wss://<host>/api/runners/ws --token
<token> --name my-runner`, and the privacy line that names what leaves the machine and what stays
on the runner. A registration token registers a runner only
while its `created_by` is still a project member: once that user is removed from the project,
`POST /api/runners/register` answers `401` `AUTH_REQUIRED` (`Invalid or expired registration token`)
and creates no runner or project binding.

## Capacity, queue, pause and bindings

The global page composes the delivered read models over the existing list. `CapacityHero` renders
`QueueView.totals` as capacity, active, queued, free and reserved, one reserved-share progress bar
and the labels batch, interactive and free; when a runner in the view is batch-paused it adds the
legend «сборки на паузе · ответы идут». `QueueTable` renders one section per project from
`GET /api/workspaces/{key}/queue` with position, reason, wait or unknown and lane, and a project
whose items are all `no_runner` renders `Нужен раннер проекта {key}` with the connect action for a
workspace owner. The runner row gains its active `projectKeys` as project names and its
`staleProjectKeys` with a stale mark; a key, never a path, is what the row names.

The pause control calls `PUT /api/runners/{id}/batch-pause` and renders only for `manageRunner`, so
the runner owner can pause new batch offers while interactive work keeps flowing. The page reads
`?workspace=` to choose the queue read and `?project=` to narrow the queue table; the workspace key
falls back to `me/context.activeWorkspace`. No new endpoint, no runner policy and no capacity write
are added: the server owns the queue arithmetic, the reservation and the binding state.

## Work queue strip

The Work home carries a read-only queue strip. It renders the per-project queued and active counts,
the free/capacity slot line and the reserved slot count from the Work read model
(`GET /api/workspaces/{key}/work`), and "Открыть очередь" links to `/runners`. The strip and
`GET /api/workspaces/{key}/queue` report the same items, order and reason, because both nest the
queue read model in `apps/api/src/read-models/queue.ts`. Only a workspace owner sees the strip. The
decision is recorded in
[2026-12-12: Work home and the workspace read model](../adr/2026-12-12-work-home-and-read-model.md).

## Deep links

`/runners?runner=<id>` is the deep-link entry point for a `runner_offline` notification. The page
scrolls the row with `id="runner-<id>"` into view once and adds `p-runner-row--highlight`; it does
not open the runner's sheet. The card's own "Детали" still opens `RunnerDetailSheet`, and closing
that sheet no longer rewrites the URL, so a deep-linked row keeps its highlight. An unknown id
scrolls nowhere and leaves the list usable. `apps/web/src/pages/RunnersPage.test.tsx` pins the
highlight, the single `scrollIntoView` call, the absent `dialog` role and the unknown-id case. The
target rule is shared with the bell and the Journal through `notificationTargetPath`
([2026-12-12: Single intent screen and the Journal](../adr/2026-12-12-single-intent-screen-and-journal.md)).

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
