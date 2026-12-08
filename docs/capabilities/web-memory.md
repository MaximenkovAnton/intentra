# web-memory

status: delivered
owner: pulse-memory

## What it is

The memory surface: project memory and intent memory — hybrid search over claims, specs, ACs,
decisions, escalations and episodes, the claim list with freshness/source/conflict, the bounded
claim graph with node focus, the project source set, and the intent memory block on the workspace
Context tab. The project detail shows the resolved source set (whole repository, selected paths or
an empty set), and an editor or owner can add and remove repository paths there; a viewer reads the
set without controls. The surface names a degraded service, keeps cached claims while offline, and
reports viewer read-only.

## Entry points

entry points:
- apps/web/src/pages/MemorySurfacePage.tsx
- apps/web/src/pages/ProjectMemoryPage.tsx
- apps/web/src/pages/IntentContextTab.tsx
- apps/web/src/components/memory
- apps/web/src/api/queries.ts
- apps/web/src/styles/memory.css
- apps/api/src/routes/memory.ts
- apps/api/src/read-models/memory.ts

## Tests

tests:
- apps/api/test/memory-read.test.ts
- apps/api/test/memory-unit.test.ts
- apps/web/src/components/memory/*.test.tsx
- apps/web/src/pages/MemorySurfacePage.test.tsx
- apps/web/src/pages/IntentContextTab.test.tsx
- apps/web/src/pages/ProjectMemoryPage.test.tsx
- apps/web/e2e/memory.spec.ts

## Contract

`GET /api/projects/:key/memory/search` and `GET /api/projects/:key/memory/graph` are the derived
reads; `GET /api/projects/:key/memory/bundle` and `GET /api/intents/:id/memory` read the Postgres
truth (claims plus the newest decisions); `GET /api/memory/health` reports the per-service degraded
state. `GET /api/projects/:key/memory/sources` returns the resolved source set and
`PUT /api/projects/:key/memory/sources` replaces it for an editor or owner, with `null` restoring
the whole repository. Claims are written only through the internal runner API, and `memory.updated`
invalidates the open memory queries.
