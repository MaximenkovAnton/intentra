# 2026-11-27: Memory read surface

Status: accepted

Date: 2026-11-27 · Owner: `pulse-memory` · Supersedes: nothing

## Context

The approved Pulse memory surface needs claims with freshness, source, conflict and a detail sheet,
an honest degraded reason, and the intent Memory tab. The delivered `pulse-read-models` task left
memory untouched, and the existing memory API exposed only `GET /api/projects/:key/memory/search`
and `GET /api/projects/:key/memory/graph`. Claims live in Postgres (`memory_claims`), the graph and
vectors are derived, cappable and degradable copies, and the route layer could not see the
`DegradedRegistry` because `MemoryApi` did not expose it.

## Decision

1. Memory reads go through one project- or intent-scoped `MemoryBundle`
   (`GET /api/projects/:key/memory/bundle`, `GET /api/intents/:id/memory`) that reuses
   `ClaimService.list`, one new `recentDecisions` read model mapped with `toDecisionDto`, and the
   existing session and RBAC guards. No new table, migration or service.
2. Degraded state is a separate global `GET /api/memory/health` mapped from
   `DegradedRegistry.snapshot()`; `MemoryApi` exposes `degraded: Pick<DegradedRegistry, 'snapshot'>`
   so the route depends on the narrow interface. The web banner is driven by that payload, not by a
   search response that may not run.
3. The existing search and graph contracts stay backward compatible: hits may carry
   `meta.createdAt` and `meta.path`, graph nodes may carry a whitelisted `meta` of `status`,
   `verifiedAt`, `path`. The web parses these defensively; absent data is omitted, never invented.
4. A successful internal claim create or validate publishes exactly one `memory.updated` event with
   the claim's `projectId` and `data.claimId`, so the open memory queries invalidate over the
   existing user- or project-scoped SSE stream.
5. Search hits carry a date only when the server has one (Qdrant payload `created_at`, trigram row
   `created_at`); the UI formats it and renders no date otherwise.

## Consequences

- The web surface is honest about date, source, freshness, conflict and degradation without a new
  deployable or dependency; the cost is three GET routes, one read-model module and additive meta.
- The rollback is a revert of the merge commit: the internal claim endpoints and the search/graph
  contracts survive, only the three read endpoints and the `memory.updated` publication disappear.
  No data repair and no down migration are needed.
- Graph exploration beyond one hop and cursor paging beyond the fixed bundle limits stay out of
  scope; both have named upgrade conditions in the board task spec.
