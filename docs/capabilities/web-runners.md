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
list that carries `activeJob`. Rename, token rotation, revocation and the update policy follow
`manageRunner` (the runner owner only), which is stricter than the project role;
registration tokens require the project `owner` role and use
`POST /api/projects/:key/runners/registration-token`. A registration token registers a runner only
while its `created_by` is still a project member: once that user is removed from the project,
`POST /api/runners/register` answers `401` `AUTH_REQUIRED` (`Invalid or expired registration
token`) and creates no runner or project binding.

## Deep links

`/runners?runner=<id>` is the deep-link entry point: a `runner_offline` notification links to it and
the page opens that runner's detail sheet on load. An unknown id opens no sheet and leaves the list
usable. `apps/web/src/pages/RunnersPage.test.tsx` pins both cases.
