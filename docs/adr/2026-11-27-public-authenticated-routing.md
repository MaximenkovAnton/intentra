# 2026-11-27: Public and authenticated routing for the Pulse shell

- Status: accepted
- Date: 2026-11-27
- Task: board task `pulse-entry-shell` of task `d8d951bf-e000-47b3-9b8f-df226e7e031e`
- Supersedes: the note in 2026-11-27-pulse-design-foundation.md that no route-level splitting exists yet (its upgrade condition is met here)
- Source contract: [`DESIGN.md`](../../_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md),
  [`EXPERIENCE.md`](../../_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md) and
  [`impl-spec.md`](../../_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/impl-spec.md)

## Context

The SPA had one root layout, `/login` and `/auth/error` as public siblings, a pathless
`authenticated` component that rendered `AuthenticatedLayout` for every other route, `/` rendering
the project list, and the catch-all 404 inside the authenticated group. The guard was a component
effect: no authenticated content could be protected by the route graph itself, the `401` redirect
lost the original path, `/` and `/login` did not move a signed-in visitor, and there was no public
landing. The Pulse foundation shipped tokens, primitives and an unmounted `AppShell` skeleton and
deferred route-level splitting to the first task that mounts it (2026-11-27-pulse-design-foundation.md, upgrade condition).

This ADR records the routing split that lets the public entry and the authenticated product share
one SPA, one design system and one bundle budget.

## Decision

### 1. Exactly two layout branches, auth as a `beforeLoad` condition

`createRootRouteWithContext<{ queryClient }>()` exposes the QueryClient through router context. A
pathless `public` layout renders `PublicLayout` and hosts `/`, `/login`, `/auth/error` and the
public catch-all `/$`. A pathless `authenticated` layout runs an async `beforeLoad` that calls
`ensureQueryData(meQueryOptions)`: a `401` throws `redirect({ to: "/login", search: { returnTo } })`,
any other failure is rethrown to the root `errorComponent`. The authenticated layout renders
`AuthenticatedShell` (the Pulse `AppShell`), so no authenticated page can render before the
session resolves — the guard is a property of the route graph, not a convention each page can
forget.

### 2. `returnTo` is the router's own path, sanitized on both sides

The guard passes `location.href`, which is path + search + hash without the origin, through
`sanitizeReturnTo`: a value that does not start with exactly one `/`, contains `\`, or exceeds 500
characters falls back to `/today`. The login link then carries
`/api/auth/login?redirect=<encoded returnTo>`. The server keeps the final open-redirect decision
(`safeRedirectPath`), so the client rule is stricter, never weaker.

### 3. Public routes eager, authenticated routes lazy

The landing, login, auth-error and 404 surfaces are imported by the router. The authenticated
layout, the shell and every authenticated page are `lazyRouteComponent` dynamic imports, and
`AppShell` is itself a dynamic import inside `AuthenticatedShell`. The entry's recursive static
`imports` therefore contain no shell or authenticated page; `dynamicImports` carry them. This is
The route-splitting upgrade condition of 2026-11-27-pulse-design-foundation.md, met by construction rather than by budget estimate:
the built entry's static graph is measured by `scripts/check-budget.mjs` and the split is checked
by `scripts/route-split.test.mjs` from `dist/.vite/manifest.json`.

### 4. The CSP relaxes `style-src` only

`@radix-ui/react-dialog` mounts `react-remove-scroll`, whose `react-style-singleton` creates a
runtime `<style>` element; the deployed policy was `style-src 'self'`. The overlay primitives
(command palette, «Ещё» sheet, popovers) were therefore blocked in production. The deployed CSP
becomes `style-src 'self' 'unsafe-inline'`, while `script-src` keeps its
`sha256-HRGnYJPEI54GBA4djdeMdG57TegvfRYLUx4VDz8xM7g=` hash and no `'unsafe-inline'`;
`object-src`, `frame-ancestors` and `img-src` are unchanged. Inline styles are a far smaller risk
than inline scripts, and every overlay primitive later tasks need becomes usable.

### 5. Titles, focus and scroll are one seam

Every route carries `staticData.titleKey`; one root `RouteMetadata` component writes
`«{Поверхность} — Intentra»`, and on the intent workspace `«{intent title} — {Поверхность} —
Intentra»` once the intent query resolves. On navigation it moves focus to the surface `h1` (which
carries `tabindex="-1"`). The router is created with `scrollRestoration: true`. The root also owns
the pending screen (`role="status"`, `common.loading`, `pendingMs: 0`) and the boot error screen
(`role="alert"`, `errors.boot`), so a slow session never flashes content and a broken session never
bounces to `/login`.

### 6. The public 404 is public

The catch-all `/$` lives under the public layout: an unknown URL renders the public not-found
surface instead of redirecting to `/login`. The board task listing 404 under the authenticated app
is read as "the surface is reachable from the app too"; an unknown path inside the app is still
the public 404, which is the same screen the product shows.

### 7. Intent scope handoff

`/intents/:id` and its six tab routes are owned here: the index keeps the current intent body
(agreement `740d8668`) and `?office=1` is not built. The intent overview case file and moving the
office chat into the drawer stay with `pulse-intent-workspace`, which depends on this task.
`/today` and `/intents` are honest placeholders owned by `pulse-today-intents`. Old project
intent and memory URLs redirect to the global surfaces with the project preserved, so bookmarks
stay alive during the redesign.

## Consequences

- The public entry renders without session content and the signed-in redirect runs after paint; the
  authenticated first paint makes the same `me` request as before, earlier.
- The entry keeps 144.89 KB gzip of initial JS and 7.46 KB of CSS against the 180/30 KB budget; the
  shell is a 28.83 KB gzip chunk loaded on the first authenticated navigation.
- Radix overlays work in production; the `script-src` hash continues to pin the theme bootstrap.
- Route titles, focus and scroll restoration are inherited by every later screen without per-page
  code; a new page only adds `staticData.titleKey`.
- The route table is the migration contract: old `/projects/:key/intents` and
  `/projects/:key/memory` links redirect, `/intents/:id` deep links survive.

## Alternatives considered

- **Keep the component guard.** Rejected: the guard stays per-component, `returnTo` is
  reconstructed after render and the landing/login duplicate the session check.
- **A separate HTML entry for the landing.** Rejected: a second deployable, duplicated theme and
  i18n bootstrapping, new nginx routes; the contract is one responsive SPA.
- **Native `<dialog>` instead of relaxing `style-src`.** Rejected: it duplicates overlay behaviour
  outside the primitive layer and the next dialog-bearing task reopens the same decision.
- **A module-level QueryClient singleton instead of router context.** Rejected: it hides the
  dependency and makes tests share cache.

## References

- Specification: `.agile/tasks/d8d951bf-e000-47b3-9b8f-df226e7e031e/board-tasks/pulse-entry-shell/spec.md`.
- Design foundation: [`2026-11-27-pulse-design-foundation.md`](2026-11-27-pulse-design-foundation.md).
- Routes and tests: [`docs/development/web-ui.md`](../development/web-ui.md).
- Capability rows: [`web-auth-entry`](../capabilities/web-auth-entry.md),
  [`web-app-shell`](../capabilities/web-app-shell.md), [`web-settings`](../capabilities/web-settings.md).
