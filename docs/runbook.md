# Runbook: Intentra v1 slice from zero

This is the operational path for the v1 slice: control plane (web + api + Postgres) on one
host, the memory stack (FalkorDB, Qdrant, Ollama) on a second host, Pocket ID on a third, and
the Rust runner on the machine that holds the code. It repeats what the e2e run did; every step
names the command and what a healthy result looks like. Host provisioning itself
(LXC/VM/Proxmox, addresses, storage, backups) is environment-specific: keep it in the
operator's private infrastructure repository, not here.

## 0. Prerequisites

- Node.js 24 and pnpm 11.28.5 (`corepack enable`), Rust stable with `rustfmt`
  and `clippy`, Docker with Compose v2.
- Three reachable hosts — `<control-host>`, `<memory-host>` and `<idp-host>` — either LXC
  containers, VMs or bare metal. Each needs Docker with Compose v2. The memory stack needs
  about 6 GB RAM and 60 GB disk for `bge-m3`, plus `nesting=1` and `keyctl=1` when it runs
  inside a container.
- A PostgreSQL 18 instance on `<postgres-host>` (it can share a host with the control plane).
- The public origin `<public-url>` that web and api share, and HTTPS for Pocket ID (passkeys
  need a secure context; a private CA is acceptable).
- Ports on the host that runs the control-plane compose file and the Playwright server: `8090`
  (ingress origin; web and api are internal), `4173` (Playwright web server) and `5432` for the
  optional local test database.

## 1. PostgreSQL

Create the role, the database and the trigram extension once on the Postgres host:

```bash
psql "postgres://postgres@<postgres-host>:5432/postgres" -c \
  "CREATE ROLE intentra LOGIN PASSWORD '<password>'"
psql "postgres://postgres@<postgres-host>:5432/postgres" -c \
  "CREATE DATABASE intentra OWNER intentra"
psql "postgres://intentra@<postgres-host>:5432/intentra" -c \
  "CREATE EXTENSION IF NOT EXISTS pg_trgm"
```

Re-runs are safe if the role/database exist (use `ALTER ROLE ... PASSWORD` for a
new password). The server must accept the control-plane host (adjust `pg_hba.conf`);
migrations run from the compose `migrate` service.

Backups: schedule a `pg_dump` on the Postgres host. A one-off copy:

```bash
pg_dump -Fc "postgres://intentra@<postgres-host>:5432/intentra" > intentra.dump
```

## 2. Memory host

The repository ships the stack as `infra/memory/docker-compose.yml`; copy it to the host and
start it:

```bash
scp infra/memory/docker-compose.yml infra/memory/.env.example user@<memory-host>:/opt/intentra-memory/
ssh user@<memory-host> 'cd /opt/intentra-memory && cp -n .env.example .env && docker compose up -d'
```

Healthy result: `docker compose ps` in `/opt/intentra-memory` shows healthy `falkordb`, `qdrant`
and `ollama`; `redis-cli ping` answers `PONG`; `ollama list` contains `bge-m3`. Details, ports,
degradation and backup: [`memory.md`](operations/memory.md).

The api reaches the services at the addresses in `FALKORDB_URL`, `QDRANT_URL` and
`OLLAMA_URL` in `infra/compose/.env` (ports 16379, 16333 and 11434 by default).

## 3. Pocket ID host

Copy the portable stack to the IdP host, set `APP_URL` and start it:

```bash
scp -r infra/idp user@<idp-host>:/opt/intentra-idp
ssh user@<idp-host> 'cd /opt/intentra-idp && cp -n .env.example .env && $EDITOR .env && docker compose up -d'
```

Set `APP_URL=https://<idp-public-host>` in that `.env`; the certificate in `certs/` must cover
the name. Then, in a browser that trusts the CA (or the public certificate), open
`https://<idp-public-host>/setup`, create the first account and its passkey, and add the account
to `intentra-admins`. Details and the admin API commands: [`idp.md`](operations/idp.md).

Create the `intentra` OIDC client (confidential, PKCE, redirect `<public-url>/api/auth/callback`)
through the Pocket ID admin API or UI, and put its issuer, client id, secret and redirect into
`infra/compose/.env` (`OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`,
`OIDC_REDIRECT_URI`). With a private CA, copy the certificate to the compose directory:

```bash
cp /path/to/idp-ca.crt infra/compose/idp-ca.crt
```

## 4. Control plane (compose)

```bash
cd infra/compose
cp .env.example .env                  # fill in DATABASE_URL, SESSION_SECRET, memory URLs, OIDC values
docker compose config --quiet         # validate interpolation
../../scripts/install-docker-rollout.sh   # once per host; pinned docker-rollout v0.14
IDP_CA_CERT=./idp-ca.crt docker compose \
  -f docker-compose.yml -f docker-compose.idp-ca.yml up -d --build
docker compose ps -a                  # migrate exited 0; api, web and ingress healthy
```

The published origin is `ingress` (`${WEB_PORT:-8090}`); `api` and `web` publish no host ports.
`docker compose up -d --build` is only the first bring-up. Updates use the rolling path, which
keeps `api` and `web` reachable during the replace:

```bash
../../scripts/deploy.sh --check             # preflight only
../../scripts/deploy.sh                     # build, migrate, drain-roll api and web, recreate ingress, verify
```

Details, the first cutover from the old single-port layout, rollback and limitations:
[`operations/deploy.md`](operations/deploy.md).

Plain-HTTP development runs `NODE_ENV=development`; `production` requires TLS on `PUBLIC_URL`
and an https OIDC issuer. `migrate` applies the Drizzle migrations before `api` starts; `web`
waits for the api healthcheck.

Checks:

```bash
set -eu
[ "$(curl -s --connect-timeout 2 --max-time 5 -o /dev/null -w '%{http_code}' <public-url>/healthz)" = 200 ]
[ "$(curl -s --connect-timeout 2 --max-time 5 -o /dev/null -w '%{http_code}' <public-url>/api/auth/me)" = 401 ]
[ "$(cd infra/compose && docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}}' migrate)" = "migrate exited 0" ]
docker compose exec api node -e \
  "fetch('http://127.0.0.1:8080/healthz').then(r => process.exit(r.ok ? 0 : 1))"
```

Open `<public-url>`, click **Войти через Pocket ID**, sign in with the passkey. The administrator
must land with the instance-admin role (member of `intentra-admins`); the flag unlocks
instance-wide surfaces only, and project data still requires project membership
([2026-11-29-intentra-administrator-and-agent-team.md](adr/2026-11-29-intentra-administrator-and-agent-team.md)). Degraded path: stop the memory
services on the memory host (`docker compose -p intentra-memory stop`) and confirm the UI reports
memory as degraded while intents still work; start them again and the outbox catches up.

## 5. Runner

Build the binary on the machine that holds the code:

```bash
cargo build --release --workspace
```

The DSH child runs its shell tool inside a `workspace-write` sandbox, so the host needs
`bubblewrap` (`apt-get install -y bubblewrap`); without it every shell tool call is refused
with "no sandbox backend is usable" and an agent can only use file tools and the MCP gates.

Create `~/.intentra/config.toml` (see [`development/adapters.md`](development/adapters.md)):

```toml
server_url = "ws://<public-host>/api/runners/ws"
token_path = "~/.intentra/token"
allow_roots = ["/path/to/projects"]
max_concurrent_jobs = 3

[update]
enabled = true
channel = "stable"
check_interval_min = 360

[workspaces]
intentra = "/path/to/intentra"

[runtimes.dsh]
binary = "dsh"
dsh_home = "~/.intentra/dsh"
provider = "deepseek-official"
model = "deepseek-flash"
```

`max_concurrent_jobs` bounds how many jobs the runner works on at once. The default
`max_concurrent_jobs` is 3 and the runner advertises it to the centre in hello. With the default
20% workspace reservation the centre keeps two batch slots and one interactive reserve slot, so
two independent task verify jobs of one build pass run at once while a dependent task verify
waits for its dependency. The centre fills it up to that number when the runner advertises the
isolation capability, and every job runs in its own worktree and branch, so independent build
tasks and review lenses overlap. An explicit value overrides the default; keep it at 1 or 2 when
the machine cannot host several agent sessions at the same time.

The runner commits the worktree; a job result carries a structured `commitMessage`, a non-empty
structured message wins over the trimmed summary, and the task label is the fallback only when
both are blank. Every stage prompt requires no git commit and the agent sandbox rejects writes to
`.git`.

The runner prepares `node_modules` in every job worktree from a shared pnpm store outside the
worktree with `pnpm install --offline --frozen-lockfile`. The store is populated from the lockfile
by an online install before jobs start; no manual symlink or `/tmp` store copy is used, and no
`.pnpm-store` enters the commit. A package missing from the store fails the job with an explicit
missing-package error and no symlink fallback; refresh the store online from the lockfile and
retry.

The gate cache lives outside the worktree, is not committed and persists across verify jobs,
retries and runner restarts. The key is the hash of files in the gate's declared input paths, the
command, the working directory and the exact environment passed to the gate. A passing gate with
a matching key is reused, failed gates always rerun, and after a tree change only gates whose
declared input paths contain a changed file plus gates with no declared input paths rerun; a
command, directory or passed-environment change invalidates that gate.

Full intent verify runs independent test packages in parallel with isolated ports and databases.
The verify report records each package's start and end time, at least two packages overlap, no
two simultaneously running packages share a port or database, and the combined result equals the
sequential result.

The model credential stays on the runner. Two routes work:

- `provider = "deepseek-official"` with `INTENTRA_MODEL_API_KEY` exported in the
  daemon's environment (and inherited by the dsh child);
- `provider = "deepseek-account"` when the host has a signed-in DSH account in
  `~/.dsh/.credentials.yaml`; the key never leaves that credential store.

A turn that fails at the model (missing credential, provider error) fails the job
with that message instead of reporting an empty success. Register with a one-time token from
`POST /api/projects/<key>/runners/registration-token`, then start the daemon:

```bash
./target/release/intentra-runner register --server ws://<public-host>/api/runners/ws \
  --token <one-time-token> --name local
./target/release/intentra-runner doctor
./target/release/intentra-runner start
```

`doctor` reports config/token/git/workspace checks; `start` connects over the
WebSocket and the runner shows **online** in the UI. The centre receives only
metadata (paths, symbol names, blob hashes, statuses, findings, diff summaries)
— never file contents, diffs, logs or keys.

The binary updates itself from the centre by default: after the first `hello` it checks the
releases the centre offers, verifies the Ed25519 manifest signature and the archive SHA-256, and
replaces itself only when no job is active, keeping `intentra-runner.prev` as the backup. A new
binary that fails its self-check or does not confirm is restored from that backup. Check the
current state at any time; `--apply` installs immediately but refuses while the daemon runs:

```bash
./target/release/intentra-runner update
./target/release/intentra-runner update --apply   # daemon stopped
```

`[update] enabled = false` turns the automatic checks off (air-gapped hosts); `channel = "beta"`
subscribes to prereleases; the runner owner can pin a version in the Runners screen (an instance
admin who does not own the runner cannot). Releases are cut from a tag by the release workflow —
see [`operations/releases.md`](operations/releases.md) — and the full update behaviour, rollback
and offline path are in [`operations/updates.md`](operations/updates.md).

## 6. Self-dogfood

1. Sign in, create the project `intentra` bound to the runner workspace.
2. Create the intent **«В списке runners показывать версию и предупреждение при
   несовпадении»**; answer the front office's questions.
3. Run the spec stage; the mechanical spec-critic must approve without a human
   reading the document. If it cannot resolve a contradiction or ambiguity from
   accepted decisions, code or context, it asks the user directly; answer the
   question and the critic continues on the recorded decision.
4. Approve the plan (1–2 build tasks) and let the runner execute them: the
   runner creates a worktree, the DSH adapter edits code and tests, gates run,
   the runner reports status, claims, verdicts and a diff summary.
   Plan validation enforces task ownership of DoD files: each task owns its DoD files, the DoD
   files its task verify checks must lie inside its task paths and not in a dependency task's
   paths, and a DoD file outside its paths or owned by a dependency task is a blocking finding.
   The plan validator rejects a dependent docs, research or tests task when its acceptance
   criteria or DoD cover a dependency's changed behaviour; an independent task or a setup-only
   dependent task stays valid. The planner recommends one reviewer for small docs, research and
   test-authoring tasks; the validator sets no hard reviewer cap.
5. Verify, review (no blocking findings), then accept in the UI. Before intent verify the runner
   fetches origin/main and merges it into the intent branch through the existing resolver; a fetch
   or merge failure fails verify for retry with no fallback to the local base. A pull request that
   conflicts with `origin/main` catches up through the same fetch-and-merge sync before intent
   verify; an unresolved conflict fails verify for retry. Intent verify may
   change only the mechanical whitelist: files produced by a documented project generator command
   run during verify and files changed by resolving a merge conflict. A snapshot or e2e asset
   counts only when the documented generator produced it; a hand edit is a test edit and is
   rejected. Any other edit fails verify, leaves the intent branch tip unchanged and routes the
   rejected edit to the owning task; when no plan task owns the file, verify fails without task
   routing and returns the whole plan. A failing e2e gate is retried once and both attempts are
   recorded without changing timeout settings or timeout files. The episode and
   decisions are written to FalkorDB/Qdrant; the second intent finds them with
   memory search, and a changed file marks the claim stale while the critic
   stops using it.

Evidence of the run (commands, outputs, screenshots) lives in
`.agile/e2e-evidence.md` of the task worktree, which is gitignored.

## 7. Gates

```bash
pnpm -w typecheck && pnpm -w lint && pnpm -w test && pnpm -w build
cargo fmt --check && cargo clippy -- -D warnings && cargo test
pnpm -w e2e
```

The API integration tests run against `TEST_DATABASE_URL` and skip when it is
unset; Playwright runs the mocked suites in `apps/web/e2e`. A diff that changes a browser-visible
surface, a mocked API response consumed by a web e2e spec, or an e2e spec also runs
`pnpm -w e2e`; a visual surface or baseline change also runs `pnpm -w e2e:visual`; a PWA asset,
service worker, manifest or push behaviour change also runs `pnpm -w e2e:pwa`. When no such file
changes, the affected e2e set is empty.

## 8. Restore

| What | How |
| --- | --- |
| Postgres | `pg_restore -d intentra intentra.dump` on the Postgres host, then restart api. |
| Memory host | Restore the host/volume snapshot; the outbox re-indexes missing knowledge after start. |
| Pocket ID host | Restore the host/volume snapshot and keep `/opt/intentra-idp/.env` (the `ENCRYPTION_KEY` decrypts the signing keys). |
| Control plane | Images are rebuilt from the repository; `.env` is the only state. |

Snapshot and backup tooling is host-specific: keep the commands and schedules in the
operator's private infrastructure repository.

## 9. Troubleshooting

| Symptom | Check |
| --- | --- |
| `migrate` exits non-zero | `DATABASE_URL` reachable from the compose network; role owns the database; `pg_trgm` installed. |
| Login loops after Pocket ID | `OIDC_REDIRECT_URI` exactly matches the client callback; `OIDC_ISSUER` equals Pocket ID's `APP_URL`; CA overlay applied. |
| api logs `self-signed certificate` | `IDP_CA_CERT` missing or wrong in the CA overlay. |
| Runner stays offline | `doctor`, `ws://` URL, nginx `/api/runners/ws` upgrade headers, token not expired. |
| Memory degraded | services on the memory host (`docker compose ps`), URLs in `infra/compose/.env`, outbox draining. |
