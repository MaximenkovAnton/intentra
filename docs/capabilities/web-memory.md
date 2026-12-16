# web-memory

status: delivered
owner: pulse-memory

## What it is

The memory surface covers workspace memory, project memory and intent memory: hybrid search over
claims, specs, ACs, decisions, escalations and episodes, the claim list with date, freshness, source
and conflict, the bounded project graph, and the intent memory components.

`/memory` is the workspace view. It shows claims and decisions for every non-archived project in the
active workspace and a project chip row with «Все» and each accessible project. It reads
`GET /api/workspaces/:key/memory` for claims and decisions and `GET /api/workspaces/:key/memory/search`
for search. The server fans the read out across the workspace projects; the client does not merge
project endpoints. Every search hit carries `projectId`, and the view labels it with the project
name from the project list.

`/memory?project=<key>` is the project view. It keeps the breadcrumb «Память › проект», the claim
list, the project graph and the project search through `GET /api/projects/:key/memory/bundle`,
`GET /api/projects/:key/memory/search` and `GET /api/projects/:key/memory/graph`. Search shows at
most 12 results in both views.

The purpose line is «Решения, правила и проверенные факты.». Claim rows show the claim date, a source
link to the source intent when the claim carries both a code reference and an `intentId`, the
freshness badge and the conflict badge. A freshness legend lists fresh, stale and unverified
claims. The type filter offers all types, «Решения» (`decision`), «Правила» (`rule`), «Факты»
(`fact`) and «Эпизоды» (`episode`). The search input carries `data-surface-search`.

The contract vocabulary maps to the stored graph kinds at the read boundary. A stored `claim` is
returned as contract `fact`, and a stored `trap` as contract `rule`; `decision` and `episode` keep
their names. A `fact` filter reads stored `claim` rows and a `rule` filter reads stored `trap`
rows. The other stored node kinds remain searchable under all types and use a human label where one
exists. The stored graph and Qdrant payloads keep their internal kinds.

The surface takes a workspace and a project scope through `?workspace=` and `?project=`, names a
degraded service, keeps cached claims while offline, reports viewer read-only and keeps the
«Почему так» detail sheet (`ClaimDetailSheet`).

## Entry points

entry points:
- apps/web/src/pages/MemorySurfacePage.tsx
- apps/web/src/pages/ProjectMemoryPage.tsx
- apps/web/src/components/memory/WorkspaceMemory.tsx
- apps/web/src/components/memory/MemorySearch.tsx
- apps/web/src/components/memory/ClaimList.tsx
- apps/web/src/components/memory/FreshnessLegend.tsx
- apps/web/src/components/memory/IntentMemoryBlock.tsx
- apps/web/src/components/memory
- apps/web/src/api/queries.ts
- apps/web/src/styles/memory.css
- apps/api/src/routes/memory.ts
- apps/api/src/read-models/memory.ts
- apps/api/src/memory/search.ts

## Tests

tests:
- apps/api/test/memory-read.test.ts
- apps/api/test/memory-unit.test.ts
- apps/web/src/components/memory/*.test.tsx
- apps/web/src/pages/MemorySurfacePage.test.tsx
- apps/web/src/pages/ProjectMemoryPage.test.tsx
- apps/web/e2e/memory.spec.ts

## Contract

`GET /api/workspaces/:key/memory` returns the claims and newest decisions of the workspace projects;
`GET /api/workspaces/:key/memory/search` returns ranked hits across those projects. Both require
workspace viewer access. `GET /api/projects/:key/memory/search` and
`GET /api/projects/:key/memory/graph` are the project-derived reads;
`GET /api/projects/:key/memory/bundle` and `GET /api/intents/:id/memory` read the Postgres truth
(claims plus the newest decisions); `GET /api/memory/health` reports the per-service degraded state.
Claims are written only through the internal runner API, and `memory.updated` invalidates the open
memory queries.

`MemorySurfacePage` reads `?workspace=` over `GET /api/projects`, which already carries
`workspaceKey`, and renders the workspace eyebrow and the project chip row. The active workspace
stays the switcher value, and a `?project=` outside the chosen workspace falls back to the scope
row. The workspace read returns claims newest first and caps them at the query limit; the workspace
search returns the best hits up to the query limit and marks the read degraded when a project search
is degraded. The graph remains project-scoped and is not fetched for the workspace view. The
«Почему так» detail sheet is `ClaimDetailSheet` unchanged.

The source link points to `/intents/:id` when the claim carries both a code reference and an
`intentId`. The code reference has no URL because code stays on the runner, so a claim without an
intent or without a code reference shows its source as text.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
