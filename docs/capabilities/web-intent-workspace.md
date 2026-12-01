# web-intent-workspace

status: delivered
owner: pulse-intent-workspace

## What it is

The intent workspace: one header (breadcrumb «Намерения › …», `h1`, state badge, time-in-state,
ten progress dots and the intent `statement`) over four routed tabs — «Обзор» at `/intents/:id`,
«Контекст», «Исполнение» and «Приёмка». «Обзор» shows the truthful current position (established,
now, next, attention); «Контекст» holds the request, objective and success signals, the scope
bounds, clarifications, decisions, memory and the derived participants with no fabricated values;
«Исполнение» renders one data-driven hierarchy — intent root → plan tasks → each task's workflow
steps — through the shared `IntentRow`; «Приёмка» is the acceptance surface: DoD rows ordered
time/duration-first with one status column at the right, gates, verdicts, the spec version with its
sha256 prefix chip, metrics and findings behind disclosures, and the only «Принять» action. A task
title opens the standalone lazy route `/intents/:id/tasks/:taskId`, which shows that task's
workflow steps from its jobs plus its spec, dependencies, paths, review lens, acceptance criteria
and the findings of its review job, with «К исполнению» returning to execution. Findings stay
behind a secondary disclosure on «Приёмка» and on the task page. The six legacy tab URLs redirect
to the canonical tabs (`/spec`, `/critic`, `/plan`, `/build` → `/execution`; `/memory` →
`/context`; `/evidence` → `/acceptance`). A standalone Front Office page at
`/intents/:id/office` is the one front-office surface: it shows every message's author,
the intent's derived participants and a free-text «Свой вариант» answer to an open escalation.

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
- `apps/web/src/components/intent`
- `apps/web/src/api/readModels.ts`
- `apps/web/src/styles/screens.css`
- `apps/web/src/pages/IntentsPage.tsx`
- `apps/web/src/pages/intentList.ts`
- `apps/web/src/pages/OverviewPage.tsx`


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
- `apps/web/src/router.test.tsx`
- `apps/web/src/pages/screens.a11y.test.tsx`
- `apps/web/e2e/intent-workspace.spec.ts`
- `apps/web/e2e/pulse-flows.spec.ts`
- `apps/web/e2e/pulse-navigation.spec.ts`
- `apps/web/src/pages/IntentsPage.test.tsx`
- `apps/web/src/pages/intentList.test.ts`
- `apps/web/e2e/pulse-intents.spec.ts`
- `apps/web/src/pages/OverviewPage.test.tsx`
- `apps/web/e2e/pulse-overview.spec.ts`

## Contract

The pages are thin mappers over the existing read models (`/api/intents/:id/overview`, intent
detail, `/plan`, `/evidence` with its `acceptance` block, `/spec`, `/spec/versions`, `/findings`,
`/memory`) and the role from `/api/me/context`; they add no endpoint. The first tree level is the
intent, the second the plan tasks, the third the steps of the jobs whose `payload.taskId` names the
task, ordered build before review; dots and time-in-state are computed client-side with the fixed
`done | live | queued | regressed` vocabulary (ADR-0010), a failed task being a status subtitle,
never a fifth dot. `PlanTask.workflow` is one optional slug (fallback `stack` → `reviewLens`); no
planner produces it yet. Acceptance reads `evidence.acceptance` and remains truthful: without it
the surface says so instead of inventing a verdict. `canManage` plus `awaiting_acceptance` gates
«Принять» on «Приёмка» only; retry, cancel, resume and answer stay on the shell under `canEdit`.
The legacy seven-tab case file, its six tab pages and the `AcceptanceCard` are deleted in the same
change; the legacy URLs stay alive only through the redirects above.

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
  field and this change adds only `workflow`. The third tree level is the task's workflow and
  `IntentRow.children` is ready for a nested plan. Upgrade: `PlanTask.parentId` (or nested
  `children`) in a follow-up contract change.
- No planner producer for `workflow`, so production uses the `stack` → `reviewLens` fallback.
  Upgrade: the planner emits a slug from the future registry and `validatePlan` checks membership.
- No intent-level task status in the read model: dots and task states are computed client-side
  from plan, jobs and verdicts. Upgrade: a task summary in `IntentOverview` if the client cost ever
  matters.
- Breadcrumbs keep plain anchors; only a task-row title and «К исполнению» are typed links.
  Upgrade: a link renderer on `Breadcrumbs` when a second caller needs typed breadcrumb
  navigation.
- The build diff summary keeps a secondary disclosure on the task page's build step, so removing
  the Build tab does not silently drop the only diff view. Upgrade: a typed file-level diff read
  model.
- Full cursor accumulation, then a client-side reveal: upgrade at ~300 accessible intents or when
  `GET /api/intents` gains `group`/`sort`/`q`.
- «В очереди» means the pre-execution statuses (`draft`…`planned`), not "a job waiting for a
  runner"; the list DTO has no active job. Upgrade: `activeJob` on `IntentSummary`.
- The 4–7 dots are one aggregate live dot while building. Upgrade: a task-count summary on
  `IntentSummary`.
- Search matches the title only. Upgrade: `q` on `GET /api/intents` (the trigram indexes exist),
  never `/api/search`.
- Rejected and cancelled rows have no completion time: they show `—` after the accepted rows.
  Upgrade: a `completedAt`/terminal-transition timestamp.
- The reveal count is a module map for the SPA session. Upgrade: `sessionStorage` or a `shown` URL
  param when a hard reload or a shareable height is required.

## Home Overview

`/overview` is the canonical authenticated home; `/today` is a client-side redirect that keeps
`?project=`. The screen is project-scoped and has three zones: «Требует внимания» (open escalations
answered inline through the existing sheet and intents awaiting acceptance as navigation to
`/intents/:id/acceptance` — the accept action stays on the acceptance tab), «В работе» (only
`building` and `verifying`, each a title link and the ten `ProgressDots`), and the right column with
«Состояние системы» (the four real runner states from `today.runners`: online, online with an active
job, offline, revoked) and «Последние результаты» (the three newest accepted by `acceptedAt`). It
calls `GET /api/today` once plus `GET /api/intents?status=accepted&limit=50` and invents no metric;
the group and dots rules stay in `intentList.ts`.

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

## Intents index

`/intents` is one continuous list over the accumulated `IntentSummary` pages of `GET /api/intents`:
three groups В работе → В очереди → Завершённые, ordered by `activeSince` DESC, `createdAt` ASC and
completion time DESC; a sticky panel with a title search, the three groups, a project listbox, a
stage listbox and «Новое намерение»; every row is the title, ten `ProgressDots` and the time in
state. The URL carries `q`, `status` (the three group ids), `project` and `stage`; the page fetches
each cursor page of the `project`/`stage` set before it renders, then reveals 8 rows and 4 more from
a scroll sentinel with the reveal height kept per canonical search for Back. The client-side model
lives in `apps/web/src/pages/intentList.ts` (`groupOf`, `groupIntents`, `dotsFor`, `dotsLabel`,
`matchesQuery`, `canonicalSearch`, the reveal helpers), so `ux2-overview-page` can reuse the
status→group and status→dots rules.
