# web-intent-workspace

status: delivered
owner: pulse-intent-workspace

## What it is

The Pulse case file for one intent: header with the project and status, statement, stage rail with
the truthful position, «Сейчас», «Требует вас», spec summary, memory preview, changed files, the
truthful acceptance card and «Дальше», composed from the read models with per-block states, plus
the seven deep-linked tabs — overview, spec, critic, plan, build, memory and evidence — the
`?office=1` front-office drawer, the escalation answer sheet and the mobile sticky action.

## Entry points

entry points:
- `apps/web/src/pages/IntentOverviewPage.tsx`
- `apps/web/src/pages/IntentShellPage.tsx`
- `apps/web/src/pages/intentWorkspace.ts`
- `apps/web/src/pages/IntentSpecTab.tsx`
- `apps/web/src/pages/IntentCriticTab.tsx`
- `apps/web/src/pages/IntentPlanTab.tsx`
- `apps/web/src/pages/IntentBuildTab.tsx`
- `apps/web/src/pages/IntentMemoryTab.tsx`
- `apps/web/src/pages/IntentEvidenceTab.tsx`
- `apps/web/src/components/intent`
- `apps/web/src/api/readModels.ts`
- `apps/web/src/styles/screens.css`
- `apps/web/src/pages/IntentsPage.tsx`
- `apps/web/src/pages/intentList.ts`
- `apps/web/src/pages/OverviewPage.tsx`

## Tests

tests:
- `apps/web/src/pages/IntentOverviewPage.test.tsx`
- `apps/web/src/pages/intentWorkspace.test.ts`
- `apps/web/src/components/intent/FrontOfficeDrawer.test.tsx`
- `apps/web/src/components/intent/IntentTabs.test.tsx`
- `apps/web/src/pages/IntentSpecTab.test.tsx`
- `apps/web/src/pages/IntentEvidenceTab.test.tsx`
- `apps/web/src/pages/IntentPlanTab.test.tsx`
- `apps/web/src/pages/IntentShellPage.test.tsx`
- `apps/web/src/router.test.tsx`
- `apps/web/src/pages/screens.a11y.test.tsx`
- `apps/web/e2e/pulse-flows.spec.ts`
- `apps/web/e2e/pulse-navigation.spec.ts`
- `apps/web/src/pages/IntentsPage.test.tsx`
- `apps/web/src/pages/intentList.test.ts`
- `apps/web/e2e/pulse-intents.spec.ts`
- `apps/web/src/pages/OverviewPage.test.tsx`
- `apps/web/e2e/pulse-overview.spec.ts`

## Contract

The screen composes the merged read models (`/api/intents/:id/overview`, `/messages`,
`/spec/versions`, intent detail, spec, evidence with its `acceptance` block, findings, plan,
memory) and the `/api/me/context` role; it adds no endpoint. Acceptance is truthful: the card reads
`evidence.acceptance`, and without it the spec bundle is labelled as not verified. The drawer
reuses the `Sheet` side variant; the routed tablist keeps every tab a real URL.

## Shortcuts

- Spec-version switching changes the version metadata; the body is always the latest version and is
  labelled. Upgrade: an endpoint serving a version body.
- The file diff comes from the opaque `job.result` through `readDiffSummary`; no file content is
  fetched. Upgrade: a typed file-level diff in a read model.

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

## Reserved ux-refresh routes

`/intents/:id/context`, `/intents/:id/execution`, `/intents/:id/acceptance` and
`/intents/:id/office` are reserved by the foundation through `src/pages/RouteStubs.tsx`: they render
inside the intent shell with no legacy tab selected (`#intent-panel-reserved`) and the honest
`stub.message`. The legacy seven tabs and the `?office=1` drawer stay until their owners migrate;
`src/router.test.tsx` and `src/components/intent/IntentTabs.test.tsx` hold the proof.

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

## Shortcuts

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
