# web-runners

status: delivered
owner: pulse-today-intents

## What it is

The runners surface: every runner the user can see, registration tokens, token rotation and
revocation, and live runner status. Both the global page and the project tab group the runners by
owner and keep a collapsed "Отозванные" section. The global page opens a runner's detail sheet on
demand, and `/runners?runner=<id>` deep-links one row without opening the sheet.

## Entry points

entry points:
- `apps/web/src/pages/RunnersPage.tsx`
- `apps/web/src/pages/ProjectRunnersPage.tsx`
- `apps/web/src/components/RunnerCard.tsx`
- `apps/web/src/components/RunnerOwnerGroups.tsx`
- `apps/web/src/components/RunnerDetailSheet.tsx`
- `apps/web/src/components/ConnectRunnerDialog.tsx`
- `apps/web/src/api/readModels.ts`
tests:
- `apps/web/src/pages/RunnersPage.test.tsx`
- `apps/web/src/pages/ProjectRunnersPage.test.tsx`
- `apps/web/src/components/RunnerCard.test.tsx`
- `apps/web/src/components/RunnerDetailSheet.test.tsx`

## Data and RBAC

Both surfaces group runners by owner with one `RunnerOwnerGroups` header component: the caller's
group is labelled "Вы" and rendered first, then the other owners by `ownerName`; inside a group
online runners come before offline ones and each subgroup is ordered by name. The global page
reads exactly one `GET /api/runners` summary list (`RunnerSummary`: `ownerName`, caller-visible
`projectKeys`, `activeJob`, `adapters` and the reported telemetry `maxConcurrentJobs`, `cpuCores`,
`cpuLoadPercent`, `memoryUsedBytes`, `memoryTotalBytes`) and loads `GET /api/runners/:id` only when
the detail sheet opens; the project tab reads one `GET /api/projects/:key/runners` summary list that
carries the same fields; that tab row belongs to `web-project-workspace`. The detail shows the owner,
the reported telemetry with "Пока недоступно" for any missing value, the adapter labels under
"Среды" and the "Когда какой агент" memo (codex, Claude, DeepSeek). Revoked runners stay out of the
owner groups: one collapsed "Отозванные" section at the bottom lists them read-only, so a revoked
runner is read-only even for its owner. The card and the detail offer rename, token rotation,
revocation and the "Обновление" disclosure (version pin and auto-update); no job-transfer or separate
disable control exists. Rename, token rotation, revocation and the update policy follow
`manageRunner` (the runner owner only), which is stricter than the project role; registration tokens
require the project `owner` role and use `POST /api/projects/:key/runners/registration-token`. A
registration token registers a runner only while its `created_by` is still a project member: once
that user is removed from the project, `POST /api/runners/register` answers `401` `AUTH_REQUIRED`
(`Invalid or expired registration token`) and creates no runner or project binding.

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
