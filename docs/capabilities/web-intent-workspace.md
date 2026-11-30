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

## Reserved ux-refresh routes

`/intents/:id/context`, `/intents/:id/execution`, `/intents/:id/acceptance` and
`/intents/:id/office` are reserved by the foundation through `src/pages/RouteStubs.tsx`: they render
inside the intent shell with no legacy tab selected (`#intent-panel-reserved`) and the honest
`stub.message`. The legacy seven tabs and the `?office=1` drawer stay until their owners migrate;
`src/router.test.tsx` and `src/components/intent/IntentTabs.test.tsx` hold the proof.
