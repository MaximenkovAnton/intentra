# web-notifications

status: delivered
owner: pulse-notifications-inapp

## What it is

The in-app notification inbox: one durable per-user row per produced decision — an open escalation,
an intent that reached `awaiting_acceptance`, a verify job that failed a gate, and a runner that went
offline while holding jobs. The shell carries the bell in the top bar at every breakpoint with the
`99+` badge and a 360 px popover, the «Ещё» sheet also lists the inbox on the phone, and
`/notifications` is the
lazy inbox (the Journal) with «Все / Непрочитанные», date grouping, one shared row, optimistic
mark-read with rollback, and the skeleton/empty/error/degraded/offline states. The bell and the
Journal are the only arrival surfaces: a `notification.created` frame updates the bell and the
badge only, and the shell hosts no background toast. The `Toast`/`ToastStack` primitive stays for
user-initiated feedback and the PWA update prompt. Rows survive a restart, resolve on their decision (answered or expired escalation, accepted
or reworked acceptance) and are cleaned up after a fixed 90-day window. This capability owns
acceptance criteria `AC-NT-01`…`AC-NT-28`, and with `pulse-channels` the channel criteria
`AC-CH-01`…`AC-CH-30`; the slice-4 shell criterion it covers is AC-5 (the bell and the Journal
remain, the toast entry point and its claim are gone). The in-app decisions are recorded in
`docs/adr/2026-11-28-in-app-notifications.md`,
the channel decisions in `docs/adr/2026-11-28-notification-channels.md`, the toast decision in
`docs/adr/2026-12-10-arrival-toasts-removed.md`, and both are proven by the API,
contract and web tests below.

## Entry points

entry points:
- `apps/web/src/pages/NotificationsPage.tsx`
- `apps/web/src/components/shell/NotificationBell.tsx`
- `apps/web/src/components/shell/NotificationRow.tsx`
- `apps/api/src/routes/notifications.ts`
- `apps/api/src/read-models/notifications.ts`
- `apps/api/src/notifications/service.ts`
- `packages/contracts/src/notifications.ts`
- `apps/api/src/channels/`
- `apps/api/src/routes/channels.ts`
- `apps/api/src/routes/telegram-webhook.ts`
- `apps/api/src/routes/email-unsubscribe.ts`
- `packages/contracts/src/channels.ts`
- `apps/web/src/pages/NotificationSettingsPage.tsx`
- `apps/web/src/channels/push.ts`
- `apps/web/public/sw.js`
- `apps/web/src/styles/channels.css`

## Tests

tests:
- `apps/api/test/notifications.test.ts`
- `apps/api/test/notifications-sse.test.ts`
- `packages/contracts/test/notifications.test.ts`
- `apps/web/src/components/shell/NotificationBell.test.tsx`
- `apps/web/src/pages/NotificationsPage.test.tsx`
- `apps/api/test/channels.test.ts`
- `apps/api/test/channels-delivery.test.ts`
- `apps/api/test/channels-quiet-hours.test.ts`
- `apps/api/test/channels-telegram.test.ts`
- `apps/api/test/channels-email.test.ts`
- `apps/api/test/channels-vapid.test.ts`
- `apps/api/test/channels-transports.test.ts`
- `apps/api/test/channels-security.test.ts`
- `packages/contracts/test/channels.test.ts`
- `apps/web/src/pages/NotificationSettingsPage.test.tsx`
- `apps/web/src/channels/sw.test.ts`
- `apps/web/src/channels/push.test.ts`
- `apps/web/src/components/shell/AppShell.test.tsx`
- `apps/web/e2e/channels.spec.ts`

## Contract

All four operations require a session and filter every row by `user_id = caller` plus the caller's
accessible non-archived projects and the 90-day window:

| Method/path | Returns / use |
|---|---|
| `GET /api/notifications?cursor&limit&unread&sort&workspace` | `NotificationList`; newest-first pages of 50 (max), `?unread=true`, `sort=unread_first` for the bell without a cursor, `?workspace=<key>` for one workspace |
| `GET /api/notifications/unread-count?workspace` | `{ count }` for the bell; `?workspace=<key>` scopes it |
| `PATCH /api/notifications/{id}/read` | `NotificationReadAck`; idempotent, another user's or hidden row is `404` |
| `POST /api/notifications/read-all` | `{ updated, unreadCount }`; a repeated call is `updated: 0` |

Recipients are the acting roles: escalation and gate-failed go to the project `owner` + `editor`,
acceptance to the `owner`, runner offline to the runner owner plus the attached-project owners; the
actor is never notified of its own action and viewers get nothing. The user-scoped SSE stream carries
`notification.created` and `notification.read` frames addressed with `recipientUserId`, carrying
`projectId: null`; live delivery and SSE replay are both recipient-filtered (fail-closed when absent),
and the project-scoped stream never carries them. Resolving a row publishes no frame:
`escalation.answered`, `intent.updated`, `job.updated` and `stage.updated` invalidate the
`["notifications"]` queries. The shell owns the one `EventSource` per tab; a cold failure shows
«Повторить», a failed refetch the cached page with «Журнал уведомлений недоступен — показаны
сохранённые данные», and offline «Нет связи. Показаны последние загруженные данные.».

The bell and the inbox are workspace-scoped. Both send `workspace=<effective key>` to the list and
to the unread count, so the badge is the unseen notifications of the active workspace and a zero
count hides it; a key the caller does not belong to answers `403 FORBIDDEN`. The parameter is
additive and the released CLI keeps the unscoped read. The Work attention count is the unresolved
decisions and the bell badge is the unseen count, so the two may differ
([`docs/adr/2026-12-09-notifications-and-journal.md`](../adr/2026-12-09-notifications-and-journal.md) A7).

## Channels

Three out-of-band channels extend this inbox with `pulse-channels`
(2026-11-28: Notification channels): Web Push over VAPID,
Telegram through one operator bot and Email over SMTP. `/settings/notifications` is a settings page,
not a matrix: each of the four event kinds renders an event group with an event multi-select of
Push, Telegram and email, the in-app row is a checked, disabled checkbox («Всегда включено») because
it is the durable inbox record, and a channel the deployment has not configured is disabled with
«Не настроено на сервере». Writes are optimistic `PATCH /api/channels` with rollback; enabling Push
asks the browser permission and creates one subscription before the preference write. Quiet hours
keep the switch, the `22:00–08:00` range and the `08:00` digest explanation; the effective IANA zone
is shown read-only with a link to General settings, where the zone is edited and saved through
`PATCH /api/auth/me` ([2026-11-30: Notification settings page](../adr/2026-11-30-notification-settings-page.md)). Delivery is enqueued in the same function that inserts the inbox
row, sent by an app-owned 5 s worker with capped exponential backoff, and a push endpoint answering
`410`, `404` or `403` is deleted; escalations pass quiet hours, the other kinds are held for the
`08:00` digest in the profile IANA zone (`users.timezone`, `UTC` fallback). The payload boundary is
kind, project, title and deep link only — never the question, spec, findings, paths, diffs, logs or
tokens — and the VAPID private key, bot token, webhook secret, SMTP URL and unsubscribe secret are
never served or logged.

The channel criteria are `AC-CH-01`…`AC-CH-30` next to `AC-NT-01`…`AC-NT-28`: the defaults and
availability (`AC-CH-01`), matrix and zone validation (`AC-CH-02`), enqueue/targets/quiet
hours/digest/retries/privacy (`AC-CH-03`…`AC-CH-09`), subscriptions and Telegram/email
(`AC-CH-10`…`AC-CH-15`), VAPID and configuration (`AC-CH-16`, `AC-CH-17`), the worker tick
(`AC-CH-18`), the screen and shell (`AC-CH-19`…`AC-CH-24`, `AC-CH-30`), migration and contract
(`AC-CH-25`, `AC-CH-26`), documentation (`AC-CH-27`), module boundaries (`AC-CH-28`) and secret
redaction with the web scan (`AC-CH-29`).
