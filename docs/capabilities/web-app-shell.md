# web-app-shell

status: delivered
owner: pulse-entry-shell

## What it is

The authenticated shell around every screen, with Work-first navigation: the full-width 56 px top
bar with the wide search trigger and its `/` shortcut, the notification bell and the account menu
(no brand on desktop), the 240 px sidebar with the Intentra brand at the top, «Новое намерение»
above the sections, the Work, Projects, Runners, Memory and Settings sections, the instance-admin
Agents section and the workspace switcher pinned at the bottom above a live-status footer, the
72 px icon rail at 768–1199 px in the left grid area with the same sections, the settings and
account slots and the switcher at the bottom, the 64 px bottom bar plus
`env(safe-area-inset-bottom)` below 768 px with five slots (Work, Projects, Runners, Memory and
More) on root surfaces, the phone «Ещё» sheet and the command palette, the skip link to
`#main-content`, and exactly
three permanent polite live regions. The workspace switcher is the primary context control, with
exactly one visible trigger per breakpoint: the bottom of the sidebar, the bottom of the rail and
the phone top bar. On the phone a detail surface hides the bottom bar and shows a back control in
the top bar; the intent detail adds a sticky bar with the state primary action and "Детали". The account menu carries the project switcher, the settings link, the «Пространство» entry, the
admin entry and the sign-out action; the «Ещё» sheet carries the same «Пространство» entry for the
workspace settings page. Navigation stays in the sidebar, rail and bottom bar. Route titles,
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
- `apps/web/src/components/shell/ShellLiveFooter.tsx`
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
- `apps/web/src/pages/WorkHomePage.tsx`
- `apps/web/src/pages/workHome.ts`
- `apps/web/src/components/work/`
- `apps/web/src/components/shell/useRouteWorkspace.ts`
- `apps/web/src/styles/screens.css`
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
- `apps/web/src/pages/WorkHomePage.test.tsx`
- `apps/web/src/pages/workHome.test.ts`
- `apps/web/src/pages/workHome.boundary.test.ts`
- `apps/web/e2e/pulse-work.spec.ts`
- `apps/web/e2e/pulse-layout.spec.ts`
- `apps/web/e2e/pulse-surfaces.spec.ts`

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
sidebar and rail are hidden outside their widths and the phone chip is hidden above 767 px. The trigger carries the active workspace avatar, name, role and
project count from `WorkspaceRef.projectCount`; the list filters the workspaces the caller belongs
to by name and key, the layer closes on selection and returns focus to the trigger. On `/work` the
choice is written into `?workspace=`, and the Work home, the bell and the palette all read the
effective workspace through `useRouteWorkspace`.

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

## Work home

The Work home is the authenticated home at `/work` and the entry for four jobs: create an intent,
see where intents stand, open a notification and answer, and find a failure and recover. It reads
one workspace-scoped read model, `GET /api/workspaces/{key}/work`; the server returns the counts,
the attention targets, the queue and the health, and the page composes the blocks. The effective
workspace comes from `useRouteWorkspace`, which accepts `?workspace=` only when the caller is a
member and otherwise returns `me/context.activeWorkspace`.

The header shows the non-interactive workspace context label with the workspace mark
`Пространство: <name> · <n> проект(ов)`, the status line
`<n> ответа ждут · <n> исполнитель свободен`, and the create action. The create action and the shell
«Новое намерение» action focus `#work-composer-statement`; the shell path uses `/work#create`.

The composer takes a required statement «Что нужно сделать?» after `trim()`, an optional title
capped at 200 characters, a scope chip that defaults to «Ассистент определит» and offers one project
or «Все проекты (N)», and a priority chip that defaults to `normal`. Submit is disabled while the
statement trims to empty, while the request is pending and while the browser is offline, with the
reason «Создание подождёт сети — черновик сохранён.». A submit posts
`POST /api/workspaces/{key}/intents` `{ title, statement, priority, projectKeys? }`, invalidates
`["work"]` and `["intents"]`, and opens `/intents/{id}` with `replace: false`, so Back returns to
Work with the filter and search intact.

The filter bar has the five segments `Все`, `Ждёт меня`, `В работе`, `В очереди` and `Завершённые`
with the server counts, the project chip row (`Все` plus one chip per project, written into
`?project=`), and a search field that filters the loaded page by a case-insensitive title
substring. The URL is canonical: `?segment=all` is omitted, `?workspace=` and `?project=` are
written only when set, and an unknown value falls back to the effective workspace with the URL
replaced.

The attention card shows the decision kind, the intent title, the project chips, the open-question
count and the age, and links to the exact target: `/intents/{id}?q={questionId}` for a question,
`/intents/{id}?panel=acceptance` for acceptance, `/intents/{id}?panel=execution&task={taskId}` for
a failed plan task, `/runners?runner={runnerId}` for an offline runner, and
`/projects/{key}/runners` for a missing runner. A gate-failure card without a task id falls back to
`/intents/{id}?panel=execution`. Opening a card mutates nothing; the card disappears when its
source resolves.

The intent row shows the title, the project chips, the status dot and word, the stage as its own
label, the time, and the priority glyph. The status word comes from the intent status and the
attention card for an open question, a failed check or acceptance ("Ждёт ответа", "Сбой", "Ждёт
приёмки"); `building` reads "Идёт исполнение". An editor sets the priority from the glyph menu and
from the composer chip; a
viewer sees the glyph without a menu and sends no write. The row is the only block that calls the
priority, pause, resume and retry mutations.

The queue strip shows per project `<key> · <queued> в очереди · <active> в работе`, the slot line
`<free> из <capacity> свободно · <reserved> зарезервировано`, the legend
`пакетные · интерактивные · свободно` and the link `Открыть очередь` to `/runners`. It renders the
same queue as `GET /api/workspaces/{key}/queue`, sits in the desktop rail below the attention
cards, and only a workspace owner sees it.

The system health block shows `Последние результаты`, `Проверки за сутки`,
`<key> · <online> из <total> онлайн`, the as-of time `По состоянию на <time>` and the `Обновить`
action that refetches `["work"]`. It sits in the desktop rail below the attention cards and the
queue strip. Health is workspace-scoped and is not narrowed by the project filter.

The page has loading, error, empty and offline states: the skeleton while the read is pending, the
error panel with «Повторить», the empty list copy «Пока ни одного намерения.», and the offline
banner with the cached snapshot. A viewer reads every block and sends no write. At 1200 px and
above the desktop rail (attention cards, queue strip and health) sits beside the list; on the
tablet and the phone the attention cards stack above the list, followed by the list, the queue
strip and the health in one column, and the phone layout has no horizontal overflow. Acceptance criteria AC-1
to AC-9 cover the home, the project filter, the attention targets, the priority writes, the
redirects, the layout and axe runs, the workspace-scoped bell, the palette scope and the retired old
surfaces.

## Layout

At 1200 px and above the sidebar is 240 px and the work area takes the rest of the width. At
768–1199 px the shell grid is `"topbar topbar" "rail main"` with
`grid-template-columns: var(--rail-width) minmax(0, 1fr)`; the rail occupies the left grid area
with x 0 and width 72, and the main column starts at x 72. The rail never renders at the bottom
right, and there is no bottom bar above 767 px. The sidebar and rail are viewport-height sticky
columns, so the switcher and the bottom cluster stay visible on tall pages. Below 768 px the bottom
bar carries the five slots Work, Projects, Runners, Memory and More on root surfaces; a detail
surface hides it and shows the back control in the top bar, and the intent detail adds the sticky
bar. The composer sits above the safe area and the keyboard through `--visual-viewport-height` and
`--keyboard-inset`. The command palette is a 640 px surface 15vh from the top, at most 70vh high.
Dialogs use the 400 px small or 560 px default width; sheets use the 560 px maximum and the 480 px
side width.

## Push worker and sign-out

The authenticated shell registers `/sw.js` exactly once on mount through
`registerChannelWorker()` — with `?sw=1` in development or in a production build — and never in a
public or signed-out render (`AC-CH-22`). The sign-out path revokes this browser's push
subscription before the logout request through `revokeChannelPush()`: the `PushSubscription` is
unsubscribed once and the sign-out still completes when that call rejects (`AC-CH-30`). Both
helpers live in `apps/web/src/channels/push.ts`; the worker itself, the VAPID pair and the delivery
semantics are recorded in
[`docs/adr/2026-11-28-notification-channels.md`](../adr/2026-11-28-notification-channels.md).

## Acceptance

The shell surface ships with AC-1 (the surface proof matrix) and AC-5 (the capability and
documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
