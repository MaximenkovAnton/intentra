# Architecture overview

Intentra turns an intent into reviewed, verified code without making a human read internal
documents. A **control plane** (web + API + Postgres) orchestrates the work; a **runner** on the
user's machine executes agent jobs locally. The control plane never receives code, diffs, logs,
transcripts or keys (privacy boundary, spec §3.3).

Status: the v1 slice is implemented. The contracts package, the control plane (OIDC + RBAC,
projects/members, intents and the front office, specs with AC/DoD and the mechanical critic that
asks the user when a contradiction cannot be resolved from decisions or code, the
planner, the orchestrator with jobs/leases/verify/accept, the global agent and skill catalogue
that selects an agent per stage and, for build tasks, per stack, memory, SSE, the RU/EN UI) and
the Rust runner (transport, worktree/git, index, MCP, claims/gates/diff summary,
DSH/generic-CLI/mock adapters) are in the tree. Deployment and operating steps are in
`docs/runbook.md`.

## Components

### Control plane (deployed with Docker)

| Component | Location | Stack | Responsibility |
| --- | --- | --- | --- |
| web | `apps/web` | React 19, Vite 7, TanStack Router/Query, react-i18next (ru/en), CSS tokens | Product front office: identity, projects/members, runners, intents; talks to the API over HTTP/SSE on one origin. |
| ingress | `infra/compose/ingress.conf` | nginx 1.29, Docker DNS resolver | The only published port (`${WEB_PORT:-8090}`); proxies to the web upstream and re-resolves it so a rolled web container is picked up without a restart. |
| api | `apps/api` | Fastify 5, Node 24, TypeScript strict, Zod, Drizzle + `pg`, pino, `openid-client`, SSE | OIDC login/session, RBAC, projects/members/runners; the resting place for orchestration (stages, jobs, leases, retries, budgets), the global agent/skill catalogue with agent selection, memory context API and the WSS runner hub. |
| contracts | `packages/contracts` | Zod, OpenAPI 3.1 via `@asteasolutions/zod-to-openapi`, WS protocol and adapter types | Single source of REST/WS shapes; emits the OpenAPI document consumed by web via `openapi-typescript`. |
| Postgres 18 | external instance | — | Users, sessions, projects, members, runners, and the planned intent/spec/job/finding tables. |

Supporting services are deployed separately and reached by URL, not by this compose file: Pocket
ID (OIDC identity) and FalkorDB + Qdrant + Ollama with bge-m3 (memory).

### Runner (Rust, on the machine with the code)

- `crates/runner-core` — protocol structs shared by centre and runner (hello/heartbeat now, job
  messages later).
- `crates/runner` — the `intentra` CLI: device-code login with a bearer session, projects, the
  intent lifecycle, runners, today/search/notifications, read-only memory and layered help
  (`help`, `schema`, `agent-guide`), a REPL, completions and man pages. The same binary hosts the
  daemon under `intentra daemon register`/`start`/`status`/`doctor`/`mcp`/`update`; the
  `intentra-runner` binary is a compatibility alias that routes to that group.
- Outbound WSS transport with reconnect, job executor, worktrees and git operations, local
  tree-sitter index, MCP stdio server, claim verifier, gate runner, diff summary, and the DSH,
  generic-CLI and mock adapters — see `docs/development/adapters.md`.
- Signed releases and self-update: a `vX.Y.Z` tag builds the binary for five targets and publishes
  an Ed25519-signed update manifest (`.github/workflows/release.yml`); the centre stores the
  manifest and streams the archives, and the runner verifies both signature and SHA-256, applies
  only when no job is active, and rolls back a binary that fails to start. See
  `docs/operations/releases.md` and `docs/operations/updates.md`; the decision is recorded in
  `docs/adr/2026-11-27-runner-releases-and-updates.md`.

## Data flow

1. The browser loads the SPA through the deployment proxy (NPM, TLS), which forwards to
   `ingress`; ingress proxies to web, and web proxies `/api` and `/api/events` to api, so web and
   api share one origin. Both proxies re-resolve their upstream through Docker DNS, and the
   rolling deploy pins the replacement container in the consuming proxy before it removes the
   old one, so traffic never has a removed address as its only peer.
2. Login: web redirects to `/api/auth/login`; api performs OIDC authorization code + PKCE with
   Pocket ID and returns to `/api/auth/callback`; api stores a server-side session and sets an
   httpOnly, Secure, SameSite=Lax cookie. Intentra has no passwords, registration or reset.
3. Authenticated requests carry the session cookie; api resolves the user and the project role
   from `project_members` (`owner`, `editor`, `viewer`). The CLI sends the same session as
   `Authorization: Bearer <token>`: `requireUser` resolves it to the same user, and the web
   cookie and CSRF behaviour are unchanged. The instance-admin flag (`users.is_admin`)
   is not a project role and grants no project access: an instance admin who is not a member is
   treated like any non-member (`403` on project surfaces). The flag only unlocks instance-wide
   administration — the agent and skill catalogue under `/api/admin/*` is guarded by
   `requireAdmin` — and labels the instance profile in the UI.
4. Intent flow: the user creates an intent → api runs stages (`intake`, `spec`, `spec_critic`,
   `plan`, `build`, `review`, `verify`, `accept`) and offers jobs to a runner → the runner
   executes locally with the configured agent runtime. The intake card kind selects the intent
   workflow from the catalog — `delivery`, `quick-fix`, `bugfix`, `project-setup` or `research` —
   and the orchestrator takes each next stage from it: quick-fix omits `spec_critic`, bugfix runs
   `reproduce` before `spec`, project-setup runs `research` before `spec`, and the research
   workflow runs `intake`, `research`, `review` then human acceptance with the dated report
   `docs/research/YYYY-MM-DD-<slug>.md` on the branch, whose summary, changed files and link are
   the only research data the centre stores. The intake stage is a grill: the front
   office keeps asking the user until every material question is answered and submits a card with
   empty `openQuestions`; a card that still has open questions is rejected back into the same
   intake stage (up to three attempts, then a blocked stage a human resumes), so the spec never
   starts on invented answers. The spec critic asks the same way when a contradiction or ambiguity
   cannot be resolved from memory, code or accepted decisions, and an intent may ask as many
   questions as it needs → an answer is an accepted decision; a question the user does not answer
   within the timeout is applied as its default and carried to the next intake, writer and critic
   as a provisional assumption → statuses, findings, verdicts and a content-free diff summary come
   back → the human accepts. The intake, spec writer and spec critic prompts render the project memory context pack as it
   is at that stage, and every stage prompt carries the results of the stages before it: the writer revises the previous spec
   against the current findings and may change only the criteria those findings name (drift is a
   mechanical `scope` finding), the spec critic re-checks the findings of the rejected round, the
   planner revises its rejected plan with the plan findings, build sees the review findings, the
   previous verify report, its previous attempt and a human rework reason, review re-checks its
   carried findings and the previous verify, verify sees the changed files, review verdicts and its
   previous report, and a requeued job carries the reason it was requeued.
   When a job is created,
   the orchestrator selects an agent from the global catalogue by stage — a build task also by its
   plan `stack`, review by an optional `reviewLens` — except a build task whose plan entry has no
   `stack`, which runs with no agent section and the unchanged stage prompt. A matching agent
   section is prepended to the stage prompt and the agent's skill catalogue goes into the payload;
   the runner exposes the catalogue through the MCP tools `skills_list` and `skill_load`, and the
   agent loads the skills the task needs. Dev agents verify their change with the linters and the
   unit/integration tests it touches; the full unit/integration suite, e2e and architecture tests
   run once at `verify`.
   A `draft` intent whose intake
   failed or expired is restarted through `POST /api/intents/{id}/retry`, which enqueues a fresh
   intake stage and job. A job carries a 90 s lease that the runner renews with its heartbeat;
   the centre renews the lease while the runner's live connection still claims the job instead
   of requeueing it, and every job it requeues, expires or cancels is also cancelled on the
   runner. A late heartbeat therefore cannot discard finished work or leave the connection
   claimed by a job the queue has taken back, which would stall every following stage. A spec
   stage is done only when its own job submitted a spec: a job that returns without calling
   `submit_spec` retries instead of running the critic on the old text. A review pass runs one job
   per build task and decides only when the last lens has voted: the first `changes` verdict no
   longer cancels the rest, so one rework sees every blocking finding instead of discovering one
   per cycle. A changes pass carries its findings and reopens build only for the tasks whose plan
   acceptance covers those findings (the other tasks already landed on the branch); a pass with no
   blocking finding closes the findings and goes to verify. When `spec_critic` or `review` reaches
   its round limit the stage becomes `blocked` and the human decides:
   `POST /api/intents/{id}/stages/resume` gives the stage its next real input — the grill when the
   card still has open questions, otherwise the writer with the open findings; a blocked review
   carries its findings and reopens the build with them instead of re-running the reviewers on
   unchanged bytes; the blocked stage closes before the resume audit, so the round budget counts
   the new work. `POST /api/intents/{id}/spec/accept` accepts the spec as written, keeps the open
   spec findings as `waived` and continues to the plan.
5. Privacy: the centre receives intent/spec/AC/findings texts, statuses, metadata
   (path/symbol/blobSha), links and numbers — never file contents, diffs, logs, test output,
   transcripts or keys.

## Deployment shape

`infra/compose/docker-compose.yml` runs four services: `migrate` (one-shot Drizzle migrations),
`api` (Node 24, non-root), `web` (nginx, non-root, static SPA + `/api` proxy) and `ingress`
(nginx, the only published port, `${WEB_PORT:-8090}`). `api` and `web` have no published ports,
so the rolling deploy can replace them one container at a time; the ingress and web configs
resolve their upstream dynamically, and `scripts/deploy.sh` runs migrations, rolls api then web
with a deterministic drain, recreates ingress and verifies the endpoints and the revision
labels. Postgres,
Pocket ID (`infra/idp`) and FalkorDB/Qdrant/Ollama (`infra/memory`) run on their own hosts; the
API reaches them over the network. Host provisioning and addressing are environment-specific and
stay in the operator's private infrastructure repository. CI (`.github/workflows/ci.yml`) runs
the Node gates with a PostgreSQL 18 service and the Rust gates in a separate job.

Self-hosted self-dogfood on the slice: the runner executes build jobs on the machine with the
repository, and only statuses, findings, metadata and a content-free diff summary leave it.

See `docs/development/commands.md` for commands, `docs/capabilities/index.md` for the capability
rows with their entry points and tests, and `AGENTS.md` for coding conventions. The administrator
RBAC change and the agent team are recorded in
[`docs/adr/2026-11-29-intentra-administrator-and-agent-team.md`](../adr/2026-11-29-intentra-administrator-and-agent-team.md).
