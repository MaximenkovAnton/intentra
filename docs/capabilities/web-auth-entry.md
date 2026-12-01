# web-auth-entry

status: delivered
owner: pulse-entry-shell

## What it is

The public entry into the SPA: the landing surface and its product presentation, the closed
registration surface, sign-in through Pocket ID (`/login`), callback errors (`/auth/error`), the
public 404 surface, the `returnTo` round-trip and the route guard that sends a signed-out visitor
to `/login?returnTo=`.

## Entry points

entry points:
- `apps/web/src/router.tsx`
- `apps/web/src/components/PublicLayout.tsx`
- `apps/web/src/components/SignedInRedirect.tsx`
- `apps/web/src/components/SessionExpiryRedirect.tsx`
- `apps/web/src/auth/returnTo.ts`
- `apps/web/src/pages/LandingPage.tsx`
- `apps/web/src/components/landing/LandingHero.tsx`
- `apps/web/src/components/landing/IntentDemo.tsx`
- `apps/web/src/components/landing/LandingSections.tsx`
- `apps/web/src/pages/RegistrationPage.tsx`
- `apps/web/src/pages/LoginPage.tsx`
- `apps/web/src/pages/AuthErrorPage.tsx`
- `apps/web/src/pages/NotFoundPage.tsx`
tests:
- `apps/web/src/auth/returnTo.test.ts`
- `apps/web/src/pages/LandingPage.test.tsx`
- `apps/web/src/pages/RegistrationPage.test.tsx`
- `apps/web/src/pages/LoginPage.test.tsx`
- `apps/web/src/pages/AuthErrorPage.test.tsx`
- `apps/web/src/components/SignedInRedirect.test.tsx`
- `apps/web/src/components/SessionExpiryRedirect.test.tsx`
- `apps/web/src/router.test.tsx`
- `apps/web/e2e/landing.spec.ts`
- `apps/web/e2e/smoke.spec.ts`

## Rules

`/` and `/login` render immediately and replace the location with `/overview` for a signed-in user.
The landing is a product presentation with illustrative examples, not a product documentation page:
it makes no API call of its own (the existing `GET /api/auth/me` probe of `SignedInRedirect`
remains the only request) and marks the demo and the ambition examples as illustrative.
`/register` is a public surface of the closed registration: one `h1`, the honest notice, Pocket ID
sign-in and a back link, with no form, no endpoint and no second API call; a signed-in visitor is
sent to `/overview`. An invalid `returnTo` (missing, relative, `//`-prefixed, containing `\`, or
longer than 500 characters) falls back to `/overview`; the server keeps the final open-redirect
decision. The public `/$` catch-all renders the not-found surface without the auth guard.
