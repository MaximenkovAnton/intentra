# web-app-shell

status: delivered
owner: pulse-entry-shell

## What it is

The authenticated shell around every screen: the full-width 56 px top bar with the wide search
trigger and its `/` shortcut, the notification bell and the account menu (no brand on desktop), the
240 px sidebar with the Intentra brand at the top and «Новое намерение» at the bottom,
at ≥1200 px, the 72 px icon rail at 768–1199 px, the 64 px bottom bar plus
`env(safe-area-inset-bottom)` below 768 px, the six-section navigation for a regular user plus the
instance-admin «Команда агентов» entry (seven sections) that is also listed in the rail, the phone
«Ещё» sheet and the command palette, the skip link to `#main-content`, and exactly three permanent
polite live regions. The account menu carries the project switcher, the settings link, the admin
entry and the sign-out action; navigation stays in the sidebar, rail and bottom bar. Route titles,
`h1` focus and scroll restoration are shell-wide.

## Entry points

entry points:
- `apps/web/src/components/shell/AppShell.tsx`
- `apps/web/src/components/shell/Sidebar.tsx`
- `apps/web/src/components/shell/Rail.tsx`
- `apps/web/src/components/shell/BottomBar.tsx`
- `apps/web/src/components/shell/TopBar.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.tsx`
- `apps/web/src/components/shell/CommandPalette.tsx`
- `apps/web/src/components/shell/MoreSheet.tsx`
- `apps/web/src/components/shell/UserMenu.tsx`
- `apps/web/src/components/shell/NotificationBell.tsx`
- `apps/web/src/components/shell/NotificationToasts.tsx`
- `apps/web/src/components/shell/PreferenceControls.tsx`
- `apps/web/src/components/shell/navigation.ts`
- `apps/web/src/components/shell/LiveRegions.tsx`
- `apps/web/src/components/shell/activeProject.ts`
- `apps/web/src/components/AuthenticatedShell.tsx`
- `apps/web/src/components/RouteMetadata.tsx`
- `apps/web/src/styles/shell.css`
tests:
- `apps/web/src/components/shell/AppShell.test.tsx`
- `apps/web/src/components/shell/TopBar.test.tsx`
- `apps/web/src/components/shell/CommandPalette.test.tsx`
- `apps/web/src/components/shell/MoreSheet.test.tsx`
- `apps/web/src/components/shell/NotificationBell.test.tsx`
- `apps/web/src/components/shell/UserMenu.test.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.test.tsx`
- `apps/web/src/router.test.tsx`
- `apps/web/e2e/smoke.spec.ts`
- `apps/web/e2e/pulse-a11y.spec.ts`
- `apps/web/e2e/pulse-navigation.spec.ts`
- `apps/web/e2e/pulse-states.spec.ts`
- `apps/web/e2e/pulse-shell.spec.ts`

## Switcher, palette and context

The desktop top bar has no brand: the sidebar owns the lockup (the rail and the phone topbar use
the mark) and «Новое намерение» sits at the bottom of the sidebar and the rail. The top bar shows the
wide search trigger with the `/` hint (`/` opens the palette outside an editable field, Ctrl+K is an
undisplayed alias), the notification bell and the account menu. The account menu shows the caller's identity, the project switcher, the
settings link, the instance-admin «Команда агентов» entry and sign-out; language and theme live only
on `/settings`. The project switcher shows the current project's name, the caller's role and the
member/runner counts from `GET /api/me/context`; choosing a project persists it with
`PATCH /api/auth/me` (`activeProject`) and re-reads the global surfaces without leaving `/overview`,
while project-owned surfaces keep navigating to `/projects/:key`. The command palette searches the
server through `GET /api/search` (two characters minimum, 150 ms debounce, projects, intents,
runners and memory) and keeps its local commands and actions selectable with an honest «search
unavailable» line when the request fails. The shell owns the notification bell at every breakpoint
(`NotificationBell.tsx` with its 360 px popover and `99+` badge), the arrival toast host
(`NotificationToasts.tsx`) and the one user EventSource every route shares; the «Ещё» sheet also
lists the inbox on the phone. Details are in
[`docs/development/web-ui.md`](../development/web-ui.md#notifications) and
[`docs/adr/2026-11-28-in-app-notifications.md`](../adr/2026-11-28-in-app-notifications.md).

## Push worker and sign-out

The authenticated shell registers `/sw.js` exactly once on mount through
`registerChannelWorker()` — with `?sw=1` in development or in a production build — and never in a
public or signed-out render (`AC-CH-22`). The sign-out path revokes this browser's push
subscription before the logout request through `revokeChannelPush()`: the `PushSubscription` is
unsubscribed once and the sign-out still completes when that call rejects (`AC-CH-30`). Both
helpers live in `apps/web/src/channels/push.ts`; the worker itself, the VAPID pair and the delivery
semantics are recorded in
[`docs/adr/2026-11-28-notification-channels.md`](../adr/2026-11-28-notification-channels.md).
