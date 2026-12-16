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
- `apps/web/src/components/ProjectRunnersTable.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.tsx`
- `apps/web/src/api/readModels.ts`
- `apps/web/src/router.tsx`
tests:
- `apps/web/src/pages/ProjectsPage.test.tsx`
- `apps/web/src/pages/WorkspaceSettingsPage.test.tsx`
- `apps/web/src/components/projects/CreateProjectSheet.test.tsx`
- `apps/web/src/components/workspace/InviteMemberSheet.test.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.test.tsx`
- `apps/web/src/pages/ProjectWorkspace.test.tsx`
- `apps/web/src/pages/ProjectSettingsPage.test.tsx`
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

The Projects header shows the workspace eyebrow «Пространство «Платформа»» and the purpose
«Репозитории пространства и их раннеры.». The list reads `GET /api/me/context` for the role and
counts, `GET /api/projects` for the repository path and default branch, and `GET /api/runners` for
the runner health proxy. Each row shows the project name with the project key badge, the repository
path derived from `repoUrl` (scheme, host and an optional `.git` are stripped; the fallback is
«Не указан»), branch, runner count or «нет раннера», open intents, the caller role and the health
proxy (runner online, offline, no runner or no data); the source search carries
`data-surface-search`. Last activity and a project-level health field are not in the API,
so the row reports the runner proxy instead. The search and filters `Все`, `С раннером`,
`Без раннера` and `Есть открытые интенты` are still present; below 768 the table becomes cards with
`data-label` captions. The empty state uses the contract copy and offers create to an owner or a
read-only line to a viewer.

`CreateProjectSheet` takes the name, the key, `repoUrl` and the branch, and the mutation sends the
active `workspaceKey`. The create control renders only for `canManage(context.role)`. On success the
sheet closes, the new project opens at `/projects/:key`, and the project overview shows «Нужен
раннер проекта {key}» with a connect path to `/projects/:key/runners`; the sheet itself carries the
runner-after-creation hint. The project shell header shows the repository key, branch, runner
health proxy, role, «Открыть раннер», «Настройки» (owner) and «Обновить», and its tabs are the
shared segmented control. Project settings includes the project runner binding from
`GET /api/projects/:key/runners`, a link to the runners tab and, for an owner, «Подключить
раннер» opening the connect sheet. The project switcher persists the chosen project with
`PATCH /api/auth/me` and global surfaces re-read their read models.

Create-project and invite-member sheets are the shared `Sheet`: bottom below 768, centered at
tablet width and a 480 px side sheet from 1200 px. The invite role segmented control wraps inside a
sheet at desktop widths so every label stays visible. Workspace member rows on phone show their
`data-label` captions.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
