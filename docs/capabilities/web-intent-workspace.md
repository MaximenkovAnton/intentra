# web-intent-workspace

status: delivered
owner: pulse-intent-workspace

## What it is

The intent workspace: one header (breadcrumb «Намерения › …», `h1`, state badge, time-in-state,
ten progress dots and the intent `statement`) over four routed tabs — «Обзор» at `/intents/:id`,
«Контекст», «Исполнение» and «Приёмка». «Обзор» shows the truthful current position (established,
now, next, attention); «Контекст» holds the request, objective and success signals, the scope
bounds, clarifications, decisions, memory and participants with no fabricated values;
«Исполнение» renders one data-driven hierarchy — intent root → plan tasks → each task's workflow
steps — through the shared `IntentRow`; «Приёмка» is the acceptance surface: DoD rows ordered
time/duration-first with one status column at the right, gates, verdicts, the spec version with its
sha256 prefix chip, metrics and findings behind disclosures, and the only «Принять» action. A task
title opens the standalone lazy route `/intents/:id/tasks/:taskId`, which shows that task's
workflow steps from its jobs plus its spec, dependencies, paths, review lens, acceptance criteria
and the findings of its review job, with «К исполнению» returning to execution. Findings stay
behind a secondary disclosure on «Приёмка» and on the task page. The six legacy tab URLs redirect
to the canonical tabs (`/spec`, `/critic`, `/plan`, `/build` → `/execution`; `/memory` →
`/context`; `/evidence` → `/acceptance`); the `?office=1` front-office drawer stays reachable from
the header and «Контекст».

## Entry points

entry points:
- `apps/web/src/pages/IntentShellPage.tsx`
- `apps/web/src/pages/IntentOverviewTab.tsx`
- `apps/web/src/pages/IntentContextTab.tsx`
- `apps/web/src/pages/IntentExecutionTab.tsx`
- `apps/web/src/pages/IntentAcceptanceTab.tsx`
- `apps/web/src/pages/IntentTaskPage.tsx`
- `apps/web/src/pages/intentWorkspace.ts`
- `apps/web/src/components/intent`

## Tests

tests:
- `apps/web/src/components/intent/IntentTabs.test.tsx`
- `apps/web/src/pages/IntentShellPage.test.tsx`
- `apps/web/src/pages/IntentOverviewTab.test.tsx`
- `apps/web/src/pages/IntentContextTab.test.tsx`
- `apps/web/src/pages/IntentExecutionTab.test.tsx`
- `apps/web/src/pages/IntentAcceptanceTab.test.tsx`
- `apps/web/src/pages/IntentTaskPage.test.tsx`
- `apps/web/src/pages/intentWorkspace.test.ts`
- `apps/web/src/router.test.tsx`
- `apps/web/src/pages/screens.a11y.test.tsx`
- `apps/web/e2e/intent-workspace.spec.ts`
- `apps/web/e2e/pulse-flows.spec.ts`
- `apps/web/e2e/pulse-navigation.spec.ts`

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
