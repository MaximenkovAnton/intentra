# web-app-shell

status: planned
owner: pulse-entry-shell

## What it is

The authenticated shell around every screen: 240 px sidebar at ≥1200 px, 72 px icon rail at
768–1199 px, 64 px bottom bar plus `env(safe-area-inset-bottom)` below 768 px, the top bar with
the project switcher, theme and language controls and logout, the skip link to
`#main-content`, and exactly three permanent polite live regions.

## Current state

`apps/web/src/components/shell/` holds the unmounted skeleton (`AppShell`, `Sidebar`, `Rail`,
`BottomBar`, `TopBar`, `ProjectSwitcher`, `LiveRegions`) with its tests; the running app still
renders `AuthenticatedLayout`. Mounting the shell in the router and wiring real navigation and
read-model counters is owned by `pulse-entry-shell` (and `pulse-notifications-inapp` for the
notification surfaces).

## Done when

The shell is mounted for the authenticated routes, navigation points only at routes that exist,
the live-region publisher is used by screens, and this row becomes `status: delivered` with the
paths and tests that exist then.
