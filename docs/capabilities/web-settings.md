# web-settings

status: delivered
owner: pulse-entry-shell

## What it is

The settings surface: identity shown from `GET /api/auth/me`, the «Часовой пояс» searchable
`Combobox` over `Intl.supportedValuesOf("timeZone")` with `Intl.DisplayNames` labels and a `Sheet`
on the phone, the control that saves the IANA zone through `PATCH /api/auth/me`, the language
control, the three-mode theme control (`light`, `dark`, `system`), the persisted «Анимация»
preference (`localStorage["intentra.motion"]`, applied as `data-motion` on `<html>`), the
«Плотность» preference (account-backed `MeSchema.density`, cached in
`localStorage["intentra.density"]`, applied as `data-density` on `<html>`),
the «Клавиатура» card with the persisted «Сочетания клавиш» switch
(`localStorage["intentra.shortcuts"]`) and the link to «Настройки уведомлений». User and
organisation management is delegated to Pocket ID.

The workspace settings surface at `/workspace` includes a danger zone: any member may leave the
workspace and an owner may delete it. Both actions use a confirmation that names the consequence;
deleting also requires typing the workspace key. The client refreshes the context and returns to
`/work` after success.

The shared settings navigation renders «Общие» and «Уведомления» on `/settings` and
`/settings/notifications`. On desktop it is the 180 px column; on tablet and phone it is a scroll
row under the header. The navigation uses TanStack Router links and the current location, so
section changes stay inside the SPA and keep the query cache. Each item uses the 44 px touch
target. The main settings header carries the eyebrow «Профиль из Pocket ID», the
title «Настройки», the purpose «Тема, язык, время и поведение приложения.» and the secondary
«Настройки уведомлений» link. The notification settings header keeps its page title and adds the
context eyebrow «Настройки / уведомления».

On the phone `/settings` and `/settings/notifications` are detail surfaces: the bottom bar is
hidden and the top bar carries a back control.

## Entry points

entry points:
- `apps/web/src/pages/SettingsPage.tsx`
- `apps/web/src/pages/NotificationSettingsPage.tsx`
- `apps/web/src/pages/WorkspaceSettingsPage.tsx`
- `apps/web/src/store/density.ts`
- `apps/web/src/components/shell/useDensityAccount.ts`
- `apps/web/src/components/shell/AppShell.tsx`
- `apps/web/src/ui/primitives/Combobox.tsx`
- `apps/web/src/motion/motion.ts`
- `apps/web/src/motion/MotionProvider.tsx`
- `apps/web/src/components/shell/PreferenceControls.tsx`
- `apps/web/src/components/shell/shortcutsStore.ts`
- `apps/web/src/components/shell/ShortcutsDialog.tsx`
- `apps/web/src/components/shell/UserMenu.tsx`
- `apps/web/src/components/shell/MoreSheet.tsx`
tests:
- `apps/web/src/pages/SettingsPage.test.tsx`
- `apps/web/src/pages/NotificationSettingsPage.test.tsx`
- `apps/web/src/pages/WorkspaceSettingsPage.test.tsx`
- `apps/web/e2e/workspace-danger.spec.ts`
- `apps/web/src/components/shell/AppShell.test.tsx`
- `apps/web/src/ui/primitives/Combobox.test.tsx`
- `apps/web/src/motion/motion.test.tsx`
- `apps/web/src/components/shell/UserMenu.test.tsx`

## Rules

Identity is read-only from the session API; the screen offers no password or user-management
controls. The IANA time zone is edited only here through the searchable `Combobox`, saved with
`PATCH /api/auth/me`, optimistically applied to the profile cache and rolled back with an error on
failure; on the phone the same control opens in a `Sheet`. The notification settings page shows the
effective zone read-only. `/settings/notifications` is reachable from the settings navigation and
from the header link. The event multi-select, quiet hours and push devices are owned by
`web-notifications`.

Leaving the workspace (`POST /api/workspaces/{key}/leave`) is available to any member; the last
owner is refused with `409` and the dialog explains how to proceed. Deleting
(`DELETE /api/workspaces/{key}`) is owner-only, requires the typed workspace key, and removes the
workspace with its projects, intents, run history, memory claims, notifications, invitations and
memberships while keeping runners in their owners' accounts. The transaction also removes the
workspace's queued graph-node, Qdrant-point and graph-edge outbox rows. After the commit, the API
deletes the projects' FalkorDB nodes and Qdrant points through the memory adapters; a cleanup
failure is logged and does not change the `204` response. The API transaction clears active
workspace and project references and audits both actions. After either action the page invalidates
the workspace, context and project queries and navigates to `/work`. The confirmation and the
server error stay in the dialog until the user cancels or succeeds.

The «Плотность» control writes `comfortable` or `compact` to `localStorage["intentra.density"]`,
sets `data-density` on `<html>` and persists the value through `PATCH /api/auth/me`
`{ density }`. `AppShell` loads the account value from `GET /api/me/context` into the density store
on context load. A valid non-default local value migrates to the default account once; an explicit
account value wins over a stale local fallback. If the account save fails, the chosen value stays
in `localStorage` and on `<html>` as the offline fallback. Compact mode reduces the gap in page
screens and rows and the padding of `p-intent-row`. The default is `comfortable`.

The OS `prefers-reduced-motion` rules keep precedence over the stored animation preference. The
«Сочетания клавиш» switch is the single owner of the single-letter shortcuts: on, `/` opens the
command palette and `?` opens the «Сочетания клавиш» dialog from `ShortcutsDialog`; off disables
both everywhere, while the `Cmd/Ctrl+K` alias keeps working. The value is read through
`useSyncExternalStore`, so a change applies without a reload and survives one.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
