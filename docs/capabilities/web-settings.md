# web-settings

status: delivered
owner: pulse-entry-shell

## What it is

The settings surface: identity shown from `GET /api/auth/me`, the «Часовой пояс» searchable
`Combobox` over `Intl.supportedValuesOf("timeZone")` with `Intl.DisplayNames` labels and a `Sheet`
on the phone, the control that saves the IANA zone through `PATCH /api/auth/me`, the language
control, the three-mode theme control
(`light`, `dark`, `system`), the persisted «Анимация» preference
(`localStorage["intentra.motion"]`, applied as `data-motion` on `<html>`), the «Клавиатура» card
with the persisted «Сочетания клавиш» switch (`localStorage["intentra.shortcuts"]`) and one link
row «Настройки уведомлений» to `/settings/notifications`. User and organisation management is
delegated to Pocket ID. On the phone `/settings` and `/settings/notifications` are detail
surfaces: the bottom bar is hidden and the top bar carries a back control.

## Entry points

entry points:
- `apps/web/src/pages/SettingsPage.tsx`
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
- `apps/web/src/components/shell/AppShell.test.tsx`
- `apps/web/src/ui/primitives/Combobox.test.tsx`
- `apps/web/src/motion/motion.test.tsx`
- `apps/web/src/components/shell/UserMenu.test.tsx`

## Rules

Identity is read-only from the session API; the screen offers no password or user-management
controls. The IANA time zone is edited only here through the searchable `Combobox`, saved with
`PATCH /api/auth/me`, optimistically applied to the profile cache and rolled back with an error on
failure; on the phone the same control opens in a `Sheet`. The notification settings page shows the
effective zone read-only. The «Настройки уведомлений» link row is the only entry to
`/settings/notifications`; that screen, its event multi-select, quiet hours and push devices are
owned by `web-notifications`. The OS `prefers-reduced-motion` rules keep precedence over the stored
animation preference. The «Сочетания клавиш» switch is the single owner of the single-letter
shortcuts: on, `/` opens the command palette and `?` opens the «Сочетания клавиш» dialog from
`ShortcutsDialog`; off disables both everywhere, while the `Cmd/Ctrl+K` alias keeps working. The
value is read through `useSyncExternalStore`, so a change applies without a reload and survives
one.

## Acceptance

The capability ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
