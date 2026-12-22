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

Affected e2e checks are part of the gate set. A diff that changes a browser-visible surface, a
mocked API response consumed by a web e2e spec, or an e2e spec also runs `pnpm -w e2e`; a visual
surface or baseline change also runs `pnpm -w e2e:visual`; a PWA asset, service worker, manifest
or push behaviour change also runs `pnpm -w e2e:pwa`. When no such file changes, the affected e2e
set is empty.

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

## Conventions — workflow verification

- Plan ownership: each task owns its DoD files. The DoD files its task verify checks must lie
  inside its task paths and not in a dependency task's paths, otherwise plan validation returns a
  blocking finding. The plan validator rejects a dependent docs, research or tests task when its
  acceptance criteria or DoD cover a dependency's changed behaviour; an independent task or a
  setup-only dependent task stays valid. The planner recommends one reviewer for small docs,
  research and test-authoring tasks; the validator sets no hard reviewer cap.
- Intent verify edits: intent verify may change only the mechanical whitelist, which is files
  produced by a documented project generator command run during verify and files changed by
  resolving a merge conflict. A snapshot or e2e asset counts only when the documented generator
  produced it, and a hand edit is a test edit and is rejected. Any other edit fails verify,
  leaves the intent branch tip unchanged and routes the rejected edit to the owning task; when no
  plan task owns the file, verify fails without task routing and returns the whole plan. A failing
  e2e gate is retried once and both attempts are recorded without changing timeout settings or
  timeout files.
- Origin sync: before intent verify the runner fetches origin/main and merges it into the intent
  branch through the existing resolver; a fetch or merge failure fails verify for retry with no
  fallback to the local base.
- Commit contract: the runner commits the worktree; a job result carries a structured
  `commitMessage`, a non-empty structured message wins over the trimmed summary, and the task
  label is the fallback only when both are blank. Older payloads without the structured field use
  their summary. Every stage prompt requires no git commit and the agent sandbox rejects writes
  to `.git`.
- Worktree setup: the runner prepares `node_modules` from a shared pnpm store outside the
  worktree with `pnpm install --offline --frozen-lockfile`; the store is populated from the
  lockfile by an online install before jobs start, no manual symlink or `/tmp` store copy is
  used, and no `.pnpm-store` enters the commit. A package missing from the store fails with an
  explicit missing-package error and no symlink fallback; refresh the store online from the
  lockfile and retry.
- Gates: the gate cache lives outside the worktree and is not committed. The key is the hash of
  files in the gate's declared input paths, the command, the working directory and the exact
  environment passed to the gate. A passing gate with a matching key is reused, failed gates
  always rerun, and after a tree change only gates whose declared input paths contain a changed
  file plus gates with no declared input paths rerun; a command, directory or environment change
  invalidates that gate. Full intent verify runs independent test packages in parallel with
  isolated ports and databases; the verify report records each package's start and end time, at
  least two packages overlap, no two simultaneously running packages share a port or database,
  and the combined result equals the sequential result.
- Runner concurrency: the default `max_concurrent_jobs` is 3 and the runner advertises it to the
  centre in hello. With the default 20% workspace reservation the centre keeps two batch slots
  and one interactive reserve slot, so two independent task verify jobs of one build pass run at
  once while a dependent task verify waits for its dependency.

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
