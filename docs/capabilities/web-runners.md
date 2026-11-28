# web-runners

status: delivered
owner: pulse-today-intents

## What it is

The runners surface: every runner the user can see, registration tokens, token rotation and
revocation, and live runner status.

## Entry points

entry points:
- `apps/web/src/pages/RunnersPage.tsx`
- `apps/web/src/pages/ProjectRunnersPage.tsx`
- `apps/web/src/components/RunnerCard.tsx`
- `apps/web/src/components/RunnerDetailSheet.tsx`
- `apps/web/src/components/ConnectRunnerDialog.tsx`
- `apps/web/src/api/readModels.ts`
tests:
- `apps/web/src/pages/RunnersPage.test.tsx`
- `apps/web/src/pages/ProjectRunnersPage.test.tsx`

## Data and RBAC

The global page reads exactly one `GET /api/runners` list and loads `GET /api/runners/:id` only
when the detail sheet opens; the project tab reads one `GET /api/projects/:key/runners` summary
list that carries `activeJob`. Rename, token rotation and revocation follow
`manageRunner` (runner owner or organisation admin), which is stricter than the project role;
registration tokens require the project `owner` role and use
`POST /api/projects/:key/runners/registration-token`.

## Deep links

`/runners?runner=<id>` is the deep-link entry point: a `runner_offline` notification links to it and
the page opens that runner's detail sheet on load. An unknown id opens no sheet and leaves the list
usable. `apps/web/src/pages/RunnersPage.test.tsx` pins both cases.
