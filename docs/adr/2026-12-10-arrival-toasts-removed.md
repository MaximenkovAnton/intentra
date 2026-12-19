# 2026-12-10: Arrival toasts removed

## Status

Status: accepted

Supersedes: docs/adr/2026-11-28-in-app-notifications.md decision 6 (the arrival toasts) only; the rest of that ADR stays accepted

## Context

Decision 6 of the in-app notifications ADR made the shell host the bell, the popover, the arrival
toasts and the phone split (`docs/adr/2026-11-28-in-app-notifications.md:89-94`). The approved
EXPERIENCE contract separates active attention from history: a background event reaches the user
through the bell badge and the Journal, and a toast that describes an arrival covers the screen the
user is on (`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:116-120`). The toast
primitive still serves user-initiated feedback and the PWA update prompt.

## Decision

**D1. The shell hosts no arrival toast.** A `notification.created` frame updates the bell and the
badge only. There is no toast host, no arrival state and no notification-toast i18n key. The
`apps/web/src/components/shell/NotificationToasts.tsx` entry point, its test hook and its two keys
leave the tree.

**D2. The bell and the Journal are the arrival surfaces.** The bell opens the recent unread rows,
and the Journal lists the same event rows once they resolve or are read. Opening marks events seen;
resolving marks them resolved, so the two counts can differ.

**D3. The Toast and ToastStack primitive stays.** It serves user-initiated feedback (at most three
stacks, 4 s for a success or info message without an action) and the PWA update toast. Removing the
arrival host does not remove the primitive.

## Consequences

- A background notification is quieter: the badge changes and nothing covers the current screen.
- The shell keeps one notification surface per breakpoint: the bell in the top bar at every width,
  and the «Ещё» sheet listing the inbox on the phone.
- `AppShell` no longer subscribes to arrivals, so one state and one effect leave the shell.

## Alternatives

- Keep the arrival toast and add a mute preference. Rejected: the contract names the bell and the
  Journal as the arrival surfaces, and a second surface needs its own mute state.
- Remove the Toast primitive with the arrival host. Rejected: user-initiated feedback and the PWA
  update toast still use it.

## Rollback

Restore `apps/web/src/components/shell/NotificationToasts.tsx`, the arrivals state and handler in
`AppShell`, the two `notifications.toasts.*` keys in both locales, the `.p-notification-toasts` CSS
block and the docs lines with the rest of the diff. No data, migration or API change is involved:
the notification rows and the SSE frames are unchanged, so a rollback restores the toasts without
touching the server.
