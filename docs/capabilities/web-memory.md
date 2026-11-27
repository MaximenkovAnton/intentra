# web-memory

status: planned
owner: pulse-memory

## What it is

The memory surface: project memory and intent memory — hybrid search over claims, specs, ACs,
decisions, escalations and episodes, plus the claim graph view and its degraded/stale states.

## Current state

`GET /api/projects/:key/memory/search` and `GET /api/projects/:key/memory/graph` exist in the
API. `apps/web/src/pages/ProjectMemoryPage.tsx` already runs the search through
`useMemorySearch`; `apps/web/src/pages/IntentMemoryTab.tsx` still shows the "unavailable" notice
and the graph view is not wired in the SPA yet.

## Done when

`pulse-memory` ships the graph view and the intent memory tab on the design system, and the row
becomes `status: delivered` with the entry points and tests that exist then.
