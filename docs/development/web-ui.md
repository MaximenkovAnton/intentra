# Web UI (React SPA)

The SPA in `apps/web` renders the Intentra control plane: projects, intents, the intent
workspace with its seven tabs, runners, memory and settings. It talks to the API only through
the generated `openapi-fetch` client (`src/api/schema.d.ts`), keeps server state in TanStack
Query and subscribes to `/api/events` for live updates.

Mobile web and the PWA are first-class targets: every screen ships with full parity between
desktop and phone. The Pulse shell switches at 767/768 px (bottom bar instead of sidebar/rail)
and at 1199/1200 px (icon rail instead of the 240 px sidebar).

## Screens and routes

These are the routes registered in `src/router.tsx`:

| Route | Screen | Data |
|---|---|---|
| `/login`, `/auth/error` | Pocket ID sign-in, callback errors | `GET /api/auth/login` redirect, `error` search param |
| `/`, `/projects` | project list and creation | `GET/POST /api/projects` |
| `/projects/:key` | project shell, overview tab | `GET /api/projects/:key` |
| `/projects/:key/members` | project members tab | `GET /api/projects/:key/members` |
| `/projects/:key/settings` | project settings tab | `GET/PATCH /api/projects/:key` |
| `/projects/:key/runners` | project runners tab | `GET /api/runners`, registration-token mutation |
| `/projects/:key/intents` | intent list and creation | `GET/POST /api/projects/:key/intents` |
| `/projects/:key/memory` | project memory search | `GET /api/projects/:key/memory/search` |
| `/intents/:id` (+ `/spec`, `/critic`, `/plan`, `/build`, `/memory`, `/evidence`) | intent workspace, seven tabs | intent detail, spec, findings, plan, jobs, evidence |
| `/runners` | all runners available to the user | `GET /api/runners` |
| `/memory` | memory entry: project list, then per-project search | `GET /api/projects` |
| `/settings` | profile, language, theme | `GET /api/auth/me` |
| `/$` | not-found page | — |

The project subtree is `/projects/:key` plus `members`, `settings`, `runners`, `intents` and
`memory`; the intent subtree is `/intents/:id` plus `spec`, `critic`, `plan`, `build`, `memory`
and `evidence`. The public entry — landing surface, `/` redirects, login `returnTo` — is owned
by the `pulse-entry-shell` board task and is not part of the current router.

## Planned (owner)

These routes are not registered yet; each row names the board task that owns it:

| Route | Surface | Owner |
|---|---|---|
| `/today` | daily pulse read model | `pulse-read-models` |
| `/intents` | intent collection surface | `pulse-today-intents` |
| `/notifications` | in-app notification centre | `pulse-notifications-inapp` |

## Memory

The memory endpoints exist and are wired: the project memory tab calls
`GET /api/projects/:key/memory/search`, and `GET /api/projects/:key/memory/graph` serves the
graph snapshot. The intent Memory tab and the graph view are owned by `pulse-memory`, which
replaces the current notice with the finished surface.

## Roles

Roles come from `GET /api/projects/:key/members` (`owner`, `editor`, `viewer`); organisation
admins are treated as `admin` from `GET /api/auth/me`. `src/auth/permissions.ts` is the single
source of truth: viewers never get mutation controls, editors create intents, answer
escalations, send messages and cancel; owners additionally accept, rework, manage members,
project settings and runner registration tokens; only the runner owner or an admin rotates or
revokes a runner. The API enforces the same rules server-side, so the UI hides controls but
never relies on hiding for authorisation.

## Realtime

`src/api/events.ts` opens `EventSource("/api/events?project=<key>")`, listens to every
contract event type, invalidates the affected query prefixes (`intents*`, `runners`, `memory`)
and reconnects with exponential backoff from 1 s to 30 s, passing the last event id. The stream
is opened once per project shell or intent workspace.

## Diff summary and privacy

The Build tab renders `diffSummary` from the stored job result: file paths, statuses, additions
and deletions, plus branch, commit, PR link and artifact links. It never renders file content,
patches, logs or test output. `src/api/results.ts` parses that unknown JSON defensively and
returns only those fields.

## Limits of this increment

Some screens stay reachable and explain the state where the control plane has no endpoint yet:

- **Chat history.** `POST /api/intents/:id/messages` exists, `GET` is missing: the Office tab
  shows messages sent in the current session (and the API response for each send) and says so.
- **Spec versions.** `GET /api/intents/:id/spec` returns the latest spec only; the Spec tab
  shows its version, status and sha256, not a version history.
- **Settings.** User and organisation management is delegated to Pocket ID per the
  specification; settings shows identity, language and theme only.
- **Artifacts.** There is no artifacts endpoint; diff summary and links are read from
  `job.result`, which is where the runner stores them.
- **AUTH_MODE=dev indicator.** `AUTH_MODE` is server-side only (`apps/api/src/config.ts`):
  `/api/auth/me` exposes no auth mode, so this increment shows no `dev` badge. The mode still
  governs the API login path.

## Tests

- Unit/component (Vitest + Testing Library): `src/router.test.tsx` (auth guard, 401 → `/login`,
  a table that renders every route of this increment, viewer read-only on members/settings/
  runners, evidence errors on Office/Critic), `src/pages/IntentShellPage.test.tsx` (rework only
  while awaiting acceptance, cancel confirmation closes on Escape and traps focus), `src/api/events.test.tsx` (SSE invalidation,
  reconnect, last event id, cleanup), `src/pages/IntentOfficeTab.test.tsx` (escalation options,
  recommendation/default, answer payload, viewer read-only), `src/pages/IntentBuildTab.test.tsx`
  (diff summary files/counts only, gates, links), `src/pages/IntentSpecTab.test.tsx` (AC/DoD/sha,
  not-ready state), `src/auth/permissions.test.ts` and `src/api/results.test.ts` (tables).
  The foundation keeps this page and the capability map truthful through
  `src/docs/docs.test.ts` and `src/docs/capabilities.test.ts`, and the Pulse design contract
  through the token, font, theme, icon, primitive, shell and gallery tests named in
  `docs/capabilities/web-design-system.md`.
- End-to-end (Playwright, mocked API and mocked Pocket ID redirect): `e2e/full-flow.spec.ts`
  covers login → project → intent creation → escalation answer → spec → build diff summary →
  accept, asserts no console errors and no password fields; a second test proves the viewer sees
  no mutation controls. `e2e/smoke.spec.ts` keeps the auth, RU/EN switch and logout smoke.

Commands: `pnpm --filter @intentra/web test`, `pnpm --filter @intentra/web e2e`,
`pnpm --filter @intentra/web build`, and `pnpm --filter @intentra/web budget` (run after `build`)
for the bundle budget gate (`apps/web/scripts/check-budget.mjs`).
