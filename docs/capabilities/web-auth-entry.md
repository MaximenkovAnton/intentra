# web-auth-entry

status: delivered
owner: pulse-entry-shell

## What it is

The public entry into the SPA: the landing surface and its product presentation, the closed
registration surface, sign-in through Pocket ID (`/login`), callback errors (`/auth/error`), the
public invitation accept page (`/invite`), the public 404 surface, the `returnTo` round-trip and the
route guard that sends a signed-out visitor to `/login?returnTo=`. `/invite` is registered before
the `/$` catch-all, so the catch-all does not swallow it. The CLI transcript (`/cli`) is an
authenticated root surface in the app shell, not a public route.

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
- `apps/web/src/i18n/cli.ts`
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
The landing is one product screen: the hero with the loop demo, the Pocket ID sign-in CTA and the
three guarantees, followed by the four-step explanation. The hero carries the approved eyebrow,
headline and lead; the four steps form a four-column row on desktop and a stack on phone. It makes
no API call of its own (the existing `GET /api/auth/me` probe of `SignedInRedirect` remains the only
request) and marks the demo as illustrative.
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

`/cli` is an authenticated root surface in the app shell. It shows the four-job transcript:
`intentra work --workspace platform`, `intentra intent show <id>`,
`intentra intent answer <id> --escalation <id> --option <option>` (or `--text`) and
`intentra intent retry <id>`. The transcript shows status words and colours. The command cards
cover create, see, answer, recover, remember, more and machine use; the page also shows the exit
codes and the exact web targets. The page imports no API module and makes no request of its own;
the shell makes the usual session requests. The transcript and cards use the shipped command names
and flags. The page does not add aliases and does not call the API. The copyable examples use
fixed UUID-shaped intent and escalation IDs; the open link points to the same intent and
escalation, and the answer link to the same intent. The lazy page imports its own RU/EN CLI bundle
from `apps/web/src/i18n/cli.ts` and registers it with i18next at load; the main dictionaries do not
carry the CLI strings. A signed-out visitor to `/cli` goes to `/login?returnTo=%2Fcli`.

## Acceptance

The capability ships with AC-1 (the surface proof matrix), AC-3 (the e2e suite) and AC-5 (the
capability and documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
