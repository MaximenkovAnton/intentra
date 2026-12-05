# 2026-11-30: Runner ownership and telemetry

- Status: accepted
- Date: 2026-11-30
- Extends 2026-11-27-read-model-contracts.md (read models) and 2026-11-27-pulse-screen-data-flow.md (one request per surface); supersedes neither.

## Context

The runners surface answered a flat list and a detail sheet, with the owner only as a
`owner_user_id` and no way to see what a runner is configured for or how loaded it is. The board
task asks for one execution surface answering: who owns which runner, what it is doing now and how
it is configured — grouping by owner from `membership`, an honest placeholder for anything the
runner did not report, and one collapsed section for revoked runners. `PROTOCOL_VERSION` is fixed
at `1` and the hello/heartbeat schemas strip unknown keys, so the new host data has to be
additive optionals within protocol 1.

## Decisions

1. **One additive protocol-1 extension.** `hello` gains optional `maxConcurrentJobs` and
   `cpuCores`; `heartbeat` gains optional `cpuLoadPercent` (0..100), `memoryUsedBytes` and
   `memoryTotalBytes`. The runner sends them only when the host probe answers; the centre stores
   the last value per field and returns `null` for a field it never received. The UI shows «Пока
   недоступно» for a missing value and `0%` for a reported zero. `capabilities` (adapter ids) and
   the new `adapters` (adapter labels) coexist for one release; dropping `capabilities` is a
   follow-up migration.
2. **Static and volatile data are separated in storage, not in a history table.** The five
   telemetry columns live on `runners` and are overwritten per message; there is no
   `runner_heartbeats` retention, no dashboard and no capacity scheduler, because nothing names
   them. Rollback is a revert plus `0009_runners_telemetry.down.sql`.
3. **`ownerName`, `projectKeys` and `activeJob` are read-model enrichments, not runner columns.**
   `GET /api/runners` answers `RunnerSummary` from one SQL statement with `ownerName` joined from
   `users`, the caller-visible project keys and the caller-visible active job. The same projection
   serves the project tab and `/api/today`. One batched releases query resolves update policy.
4. **Grouping and the revoked split are client concerns.** `RunnerOwnerGroups` renders one group
   per owner with the caller's group first labelled «Вы», online before offline and name order
   inside a group, then one closed «Отозванные» section after every group and outside it. Revoked
   runners are read-only even for their owner and never render rename, token, revoke or
   update-policy controls.
5. **First-page behaviour is narrowed.** The footer «Показаны первые 50» tells the caller the
   list is truncated, and revoked runners stay out of the groups, but revoked runners may fill the
   first page because the id cursor would need a composite `(revoked, id)` cursor only to reorder
   a 50-row page. Upgrade with a grouped/load-more contract or an explicit `?status=` filter when
   an instance exceeds 50 runners.

## Rejected

- A `runner_heartbeats` history table or protocol 2 with required fields: retention, a write path
  per heartbeat, a dashboard nobody asked for, and either rejected old runners or a dual-version
  path.
- Server-side grouping: a new grouped contract and a broken flat cursor for one 50-row page.
- A job-transfer or separate disable control: no such API exists, so the UI does not fake one.
