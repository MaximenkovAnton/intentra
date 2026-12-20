# AGENTS.md

Repository guide for coding agents working on Intentra. Read
[`docs/architecture/overview.md`](docs/architecture/overview.md) for the component map and
[`docs/development/commands.md`](docs/development/commands.md) for the full command list.

## Layout

- `apps/api` — control-plane API: Fastify 5, Node 24, TypeScript strict, Zod, Drizzle + `pg`,
  pino, `openid-client` (OIDC), sessions in Postgres. The project memory study lives in
  `apps/api/src/study` (`sources.ts`, `policy.ts`, `execution.ts`, `claims-client.ts`, `seed.ts`,
  `read-model.ts`, `refresh.ts`) and writes claims through the internal HTTP API with `MEMORY_INTERNAL_TOKEN` and
  `INTERNAL_API_URL`.
- `apps/web` — React 19 SPA: Vite 7, TanStack Router/Query, react-i18next (ru/en), CSS tokens.
- `packages/contracts` — Zod REST schemas, OpenAPI 3.1 generation, WS runner protocol and adapter
  types; consumed by api and web.
- `crates/runner-core` — Rust runner protocol structs shared with the centre; `crates/runner` —
  the `intentra` CLI: device-code login with a bearer session, projects, the intent lifecycle,
  runners, today/search/notifications, read-only memory, help/schema/agent-guide, the REPL,
  completions and man pages. The daemon commands live under
  `intentra daemon register`/`start`/`status`/`doctor`/`mcp`/`update`; `intentra-runner` is a
  compatibility alias that routes to that group.
- `infra/compose` — Dockerfiles, nginx config, `docker-compose.yml`, `.env.example`.
- `fixtures/runner` — JSON fixtures checked by the Rust contract tests; `fixtures/release` — the
  shared update-manifest fixture and the test signing key (test only, never a release key).
- `docs/` — architecture and development docs.

Board/task automation state lives in `.agile/`, which is gitignored and not part of the
repository.

## Commands

Install once with `pnpm install`. The gates that must pass before any change is done:

```bash
pnpm -w typecheck
pnpm -w lint
pnpm -w test
pnpm -w build
cargo fmt --check
cargo clippy -- -D warnings
cargo test
```

Other commands (dev servers, database migrations, OpenAPI, Playwright, Docker Compose) are
documented in `docs/development/commands.md`; use those names instead of inventing new ones.
Releases are cut by `.github/workflows/release.yml` from a `vX.Y.Z` tag and proven by
`pnpm -w test:release`; the runner updates itself through the centre. Read
[`docs/operations/releases.md`](docs/operations/releases.md) and
[`docs/operations/updates.md`](docs/operations/updates.md) before touching either path, and keep
`docs/capabilities/index.md` in the same diff when observable behaviour changes.

## Conventions — TypeScript

- ESM everywhere (`"type": "module"`). `apps/api` and `packages/contracts` compile with NodeNext
  (relative imports need the `.js` extension); `apps/web` uses the Bundler resolver.
- TypeScript is strict with `noUncheckedIndexedAccess`, `verbatimModuleSyntax` and
  `noUnusedLocals`/`noUnusedParameters`. `any` is an ESLint error — use `unknown` plus Zod.
- Use named exports; do not add default exports.
- Validate every boundary with Zod: HTTP request/response bodies, environment configuration, WS
  messages and data crossing trust boundaries. Derive types with `z.infer`.
- HTTP errors use one shape: `{ code, message, details? }`.
- Persistence is Drizzle + `pg`; migrations are generated into git (`apps/api/drizzle`). No
  ad-hoc SQL in route handlers.
- Configuration comes only from validated environment variables. Never commit `.env`, tokens or
  keys; never log them. Application logging is pino (ESLint bans `console` outside tests/scripts).
- Authentication is OIDC only (Pocket ID). Do not add passwords, registration, password reset or
  stored identity-provider credentials.
- Web UI: use CSS tokens for colors, typography and spacing (no raw hex or px for colors/fonts),
  keep RU/EN strings in i18n resources, and preserve accessibility. The mobile web and the PWA
  are first-class targets: every screen ships with full parity between desktop and phone — one
  responsive React app, not a desktop-only app with a separate mobile build, and a screen is not
  done until it works on a phone and in the installed PWA. The service-worker lifecycle, manifest,
  offline shell and install/update surfaces live in `apps/web/src/pwa` and `apps/web/public` and
  are owned by `pulse-pwa`; the push payload handler stays with `pulse-channels`.
- Tests: Vitest; colocate package tests under `test/` (`apps/api/test`,
  `packages/contracts/test`) and Playwright e2e under `apps/web/e2e`. API tests use
  `fastify.inject`; Postgres integration tests use `TEST_DATABASE_URL` and skip when it is unset.
  A test must fail when an auth, RBAC or OIDC validation check regresses.

## Conventions — Rust

- Edition 2024 workspace (`crates/`); `cargo fmt --check` and `cargo clippy -- -D warnings` are
  gates. Keep dependencies minimal, and keep `fixtures/runner` in sync with the serialized
  protocol structs and `fixtures/release/manifest.json` in sync with `UpdateManifest`. The
  release public key in `crates/runner-core/keys/release.pub` is committed; the signing seed is
  only ever a CI secret.

## Conventions — infrastructure

- Containers are non-root (api runs as uid 10001, web and ingress as the `nginx` user); every
  long-running service has a healthcheck. Only `ingress` publishes a host port
  (`${WEB_PORT:-8090}`); `api` and `web` have no `ports` and no `container_name`, because the
  rolling deploy scales and replaces them with `docker compose up --scale`.
- One public origin: ingress proxies to web, web proxies `/api`, `/api/events` and
  `/api/runners/ws` to api. Ingress and web resolve their upstream through Docker DNS
  (`resolver` + `zone` + `server ... resolve`), so a rolled container is picked up without
  restarting the proxy. The deploy pins the new container's address in the consuming proxy
  before it removes the old container, then restores the dynamic config.
- On a live host, updates go through `scripts/deploy.sh` — it builds with
  `INTENTRA_GIT_REVISION=$(git rev-parse HEAD)`, runs migrations once, rolls api then web with a
  deterministic drain (`scripts/rollout.sh`: pin, verify, remove, restore), recreates ingress,
  and verifies the endpoints and the revision label; never use `docker compose up -d --build`
  for an update. `docker-rollout` v0.14 is installed by `scripts/install-docker-rollout.sh`;
  the plugin has no hook between healthy and removal, so `scripts/rollout.sh` implements the
  drain itself. `ingress` publishes the fixed port and its recreate is the only non-rolling
  step (`stop_grace_period: 2s`).
  ([`docs/operations/deploy.md`](docs/operations/deploy.md)).
- Images carry `org.opencontainers.image.revision` = the commit whose bytes the image was built
  from; the deploy refuses a dirty tree so the label stays true.
- No secrets in `docker-compose.yml` or `.env.example`; runtime values come from
  `infra/compose/.env` (gitignored). Never commit `.env`.
- The repository ships only portable deployment assets (`infra/compose`, `infra/memory`).
  Host-specific operations — Proxmox/VM/container provisioning, backup scripts, internal IPs,
  hostnames, CT IDs and cluster conventions — stay local in gitignored paths (`infra/local/`,
  `infra/proxmox/`) or in the operator's private infrastructure repository. Never commit or
  document internal topology here.

## Conventions — documentation

- ADR files are `docs/adr/YYYY-MM-DD-topic.md` with the heading `# YYYY-MM-DD: Topic`. The date
  is the decision date. There are no sequential ADR numbers: two decisions made on one day get
  distinct topic slugs, and a reference uses the file name.

## Commit messages

This rule applies to every Intentra commit created by a lead, teammate, subagent or
board-task stage agent.

- Write the description in English and describe the actual changed code.
- Use the subject `taskId: description` only when a task identifier exists. When the identifier is
  absent, empty or whitespace-only, omit the prefix and the leading colon and use the description
  alone.
- Do not use a pipeline stage name, a task label or `intentra` as the description.
- End every commit message with the exact trailer `Made-by: Intentra`.

The rule applies to new commits only, with no history rewrite. Enforcement uses these agent
instructions and runner code only; no git hook or CI check enforces the rule.

## Git and publication

- `origin` is the canonical GitHub remote; the runner pushes the intent integration branch
  `intentra/<intent>-task` there after every stage merge.
- Feature branches (`feat/*`, `fix/*`) push freely. `main` never takes a direct push: open a pull
  request and merge it as a human. Job branches (`intentra/*--*`) and `*--bt-*` worktree branches
  stay local. Enable the push guard once per clone with `./scripts/install-git-hooks.sh`; the full
  policy is in [`docs/operations/publishing.md`](docs/operations/publishing.md).
