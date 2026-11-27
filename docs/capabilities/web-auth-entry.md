# web-auth-entry

status: planned
owner: pulse-entry-shell

## What it is

The public entry into the SPA: the landing surface, sign-in through Pocket ID (`/login`),
callback errors (`/auth/error`), `returnTo` handling, `/` redirects and the public 404 surface.

## Current state

`apps/web/src/router.tsx` registers `/login` (LoginPage) and `/auth/error` (AuthErrorPage), and
the authenticated `/` and `/projects` route. There is no public landing layout, no `returnTo`
round-trip and no dedicated 404 surface; the catch-all route shows the authenticated
`NotFoundPage`.

## Done when

`pulse-entry-shell` ships the public entry, mounts the Pulse AppShell, wires `returnTo` and the
redirects, and flips this row to `status: delivered` with the entry points and tests that exist
then.
