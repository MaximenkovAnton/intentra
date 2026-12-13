# web-auth-entry

status: delivered
owner: pulse-entry-shell

## What it is

The public entry into the SPA: the landing surface and its product presentation, the closed
registration surface, sign-in through Pocket ID (`/login`), callback errors (`/auth/error`), the
public invitation accept page (`/invite`), the public CLI transcript page (`/cli`), the public 404
surface, the `returnTo` round-trip and the route guard that sends a signed-out visitor to
`/login?returnTo=`. `/invite` and `/cli` are registered before the `/$` catch-all, so the catch-all
does not swallow them.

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
- `apps/web/src/pages/InvitePage.tsx`
- `apps/web/src/pages/CliPage.tsx`
- `apps/web/src/pages/NotFoundPage.tsx`
tests:
- `apps/web/src/auth/returnTo.test.ts`
- `apps/web/src/pages/LandingPage.test.tsx`
- `apps/web/src/pages/RegistrationPage.test.tsx`
- `apps/web/src/pages/LoginPage.test.tsx`
- `apps/web/src/pages/AuthErrorPage.test.tsx`
- `apps/web/src/pages/InvitePage.test.tsx`
- `apps/web/src/pages/CliPage.test.tsx`
- `apps/web/src/components/SignedInRedirect.test.tsx`
- `apps/web/src/components/SessionExpiryRedirect.test.tsx`
- `apps/web/src/router.test.tsx`
- `apps/web/e2e/landing.spec.ts`
- `apps/web/e2e/smoke.spec.ts`
- `apps/web/e2e/pulse-invite.spec.ts`
- `apps/web/e2e/pulse-cli.spec.ts`

## Rules

`/` and `/login` render immediately and replace the location with `/work` for a signed-in user.
The landing is a product presentation with illustrative examples, not a product documentation page:
it makes no API call of its own (the existing `GET /api/auth/me` probe of `SignedInRedirect`
remains the only request) and marks the demo and the ambition examples as illustrative.
`/register` is a public surface of the closed registration: one `h1`, the honest notice, Pocket ID
sign-in and a back link, with no form, no endpoint and no second API call; a signed-in visitor is
sent to `/work`. An invalid `returnTo` (missing, relative, `//`-prefixed, containing `\`, or
longer than 500 characters) falls back to `/work`; the server keeps the final open-redirect
decision. The public `/$` catch-all renders the not-found surface without the auth guard.

`/invite` reads the invitation token from `window.location.hash` only. It rejects an empty token or
one longer than 200 characters, stores the token in `sessionStorage["intentra.invite.token"]`,
clears the fragment with `history.replaceState(null, "", "/invite")` and never puts it in
`location.search`, the page text or a log. A `401` from `GET /api/auth/me` redirects to
`/login?returnTo=%2Finvite`; the authenticated visit calls `POST /api/invitations/accept`
`{ token }`, removes the stored token, calls `PATCH /api/me/context { workspaceKey }` and opens
`/work`. A `404` renders the invalid-invitation message, a `403` the wrong-address message and a
`409` the already-a-member message; there is no retry loop.

`/cli` is a static transcript: the four jobs `work`, `open`, `answer` and `retry` plus `runners`,
`memory`, `help`, `--json`, `--no-color`, the exit codes, one copy button per command and the
exact web target. It imports no API module and makes no request.

## Acceptance

The capability ships with AC-1 (the surface proof matrix), AC-3 (the e2e suite) and AC-5 (the
capability and documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
