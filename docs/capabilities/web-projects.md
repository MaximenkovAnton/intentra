# web-projects

status: delivered
owner: pulse-today-intents

## What it is

The project list and creation surface: every project the user can access, project creation, and
the current project's name, key and role.

## Entry points

entry points:
- `apps/web/src/pages/ProjectsPage.tsx`
- `apps/web/src/components/CreateProjectDialog.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.tsx`
- `apps/web/src/api/readModels.ts`
- `apps/web/src/router.tsx`
tests:
- `apps/web/src/pages/ProjectsPage.test.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.test.tsx`
- `apps/web/src/router.test.tsx`

## Data

`GET /api/me/context` carries the accessible projects with the caller's workspace role and
counts (`members`, `runners`, `intents`, `openEscalations`); the role is the workspace membership
(`owner`, `editor`, `viewer`), inherited by every project of the workspace. Project creation uses
`POST /api/projects` with an optional `workspaceKey` and is owner-only. The switcher persists the
chosen project with `PATCH /api/auth/me` and global surfaces re-read their read models. The list
never calls `GET /api/projects`, so there is no per-project N+1.
