# web-project-workspace

status: delivered
owner: pulse-today-intents

## What it is

The project workspace around one project: the shell with its tabs — overview, members,
settings, runners and intents — with the routes under `/projects/:key`.

## Entry points

entry points:
- `apps/web/src/pages/ProjectShellPage.tsx`
- `apps/web/src/pages/ProjectOverviewPage.tsx`
- `apps/web/src/pages/ProjectMembersPage.tsx`
- `apps/web/src/pages/ProjectSettingsPage.tsx`
- `apps/web/src/pages/ProjectRunnersPage.tsx`
tests:
- `apps/web/src/pages/ProjectWorkspace.test.tsx`
- `apps/web/src/pages/ProjectRunnersPage.test.tsx`

## Data

The shell reads `GET /api/me/context` for the workspace role and counts, `GET /api/projects/:key`
for the project and opens one project-scoped SSE stream. Overview uses
`GET /api/intents?project=:key&limit=5`; members use `GET/POST /api/projects/:key/members`, which
read and change the workspace membership; settings use `PATCH /api/projects/:key` for the owner
and are read-only for everybody else; the runners tab uses `GET /api/projects/:key/runners`,
groups the runners by owner with the shared `RunnerOwnerGroups` header and keeps revoked project
runners read-only in one collapsed «Отозванные» section.
