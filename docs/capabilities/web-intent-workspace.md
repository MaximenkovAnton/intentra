# web-intent-workspace

status: delivered
owner: pulse-intent-workspace

## What it is

The intent workspace: one header (breadcrumb «Намерения › …», `h1`, state badge, time-in-state,
ten progress dots and the intent `statement`) over four routed tabs — «Обзор» at `/intents/:id`,
«Контекст», «Исполнение» and «Приёмка». «Обзор» shows the truthful current position (established,
now, next, attention) and a compact stage rail rendered from the intent workflow returned by
`GET /api/workflows`; «Контекст» holds the request, objective and success signals, the scope
bounds, clarifications, decisions, memory and the derived participants with no fabricated values;
«Исполнение» renders one data-driven hierarchy — intent root → plan tasks → each task's workflow
steps — through the shared `IntentRow`, with each task's catalog workflow title and its steps in
that workflow's order; a task whose latest verify job failed shows a «Сбой» badge and one line per
problem from the verify report (a contradicted claim, a failed DoD row, a failed gate); «Приёмка» is the acceptance surface: DoD rows ordered time/duration-first
with one status column at the right, gates, verdicts, the spec version with its sha256 prefix chip,
metrics and findings behind disclosures, the research result block when `Evidence.research` is
present, and the only «Принять» action; the DoD table is hidden when `Evidence.acceptance` is
`null`. A task title opens the standalone lazy route `/intents/:id/tasks/:taskId`, which shows
that task's catalog workflow title and its steps in workflow order from its jobs, plus its spec,
dependencies, paths, review lens, acceptance criteria and the findings of its review job, with
«К исполнению» returning to execution; a `research` task also shows its report path and the result
link. Findings stay behind a secondary disclosure on «Приёмка» and on the task page. The six
legacy tab URLs redirect to the canonical tabs (`/spec`, `/critic`, `/plan`, `/build` →
`/execution`; `/memory` → `/context`; `/evidence` → `/acceptance`). A standalone Front Office page
at `/intents/:id/office` is the one front-office surface: it shows every message's author
(«Intentra» for the assistant), the intent's derived participants and a free-text «Свой вариант»
answer to an open escalation, plus the start and drop actions for an editor and, once the intent
has a workflow, the workflow title.

## Entry points

entry points:
- `apps/web/src/pages/IntentShellPage.tsx`
- `apps/web/src/pages/IntentOverviewTab.tsx`
- `apps/web/src/pages/IntentContextTab.tsx`
- `apps/web/src/pages/IntentOfficePage.tsx`
- `apps/web/src/components/intent/IntentParticipants.tsx`
- `apps/web/src/components/intent/EscalationAnswerForm.tsx`
- `apps/web/src/components/intent/FrontOfficePanel.tsx`
- `apps/web/src/pages/IntentExecutionTab.tsx`
- `apps/web/src/pages/IntentAcceptanceTab.tsx`
- `apps/web/src/pages/IntentTaskPage.tsx`
- `apps/web/src/pages/intentWorkspace.ts`
- `apps/web/src/pages/intentWorkflow.ts`
- `apps/web/src/components/intent`
- `apps/web/src/api/readModels.ts`
- `apps/web/src/styles/screens.css`
- `apps/web/src/pages/intentList.ts`
- `apps/web/src/api/queries.ts`


## Tests

tests:
- `apps/web/src/components/intent/IntentTabs.test.tsx`
- `apps/web/src/pages/IntentShellPage.test.tsx`
- `apps/web/src/pages/IntentOverviewTab.test.tsx`
- `apps/web/src/pages/IntentContextTab.test.tsx`
- `apps/web/src/pages/IntentOfficePage.test.tsx`
- `apps/web/src/pages/IntentExecutionTab.test.tsx`
- `apps/web/src/pages/IntentAcceptanceTab.test.tsx`
- `apps/web/src/pages/IntentTaskPage.test.tsx`
- `apps/web/src/pages/intentWorkspace.test.ts`
- `apps/web/src/pages/intentWorkflow.test.ts`
- `apps/web/src/router.test.tsx`
- `apps/web/src/pages/screens.a11y.test.tsx`
- `apps/web/e2e/intent-workspace.spec.ts`
- `apps/web/e2e/pulse-flows.spec.ts`
- `apps/web/e2e/pulse-navigation.spec.ts`
- `apps/web/src/pages/intentList.test.ts`

## Contract

The pages are thin mappers over the existing read models (`/api/intents/:id/overview`, intent
detail, `/plan`, `/evidence` with its `acceptance` and `research` blocks, `/spec`, `/spec/versions`,
`/findings`, `/memory`), the workflow catalog and the role from `/api/me/context`; they add no
endpoint. `GET /api/workflows` returns the intent and task workflows; the web caches the catalog
under `["workflows"]` with `staleTime` 5 min and takes stage order and workflow titles from it.
`apps/web/src/pages/intentWorkflow.ts` holds the pure mappers: `intentWorkflowOf` and
`taskWorkflowOf` resolve the catalog entry from `IntentDetail.intent.workflowId` and
`PlanTask.workflow` (fallback `feature-delivery`), `workflowRail` maps an intent's stages to the
ordered `done | current | queued` steps, `orderedTaskSteps` sorts a task's jobs by its workflow
stage order and then `review`, `stageLabelKey` localizes a stage kind through
`intent.rail.nodes.<kind>`, and `workflowTitleKey` localizes a workflow through
`intent.workflows.<id>` with the catalog `title` as fallback. A task with an unknown workflow id
keeps the raw slug (`Пайплайн: frontend`); a task without a workflow reads `feature-delivery`. The first tree level is the intent, the second the plan tasks, the third the
steps of the jobs whose `payload.taskId` names the task, ordered by the task's workflow
(`reproduce` before `build` in `bugfix`, `tests` in `test-authoring`, `research` in `research`,
`docs` in `docs`); dots and time-in-state are computed client-side with the fixed
`done | live | queued | regressed` vocabulary
([2026-11-30: UX refresh foundation](../adr/2026-11-30-ux-refresh-foundation.md)), a failed task being a status subtitle,
never a fifth dot. `PlanTask.workflow` names the task's catalog workflow; an absent id falls back to
`feature-delivery`, and `validatePlan` rejects an id outside the catalog with a `contradiction`
finding. Acceptance reads `evidence.acceptance` and `evidence.research` and remains truthful:
without an acceptance block the DoD table is hidden, and without a research block no research
result renders. `canManage` plus `awaiting_acceptance` gates «Принять» on «Приёмка» only; retry,
pause, resume, cancel, resume-stage, start, drop and answer stay on the shell and the Front Office
page under `canEdit`.
The shell treats all four terminal statuses (`accepted`, `rejected`, `cancelled`, `dropped`) alike:
it hides the cancel action and the failure block and shows the finished-time title. The legacy
seven-tab case file, its six tab pages and the `AcceptanceCard` are deleted in the same change; the
legacy URLs stay alive only through the redirects above. The catalog contract is recorded in
[2026-12-05: Web workflow catalog](../adr/2026-12-05-web-workflow-catalog.md), and the terminal set
in [2026-12-05: Intent list terminal statuses](../adr/2026-12-05-intent-list-terminal-statuses.md).
The pipelines behind the rail, the task steps and the start and drop actions are recorded in
[2026-12-05: Orchestrator work-type pipelines](../adr/2026-12-05-orchestrator-work-type-pipelines.md).

## Shortcuts

- Spec-version switching changes the version metadata; the body is always the latest version and is
  labelled. Upgrade: an endpoint serving a version body.
- The file diff comes from the opaque `job.result` through `readDiffSummary`; no file content is
  fetched. Upgrade: a typed file-level diff in a read model.
- Legacy tab URLs redirect instead of being deleted. Upgrade: remove the redirects once no
  bookmark, doc or e2e reference names them.
- The task route is a standalone sibling page with its own header. Upgrade: move it under
  `intentRoute` and teach `IntentTabs` prefix matching if the task should render inside the
  workspace chrome.
- A plan task cannot own a plan task: the mock nests subtasks, but `PlanTask` has no parent/children
  field. The third tree level is the task's workflow and
  `IntentRow.children` is ready for a nested plan. Upgrade: `PlanTask.parentId` (or nested
  `children`) in a follow-up contract change.
- A plan task without a `workflow` id reads as `feature-delivery`. Upgrade: a plan that always
  names a task workflow, so the fallback disappears.
- No intent-level task status in the read model: dots and task states are computed client-side
  from plan, jobs and verdicts. Upgrade: a task summary in `IntentOverview` if the client cost ever
  matters.
- Breadcrumbs keep plain anchors; only a task-row title and «К исполнению» are typed links.
  Upgrade: a link renderer on `Breadcrumbs` when a second caller needs typed breadcrumb
  navigation.
- The build diff summary keeps a secondary disclosure on the task page's build step, so removing
  the Build tab does not silently drop the only diff view. Upgrade: a typed file-level diff read
  model.
- «В очереди» means the pre-execution statuses (`draft` through `planned`), not "a job waiting for
  a runner"; the row DTO has no active job. Upgrade: `activeJob` on `IntentSummary`.
- The 4–7 dots are one aggregate live dot while building. Upgrade: a task-count summary on
  `IntentSummary`.
- Search matches the title of the loaded page only. Upgrade: `q` on the Work read model (the
  trigram indexes exist), never `/api/search`.
- Rejected, cancelled and dropped rows have no completion time. Upgrade: a `completedAt` or
  terminal-transition timestamp.

## Home

The authenticated home is the Work home at `/work`, documented in
[`web-app-shell.md`](web-app-shell.md#work-home): the header, the composer, the filter bar, the
attention cards, the intent rows, the queue strip and the system health. `/overview` and `/today`
redirect to `/work` with `?workspace=` and `?project=` preserved. The old `OverviewPage` and its
project-scoped `GET /api/today` reads are retired from the web; `/api/today` stays the CLI read
model
([2026-12-12: Work home and the workspace read model](../adr/2026-12-12-work-home-and-read-model.md)).

## Intent controls

The workspace header carries the intent state: the status badge, the priority badge, a «На паузе» /
«Paused» badge while the intent's `pausedAt` is not `null`, and the editor actions next to
«Отменить интент». A soft pause is a dispatcher brake, not a status: `POST /api/intents/:id/pause`
sets `pausedAt` and the running job finishes while nothing new is offered;
`POST /api/intents/:id/resume` clears it and the next dispatch offers the waiting job. The two
buttons replace each other by state, and «Повторить стадию» / «Retry stage» appears when the latest
stage is `failed` (a `blocked` stage is resumed by the failure block instead). A viewer sees the
paused badge but none of the three mutations; the API enforces the same editor rule. The header
takes the pause state from `Intent.pausedAt`; a pause does not change `Intent.status`, so the state
badge, the dots and the time in state keep describing the pipeline.

## Front Office page

`/intents/:id/office` is a standalone lazy sibling route, not a workspace tab and not a drawer. It
renders its own breadcrumb «Намерения › … › Front Office», an `h1`, «К обзору» and nothing else in
the workspace chrome. The message history accumulates the `GET /api/intents/:id/messages` cursor
pages behind «Показать более ранние» and renders oldest-first; every row carries its author (the
intent's `IntentMessage.author`), «Intentra» for the assistant and an honest «Автор не указан» for
a legacy row with no author, with the viewer's own marked «это я». The intent participants are
derived server-side from the creator, the escalation answerers and the Front Office writers — no
observers and no project-membership fan-out — and render through one `IntentParticipants`
component also used by «Контекст». An open escalation is answered with a ready option or a
free-text «Свой вариант» through one `EscalationAnswerForm` shared with the «Обзор» sheet; a
successful answer replaces the form with the answered card carrying «Ответ отправлен». There is
no reserved route and no drawer; a viewer gets the read-only history, and browser Back returns to
the workspace.

The header line carries the status badge and, once the intent has a workflow, the workflow title
as «Pipeline: …» in English and «Пайплайн: …» in Russian. An editor can start a `draft` or
`clarifying` intent through `POST /api/intents/:id/start`; the action is hidden while the intent
has a stage row or an active job. The drop action posts to `POST /api/intents/:id/drop` with a
reason of 1..2000 characters, requires that reason, and is hidden on a terminal intent. A viewer
gets neither control, and the API enforces the same editor rule.

## Intent index

The intent list is the Work home list at `/work`, documented in
[`web-app-shell.md`](web-app-shell.md#work-home): five segments (`all`, `mine`, `active`, `queued`,
`done`) with the server counts, the project filter and a title search over the loaded page. `/intents`
redirects to `/work`, and the old `IntentsPage` index, its create dialog and the `pulse-intents`
spec are deleted. The pure helpers the Work row calls stay in
`apps/web/src/pages/intentList.ts` (`groupOf`, `dotsFor`), and
`apps/web/src/pages/intentList.test.ts` covers them. The priority and author decision stays recorded
in [2026-12-06-intent-index-priority-author.md](../adr/2026-12-06-intent-index-priority-author.md).
