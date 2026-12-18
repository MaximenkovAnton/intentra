# web-memory

status: delivered
owner: pulse-memory

## What it is

The memory surface: project memory and intent memory — hybrid search over claims, specs, ACs,
decisions, escalations and episodes, the claim list with freshness/source/conflict, the bounded
claim graph with node focus, the project source set, and the intent memory block on the workspace
Context tab. `SourceSetEditor` reads `GET /api/projects/:key/sources` and saves
`PUT /api/projects/:key/sources` with `{ paths: string[] | null }`. The `mode` is `whole` for the
whole repository, `paths` for removable selected-path chips or `empty` when no source is
configured; an editor or owner can add a trimmed path (an empty path is rejected client side),
remove paths and save `null` to restore the whole repository. A server 400 validation message is
shown when the saved set is rejected. A viewer reads the set without add, remove or save controls.
The surface names a degraded service, keeps cached claims while offline, and
reports viewer read-only. `StudyPanel` shows the latest study run from
`GET /api/projects/:key/study`: `none`, `waiting_runner`, `researching`, `reviewing`,
`awaiting_acceptance`, `accepted`, `rejected` or `failed` with the reason, plus the current stage
kind and status. An editor or owner gets the study refresh control (`memory.study.refresh`,
separate from the offline banner `memory.refresh`), with the role taken from `GET /api/me/context`; it calls
`POST /api/projects/:key/study/refresh` and is disabled while `canRefresh` is false or the mutation
is pending, with a visible list of every `refreshBlockedBy` reason (`no_runner`, `no_source`,
`study_running`) and no tooltip. A viewer reads the run state and keeps the offline banner refresh
but has no study control.

## Entry points

entry points:
- apps/web/src/pages/MemorySurfacePage.tsx
- apps/web/src/pages/ProjectMemoryPage.tsx
- apps/web/src/components/memory/StudyPanel.tsx
- apps/web/src/components/memory/SourceSetEditor.tsx
- apps/web/src/api/events.ts
- apps/web/src/pages/IntentContextTab.tsx
- apps/web/src/components/memory
- apps/web/src/api/queries.ts
- apps/web/src/styles/memory.css
- apps/api/src/routes/memory.ts
- apps/api/src/routes/project-study.ts
- apps/api/src/study/refresh.ts
- apps/api/src/study/read-model.ts
- apps/api/src/read-models/memory.ts

## Tests

tests:
- apps/api/test/memory-read.test.ts
- apps/api/test/memory-unit.test.ts
- apps/web/src/components/memory/*.test.tsx
- apps/web/src/pages/MemorySurfacePage.test.tsx
- apps/web/src/pages/IntentContextTab.test.tsx
- apps/web/src/pages/ProjectMemoryPage.test.tsx
- apps/web/src/api/events.test.tsx
- apps/web/src/i18n/keys.test.ts
- apps/web/e2e/memory.spec.ts

## Contract

`GET /api/projects/:key/memory/search` and `GET /api/projects/:key/memory/graph` are the derived
reads; `GET /api/projects/:key/memory/bundle` and `GET /api/intents/:id/memory` read the Postgres
truth (claims plus the newest decisions); `GET /api/memory/health` reports the per-service degraded
state. `GET /api/projects/:key/sources` returns the resolved source set and
`PUT /api/projects/:key/sources` replaces it for an editor or owner, with `null` restoring
the whole repository. `SourceSetEditor` uses these two routes; a project with a repository and no
stored set resolves to `whole`, including a project created before this change, and a project
without a repository resolves to `empty`. A successful save invalidates
`["projects", "sources", key]` and `["study"]`, so the
resolved set and the study refresh reasons update; the next GET after a remount returns the saved
set. `GET /api/projects/:key/study` returns the latest study run state, current
stage, failure reason, source set and `refreshBlockedBy`; `POST /api/projects/:key/study/refresh`
creates a new study intent over the saved source set for an editor or owner and returns 201 with the
new intent and overview. The refresh stores the resolved source set on the new intent as a
`study_sources` artifact, so a later source-set edit does not change the source set that the run
validates against. The web hooks use the query key `["study", key]`; a refresh success
invalidates `["study"]`, `["intents"]` and `["memory"]`, and `intent.updated`, `stage.updated`,
`job.updated` and `runner.updated` invalidate `["study"]`. Claims are written only through the
internal runner API, and `memory.updated` invalidates the open memory queries and `["study"]`.
