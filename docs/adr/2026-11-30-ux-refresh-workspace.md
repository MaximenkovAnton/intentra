# 2026-11-30: UX-refresh workspace: four tabs, the task route and one execution hierarchy

- Status: accepted
- Date: 2026-11-30
- Extends 2026-11-30-ux-refresh-foundation.md (UX-refresh foundation); keeps 2026-11-27-pulse-design-foundation.md (design foundation), 2026-11-27-public-authenticated-routing.md (public and
  authenticated routing) and 2026-11-27-pulse-screen-data-flow.md (screen data flow) intact. Supersedes nothing.

## Context

The approved mock `docs/mockups/ux-refresh-v2.html` turns the intent case file into a workspace: one
header, four routed tabs, one data-driven execution tree and an acceptance surface (workspace
`:1711-1734`, overview `:1768-1800`, execution `:1845-1869`, task page `:1874-1922`, acceptance
`:1979-2013`). The case file it replaces had seven deep-linked tabs — spec, critic, plan, build,
memory, evidence — that mirrored one linear pipeline and made the truthful position hard to read,
while the foundation reserved `/intents/:id/{context,execution,acceptance,office}` and left each
owner to adopt them (2026-11-30-ux-refresh-foundation.md decision 4). This change adopts three of the reserved routes, adds a
task route and moves acceptance to the only surface that can accept. Two decisions were taken with
the human and are not reopened: accept lives on «Приёмка» only, and findings stay visible on
«Приёмка» and the task page as a secondary disclosure.

## Decisions

1. **Four canonical tabs, one owner each.** `/intents/:id` is «Обзор» («Текущее положение»),
   `/intents/:id/context` is «Контекст», `/intents/:id/execution` is «Исполнение» and
   `/intents/:id/acceptance` is «Приёмка». All four are children of `intentRoute` and render inside
   `IntentShellPage`, which owns the header (breadcrumb, `h1`, state badge, time-in-state, ten dots,
   `statement`) and intent-level lifecycle actions. Each tab owns one question and one surface; no
   page imports another page.
2. **The task route is a standalone sibling page.** `/intents/:id/tasks/:taskId` is registered under
   `authenticatedRoute`, not under `intentRoute`: the mock's task page has its own breadcrumb and
   header instead of the workspace tablist. It is lazy, reads the same plan, jobs and verdicts for
   that task, and returns to execution with «К исполнению» and the browser Back button.
   `/intents/:id/office` stays reserved for `ux2-front-office-participants`.
3. **Legacy URLs redirect, not break.** Six legacy tab URLs remain as `beforeLoad` redirects with
   `replace: true`: `/intents/:id/spec`, `/intents/:id/critic`, `/intents/:id/plan` and
   `/intents/:id/build` redirect to `/intents/:id/execution`; `/intents/:id/memory` redirects to
   `/intents/:id/context`; `/intents/:id/evidence` redirects to `/intents/:id/acceptance`. The
   redirect map is a Strangler seam that hides the URL migration from every caller and keeps
   bookmarks and the e2e redirect assertions alive. Upgrade: remove the redirects once no
   bookmark, doc or e2e spec names the legacy URLs.
4. **One data-driven execution hierarchy, not a universal stage list.** «Исполнение» renders intent
   root → plan tasks → each task's workflow steps in one tree, every level through the shared
   `IntentRow`; steps come from the jobs whose payload carries the task id, build before review. A
   failed task is a status subtitle, not a fifth dot (2026-11-30-ux-refresh-foundation.md fixes the four states). The row is
   extended additively — optional `href`, a pre-rendered typed `link` node, `subtitle`, `children`,
   `hasChildren` and optional `states` — so it stays presentational and router-free while the
   execution tab injects typed links.
5. **The flat plan's subtask gap is named, not hidden.** The mock nests subtasks, but `PlanTask`
   has no parent/children field, and this change adds only one field. The third tree level is
   therefore the task's own workflow; `IntentRow.children` is ready for a nested plan. Upgrade:
   `PlanTask.parentId` (or nested `children`) in a follow-up contract change, after which the tree
   nests without a rewrite.
6. **`PlanTask.workflow` is an optional slug.** The plan schema carries
   `workflow: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/).optional()` after `stack`, mirrored in the
   committed `openapi.json` and the generated web types. The badge renders the raw slug as
   «{{workflow}} workflow» with the fallback chain `task.workflow ?? task.stack ??
   task.reviewLens`. There is no enum, no extra API validation and **no planner producer**: the
   schema accepts the slug and the UI renders it, but production uses the fallback. Upgrade: the
   planner emits a slug from a workflow registry and `validatePlan` checks membership.
7. **Acceptance is the only accept location.** `canManage` plus `awaiting_acceptance` gates
   «Принять» on `/intents/:id/acceptance` only; the Overview links «Проверить результат» to that tab
   and renders no accept button, and no other surface renders one. The acceptance surface puts the
   time/duration cell first and keeps one status column at the right, because a DoD row has no
   timestamp of its own and the status is the decision; a row without a timestamp shows «—».
8. **Findings are evidence behind a disclosure.** Findings render on «Приёмка» and on the task page
   for that task's review job, each inside a secondary `<details>`; the mock draws no findings panel,
   and the disclosure keeps the evidence behind a `changes` verdict without a new read model.
9. **No backend, no migration.** The workspace consumes the existing read models — `/overview`,
   `/plan`, `/evidence` with its `acceptance` block, `/spec`, `/spec/versions`, `/findings`,
   `/memory` — and the existing `POST /api/intents/:id/accept`. The only contract change is the
   optional `workflow` field, which adds no migration (the plan is JSON metadata) and is stripped by
   Zod on an older build. No endpoint, DB, migration, event, permission or config changes.

## Consequences

The intent becomes readable as one workspace: four tabs answer four questions, the execution tab
shows one hierarchy instead of six pipeline tabs, and acceptance has one home, so the signal that
something is waiting for a human is not duplicated. The cost is six legacy URLs kept alive only by
redirects, one optional contract field whose planner producer does not exist yet, and a flat plan
that cannot express the mock's nested subtasks until the contract grows a parent. The deleted case
file is replaced in one diff: the six legacy tab pages and their tests, `IntentOverviewPage`,
`AcceptanceCard` and the `stageTabPath`/`TAB_BY_KIND` helpers go with the change.

## Rollback

Rollback is `git revert` of the merged board branch: the routes, the optional contract field, both
generated artifacts, the four tabs, the task page and these docs revert together. No runtime state
is written, the data behind the deleted pages still lives in the API, and the legacy URLs stay alive
in both directions — redirects here, real routes after the revert.
