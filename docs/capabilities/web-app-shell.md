# web-app-shell

status: delivered
owner: pulse-entry-shell

## What it is

The authenticated shell around every screen, with Work-first navigation: the full-width 56 px top
bar with the wide search trigger and its `/` shortcut, the notification bell and the account menu
(no brand on desktop), the 240 px sidebar with the Intentra brand at the top, «Новое намерение»
above the sections, the Work, Projects, Runners, Memory and Settings sections, the instance-admin
Agents section and the workspace switcher at the bottom, the 72 px icon rail at 768–1199 px in the
left grid area with the same sections and the switcher at its bottom, the 64 px bottom bar plus
`env(safe-area-inset-bottom)` below 768 px with five slots (Work, Projects, Runners, Memory and
More), the phone «Ещё» sheet and the command palette, the skip link to `#main-content`, and exactly
three permanent polite live regions. The workspace switcher is the primary context control, with
exactly one visible trigger per breakpoint: the bottom of the sidebar, the bottom of the rail and
the phone top bar. The account menu carries the project switcher, the settings link, the admin
entry and the sign-out action; navigation stays in the sidebar, rail and bottom bar. Route titles,
`h1` focus and scroll restoration are shell-wide. The composer follows the keyboard through
`apps/web/src/hooks/useVisualViewport.ts`, and there is no arrival toast host: a background event
updates the bell and the badge and never opens a toast. The slice-4 acceptance criteria are AC-3
(the tablet rail), AC-4 (the five phone slots), AC-5 (no arrival toast host), AC-8 (one switcher
per breakpoint), AC-9 (the switcher persists the choice), AC-10 (the keyboard-aware composer) and
AC-13 (the Work-first navigation).

## Entry points

entry points:
- `apps/web/src/components/shell/AppShell.tsx`
- `apps/web/src/components/shell/Sidebar.tsx`
- `apps/web/src/components/shell/Rail.tsx`
- `apps/web/src/components/shell/BottomBar.tsx`
- `apps/web/src/components/shell/TopBar.tsx`
- `apps/web/src/components/shell/WorkspaceSwitcherHost.tsx`
- `apps/web/src/ui/primitives/WorkspaceSwitcher.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.tsx`
- `apps/web/src/components/shell/CommandPalette.tsx`
- `apps/web/src/components/shell/MoreSheet.tsx`
- `apps/web/src/components/shell/UserMenu.tsx`
- `apps/web/src/components/shell/NotificationBell.tsx`
- `apps/web/src/components/shell/PreferenceControls.tsx`
- `apps/web/src/components/shell/navigation.ts`
- `apps/web/src/components/shell/LiveRegions.tsx`
- `apps/web/src/components/shell/activeProject.ts`
- `apps/web/src/hooks/useVisualViewport.ts`
- `apps/web/src/components/AuthenticatedShell.tsx`
- `apps/web/src/components/RouteMetadata.tsx`
- `apps/web/src/styles/shell.css`
tests:
- `apps/web/src/components/shell/AppShell.test.tsx`
- `apps/web/src/components/shell/TopBar.test.tsx`
- `apps/web/src/components/shell/BottomBar.test.tsx`
- `apps/web/src/components/shell/WorkspaceSwitcherHost.test.tsx`
- `apps/web/src/components/shell/CommandPalette.test.tsx`
- `apps/web/src/components/shell/MoreSheet.test.tsx`
- `apps/web/src/components/shell/NotificationBell.test.tsx`
- `apps/web/src/components/shell/UserMenu.test.tsx`
- `apps/web/src/components/shell/ProjectSwitcher.test.tsx`
- `apps/web/src/hooks/useVisualViewport.test.ts`
- `apps/web/src/router.test.tsx`
- `apps/web/e2e/smoke.spec.ts`
- `apps/web/e2e/pulse-a11y.spec.ts`
- `apps/web/e2e/pulse-navigation.spec.ts`
- `apps/web/e2e/pulse-states.spec.ts`
- `apps/web/e2e/pulse-shell.spec.ts`

## Switcher, palette and context

The desktop top bar has no brand: the sidebar owns the lockup (the rail and the phone topbar use
the mark) and «Новое намерение» sits above the sections in the sidebar and the rail. The top bar
shows the wide search trigger with the `/` hint (`/` opens the palette outside an editable field,
Ctrl+K is an undisplayed alias), the notification bell and the account menu. The account menu shows
the caller's identity, the project switcher, the settings link, the instance-admin «Команда
агентов» entry and sign-out; language and theme live only on `/settings`. The project switcher
shows the current project's name, the caller's role and the member/runner counts from
`GET /api/me/context`; choosing a project persists it with `PATCH /api/auth/me` (`activeProject`)
and re-reads the global surfaces without leaving the current surface, while project-owned surfaces keep
navigating to `/projects/:key`.

The workspace switcher is the primary context control and sits in the shell, not on a page: the
bottom of the desktop sidebar, the bottom of the tablet rail, and the phone top bar first. `WorkspaceSwitcherHost.tsx` reads the
context with `useMeContext`, renders the presentational `WorkspaceSwitcher` and calls
`useSetActiveWorkspace`, which sends `PATCH /api/me/context` `{ workspaceKey }` and replaces the
cached `MeContext` with the response; only one placement is visible per breakpoint because the
sidebar and rail are hidden outside their widths and the phone chip is hidden above 767 px. The trigger carries the active workspace avatar, name
and the caller's role; it does not show a project count because no read model exposes one. The list
filters the workspaces the caller belongs to by name and key, the layer closes on selection and
returns focus to the trigger, and the choice is not written into `?workspace=` because no route
reads it yet.

The command palette searches the server through `GET /api/search` (two characters minimum, 150 ms
debounce, projects, intents, runners and memory) and keeps its local commands and actions
selectable with an honest «search unavailable» line when the request fails. The shell owns the
notification bell at every breakpoint (`NotificationBell.tsx` with its 360 px popover and `99+`
badge) and the one user EventSource every route shares; the «Ещё» sheet also lists the inbox on
the phone. A background notification updates the bell and the badge only, so the shell has no
toast host for an arrival. Details are in
[`docs/development/web-ui.md`](../development/web-ui.md#notifications) and
[`docs/adr/2026-11-28-in-app-notifications.md`](../adr/2026-11-28-in-app-notifications.md), with
the toast decision in
[`docs/adr/2026-12-10-arrival-toasts-removed.md`](../adr/2026-12-10-arrival-toasts-removed.md).

## Layout

At 1200 px and above the sidebar is 240 px and the work area takes the rest of the width. At
768–1199 px the shell grid is `"topbar topbar" "rail main"` with
`grid-template-columns: var(--rail-width) minmax(0, 1fr)`; the rail occupies the left grid area
with x 0 and width 72, and the main column starts at x 72. The rail never renders at the bottom
right, and there is no bottom bar above 767 px. Below 768 px the bottom bar carries the five slots
Work, Projects, Runners, Memory and More; a detail surface replaces it with the back row and the
sticky action, and the composer sits above the safe area and the keyboard through
`--visual-viewport-height` and `--keyboard-inset`.

## Push worker and sign-out

The authenticated shell registers `/sw.js` exactly once on mount through
`registerChannelWorker()` — with `?sw=1` in development or in a production build — and never in a
public or signed-out render (`AC-CH-22`). The sign-out path revokes this browser's push
subscription before the logout request through `revokeChannelPush()`: the `PushSubscription` is
unsubscribed once and the sign-out still completes when that call rejects (`AC-CH-30`). Both
helpers live in `apps/web/src/channels/push.ts`; the worker itself, the VAPID pair and the delivery
semantics are recorded in
[`docs/adr/2026-11-28-notification-channels.md`](../adr/2026-11-28-notification-channels.md).
