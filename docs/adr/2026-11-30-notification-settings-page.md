# 2026-11-30: Notification settings page: event multi-select and the time zone in General settings

- Status: accepted
- Date: 2026-11-30
- Supersedes: 2026-11-28-notification-channels.md decision 8 (the settings-surface description) and nothing else; 2026-11-28-notification-channels.md
  decisions 1–7 (delivery queue, channel columns, quiet hours, payload privacy, email opt-out,
  service worker, Telegram link) remain in force.

## Context

2026-11-28-notification-channels.md decision 8 shipped `/settings/notifications` as «the 4×3 matrix with read-only in-app
cells, quiet hours (switch, start/end, IANA zone select that writes the profile)». The UX refresh
and the approved mock (`docs/mockups/ux-refresh-v2.html`) present the same data as a settings page:
four event groups, each with a channel multi-select, quiet hours with an explanation, and the IANA
zone owned by General settings. The matrix reads as an internal process table on a phone and the
zone select inside the quiet-hours card belongs to the profile, not to channel delivery.

## Decision

1. **The route stays `/settings/notifications`.** No route is added or removed; the page title is
   «Настройки уведомлений» and the `/settings` link keeps the same name. The inbox `/notifications`
   and the bell are untouched.
2. **The matrix becomes four event groups.** Each `NotificationKind` renders a `fieldset` with its
   legend and a channel multi-select of `Checkbox`es. In-app is rendered as a checked, disabled
   checkbox with the detail «Всегда включено» — it is the durable inbox record and the contract has
   no write path for it (`NotificationChannelSchema` is `push | telegram | email`). Push, Telegram
   and email stay editable; a channel the server has not configured is disabled and the page shows
   «Не настроено на сервере». Writes keep the optimistic `PATCH /api/channels` with rollback.
3. **Quiet hours keep switch, range and digest explanation;** the effective IANA zone is shown
   read-only with the note «Тихие часы считаются в часовом поясе {{timezone}}» and a link to
   General settings. The notification settings page never calls `PATCH /api/auth/me`.
4. **The IANA zone is edited only in `/settings`.** A «Часовой пояс» card driven by `useMe()` sends
   `PATCH /api/auth/me {timezone}` through a profile mutation in the web data layer, updates the
   `me` cache from the returned `Me`, rolls back on failure and announces «Не удалось сохранить
   часовой пояс». The server keeps validating and computing the effective zone.
5. **No backend change.** No schema, DTO, endpoint, migration, dependency or configuration is
   touched; `ChannelSettings`, `UpdateChannelSettingsInput` and `UpdateMeInput` keep their shape.
6. **Presentation only.** The change deletes the matrix table, its scroll wrapper, its CSS and its
   i18n block, and replaces them with the event-group markup and ~12 lines of CSS.

## Consequences

- `docs/capabilities/web-notifications.md` and `docs/capabilities/web-settings.md` describe the new
  surface; `docs/development/web-ui.md` follows.
- The multi-select is three editable channels plus the locked in-app row, not four editable ones.
  Making in-app suppressible needs a contract write path, suppression semantics and its own ADR.
- The quiet-hours range keeps the native `type="time"` inputs, which the control gate allows; a
  design-system time control would replace them.
- Rollback is a revert of the static web change: the API and stored preferences are unchanged.

## Rejected alternatives

- **A new top-level `/notifications/settings` route** contradicts the frozen Q9 decision in
  2026-11-28-notification-channels.md and adds churn without a user gain.
- **Writing `in_app_enabled` from the API** would let a user hide the durable inbox, contradicting
  2026-11-28-in-app-notifications.md, and needs a backend change the task excludes.
- **Keeping the zone select on the notifications page** duplicates the profile control and keeps a
  profile write in the channels feature.
