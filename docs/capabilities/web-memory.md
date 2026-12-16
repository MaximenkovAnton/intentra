# web-memory

status: delivered
owner: pulse-memory

## What it is

The memory surface covers workspace memory, project memory and intent memory: hybrid search over
claims, specs, ACs, decisions, escalations and episodes, the claim list with date, freshness, source
and conflict, the bounded project graph, and the intent memory components.

`/memory` is the workspace view. It shows claims and decisions for every project in the active
workspace and a project chip row with «Все» and each accessible project. It reads the existing
`GET /api/projects/:key/memory/bundle` endpoints for those projects and merges the results in the
client. No workspace memory endpoint exists.

`/memory?project=<key>` is the project view. It keeps the breadcrumb «Память › проект», the claim
list, the project graph and the project search. Search fans out the existing
`GET /api/projects/:key/memory/search` endpoint across the scoped projects, sorts the hits by score
and shows at most 12 results. In workspace scope each hit names its project.

The purpose line is «Решения, правила и проверенные факты.». Claim rows show the claim date, a source
link to the source intent when the claim carries both a code reference and an `intentId`, the
freshness badge and the conflict badge. A freshness legend lists fresh, stale and unverified
claims. The type filter offers all types,
«Решения» (`decision`), «Утверждения» (`claim`) and «Эпизоды» (`episode`). The search API has no
separate `rule` or `fact` kind, so rules and facts share `claim`; the other node kinds (intent,
spec, ac, escalation, finding, trap and capability) appear only under all types. The memory search
input carries `data-surface-search`.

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
`workspaceKey`, and renders the workspace eyebrow and the project chip row. The active workspace
stays the switcher value, and a `?project=` outside the chosen workspace falls back to the scope
row. The workspace view fans out the existing project bundle and search queries with the same query
keys as the project view, so `memory.updated` invalidates both. The graph remains project-scoped and
is not fetched for the workspace view. The «Почему так» detail sheet is `ClaimDetailSheet`
unchanged.

The source link points to `/intents/:id` when the claim carries both a code reference and an
`intentId`. The code reference has no URL because code stays on the runner, so a claim without an
intent or without a code reference shows its source as text. The type filter cannot separate rules
from facts because `MemoryNodeKindSchema` has no `rule` or `fact` value. A new backend filter or a
workspace memory read would be needed to close that gap.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
