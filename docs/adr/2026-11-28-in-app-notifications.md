# 2026-11-28: In-app notifications

Status: accepted

File: `docs/adr/2026-11-28-in-app-notifications.md`

## Rollback

The notification tables ship in the combined Pulse migration `0006` (the release line took
`0005`), so the rollback is the committed down SQL (`apps/api/drizzle/rollback/0006_pulse.down.sql`):
`SET lock_timeout = '10s';` then `DROP TABLE IF EXISTS "notifications";` and
`DROP TABLE IF EXISTS "notification_preferences";`, plus the read-model and channel drops of the
same migration.
Order: stop the new API, run the down SQL, keep the previous image — it never reads the two tables.
Only rows created after the deploy are lost; no other table, column or data is touched and there is
no backfill. Reverting the board branch also removes the four routes, the two SSE types and the
bell/inbox UI; the reply stays in the client, which drops unknown frames.

## Context

Today already surfaces the decisions an in-app notification announces: an open escalation, an
intent that reached `awaiting_acceptance`, a verify job that failed a gate, and a runner that went
offline while it held jobs. Those surfaces are per-render read models: there is no durable per-user
record, no unread counter, no bell and no way to address an event to one user. The existing SSE
stream (`GET /api/events`) is project-scoped and filters only by the caller's accessible projects;
a user-scoped mode exists, but no event carries a recipient. The event bus is an in-process
200-event ring buffer (2026-11-27-read-model-contracts.md), and the client opens one stream per surface. The inbox must
survive a restart, never leak another user's row or an inaccessible project's row, and stay inside
the existing one-endpoint SSE contract.

## Decision

1. **Tables and ownership.** `notifications` is the durable inbox: `user_id`, nullable
   `project_id`, `kind` (`escalation` | `acceptance` | `gate_failed` | `runner_offline`),
   `source_id`, `episode_key`, `title`, nullable `intent_id`/`runner_id`, `read_at`,
   `resolved_at`, `created_at`. The unique key `(user_id, kind, source_id, episode_key)` makes a
   retried delivery a no-op; `episode_key` is `''` for the three single-shot kinds and the
   disconnect instant for a `runner_offline` episode, so a later episode that re-requeues the same
   job still inserts its own rows. The timestamps are the state machine: unread `(null, null)`,
   read `(set, null)`, resolved `(any, set)`. `notification_preferences`
   (`user_id`, `kind`, `in_app_enabled`, primary key `(user_id, kind)`) is the only suppression
   switch; a missing row means enabled. This capability owns both tables; `pulse-channels` adds
   channels to the same tables and never a second inbox.

2. **Recipient matrix.** Recipients are the acting roles, never all members:

   | Event | Recipients | Never |
   |---|---|---|
   | escalation opened | project `owner` + `editor` | viewers, the actor |
   | acceptance ready | project `owner` | editors, viewers, the actor |
   | gate failed | project `owner` + `editor` | viewers, the actor |
   | runner offline | the runner owner (`project: null`) + the owner of each attached project | viewers, an unattached user |

   A `kind:'user'` actor is excluded from its own action; the service is the one implementation of
   this matrix.

3. **Trigger sites and resolve paths.** Rows are created **after** the state change commits; the
   service exposes one function per site so no caller copies the matrix. Trigger sites: escalation
   created in `escalate` (`apps/api/src/intents/service.ts:511–558`, after the insert at
   `:531–542`); acceptance and gate-failed in `onVerifyResult` (`apps/api/src/orchestrator/flow.ts:526–553`),
   after `advance(..., 'awaiting_acceptance')` returns (`:546`) and after `advance(..., 'building')`
   returns (`:551`); runner offline in `handleClose` (`apps/api/src/orchestrator/hub.ts:145–157`)
   when `requeueRunnerJobs` (`apps/api/src/orchestrator/jobs.ts:314–321`) returns at least one
   requeued job. Resolve paths are frozen predicates served by two indexes: escalation
   answered/expired → `kind='escalation' AND source_id = <escalationId>` (`intents/service.ts:603–620`,
   `:479–491`); acceptance accepted/reworked → `kind='acceptance' AND intent_id = <intentId>`
   (`orchestrator/verify.ts:102–149`, `:151–174`). Resolved rows stay in «Все» with their deep link
   and leave the unread count; no write clears `resolved_at`.

4. **Retention and cleanup.** The inbox and its count read only rows created within a fixed 90 days.
   Cleanup runs from the existing orchestrator `sweep()` (`apps/api/src/orchestrator/service.ts`)
   behind an in-process UTC-day guard: the first sweep of a new UTC day deletes
   `created_at < now - 90 days` for every user and read state; a repeated sweep on the same day
   deletes nothing. There is no new environment variable — 90 days is one exported constant shared
   by the service, the tests and this record.

5. **Recipient-addressed user SSE.** `EventTypeSchema` gains exactly two types,
   `notification.created` and `notification.read`. `SseEvent` projects `projectId: null` for them
   and carries an optional `recipientUserId` (a UUID). Delivery on the user-scoped stream branches
   on the event type first: a notification frame is sent only when
   `frame.recipientUserId === caller.id`; a frame without `recipientUserId` is never delivered
   (fail-closed). Replay follows exactly the same filter, so the SSE replay of `lastEventId` cannot
   leak a frame to another user. The project-scoped stream never carries the two notification
   types. `notification.read` is published only after a mark-read that actually changed `read_at`
   (no no-op frame); resolving a row publishes no `notification.*` frame, so the client invalidates
   `["notifications"]` on `escalation.answered`, `intent.updated`, `job.updated` and
   `stage.updated` as well as on the two notification types.

6. **One EventSource per tab.** The shell owns exactly one user-scoped `EventSource` at
   `GET /api/events` for every authenticated route; pages read the connection status from the shell
   context and no page opens its own stream. The project-scoped hook stays in `src/api/events.ts`
   with its tests, but no page imports it. The shell also hosts the bell, the popover, the arrival
   toasts and the phone split (bell in the top bar above 768 px, inbox link in the Today header and
   the «Ещё» sheet below it).

7. **Degraded cache behaviour.** A cold failure renders an inline error and «Повторить»; a failed
   refetch keeps the cached last page and shows «Журнал уведомлений недоступен — показаны
   сохранённые данные»; offline keeps the TanStack Query cache and shows «Нет связи. Показаны
   последние загруженные данные.». The inbox is never assembled from SSE events — a replayed frame
   is not a row and the count comes from the server.

## Consequences

- Read state, unread count and history survive a restart; resolving keeps the row and its link
  instead of deleting it, so the unread count is correct after every action.
- Two known limits. **(a) Insert after commit:** a crash between the state change and the insert
  loses one row but cannot duplicate it (the unique key absorbs the retry); this is not
  transactional co-commit and upgrading to exactly-once needs an outbox. **(b) In-process replay
  and cleanup guard:** the 200-event ring buffer is the only SSE replay source, so a notification
  is missing from replay after a restart or past 200 events, and the UTC-day cleanup guard is
  in-process, so a restart re-runs cleanup once (idempotent) while a second API replica would need
  a durable events table/broker and a shared cleanup guard (advisory lock or a settings row).
- The bell reads five `unread_first` rows only while open and the count once per mount; sub-30 s
  freshness needs polling or push, which belongs to `pulse-channels`/`pulse-pwa`.
- Preferences are written only by SQL in this increment; the settings matrix arrives with
  `pulse-channels`. The bundle budget (180 KB gzip JS, 30 KB CSS) still applies and
  `NotificationsPage` stays a dynamic import.

## Addendum — notification channels (board task `pulse-channels`, 2026-11-28)

`pulse-channels` adds the out-of-band channels without changing this inbox: the rows, the recipient
matrix, the resolve paths, the 90-day window and the two SSE types stay exactly as decided above,
and the new delivery queue, the 4×3 matrix, Web Push/VAPID, Telegram, Email, quiet hours and the
privacy boundary are recorded in [`docs/adr/2026-11-28-notification-channels.md`](2026-11-28-notification-channels.md).
The two limits named in Consequences close here: `PATCH /api/channels` writes
`push_enabled`/`telegram_enabled`/`email_enabled` while `in_app_enabled` stays read-only (so the
"preferences only by SQL" caveat no longer applies), and sub-30 s freshness is covered by the push
channel instead of polling. A delivery row is derived for each enabled and targetable channel and
never replaces a notification row.
