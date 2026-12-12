# Control plane: rolling updates

The control plane is the compose project in `infra/compose`:

```
browser → NPM (TLS on the public origin)
        → ingress:${WEB_PORT:-8090}   (nginx, the only published port)
        → web:8080                    (nginx, static SPA + /api proxy)
        → api:8080                    (Fastify, sessions, SSE, runner WSS)
```

`ingress` and `web` resolve their upstream through the Docker DNS (`resolver 127.0.0.11 valid=5s`
plus `zone` and `server ... resolve`), so a new container is picked up without restarting the
proxy. `api` and `web` publish no host ports and have no `container_name`, which is what makes
them rollable.

A plain `docker rollout` doubles a service, waits for the replacement to report healthy and then
removes the old container. That leaves a race: the consuming proxy may still hold only the old
container's address when it disappears, and a request then has no healthy peer to retry to
(observed once on 2026-11-27: a 504 at the old web's removal while ingress held only the old
address). The deploy therefore drains deterministically, after the replacement is healthy:

1. write a runtime config into the consuming proxy that pins the replacement container's address
   (`docker cp`, `nginx -t`, `nginx -s reload`);
2. verify that a real request through that proxy is answered by the pinned address;
3. stop and remove the old container;
4. restore the dynamic `resolver` + `zone` + `server ... resolve` config and reload.

`scripts/rollout.sh` implements that sequence; `scripts/deploy.sh` runs it for `api` (consumer
`web`) and then `web` (consumer `ingress`). `docker-rollout` v0.14 is installed and pinned by
`scripts/install-docker-rollout.sh`, but it has no hook between "healthy" and "removal", so
`deploy.sh` performs the scale-up/health/removal steps itself with the same compose primitives.

Both proxies deliberately omit the upstream `keepalive` and set `proxy_connect_timeout 1s`: a
pooled idle connection to a container that was just removed does not fail cleanly, while a fresh
connect that times out after one second is retried on the resolved healthy peer instead of hanging
the request for the kernel's ARP timeout.

## One-time setup

```bash
scripts/install-docker-rollout.sh
docker rollout --version             # docker-rollout version v0.14
```

The script downloads the `v0.14` file pinned by sha256, installs it into
`/usr/local/lib/docker/cli-plugins` (fallback `~/.docker/cli-plugins`), and updates a user-level
copy if it shadows the system one. Re-running it is safe; it never pipes the download into a
shell.

## First cutover (once)

The old `web` container publishes `8090`; the ingress cannot bind the port until that container
is gone. This is the only step that is not rolling:

```bash
cd infra/compose
set -eu
INTENTRA_GIT_REVISION=$(git rev-parse HEAD) \
  docker compose up -d --no-deps --scale web=1 --build web   # new web, no published ports
INTENTRA_GIT_REVISION=$(git rev-parse HEAD) docker compose up -d --no-deps --build ingress
docker compose ps -a                                            # ingress, api, web healthy
[ "$(docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}}' migrate)" = "migrate exited 0" ]
curl -fsS http://127.0.0.1:8090/healthz                         # ok
```

`--build web` is not optional on the first cutover: the new web image is the one that carries the
runtime `api` resolver. Recreating whatever `intentra-web:local` already points at would keep the
old static upstream, and the first `docker rollout api` would answer `/api` from the removed api
container's address until web was rolled.

The cutover is a one-time topology change: on 2026-11-27 it measured **11.5 s** wall time
(11.15 s of probe samples), because compose recreates the old `web` that published 8090 and only
then starts `ingress` on that port. Later deploys do not pay it.

After the cutover, `docker compose up -d --build` is no longer the deployment path: it recreates
containers in place and drops traffic.

## Deploying an update

```bash
scripts/deploy.sh --check     # preflight only: .env, compose config, docker-rollout; changes nothing
scripts/deploy.sh             # build → migrate → drain-roll api → drain-roll web → recreate ingress → verify
scripts/deploy.sh --no-build  # deploy the images that are already built
```

`scripts/deploy.sh` runs, in order:

1. preflight: `docker compose config --quiet`, `infra/compose/.env` present, `docker rollout`
   available;
2. `docker compose build api web ingress` with `INTENTRA_GIT_REVISION=$(git rev-parse HEAD)`
   (the runtime image carries `org.opencontainers.image.revision`);
3. `docker compose run --rm migrate` — migrations run once, before any new api container serves;
4. `api`: scale to two containers with `docker compose up --no-deps --no-recreate --scale`,
   wait for the new container's healthcheck, pin `web` to its address, verify a real `/api` request
   answers from it, stop and remove the old api, restore `web`'s dynamic config;
5. `web`: the same with `ingress` as the consumer and `/healthz` as the probe;
6. recreate `ingress` from the new image (it publishes the fixed port, so it cannot roll); this is
   the only non-rolling step and is bounded by `stop_grace_period: 2s`;
7. verification with time-bounded requests (`--connect-timeout 2 --max-time 5`):
   `http://127.0.0.1:${WEB_PORT:-8090}/healthz` returns 200, the same origin's `/api/auth/me`
   returns 401 — api answers it through web, so a stale web→api upstream fails the deploy instead
   of passing on web's static `healthz`; every running api, web and ingress container carries the
   deployed revision label; the migrate container is `exited 0`; `docker compose ps -a` is
   printed, and the deployed revision is printed last.

Any failed step exits non-zero. A failed healthcheck removes the new container and leaves the old
one serving. A failed pin or pin verification restores the consumer's dynamic config and removes
the new container before exiting; the old container has not been touched. A deploy refuses a dirty
working tree before building — any tracked change or untracked non-ignored file, because the build
context bakes those bytes into the image while the label stays at HEAD; gitignored files are not
considered. `--check` validates only the static preconditions and changes nothing. A real run (not
`--check`) also requires `ingress` to be running: without it the first cutover was not completed,
and rolling `web` would drop the only publisher of `${WEB_PORT}`.

The consumers are restored to the image's own `nginx.conf` after every drain, and the rollout
fails if the running config still differs (the pinned config is visible as an `X-Upstream`
response header during the drain only).

### Ingress

`ingress` publishes the fixed port, so it is not rolled out; `scripts/deploy.sh` recreates it from
the newly built image at the end of every deploy so that its revision label names the deployed
commit. With `stop_grace_period: 2s` the interruption is sub-second: on 2026-11-27 it cost **2
probe samples per endpoint (0.24 s)** instead of the 10.1 s measured with the default 10 s stop
timeout. To update ingress alone:

```bash
cd infra/compose
INTENTRA_GIT_REVISION=$(git rev-parse HEAD) docker compose build ingress
docker compose up -d --no-deps ingress
```

## Migrations and their lock windows

`docker compose run --rm migrate` runs before the api rollout, so a failed migration leaves the
previous api container serving the previous schema. The migration client (`drizzle-orm`) runs the
pending list inside one transaction, so the first statement that takes an `ACCESS EXCLUSIVE` lock
holds it until the last pending statement commits. Each migration below therefore has a read-only
window: reads and writes on the named tables queue until the transaction ends. Run the migration
against a copy of the production volume first, measure how long it takes, then deploy in the agreed
low-traffic window.

### 0015: the workspace model

0015 creates `workspaces` and `workspace_members`, adds `projects.workspace_id`, backfills it, sets
it `NOT NULL`, adds `users.active_workspace_id`, drops the `project_members` table and recreates it
as a derived view over `projects` and `workspace_members`. The `ALTER TABLE projects` and
`DROP TABLE project_members` take `ACCESS EXCLUSIVE` until commit:

- reads and writes on `projects` wait for the whole file;
- a write that was queued against the old `project_members` table fails once the table becomes a
  view, so a client that still writes membership during the window must retry against the workspace
  routes;
- the backfill of `workspace_members` from `project_members` runs inside the same lock.

The window covers one file, `apps/api/drizzle/0015_keen_fallen_one.sql`; the previous api is the
only client during it. Run the deploy in the low-traffic window, and do not start a second deploy
until the migrate container is `exited 0`.

### 0016: intent scope, one transaction with a `lock_timeout`

0016 is additive and nullable, so the previous api keeps writing while the new api rolls out. It
runs as one transaction and starts with `SET lock_timeout = '10s';`. The first `ALTER TABLE intents`
takes `ACCESS EXCLUSIVE` and holds it until the file's last statement commits, so reads and writes
on `intents` and `decisions` queue for the whole file, and the guarded backfills and the `CREATE
INDEX` builds run inside that held lock.

`SET lock_timeout = '10s';` bounds only the wait for the lock: the migration aborts instead of
queueing behind another holder. The migration client sets `statement_timeout = '0'`, so 0016 adds no
statement timeout and the lock timeout is its only time bound. A failed 0016 rolls back and leaves
the old api on the 0015 schema.

Above one million intents or decisions, or when the measured window is over the agreed budget, run
`apps/api/drizzle/pre/0016_intent_scope_precreate.sql` in `psql` before the deploy. It starts with
`SET lock_timeout = '10s';`, adds the two nullable columns, creates the three indexes with
`CREATE INDEX CONCURRENTLY IF NOT EXISTS` and runs the guarded backfills; `CREATE INDEX CONCURRENTLY`
cannot run inside a transaction, so the block stays outside 0016 and holds no `ACCESS EXCLUSIVE`
lock for the index builds. A failed concurrent build leaves an `INVALID` index behind; drop it with
`DROP INDEX CONCURRENTLY IF EXISTS <name>;` before re-running the block, because the committed block
carries no recovery statements. 0016 repeats the `ADD COLUMN IF NOT EXISTS`, the guarded backfill and
`CREATE INDEX IF NOT EXISTS` statements and skips what the block created. The pre-create narrows the
window but does not remove it: the foreign-key scans and the backfill of rows the previous api wrote
after the block still run under 0016's lock.

### 0017: the contract step

0017 backfills `workspace_id` for rows the previous api wrote during the 0016 window, re-runs the
position-0 `intent_projects` backfill, sets `NOT NULL` on `intents.workspace_id` and
`decisions.workspace_id`, and removes the anchor fallback. A `NOT NULL` change takes the same
`ACCESS EXCLUSIVE` lock, so 0017 inherits the window described above and ships in its own deploy,
after the api rollout that stopped writing null workspace ids.

### 0019: the queue lane

0019 adds `jobs.lane`, its CHECK, `runners.batch_paused_at` and `runners.capacity` with its CHECK,
backfills the lane, validates the lane CHECK and runs `ANALYZE "jobs"`. The first `ALTER TABLE
"jobs"` takes `ACCESS EXCLUSIVE` on `jobs` and holds it until the file commits: the column add, the
CHECK validation and the filtered backfill run inside it. The backfill rewrites only the rows whose
lane changes (`payload->>'kind'` in `intake`, `discuss`), but it still scans every `jobs` row once,
because that filter has no index; the scan is as large as the table even when only some rows
change. Reads and writes on `jobs` queue for the whole file; reads and writes on `runners` queue
while the two `ALTER TABLE "runners"` statements and the capacity CHECK validation run. `ANALYZE
"jobs"` takes only `SHARE UPDATE EXCLUSIVE`. 0019 adds no index: the status prefix is already
covered by `jobs_status_created_idx`, and a btree on (`status`, `lane`, `created_at`, `id`) cannot
express the dispatcher's interactive-first order.

Above 500,000 jobs, or when the measured window is over the agreed budget, run
`apps/api/drizzle/pre/0019_queue_lane_precreate.sql` in `psql` before the deploy. It adds the
column, the `NOT VALID` CHECK and the filtered backfill in autocommit statements, then
`VALIDATE CONSTRAINT`, so the CHECK validation scan runs outside 0019's `ACCESS EXCLUSIVE` block.
0019 repeats the guarded statements and skips what the block created, but its filtered backfill
still scans all of `jobs` once under the lock, so include that scan in the budget for 0019; the
pre-create removes only the validation scan. The pre-create narrows the window but does not remove
it: the `ALTER TABLE` statements still take the lock briefly and rows the previous api writes after
the block still fall under the file's lock until 0019 commits. After the backfill, 0019 runs
`ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_lane_check";`, a no-op when the constraint is already
valid, and it takes `SHARE UPDATE EXCLUSIVE`, which does not block reads or writes. A failed
validation in the pre-create leaves the CHECK `NOT VALID`; it still rejects a bad new row, and
0019's `VALIDATE CONSTRAINT` or a re-run of the block validates it. A failed validation inside 0019
aborts the file and rolls it back.

Roll back the application image first, then `rollback/0019_queue_lane_down.sql`: the previous image
ignores the new columns, so it keeps serving. The rollback loses the lane labels, the pause state
and the persisted capacity.

## Checks after a deployment

Run these with `set -eu`: the `[ ... = ... ]` comparisons exit non-zero on a wrong code or label,
whereas `curl ...; echo ok` always exits 0 and proves nothing.

```bash
set -eu
[ "$(curl -s --connect-timeout 2 --max-time 5 -o /dev/null -w '%{http_code}' <public-url>/healthz)" = 200 ]
[ "$(curl -s --connect-timeout 2 --max-time 5 -o /dev/null -w '%{http_code}' <public-url>/)" = 200 ]
[ "$(curl -s --connect-timeout 2 --max-time 5 -o /dev/null -w '%{http_code}' <public-url>/api/auth/me)" = 401 ]
[ "$(curl -s --connect-timeout 2 --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8090/healthz)" = 200 ]
cd infra/compose
[ "$(docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}}' migrate)" = "migrate exited 0" ]
REV=$(git rev-parse HEAD)
for service in api web ingress; do
  for container in $(docker compose ps -q "$service"); do
    revision=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$container")
    [ "$revision" = "$REV" ]
  done
done
docker compose ps -a
```

`migrate` is a one-shot container: the deploy itself fails on a non-zero migration exit code
(`set -e` and the `docker compose run` exit status), and `ps -a` shows the compose-managed migrate
container's last state.

## Rollback

Images are local and tagged `intentra-<service>:local`; a rollback is a deployment of the
previous revision with the same script:

```bash
git checkout <previous-revision>
scripts/deploy.sh
```

Migrations are forward-only. Rolling the code back across a migration that already ran is a
separate decision: either restore the database from a backup or ship a forward fix. The deploy
script never reverses migrations.

## Limitations

- `ingress` is not rolled out: its published port is fixed. `scripts/deploy.sh` recreates it, which
  is a sub-second interruption, and `stop_grace_period: 2s` caps a stuck shutdown.
- `migrate` runs once, before the rollouts, while the old api container is still serving. The
  schema is migrated first, and the old api keeps querying that newer schema until the api rollout
  removes it after the new container is healthy. Every migration must therefore be
  backward-compatible (expand/contract); a migration that breaks the old code must be split over
  two deploys. The script never rolls the schema back.
- The drain rollouts use `--no-deps`, so they do not restart the one-shot `migrate` service. A
  plain `docker rollout api` on this compose file would restart it through the `depends_on`
  condition; use `scripts/deploy.sh` rather than the plugin for api and web.
- Long-lived connections to the old api (SSE streams on `/api/events`, runner WebSocket on
  `/api/runners/ws`) end when that container is removed; the browser's EventSource and the runner
  reconnect automatically.
- api is rolled before web because web waits for api to be healthy. Do not roll web first.
- There is no registry and no CI deploy: images are built on the host and labelled `local`.
- Keep `ports` and `container_name` off `api` and `web`; the drain rollout scales services and
  refuses such a service.
- The base images are tags (`nginx:1.29-alpine`, `node:24-alpine`), not digests: a rebuild of the
  same revision can bake different base-layer bytes. Pin by digest if that matters.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| deploy refuses the service | `docker compose config` shows `ports` or `container_name` on it; remove them. |
| `could not pin <consumer>` or `did not reach pinned` | the consumer's `nginx -t` failed or the new peer did not answer; the deploy restored the dynamic config and removed the new container. Check `docker compose logs <consumer>`. |
| 502 after a rollout | web or ingress lost the dynamic upstream: `resolver`, `zone` and `server ... resolve` must be present; `nginx -t` in the image. |
| ingress unhealthy | web is not ready yet: `docker compose logs web`, `docker compose logs ingress`. |
| rollout times out waiting for health | new container's own healthcheck fails: `docker compose ps`, container logs; the old containers remain. |
| healthz 200 locally but not from NPM | NPM upstream must point at `:${WEB_PORT:-8090}`; ingress must be running. |
| login loops after a deploy | `PUBLIC_URL`, `OIDC_REDIRECT_URI` and the OIDC client must still match; a revision label check does not cover that. |
