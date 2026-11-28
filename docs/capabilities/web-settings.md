# web-settings

status: delivered
owner: pulse-entry-shell

## What it is

The settings surface: identity shown from `GET /api/auth/me`, the language control, the
three-mode theme control (`light`, `dark`, `system`), the persisted «Анимация» preference
(`localStorage["intentra.motion"]`, applied as `data-motion` on `<html>`), and one link row
«Каналы уведомлений» to `/settings/notifications`. User and organisation management is delegated
to Pocket ID.

## Entry points

entry points:
- `apps/web/src/pages/SettingsPage.tsx`
- `apps/web/src/motion/motion.ts`
- `apps/web/src/motion/MotionProvider.tsx`
- `apps/web/src/components/shell/PreferenceControls.tsx`
- `apps/web/src/components/shell/UserMenu.tsx`
- `apps/web/src/components/shell/MoreSheet.tsx`
tests:
- `apps/web/src/pages/SettingsPage.test.tsx`
- `apps/web/src/motion/motion.test.tsx`
- `apps/web/src/components/shell/UserMenu.test.tsx`

## Rules

Identity is read-only from the session API; the screen offers no password or user-management
controls. The «Каналы уведомлений» link row is the only entry to `/settings/notifications`; that
screen, its matrix, quiet hours and push devices are owned by `web-notifications`. The OS
`prefers-reduced-motion` rules keep precedence over the stored animation preference.
