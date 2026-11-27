# web-projects

status: planned
owner: pulse-today-intents

## What it is

The project list and creation surface: every project the user can access, project creation, and
the current project's name, key and role.

## Current state

`apps/web/src/pages/ProjectsPage.tsx` renders the list and the creation dialog, backed by
`GET/POST /api/projects` through `src/api/queries.ts` and `src/router.tsx` routes `/` and
`/projects`. The screen predates the Pulse primitives.

## Done when

`pulse-today-intents` rewrites the projects surface on the design system (shell mounted, tokens,
primitives, mobile parity), and the row becomes `status: delivered` with the entry points and
tests that exist then.
