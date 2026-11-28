# web-auth-entry

status: delivered
owner: pulse-entry-shell

## What it is

The public entry into the SPA: the landing surface, sign-in through Pocket ID (`/login`),
callback errors (`/auth/error`), the public 404 surface, the `returnTo` round-trip and the route
guard that sends a signed-out visitor to `/login?returnTo=`.

## Entry points

entry points:
- `apps/web/src/router.tsx`
- `apps/web/src/components/PublicLayout.tsx`
- `apps/web/src/components/SignedInRedirect.tsx`
- `apps/web/src/components/SessionExpiryRedirect.tsx`
- `apps/web/src/auth/returnTo.ts`
- `apps/web/src/pages/LandingPage.tsx`
- `apps/web/src/pages/LoginPage.tsx`
- `apps/web/src/pages/AuthErrorPage.tsx`
- `apps/web/src/pages/NotFoundPage.tsx`
tests:
- `apps/web/src/auth/returnTo.test.ts`
- `apps/web/src/pages/LandingPage.test.tsx`
- `apps/web/src/pages/LoginPage.test.tsx`
- `apps/web/src/pages/AuthErrorPage.test.tsx`
- `apps/web/src/components/SignedInRedirect.test.tsx`
- `apps/web/src/components/SessionExpiryRedirect.test.tsx`
- `apps/web/src/router.test.tsx`
- `apps/web/e2e/smoke.spec.ts`

## Rules

`/` and `/login` render immediately and replace the location with `/today` for a signed-in user.
An invalid `returnTo` (missing, relative, `//`-prefixed, containing `\`, or longer than 500
characters) falls back to `/today`; the server keeps the final open-redirect decision. The public
`/$` catch-all renders the not-found surface without the auth guard.
