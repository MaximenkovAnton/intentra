# Capability map — web

The product capabilities of the web SPA, one row per capability, each with its own file in this
directory. The map is the shared index between board tasks: the board task that ships a
capability flips its own row to `status: delivered`, names the entry points and tests that exist
at that moment, and later tasks update only their row and file.

Rules:

- Exactly 11 capability ids; every id has a file named after it in this directory.
- A row is `status: delivered` only when every path in its `entry points:` and `tests:` lists
  exists in the repository.
- A row is `status: planned` while the capability has no finished surface; it names the board
  task that owns the remaining work in its `owner:` line. Valid owners are
  `pulse-entry-shell`, `pulse-today-intents`, `pulse-intent-workspace`, `pulse-memory`,
  `pulse-read-models`, `pulse-notifications-inapp`, `pulse-foundation`, `pulse-pwa` and
  `pulse-e2e-hardening`.

| # | Capability | Status | Owner | File |
|---|---|---|---|---|
| 1 | `web-design-system` | status: delivered | `pulse-foundation` | [`web-design-system.md`](web-design-system.md) |
| 2 | `web-auth-entry` | status: delivered | `pulse-entry-shell` | [`web-auth-entry.md`](web-auth-entry.md) |
| 3 | `web-app-shell` | status: delivered | `pulse-entry-shell` | [`web-app-shell.md`](web-app-shell.md) |
| 4 | `web-projects` | status: delivered | `pulse-today-intents` | [`web-projects.md`](web-projects.md) |
| 5 | `web-project-workspace` | status: delivered | `pulse-today-intents` | [`web-project-workspace.md`](web-project-workspace.md) |
| 6 | `web-intent-workspace` | status: delivered | `pulse-intent-workspace` | [`web-intent-workspace.md`](web-intent-workspace.md) |
| 7 | `web-runners` | status: delivered | `pulse-today-intents` | [`web-runners.md`](web-runners.md) |
| 8 | `web-memory` | status: delivered | `pulse-memory` | [`web-memory.md`](web-memory.md) |
| 9 | `web-settings` | status: delivered | `pulse-entry-shell` | [`web-settings.md`](web-settings.md) |
| 10 | `web-notifications` | status: delivered | `pulse-notifications-inapp` | [`web-notifications.md`](web-notifications.md) |
| 11 | `web-pwa` | status: delivered | `pulse-pwa` | [`web-pwa.md`](web-pwa.md) |

## Verification

The web suite and the accessibility evidence are proved by three commands:

- `pnpm -w e2e` — the Playwright suite in `apps/web/e2e` (the three acceptance flows, axe,
  keyboard, live regions, the state matrix, navigation and redirects); the spec table and the
  known gaps are in `docs/development/web-ui.md`.
- `pnpm -w e2e:pwa` — installability, offline reload, update and push on the built
  `infra/compose/Dockerfile.web` image.
- `pnpm --filter @intentra/web exec vitest run src/styles/tokens.test.ts` — the 26-pair AA
  token-contrast gate.

CI runs them in the `web-e2e` job (the contrast gate and `pnpm -w e2e`, uploading
`test-results`/`playwright-report`) and the `web-pwa` job (`pnpm -w e2e:pwa`).

Routes and data sources are documented in
[`docs/development/web-ui.md`](../development/web-ui.md); the design contract and its decisions
are in [`docs/adr/0001-pulse-design-foundation.md`](../adr/0001-pulse-design-foundation.md).
