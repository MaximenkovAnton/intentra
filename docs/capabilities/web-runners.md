# web-runners

status: planned
owner: pulse-today-intents

## What it is

The runners surface: every runner the user can see, registration tokens, token rotation and
revocation, and live runner status.

## Current state

`apps/web/src/pages/RunnersPage.tsx` and `ProjectRunnersPage.tsx` render the list and the
owner/admin actions, backed by `GET /api/runners`, the registration-token endpoint and the
rotate/revoke endpoints through `src/api/queries.ts`. The screens predate the Pulse primitives.

## Done when

`pulse-today-intents` rewrites the runners surface on the design system and the row becomes
`status: delivered` with the entry points and tests that exist then.
