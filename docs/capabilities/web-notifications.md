# web-notifications

status: delivered
owner: pulse-notifications-inapp

## What it is

The in-app notification inbox: one durable per-user row per produced decision — an open escalation,
an intent that reached `awaiting_acceptance`, a verify job that failed a gate, and a runner that went
offline while holding jobs. The shell carries the bell with the `99+` badge and a 360 px popover, the
phone surfaces carry the Today header link and the «Ещё» sheet entry, and `/notifications` is the
lazy inbox with «Все / Непрочитанные», date grouping, one shared row, optimistic mark-read with
rollback, arrival toasts for escalation and acceptance, and the skeleton/empty/error/degraded/offline
states. Rows survive a restart, resolve on their decision (answered or expired escalation, accepted
or reworked acceptance) and are cleaned up after a fixed 90-day window. This capability owns
acceptance criteria `AC-NT-01`…`AC-NT-28`; the decisions are recorded in
`docs/adr/0006-in-app-notifications.md` and proven by the API, contract and web tests below.

## Entry points

entry points:
- `apps/web/src/pages/NotificationsPage.tsx`
- `apps/web/src/components/shell/NotificationBell.tsx`
- `apps/web/src/components/shell/NotificationRow.tsx`
- `apps/web/src/components/shell/NotificationToasts.tsx`
- `apps/web/src/components/shell/useIsCompact.ts`
- `apps/api/src/routes/notifications.ts`
- `apps/api/src/read-models/notifications.ts`
- `apps/api/src/notifications/service.ts`
- `packages/contracts/src/notifications.ts`

## Tests

tests:
- `apps/api/test/notifications.test.ts`
- `apps/api/test/notifications-sse.test.ts`
- `packages/contracts/test/notifications.test.ts`
- `apps/web/src/components/shell/NotificationBell.test.tsx`
- `apps/web/src/pages/NotificationsPage.test.tsx`

## Contract

All four operations require a session and filter every row by `user_id = caller` plus the caller's
accessible non-archived projects and the 90-day window:

| Method/path | Returns / use |
|---|---|
| `GET /api/notifications?cursor&limit&unread&sort` | `NotificationList`; newest-first pages of 50 (max), `?unread=true`, `sort=unread_first` for the bell without a cursor |
| `GET /api/notifications/unread-count` | `{ count }` for the bell and Today badge |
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
