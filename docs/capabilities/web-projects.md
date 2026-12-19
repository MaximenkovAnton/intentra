# web-projects

status: delivered
owner: pulse-today-intents

## What it is

The project and workspace surfaces: the project list and creation, the workspace settings page with
its name, key and reserved-share edits, its member and invitation blocks, its project block and its
danger zone for leaving or deleting the workspace, and the invite member sheet. The list covers every project the user can access, and the current
project's name, key and role come from the shared context. On the phone `/workspace` and
`/projects/:key` are detail surfaces: the bottom bar is hidden and the top bar carries a back
control.

## Entry points

entry points:
- `apps/web/src/pages/ProjectsPage.tsx`
- `apps/web/src/pages/WorkspaceSettingsPage.tsx`
- `apps/api/src/services/workspaces.ts`
- `apps/api/src/read-models/projects.ts`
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
- `apps/web/e2e/workspace-danger.spec.ts`
- `apps/api/test/workspace-danger.test.ts`

## Data

`GET /api/me/context` carries the accessible projects with the caller's workspace role and the
counts (`members`, `runners`, `intents`, `openIntents` — the intents whose status is not terminal,
and `openEscalations`), the per-workspace `WorkspaceRef.projectCount` and the resolved active
project. The project filter `Есть открытые интенты` selects on `openIntents`, so a project whose
intents are all accepted, rejected, cancelled or dropped does not match. The role is the workspace
membership (`owner`, `editor`, `viewer`), inherited by every project of the workspace.

Each project in the context, in `GET /api/projects` and in `GET /api/projects/{key}` also carries
`lastActivityAt` and `health`. `lastActivityAt` is the latest existing timestamp across the
project, its intents, jobs, stages, messages and escalations; the project creation time is the
lower bound, so an empty project still has a real timestamp. `health` carries `state`,
`onlineRunners`, `totalRunners`, `activeJobs` and `failedChecks`. The state is chosen in this
order: `missing_runner` when no active non-revoked runner binding exists, `runner_offline` when
bindings exist but none is online with a fresh heartbeat, `building` while an offered or running
job exists, `attention` when a verify job failed in the last 24 hours, and `ready` otherwise.
The health fields come only from stored intents, jobs, stages and runner bindings; the UI no
longer derives a proxy health from `GET /api/runners`.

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

The danger zone at the bottom of `WorkspaceSettingsPage` offers «Покинуть пространство» to every
member and «Удалить пространство» to an owner. Leaving opens a confirmation naming the loss of
access and the preserved runners; `POST /api/workspaces/{key}/leave` removes the membership, the
caller's runner bindings in the workspace and the active workspace/project references. The last
owner receives `409` with a clear message, shown in the dialog, and the membership stays intact.
Deleting opens a dialog that names the workspace, the number of projects and the full consequence;
the confirm stays disabled until the typed workspace key matches. `DELETE /api/workspaces/{key}`
is owner-only and runs one transaction: it removes the workspace, its projects, intents, run
history, memory claims, notifications, invitations, memberships, runner registration tokens and
project bindings; it clears active workspace and project references for affected users, keeps
runners in their owners' accounts, and audits the action. Both mutations invalidate the workspace,
context, project and runner queries and return the caller to `/work`. The database cleanup also
removes queued memory node and vector writes; the external FalkorDB and Qdrant stores have no
delete contract and can keep orphaned rows after the project is gone.

The Projects header shows the workspace eyebrow «Пространство «Платформа»» and the purpose
«Репозитории пространства и их раннеры.». The list reads `GET /api/me/context` for the role,
counts, last activity and health, and `GET /api/projects` for the repository path and default
branch. Each row shows the project name with the project key badge, the repository path derived
from `repoUrl` (scheme, host and an optional `.git` are stripped; the fallback is «Не указан»),
branch, runner count or «нет раннера», open intents, the last activity time, the caller role and
the health state label with a dot; the source search carries `data-surface-search`. The search and
filters `Все`, `С раннером`, `Без раннера` and `Есть открытые интенты` are still present; below
768 the table becomes cards with `data-label` captions. The empty state uses the contract copy and
offers create to an owner or a read-only line to a viewer.

`CreateProjectSheet` takes the name, the key, `repoUrl` and the branch, and the mutation sends the
active `workspaceKey`. The create control renders only for `canManage(context.role)`. On success the
sheet closes, the new project opens at `/projects/:key`, and the project overview shows «Нужен
раннер проекта {key}» with a connect path to `/projects/:key/runners`; the sheet itself carries the
runner-after-creation hint. The project shell header shows the repository key, branch, last
activity, read-model health, role, «Открыть раннер», «Настройки» (owner) and «Обновить», and its
tabs are the shared segmented control. Project settings includes the project runner binding from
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
