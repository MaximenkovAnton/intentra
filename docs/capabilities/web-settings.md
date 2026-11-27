# web-settings

status: planned
owner: pulse-entry-shell

## What it is

The settings surface: identity shown from `GET /api/auth/me`, language, the three-mode theme
control (`light`, `dark`, `system`), and the delegates to Pocket ID for user and organisation
management.

## Current state

`apps/web/src/pages/SettingsPage.tsx` renders identity, language and theme with the existing
`LanguageSwitcher` and `ThemeToggle`; the user menu and the final theme control are owned by
`pulse-entry-shell`. The screen predates the Pulse primitives.

## Done when

`pulse-entry-shell` rewrites settings on the design system, ships the final theme/user control
and the persisted animation preference, and the row becomes `status: delivered` with the entry
points and tests that exist then.
