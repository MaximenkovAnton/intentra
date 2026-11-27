# web-project-workspace

status: planned
owner: pulse-today-intents

## What it is

The project workspace around one project: the shell with its tabs — overview, members,
settings, runners and intents — with the routes under `/projects/:key`.

## Current state

`apps/web/src/pages/ProjectShellPage.tsx` plus `ProjectOverviewPage`, `ProjectMembersPage`,
`ProjectSettingsPage`, `ProjectRunnersPage` and `ProjectIntentsPage` implement the tabs;
`src/router.tsx` registers `/projects/:key` with the `members`, `settings`, `runners`, `intents`
and `memory` children. The screens predate the Pulse primitives.

## Done when

`pulse-today-intents` rewrites the workspace on the design system (mounted shell, primitives,
mobile parity), and the row becomes `status: delivered` with the entry points and tests that
exist then.
