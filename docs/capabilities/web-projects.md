# web-projects

status: delivered
owner: pulse-today-intents

## What it is

The project and workspace surfaces: the project list and creation, the workspace settings page with
its name, key and reserved-share edits, its member and invitation blocks and its project block, and
the invite member sheet. The list covers every project the user can access, and the current
project's name, key and role come from the shared context. On the phone `/workspace` and
`/projects/:key` are detail surfaces: the bottom bar is hidden and the top bar carries a back
control.

## Entry points

entry points:
- `apps/web/src/pages/ProjectsPage.tsx`
- `apps/web/src/pages/WorkspaceSettingsPage.tsx`
- `apps/web/src/components/projects/CreateProjectSheet.tsx`
- `apps/web/src/components/workspace/InviteMemberSheet.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.tsx`
- `apps/web/src/api/readModels.ts`
- `apps/web/src/router.tsx`
tests:
- `apps/web/src/pages/ProjectsPage.test.tsx`
- `apps/web/src/pages/WorkspaceSettingsPage.test.tsx`
- `apps/web/src/components/projects/CreateProjectSheet.test.tsx`
- `apps/web/src/components/workspace/InviteMemberSheet.test.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.test.tsx`
- `apps/web/src/router.test.tsx`

## Data

`GET /api/me/context` carries the accessible projects with the caller's workspace role and the
counts (`members`, `runners`, `intents`, `openIntents` — the intents whose status is not terminal,
and `openEscalations`), the per-workspace `WorkspaceRef.projectCount` and the resolved active
project. The project filter `Есть открытые интенты` selects on `openIntents`, so a project whose
intents are all accepted, rejected, cancelled or dropped does not match. The role is the workspace
membership (`owner`, `editor`, `viewer`), inherited by every project of the workspace.

`WorkspaceSettingsPage` reads `GET /api/workspaces/{key}`, `GET /api/workspaces/{key}/members` and
`GET /api/workspaces/{key}/invitations`, and its project block reads `GET /api/projects` filtered by
`workspaceKey`. `PATCH /api/workspaces/{key}` edits the name, the key and
`reservedInteractiveShare`; a key collision answers `409` and a share outside 0 to 100 answers
`400`. `POST /api/workspaces/{key}/invitations` creates an email-bound or link invitation and
returns the `link`; `InviteMemberSheet` shows that link and never renders the raw token.
`PATCH /api/workspaces/{key}/members/{userId}` changes a role and `DELETE` removes a member; both
carry the last-owner guard, and the page shows the server `409` instead of guessing client-side.
Removing a member and revoking a pending invitation open the shared confirmation dialog with the
safe action focused, and only the confirm sends the `DELETE`.

`CreateProjectSheet` takes the name, the key, `repoUrl` and the branch, and the mutation sends the
active `workspaceKey`. The create control renders only for `canManage(context.role)`. The list
gains a title search and the filters `Все`, `С раннером`, `Без раннера` and
`Есть открытые интенты`. The project switcher persists the chosen project with `PATCH /api/auth/me`
and global surfaces re-read their read models. The project list reads the shared context, so the
list itself makes no per-project request.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
