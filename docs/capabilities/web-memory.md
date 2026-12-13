# web-memory

status: delivered
owner: pulse-memory

## What it is

The memory surface: project memory and intent memory — hybrid search over claims, specs, ACs,
decisions, escalations and episodes, the claim list with freshness/source/conflict, the bounded
claim graph with node focus, and the intent memory components. The surface takes a workspace and a
project scope through `?workspace=` and `?project=`, names a degraded service, keeps cached claims
while offline, and reports viewer read-only. Search and claim rows stay project-scoped: a
workspace-scoped search is the named upgrade, not part of this capability.

## Entry points

entry points:
- apps/web/src/pages/MemorySurfacePage.tsx
- apps/web/src/pages/ProjectMemoryPage.tsx
- apps/web/src/components/memory/IntentMemoryBlock.tsx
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
- apps/web/src/pages/ProjectMemoryPage.test.tsx
- apps/web/e2e/memory.spec.ts

## Contract

`GET /api/projects/:key/memory/search` and `GET /api/projects/:key/memory/graph` are the derived
reads; `GET /api/projects/:key/memory/bundle` and `GET /api/intents/:id/memory` read the Postgres
truth (claims plus the newest decisions); `GET /api/memory/health` reports the per-service degraded
state. Claims are written only through the internal runner API, and `memory.updated` invalidates
the open memory queries.

`MemorySurfacePage` reads `?workspace=` over `GET /api/projects`, which already carries
`workspaceKey`, and renders the workspace and project scope row. The active workspace stays the
switcher value, and a `?project=` outside the chosen workspace falls back to the scope row. The
«Почему так» detail sheet is `ClaimDetailSheet` unchanged.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
