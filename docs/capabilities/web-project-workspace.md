# web-project-workspace

status: delivered
owner: pulse-today-intents

## What it is

The project workspace around one project: the shell with its tabs (overview, members, settings,
runners and intents) with the routes under `/projects/:key`. The members tab is the inherited
read-only access list, not a place to edit membership.

## Entry points

entry points:
- `apps/web/src/pages/ProjectShellPage.tsx`
- `apps/web/src/pages/ProjectOverviewPage.tsx`
- `apps/web/src/pages/ProjectMembersPage.tsx`
- `apps/web/src/pages/ProjectSettingsPage.tsx`
- `apps/web/src/pages/ProjectRunnersPage.tsx`
tests:
- `apps/web/src/pages/ProjectWorkspace.test.tsx`
- `apps/web/src/pages/ProjectMembersPage.test.tsx`
- `apps/web/src/pages/ProjectRunnersPage.test.tsx`

## Data

The shell reads `GET /api/me/context` for the workspace role and counts, `GET /api/projects/:key`
for the project and opens one project-scoped SSE stream. Overview uses
`GET /api/intents?project=:key&limit=5`. Settings use `PATCH /api/projects/:key` for the owner and
are read-only for everybody else. The runners tab uses `GET /api/projects/:key/runners`, groups the
runners by owner with the shared `RunnerOwnerGroups` header and keeps revoked project runners
read-only in one collapsed «Отозванные» section.

The members tab reads `GET /api/projects/:key/members`, which serves the inherited members from the
derived `project_members` view. It renders the inherited list, the line
«Доступ наследуется от пространства.» and a link to `/workspace`, where the workspace owner edits
membership. Access is the inherited workspace membership: the project member `POST` and `DELETE`
handlers and the `AddMemberForm` component are removed, and the tab imports no mutation hook. A
project-level write would describe a model the database does not have.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
