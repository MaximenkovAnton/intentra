# web-intent-workspace

status: delivered
owner: pulse-intent-workspace

## What it is

`/intents/:id` is the one intent screen. The header carries the workspace breadcrumb (`workspace.name`
and a link to `/work?workspace=<key>`), the `h1`, a status dot plus the status word, the time in state, the dots, static
scope text per scoped project (or "всё пространство" for an empty scope), the priority chip, the
derived participants as a compact avatar list, and the state primary action ("Ответить", "Начать", "Пауза", "Продолжить",
"Повторить" or "Принять"), with "Детали", the secondary lifecycle actions, and "Отменить" and
"Удалить" behind an overflow and a dialog. Below 768 px the header actions are hidden, so the
"Детали" sheet also carries the applicable secondary lifecycle actions and the confirmation-backed
cancel and drop actions; it never repeats the current primary action. Creating an intent opens the
front office immediately: the stage-less `discuss` job answers in chat and may ask the first batch;
when the intent has no project scope, the scope question comes first and accepts several projects.
The front office never starts the intent itself. Start stays available once the intent has a project
scope while only a stage-less front-office job is active. The timeline opens with the statement card carrying
the statement, its author and creation date, then the warning reply banner when questions are
open, the batch question card, the collapsible conversation (a bounded scroll region that opens at
the newest message; the viewer's own messages align right without an author row; the full-width
composer sits at the bottom of the open card), a plan summary grouped by project, a progress card,
a checks summary and an acceptance summary with the changed files. The "Сейчас" aside shows the
current stage (falling back to the workflow rail), the active project and task, what is happening,
the next step, the time in state, the queue position and reason, the interactive-lane promise, the
primary action and links to the five panels; below 1200 px the aside precedes the timeline in DOM
order and moves above it; from 1200 px the timeline precedes the aside in a two-column grid. The
composer stays inside the discussion card in both layouts. On the phone the bottom bar is
hidden, the top bar carries a back control, and a sticky bar repeats the state primary action and
"Детали". The "Детали" sheet holds the six panel links, the secondary actions and the advanced runner groups.

Six panels open through `?panel=`: `spec`, `plan`, `execution`, `checks`, `files` and `acceptance`.
One component renders each panel, 760 px wide on desktop and full screen on tablet and phone.
`spec` shows the spec body with version and sha, acceptance criteria grouped by project with counts,
the "Что должно быть готово" block with its test references and probes, the spec review section,
decisions and versions. `plan` groups tasks by project with progress and check counts per group.
`execution` renders the jobs grouped by project with progress and checks, and, when `?task=` is set, `TaskView` with the task's
workflow title, steps, spec, dependencies, paths, review lens, acceptance criteria and findings, plus
the report path and result link for a research task. `checks` shows per-project checks and task
verify states, gates grouped by project from job verify reports with a fallback for unmapped or
evidence-level gates, and jobs grouped by project with relative timestamps. `acceptance` shows
summary stats, per-project checks, criteria and changed files, the same grouped gates, verdicts, the
spec version, the consequence and the one decision. `files` is an alias for the execution panel at
its changed-files block. `?q=<questionId>` scrolls to one question in the batch card and focuses it.
Opening a panel from the screen pushes history, so Back closes it; the close button replaces the URL
without `panel` and `task`; an old intent URL redirects into the screen.

The batch card renders one card per `batchId` in the server order: numbered questions, the progress
line "Отвечено {k} из {n}", 2 to 4 options with consequence lines, one marked with the text label
"Рекомендация" and its reason, the scope question as toggleable project chips, and every question
with "Свой вариант" and its text field and "Не знаю, решите сами"; the card has one "Ответить все"
action, and the options support roving tabindex with arrow keys and Space. The open batch also offers "Позже", which returns to Work with the draft kept. Nothing is preselected, there is no per-question submit, the
draft survives a reload in `localStorage`, and one success sends one
`POST /api/intents/:id/answers` with every answer and replaces the card with "Ответы отправлены ·
этап продолжается". The conversation card collapses to a one-line summary on a working intent and
keeps the full history on expansion; the full-width composer sits at the bottom of the open card
below the scrolling messages and sends on Enter or Cmd/Ctrl+Enter, keeps Shift+Enter for a newline,
and keeps the text with "Повторить" on failure.

The advanced runner groups render in "Детали": one group per project partition, each group with its
projects, its pinned runner or "Авто", and its state. The block splits the scope into groups, moves
projects between groups, pins a group only to a runner bound to every project of the group, continues
a waiting group on auto and merges adjacent groups, and saves the whole partition with one `PUT`
`/api/intents/:id/runner-groups`. A waiting group names its reason and keeps its actions.

A viewer reads the same screen: question options are visible and disabled, the runner groups are
read-only, and the discussion composer and the details block show "Вы наблюдатель: можно смотреть,
но не менять." A viewer sends no mutation. Every read and every pure mapper is documented in
[2026-12-12: Single intent screen and the Journal](../adr/2026-12-12-single-intent-screen-and-journal.md).

## Entry points

entry points:
- `apps/web/src/pages/IntentShellPage.tsx`
- `apps/web/src/pages/intentScreen.ts`
- `apps/web/src/components/intent/BatchQuestionCard.tsx`
- `apps/web/src/components/intent/AcceptIntentDialog.tsx`
- `apps/web/src/components/intent/RunnerGroupsBlock.tsx`
- `apps/web/src/components/intent/NowAside.tsx`
- `apps/web/src/components/intent/DetailsSheet.tsx`
- `apps/web/src/components/intent/TaskView.tsx`
- `apps/web/src/ui/primitives/StageRail.tsx`
- `apps/web/src/components/intent/panels/`
- `apps/web/src/components/intent/FrontOfficePanel.tsx`
- `apps/web/src/components/intent/GateGroups.tsx`
- `apps/web/src/components/intent/IntentComposer.tsx`
- `apps/web/src/components/intent/IntentParticipants.tsx`
- `apps/web/src/pages/intentWorkspace.ts`
- `apps/web/src/pages/intentWorkflow.ts`
- `apps/web/src/pages/intentList.ts`
- `apps/web/src/router.tsx`
- `apps/web/src/api/readModels.ts`
- `apps/web/src/api/queries.ts`
- `apps/web/src/styles/screens.css`

## Tests

tests:
- `apps/web/src/pages/IntentShellPage.test.tsx`
- `apps/web/src/components/intent/BatchQuestionCard.test.tsx`
- `apps/web/src/components/intent/IntentComposer.test.tsx`
- `apps/web/src/components/intent/FrontOfficePanel.test.tsx`
- `apps/web/src/components/intent/RunnerGroupsBlock.test.tsx`
- `apps/web/src/pages/intentScreen.test.ts`
- `apps/web/src/pages/intentScreen.boundary.test.ts`
- `apps/web/src/router.test.tsx`
- `apps/web/src/pages/screens.a11y.test.tsx`
- `apps/web/src/pages/intentWorkspace.test.ts`
- `apps/web/src/pages/intentWorkflow.test.ts`
- `apps/web/src/pages/intentList.test.ts`
- `apps/web/e2e/intent-workspace.spec.ts`
- `apps/web/e2e/pulse-layout.spec.ts`
- `apps/web/e2e/pulse-a11y.spec.ts`

## Contract

The screen is a thin mapper over the existing read models: intent detail, `/overview`, `/messages`,
`/spec`, `/spec/versions`, `/findings`, `/plan`, `/evidence` with its `acceptance` and `research`
blocks, `/memory`, `/me/context`, `/workflows`, the runner groups and the workspace queue. It adds no
endpoint. The panel registry covers every `INTENT_PANELS` key and a panel never imports another
panel. `apps/web/src/pages/intentScreen.ts` holds the pure mappers `panelOf`, `panelLinks`,
`scopeChips`, `nowView`, `projectGroups`, `acceptanceProjectText`, `intentPrimaryAction`,
`queueLine` and `runnerGroupReason`.

The batch contract is `POST /api/intents/:id/answers` with `{batchId, answers}` and one answer per
open question; the API rejects a partial batch. The group contract is
`GET`/`PUT /api/intents/:id/runner-groups` and
`POST /api/intents/:id/runner-groups/:groupId/continue-on-auto`, and the server keeps the partition
and the pin eligibility. The queue line reads `GET /api/workspaces/{key}/queue` filtered to the
intent. The accept action is available to an owner of an `awaiting_acceptance` intent in the header, the
"Сейчас" aside, the acceptance panel and the phone sticky action. All of them open the "Принять
результат?" confirmation dialog, which states the episode, branch and merge consequence, shows the
changed-file and check summary, and focuses "Не сейчас"; only the confirm call accepts. `canEdit`
gates answering, writing,
starting, pausing, resuming, retrying and changing groups; `canManage` gates accept, rework and
delete. The API enforces the same roles.

Project summary text: `passed` reads "проверки пройдены"; `waiting` with `no_runner` reads "Нужен
раннер проекта {key}"; `waiting` with `verify_pending` reads "Проверка идёт"; `failed` with
`verify_failed` reads "Проверка не прошла". Plan tasks group by `projectId` with the anchor as the
fallback, and an intent without an anchor falls back to the workspace role for `projectRole`.
Criteria and DoD rows carry the API `projectIds`/`projectKeys` derived from
`plan.tasks[].projectId` and `plan.tasks[].acceptance`; a criterion shared by tasks in several
projects lists every one of them. The panels use those fields first and fall back to the plan-task
mapping when a row has none; criteria no plan task names fall under "Без проекта". Changed files
group by `job.payload.projectId`/`taskId`. The Now card derives "what is happening" from status,
the active job, the active task and the workflow rail.
The reply banner uses the warning `Banner`, an icon and plural keys for the question count.

The batch wire is recorded in
[2026-12-11: Batched questions and the runner protocol](../adr/2026-12-11-batched-questions-and-runner-protocol.md),
the groups in
[2026-12-10: Runner bindings and intent groups](../adr/2026-12-10-runner-binding-and-intent-groups.md),
the catalog in [2026-12-05: Web workflow catalog](../adr/2026-12-05-web-workflow-catalog.md) and the
terminal statuses in
[2026-12-05: Intent list terminal statuses](../adr/2026-12-05-intent-list-terminal-statuses.md). The
pipelines behind the rail, the task steps and the start and drop actions are recorded in
[2026-12-05: Orchestrator work-type pipelines](../adr/2026-12-05-orchestrator-work-type-pipelines.md).
The opening front-office turn, the scope question and the ready-to-start prompt are recorded in
[2026-12-15: Front office starts with the intent](../adr/2026-12-15-front-office-starts-with-the-intent.md).

## Shortcuts

- `Requirement` and DoD rows carry `projectIds`/`projectKeys`, which the API computes from
  `plan.tasks[].acceptance` and `plan.tasks[].projectId`; there is no stored project column on
  `requirements` or `dod_rows`. A shared criterion lists every project that names it. Upgrade:
  persist the mapping if the plan stops being the source of truth.
- `GateStatus` carries optional `projectId`/`projectKey`, filled by the evidence read model from
  the job payload's `projectId`/`taskId` and the plan's task project with the anchor fallback.
  Runner reports stay project-agnostic and send no project field. Gates from jobs without that
  mapping and evidence-level gates fall under "Общие проверки". Upgrade: a runner-level project
  when a verify job can span projects.
- No database schema column was added for either mapping; both are read from the plan artifact and
  the job payload.
- `GET /api/intents/:id/messages` returns the newest page with a `nextCursor` and no total; the
  collapsed conversation counts the loaded messages and adds "+" when older pages exist. Upgrade: a
  total count in the message list read model.
- `files` is an alias: it renders the execution panel at the changed-files block. Upgrade: a typed
  file-level read model.
- A panel close replaces the URL without `panel` and `task`; opening from the screen pushes history.
  Upgrade: a history-index check if Back ever leaves a duplicate base entry.
- One open batch per intent. Upgrade: a batch selector when the intake can open two.
- The plan is flat: a `PlanTask` has no parent or child field, so the third level of the execution
  tree is the task's own workflow. Upgrade: `PlanTask.parentId` or nested `children`.
- A plan task without a `workflow` id reads as `feature-delivery`. Upgrade: a plan that always names
  a task workflow.
- The file diff comes from the opaque `job.result` through `readDiffSummary`; no file content is
  fetched. Upgrade: a typed file-level diff in a read model.
- The batch draft lives in `localStorage` under `intent-draft:<intentId>:<batchId>` and clears on
  success. Upgrade: a server-side draft when two devices must resume one batch.
- The run of runner names comes from `useRunnerList`. Upgrade: runner references on the group DTO.
- The four dots are computed client-side from plan, jobs and verdicts. Upgrade: a task summary in
  the intent read model.
- The legacy intent URLs redirect instead of being deleted. Upgrade: remove the redirects once no
  bookmark, doc or e2e reference names them.
- Breadcrumbs keep plain anchors; only the panel links and the task deep link are typed links.
  Upgrade: a link renderer on `Breadcrumbs` when a second caller needs typed breadcrumb navigation.
- Search matches the title of the loaded page only. Upgrade: `q` on the Work read model (the trigram
  indexes exist), never `/api/search`.

## Home

The authenticated home is the Work home at `/work`, documented in
[`web-app-shell.md`](web-app-shell.md#work-home): the header, the composer, the filter bar, the
attention cards, the intent rows, the queue strip and the system health. `/overview` and `/today`
redirect to `/work` with `?workspace=` and `?project=` preserved. The old `OverviewPage` and its
project-scoped `GET /api/today` reads are retired from the web; `/api/today` stays the CLI read
model
([2026-12-12: Work home and the workspace read model](../adr/2026-12-12-work-home-and-read-model.md)).

## Intent index

The intent list is the Work home list at `/work`, documented in
[`web-app-shell.md`](web-app-shell.md#work-home): five segments (`all`, `mine`, `active`, `queued`,
`done`) with the server counts, the project filter and a title search over the loaded page. `/intents`
redirects to `/work`, and the old `IntentsPage` index, its create dialog and the `pulse-intents`
spec are deleted. The pure helpers the Work row calls stay in
`apps/web/src/pages/intentList.ts` (`groupOf`, `dotsFor`), and
`apps/web/src/pages/intentList.test.ts` covers them. The priority and author decision stays recorded
in [2026-12-06-intent-index-priority-author.md](../adr/2026-12-06-intent-index-priority-author.md).

## Intent controls

The screen header carries the intent state as a status dot plus the status word, the priority chip
or badge, a "На паузе" dot plus word while `pausedAt` is not `null`, and the editor actions. A soft pause is a dispatcher brake, not a
status: `POST /api/intents/:id/pause` sets `pausedAt` and the running job finishes while nothing new
is offered; `POST /api/intents/:id/resume` clears it and the next dispatch offers the waiting job. The
two buttons replace each other by state, and "Повторить стадию" appears when the latest stage is
`failed` (a `blocked` stage is resumed by the failure block instead). A viewer sees the paused badge
but none of the mutations; the API enforces the same editor rule. The header takes the pause state
from `Intent.pausedAt`; a pause does not change `Intent.status`, so the state badge, the dots and the
time in state keep describing the pipeline. "Начать" stays available once the scope is set and only a
stage-less `discuss` job is active, because the front office never starts the work; an active stage
job still blocks the action. The four terminal statuses (`accepted`, `rejected`,
`cancelled`, `dropped`) hide the cancel action and the failure block and show the finished-time title.

## Proof

The one intent screen and its task view are rows S2 and S3 of the surface matrix, so AC-1 iterates
them at 1440, 1024 and 390 px in both themes for the owner and the viewer. AC-4 runs the axe and
AA evidence over the same screen. `apps/web/e2e/pulse-surfaces.spec.ts` proves the matrix and
`apps/web/src/pages/screens.a11y.test.tsx` proves one `h1` and named controls on the screen. The
delivery decision is
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
