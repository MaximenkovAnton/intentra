# 2026-11-28: Notification channels

Status: accepted

Amended by: 2026-11-30-notification-settings-page.md (the settings surface only — decision 8; all delivery decisions stand).

File: `docs/adr/2026-11-28-notification-channels.md`

## Rollback

The channel tables ship in the combined Pulse migration `0006` (the release line took `0005`), so
the rollback is the committed down SQL (`apps/api/drizzle/rollback/0006_pulse.down.sql`):
`SET lock_timeout = '10s';`, then drop
`notification_deliveries`, `telegram_link_codes`, `telegram_links`, `push_subscriptions`,
`notification_settings` and `vapid_keys`, then the three preference columns. Order: stop the new
API, keep the previous image (it never reads the new tables), run the down SQL. Only data the
channels created is lost; no other table, column or row is touched and there is no backfill beyond
the `in_app_enabled` normalisation. Without the channel environment the new API still delivers
push from the generated VAPID pair, leaves Telegram and email unavailable, and the webhook answers
`401`. Reverting the board branch also removes the routes, the worker, the service worker and the
`/settings/notifications` screen; the rollback keeps the in-app inbox and its SSE untouched.

## Context

2026-11-28-in-app-notifications.md shipped a durable in-app inbox: one row per produced decision, four `NotificationKind`
values, a recipient matrix and a recipient-addressed user SSE stream. That inbox answers "what
happened" but reaches a user only while a tab is open, and its `notification_preferences` carried
one switch, `in_app_enabled`, written by SQL only. The UX overhaul asks for three out-of-band
channels — Web Push, Telegram and Email — plus a settings matrix, quiet hours in the profile IANA
zone and an overnight digest. The centre is one API container with an in-process event bus; there
is no broker, no push infrastructure and no mail queue. The human decisions are frozen: four kinds
and a 4×3 matrix (Q1, Q2); quiet hours `22:00–08:00` with escalations passing and a digest at
`08:00` in the profile zone (Q3, Q10); a payload of kind, project, title and deep link only (Q4);
a signed one-click email opt-out (Q5); a minimal service worker and registration in this task while
`pulse-pwa` owns install, offline and update (Q6); one operator bot with a hashed single-use code
(Q7); VAPID generated once with an environment override (Q8); and `/settings/notifications`
reached from `/settings` (Q9).

The channel work must not fork the inbox, must not block the request that produced the decision,
must stay inside the existing one-origin deployment without a broker, and must stay reversible.

## Decision

1. **One delivery queue, not a second inbox.** `notification_deliveries` stores one row per
   `(notification_id, channel)` — `channel` in `push|telegram|email`, `kind`, `status` in
   `pending|held|sent|failed|skipped|digested`, `attempts`, `next_attempt_at`, `held_until`,
   `sent_at`, `last_error` — with the unique key `(notification_id, channel)` and indexes on
   `(status, next_attempt_at)` and `(user_id, status)`. The notification row remains the record of
   what happened; a delivery row is derived from it and never replaces it. Enqueueing happens in
   the same function that inserts the inbox row, after that insert: an enabled, configured and
   targetable channel gets a row (`skipped` with `last_error:"no_target"` when no subscription or
   Telegram link exists at enqueue), the rest get nothing, and a repeated enqueue is absorbed by
   the unique key. An escalation is `pending`; the other kinds inside quiet hours are `held` until
   the next local `08:00`.

   *Cost of the rejected option:* reusing the memory `OutboxWorker` would add no table, but its
   `OutboxPayloadSchema` is memory-only and the two failure domains would share one queue; a
   second inbox was rejected because 2026-11-28-in-app-notifications.md owns the notification row and the recipient matrix.

2. **The matrix is three additive columns.** `notification_preferences` gains `push_enabled`
   (`true`), `telegram_enabled` (`false`) and `email_enabled` (`false`); `in_app_enabled` stays
   read-only for the API and migration `0007` backfills every legacy `false` to `true`, so a
   legacy row no longer suppresses the ring. A missing row means the channel defaults, the API
   writes only the three channel switches, and a single service reads the matrix. Telegram and
   email default off until the user turns them on; push defaults on.

   *Cost of the rejected option:* a per-channel preference table would add two read paths and a
   join for one 4×3 matrix, and three homes for one meaning.

3. **Web Push: one VAPID pair, bounded subscriptions, explicit cleanup.** `vapid_keys` holds one
   row (`id` default `'default'`); the first start generates an 87-character public and a
   43-character private base64url pair under `pg_advisory_xact_lock(hashtext('vapid'))` with
   `ON CONFLICT DO NOTHING`, so concurrent replicas converge on one row. A
   `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` environment pair wins and writes nothing; the private
   key never leaves the process and is never served. `push_subscriptions` stores the caller's
   endpoint, `p256dh`, `auth`, label and timestamps; a transaction takes
   `pg_advisory_xact_lock(hashtext(user_id))` then `(hashtext(endpoint))`, so the same endpoint
   upserts to the same id, another user's endpoint moves to the caller with a new id, and the cap
   is 20 rows per user (`409 CONFLICT {details:{limit:20}}`). The transport re-checks the stored
   endpoint against `PUSH_ENDPOINT_HOSTS` (`fcm.googleapis.com`, `android.googleapis.com`,
   `updates.push.services.mozilla.com`, `push.services.mozilla.com`, `web.push.apple.com` and
   `*.notify.windows.com`, `https:` only) before any request, and calls
   `setVapidDetails(subject, publicKey, privateKey)` plus
   `sendNotification(subscription, payload, {timeout:5000, TTL:3600})`. `410`, `404` and `403`
   delete the subscription and fail the delivery with `last_error:"subscription_gone"`; `500`
   retries; a foreign endpoint fails with `last_error:"invalid_endpoint"` and no request.

4. **Telegram: one operator bot, hashed single-use code, verified webhook.**
   `POST /api/channels/telegram/link` issues an 8-character code from
   `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (crypto `randomInt`, never `Math.random`), stores only
   `sha256(code)`, TTL 10 minutes, invalidates the previous unconsumed code and allows three
   issues per hour (`429 LIMIT`). The deep link is
   `https://t.me/<TELEGRAM_BOT_USERNAME>?start=<code>`. With Telegram configured the service POSTs
   `setWebhook` with `{url:"<PUBLIC_URL>/api/webhooks/telegram",secret_token,allowed_updates:["message"]}`.
   The webhook counts its 60 requests/minute window *before* comparing
   `X-Telegram-Bot-Api-Secret-Token` in constant time, answers `401 AUTH_REQUIRED` without a match,
   and answers `200 {ok:true}` for a valid `/start <code>` and for unknown, expired or replayed
   codes — the Bot API retries non-2xx, so single use is the consumed-code no-op, not an error.
   `telegram_links` stores one chat per user; a `403` from `sendMessage` fails the delivery and
   keeps the link.

5. **Email: SMTP, localised templates, signed one-click opt-out.** The transport uses
   `{url: SMTP_URL, connectionTimeout:10000, greetingTimeout:10000, socketTimeout:10000}` and sends
   from `EMAIL_FROM` with a RU/EN subject and body built by the same message builder. Every message
   carries `List-Unsubscribe` with `<PUBLIC_URL>/api/channels/email/unsubscribe?token=` and
   `List-Unsubscribe-Post: List-Unsubscribe=One-Click`. The token is
   `base64url(HMAC-SHA256(EMAIL_UNSUBSCRIBE_SECRET, "email-unsubscribe:" + userId))` and is
   compared with `timingSafeEqual`. Both unsubscribe routes work without a session: `GET` returns
   the confirmation page, `POST` answers `{emailDisabled:true}`, and both set all four
   `email_enabled` rows to `false` idempotently; a tampered token is `400 VALIDATION` with no
   change. A link that requires login would fail in a mail client, which is why Q5 chose the signed
   token over the session.

6. **Quiet hours and the 08:00 digest.** The window is the local `[start, end)` interval in
   `users.timezone ?? 'UTC'`, crossing midnight when `start > end`, defaulted to
   `22:00–08:00` and stored in `notification_settings` (missing row = enabled defaults); the zone
   is written only by `PATCH /api/auth/me`, never by the channels API. An escalation is always
   `pending`; the other kinds inside the window are `held` with `held_until` at the next local
   `08:00` — the digest hour, never `quiet_end`; disabling quiet hours makes every new delivery
   `pending`. The worker condenses held rows into one digest per user and channel, drops rows the
   user read or resolved before the tick, and marks the sent row `digested` and its companions
   `skipped`; the second tick in the same window sends nothing. Each due `pending` row is sent in
   `next_attempt_at, created_at` order, and quiet-hour math is pure and DST-correct in both
   directions.

7. **Privacy is a property of the builder.** One builder takes the kind, title, intent/runner id,
   project name, locale, email and chat id and emits the deep link (`/intents/<id>` →
   `/runners?runner=<id>` → `/notifications`) plus the label. Push carries exactly
   `{kind, projectName, title, deepLink}` (body `project · title`, at most 2048 bytes); Telegram
   and email render the same fields and an absolute `PUBLIC_URL` link. The question, context,
   options, spec, acceptance criteria, findings, paths, diffs, logs and tokens are never sent.
   Logger redaction covers `botToken`, `webhookSecret`, `smtpPassword`, `smtpUrl`,
   `vapidPrivateKey`, `privateKey` and `unsubscribeSecret` at the root and under
   `channels.telegram`/`channels.vapid`/`channels.email`; channel logs carry no payload or token,
   and no settings response exposes a secret.

8. **Settings and the browser side.** `/settings/notifications` is a lazy authenticated route
   reached from the `/settings` link «Каналы уведомлений»; it renders availability and permission
   banners, the 4×3 matrix with read-only in-app cells, quiet hours (switch, start/end, IANA
   zone select that writes the profile), the Telegram link state and the push device list with
   optimistic writes and rollback. The authenticated shell registers `/sw.js` exactly once (with
   `?sw=1` in development or in a production build) and revokes this browser's push subscription
   before the logout request, best-effort. `apps/web/public/sw.js` is plain JS: `push` shows the
   notification with its deep link and `notificationclick` closes it and focuses or opens the
   matching route; install, offline, update and the manifest belong to `pulse-pwa`, which extends
   this worker.

## Consequences

- A decision produces exactly one inbox row and, per enabled and targetable channel, one delivery
  row; the inbox keeps working when every channel is absent or failing. Transient failures retry
  with capped exponential backoff and dead push endpoints are removed on the first `410/404/403`.
- The channel worker is one app-owned guarded tick (5 s) started and stopped with the app and
  `tick(now)`-testable; a request never waits on FCM, Telegram or SMTP.
- Two known limits. **(a) One replica:** the webhook rate window and the worker guard are
  in-process, so a second API replica needs shared counters and `FOR UPDATE SKIP LOCKED`; **(b)
  at-most-once digest:** a crash between the digest send and the status write can repeat one
  digest, and exactly-once would need a digest outbox row.
- VAPID rotation has no grace period (dual-key grace if rotation becomes routine); an unsubscribe
  token lives until `EMAIL_UNSUBSCRIBE_SECRET` is rotated (version the token if that must be
  revocable); there is no retention job for `notification_deliveries` and no delivery metrics until
  the retention/metrics work lands.
- The bundle budget (180 KB gzip JS, 30 KB CSS) still applies; the settings screen is a dynamic
  import and its channels CSS lives in `apps/web/src/styles/channels.css`.

## Rejected alternatives

Send inline and block the request on the provider — violates the request latency and failure
isolation; per-channel preference tables — three homes for one matrix; a second inbox —
contradicts 2026-11-28-in-app-notifications.md; `404` for expired or replayed Telegram codes — the Bot API retries non-2xx
for hours; a session-based unsubscribe — the mail link must work without login; a plaintext code —
the hash-only requirement; a Strategy per kind × channel — one pure builder plus one `if` per
transport is smaller and testable.
