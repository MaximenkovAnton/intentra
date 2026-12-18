# Architecture overview

Intentra turns an intent into reviewed, verified code without making a human read internal
documents. A **control plane** (web + API + Postgres) orchestrates the work; a **runner** on the
user's machine executes agent jobs locally. The control plane never receives code, diffs, logs,
transcripts or keys (privacy boundary, spec §3.3).

Status: the v1 slice and the work-type pipelines are implemented. The contracts package, the
control plane (OIDC + RBAC, projects/members, intents and the front office, the discussion and
explicit start before the orchestrator, specs with AC/DoD and the mechanical critic that
asks the user when a contradiction cannot be resolved from decisions or code, the
planner, the orchestrator with work-type pipelines, per-task workflows and job
leases/verify/accept, the global agent and skill catalogue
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
| Postgres 18 | external instance | — | Users, sessions, projects, members, runners, and the intent/spec/job/finding tables. |

Supporting services are deployed separately and reached by URL, not by this compose file: Pocket
ID (OIDC identity) and FalkorDB + Qdrant + Ollama with bge-m3 (memory).

### Runner (Rust, on the machine with the code)

- `crates/runner-core` — protocol structs shared by centre and runner (hello/heartbeat and job
  messages).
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
4. Intent lifecycle: a new intent is stored as `draft` and enqueues nothing. Until the human starts
   it, each user message enqueues at most one stage-less `discuss` job; the job reads the last 20
   messages, answers in chat under the front-office prompt and has no stage row, and its reply
   becomes an assistant intent message. A burst of messages drains through one follow-up that
   answers the newest message. `POST /api/intents/{id}/start` cancels the queued discuss jobs (a
   running one finishes and keeps its reply) and starts the intake grill as the first stage.
   `POST /api/intents/{id}/drop` closes the intent as `dropped` with the reason recorded as an
   accepted decision and in the audit, and cancels its active work.
   The intake stage is a grill: the front office asks about the work only where the answer changes
   its scope, cost, priority or the decision to do it, records the card's `kind`, `purpose`,
   `expectedOutcome` and `alternatives`, and submits only when `openQuestions` is empty. A card
   with an empty purpose or expected outcome fails the card schema and is retried with the
   rejection note; at the attempt cap the stage fails and the human retries the draft intent with
   `POST /api/intents/{id}/retry`. A card that still has open questions goes back into the grill
   and, after three attempts, blocks the stage for a human resume
   (`POST /api/intents/{id}/stages/resume`), so the spec never starts on invented answers. An
   answer that shows the work is not needed or should be done
   differently leads to a drop or a restated intent instead of a card. The spec critic asks the
   same way when a contradiction or ambiguity cannot be resolved from memory, code or accepted
   decisions, and an intent may ask as many questions as it needs: an answer is an accepted
   decision; a question the user does not answer within the timeout is applied as its default and
   carried to the next intake, writer and critic as a provisional assumption.
   A workflow is data: `{ id, title, scope, stages }` in `packages/contracts/src/workflow.ts`, with
   the values in `apps/api/src/workflows/catalog.ts`, served by `GET /api/workflows`. The card
   `kind` selects the intent workflow by a static table: `feature` to `delivery`, `bugfix` to
   `bugfix`, `quick-fix` to `quick-fix`, `research` to `research`, `project-setup` to
   `project-setup`, and a missing kind means `feature`. `delivery` runs intake, spec, spec_critic,
   plan, build, review and accept; `quick-fix` omits `spec_critic`; `bugfix` runs
   `reproduce` before spec; `project-setup` runs `research` before spec; the `research` pipeline
   runs intake, research, review and human acceptance, writes the dated report
   `docs/research/YYYY-MM-DD-<slug>.md` on the branch and keeps only its summary, changed files and
   link as `Evidence.research`, and its review stage runs one document-review job on the report.
   The `study` workflow runs research, review and acceptance with no intake. Project creation
   selects it directly rather than through a card kind, so `workflowForIntentKind('research')`
   keeps the `research` workflow with intake. Project creation inserts exactly one study intent
   in `clarifying` status with a prefilled `research` card (`openQuestions: []`) and no
   escalation. When the project has a repository, the seed inserts one `pending` research stage
   and one queued `research` job. The job payload carries the study prompt, shared isolation,
   empty `dependsOn` and `gateCriteria`, a timeout of 3600 seconds, and the resolved research
   agent payload when one exists. The prompt names the project, the repository, the resolved
   source set and the existing claims by key and codeRef path. It tells the agent to read the
   repository structure, README, AGENTS.md, the documentation directory and the key source
   files, to write and verify source-linked claims, to change no file, and to return the study
   result through `submit_study` or a `study` result field. The seed also writes a
   `study_sources` artifact that captures the resolved source set for the run, and execution
   validates every claim against that snapshot rather than a later project edit. A project
   without a repository still returns 201 and inserts a `failed` research stage with the error
   `the project has no repository` and no job. The route publishes `intent.updated`,
   `stage.updated` and, when the job exists, `job.updated` after the transaction commits, and the
   seed writes a `study.create` audit row with the project key and intent id. `apps/api/src/study/seed.ts` exposes
   `createStudyIntent` for the refresh run to reuse. The study modules keep HTTP and Fastify out of
   the policy and execution code. `apps/api/src/study/claims-client.ts` defines
   `StudyClaimsClient` (`create` and `markStale`, each returning the claim or `null` when the store
   skipped a protected claim) and `HttpStudyClaimsClient`: it reads
   `MEMORY_INTERNAL_TOKEN` and `INTERNAL_API_URL` (default `http://127.0.0.1:${PORT}`), posts to
   `/api/internal/memory/claims` and `/api/internal/memory/claims/:id/validate`, maps a 409
   protected-claim conflict to `null`, validates every response with `ClaimSchema`, times out after
   10 s, and throws `StudyClaimsError` with a safe reason on a missing token, 401, another non-2xx
   response or a network error; the token never appears in a message or log.
   `apps/api/src/study/policy.ts` decides whether a claim is protected (verified with `verifiedAt`
   by a verifier other than `study`, no `intentId`, or an intent workflow other than `study`) and
   whether its source is outside the resolved source set or listed in `missingPaths`. The store
   enforces the same guard atomically: `ClaimService.create` inserts with an
   `ON CONFLICT DO NOTHING` guard, locks the existing `(project, key)` row after a conflict and
   rejects a study overwrite of a protected claim, so a protected claim inserted concurrently for
   a key absent from the snapshot is never overwritten; study stale validation locks the claim row
   and rejects a stale mark of a protected claim; skipped writes surface as
   `skippedProtectedKeys` and are not listed as stale. `createStudyIntent` stores the resolved
   source set in a `study_sources` artifact, and `apps/api/src/study/execution.ts` validates the
   result against that snapshot instead of re-reading the mutable project, so a concurrent source
   edit cannot change the set of a queued or running study. It parses `job.result.study` with
   `StudyResultSchema`: a missing or invalid result, a present `reason`, zero claims, a claim path
   outside the source set or a claim path listed in `missingPaths` fails with a reason. It snapshots
   every project claim with `memory.claims.listAll(projectId)` (no 50-row window), resolves the
   claim intent workflows in one query, skips drafts whose key belongs to a protected claim, writes
   every other draft with `studyClaims.create` (an upsert on project and key), and marks every
   unprotected claim that the run did not rewrite and whose `codeRef.path` is outside the set or in
   `missingPaths` stale unless it is already stale, passing the job commit or
   `study:<intentId>` as the run reference. The claim store locks the row and checks protection
   atomically on study create and study stale updates, rejecting a concurrent study overwrite or
   stale mark with 409 once a claim is protected, including a protected claim committed
   concurrently for a key that was absent from the snapshot; the claims client maps that 409 to a
   skipped write, so a claim verified or inserted between the snapshot and the write is skipped
   and reported in skipped protected keys instead of overwritten. It writes a `study` artifact with the summary, written
   keys, skipped protected keys, stale keys, source set, commit and branch. The orchestrator study
   review is deterministic and is the only study review path: `startReview` rejects the study
   workflow and no study review job row is created. After a successful study result it finishes
   the job and research stage, opens a `review` stage, reloads the protected claims and compares
   statement, status, verifiedBy and verifiedAt, reloads the written claims and checks intentId,
   key, statement and a codeRef path inside the set, then finishes the review as succeeded, moves
   the intent to `awaiting_acceptance` and notifies through `notifyVerifyOutcome`. A failed check
   finishes the review as failed with the reason. A failed study result finishes the job and
   research stage as failed with the reason and is not retried; a study job that ends failed fails
   the research stage immediately without a retry, and a requeue fails the stage only when its
   conditional job transition committed, so a finished study result is not failed by a concurrent
   disconnect and a requeue ignores a job that has already finished succeeded. `GET
   /api/projects/{key}/study` returns the study overview: the latest study intent of the project
   ordered by `createdAt` and `id`, its latest stage kind and status ordered by `startedAt`
   descending with nulls last, then `finishedAt` descending with nulls last and `id`, so a later
   review stage is visible and a failed review exposes its reason, the run state, `runnerOnline`,
   the resolved source set and
   `refreshBlockedBy`. The run state is `none`
   without a study intent, `accepted` for an accepted intent, `rejected` for a rejected, dropped
   or cancelled intent, `failed` with the stage error as reason for a failed or blocked stage,
   `awaiting_acceptance` for an intent awaiting acceptance, `waiting_runner` for a pending
   research stage when no runner with status `online` is bound through `project_runners`,
   `researching` for a pending or running research stage, and `reviewing` for a pending or
   running review stage. `refreshBlockedBy` lists every applicable reason in the order
   `no_runner`, `no_source`, `study_running`; `study_running` is true when any study intent of
   the project has a pending or running stage or a queued, offered or running job, and
   `canRefresh` is true only when the list is empty. `POST /api/projects/{key}/study/refresh`
   creates a new study intent over the saved source set for an editor or owner. It locks the
   project row in one transaction, reads the active-state checks and existing claim list through
   the transaction executor (one pooled connection, so parallel refreshes cannot starve the pool),
   re-reads the resolved source set, stores it as the new intent's `study_sources` artifact, and
   answers 409 with `details.reasons` (`no_source` or `study_running`) when the set is empty or a
   study stage is pending or running or a study job is queued, offered or running. Each refresh
   request holds at most one pooled connection. It writes the
   `study.refresh` audit row, returns 201 with the new intent and its overview, and publishes
   `intent.updated`, `stage.updated` and `job.updated` after commit. The project memory page
   resolves the caller's role from `/api/me/context`, renders the latest study run state, the
   current stage and the failed reason, and it invalidates the study overview and memory bundle
   queries on the `intent.updated`, `stage.updated`, `job.updated`, `runner.updated` and
   `memory.updated` events so new state and claims appear without a page reload.
   A project source set is stored in `projects.source_paths` and edited on the project memory
   page through `GET` and `PUT /api/projects/{key}/sources`. A project without a repository
   resolves to an empty set, a project with a repository and no stored set resolves to the whole
   repository, an empty stored array resolves to an empty set, and a non-empty array resolves to
   those sorted paths. A repository file belongs to the set when its path equals a selected file
   path or lies under a selected directory path. A viewer reads the set and the study overview; an
   editor or owner replaces the set. `PUT` validates `UpdateProjectSourcesInputSchema` (relative
   POSIX paths with forward slashes, no parent segment, no backslash and no control character),
   normalizes the paths, stores `null` for the whole repository and a sorted `string[]` otherwise,
   writes the
   `project.sources.update` audit row with the resolved mode and path count, and returns the
   resolved set. The memory page resolves the current user's project role from
   `GET /api/me/context`, so editors and owners keep the study refresh control regardless of the
   member page size.
   The orchestrator takes each next stage from the workflow
   (`apps/api/src/workflows/navigation.ts`), and the human never picks a pipeline.
   Every plan task names a task workflow: `feature-delivery` or `quick-fix` (build then verify),
   `bugfix` (reproduce, build, verify), `test-authoring` (tests, verify), `research` (research) or
   `docs` (docs). `validatePlan` rejects an unknown id, and a task without one reads as
   `feature-delivery`. The build stage runs the stages of each task workflow in order, honours
   `dependsOn` and journals each task stage in a `task_runs` row per build attempt. The verify
   stage of a task runs the full suite, e2e and architecture tests on the task's own branch and
   reports only the DoD rows its acceptance covers; the runner lands the branch on the intent
   branch only when that report passes, and a failing report sends only that task back to build on
   the same branch. The review stage runs one job per task and reviewer lens (`reviewers`, with
   `reviewLens` as the single-lens fallback) with the code, document or test review variant of its
   workflow; a task passes only when every lens approves, and a changes pass carries its findings,
   reopens the task workflow of every task whose acceptance covers them and re-reviews only those
   tasks. Acceptance reads the latest verify report of every task whose workflow has a verify
   stage.
   Every stage job is isolated: the runner checks out the intent branch `intentra/<intent>-task`,
   creates a job branch `intentra/<intent>-task--<task or stage>` from it in its own worktree, and
   when the job succeeds merges that branch back into the intent branch and pushes it. The merge
   commit is the job's commit, and a dependent task starts from the intent branch tip that already
   contains the merges of its dependencies, so independent tasks of one build run at the same
   time. A task pipeline merges only at its last stage: the earlier jobs run with
   `mergeOnSuccess: false`, keep their branch and hand it to the next job, which reattaches it
   with `worktreeMode: "resume"` and uses the merge-base with the intent branch as its diff base.
   A verify that fails to merge (or a merge conflict) reworks that task on its branch. A runner
   that does not advertise `parallelJobs` keeps working on the intent branch directly and still
   gets one job at a time.
   Intent status stays coarse and follows the artifact that moved it: the intake card sets
   `clarifying`, the spec `specified`, the critic `critiqued`, the plan `planned`, the build
   `building`, verify `verifying` (kept for an intent whose old workflow still carried the
   intent-level verify) and the stage before acceptance `awaiting_acceptance`; a review pass that
   approves moves from `building` straight to `awaiting_acceptance`.
   `dropped` is a new terminal status next to `accepted`, `rejected` and `cancelled`, and the web
   lists it under the finished intents.
   An intent carries a priority `low`, `normal`, `high` or `urgent` (default `normal`), set at
   creation and changeable by a project editor: the dispatcher serves the queued jobs of a higher
   intent priority first and breaks ties by `createdAt` then `id`, never preempting an offered or
   running job, and the `GET /api/intents` and `GET /api/today` summaries carry the priority and
   the author.
   The dispatcher keeps up to `maxConcurrentJobs` jobs in flight on one runner connection, but
   only for a runner that advertises `parallelJobs`: every older runner shares one branch between
   jobs and stays at one. It never runs two jobs of one intent at the same time when one of them
   works on the intent branch directly, because that branch can only be checked out once; jobs of
   different intents have separate branches and run together.
5. Execution contracts: the intake, spec writer and spec critic prompts render the project memory
   context pack as it is at that stage, and every stage prompt carries the results of the stages
   before it: the writer revises the previous spec against the current findings and may change only
   the criteria those findings name (drift is a mechanical `scope` finding), the spec critic
   re-checks the findings of the rejected round, the
   planner revises its rejected plan with the plan findings, build sees the review findings, the
   previous verify report, its previous attempt and a human rework reason, review re-checks its
   carried findings and the previous verify, the verify of a task sees the changed files, the
   build links and its previous report, and a requeued job carries the reason it was requeued. The plan prompt names
   the project expectations, not only the tasks: the gates green at accept, the documents the
   delivery owes, the architecture test that holds each boundary and the isolated environment the
   tests need. Build, review and verify keep one proof per worktree (the verify of a task runs the
   full suite once on its branch), send a command that prints a long log to a subagent that returns the exit code and the
   proving lines, and check the architecture test and the documents the change owes.
   When a job is created, the orchestrator selects an agent from the global catalogue by stage — a
   build task also by its plan `stack`, review by a reviewer lens — except a build task
   whose plan entry has no `stack`, which runs with no agent section and the unchanged stage
   prompt. A matching agent
   section is prepended to the stage prompt and the agent's skill catalogue goes into the payload;
   the runner exposes the catalogue through the MCP tools `skills_list` and `skill_load`, and the
   agent loads the skills the task needs. A research stage returns a study result: the agent calls
   the MCP tool `submit_study` with a summary, source-linked claims and the paths it could not
   read, or a generic CLI puts the same object in the final JSON `study` field. The runner checks
   the object against the centre's `StudyResultSchema` limits (summary, claim, probe, `codeRef`
   and `missingPaths`) and the relative-path rule for `missingPaths`, and requires every
   `codeRef.path` to be a relative existing file inside the job worktree; a study with no claims
   needs a non-empty reason. `finish_job` puts the adapter's study, or the one the report stored,
   in `job.result.study`. Dev agents verify their change with the linters and the
   unit/integration tests it touches; the full unit/integration suite, e2e and architecture tests
   run once at the `verify` stage of a task.
   A `draft` intent whose intake
   failed or expired is restarted through `POST /api/intents/{id}/retry`, which enqueues a fresh
   intake stage and job. A job carries a 90 s lease that the runner renews with its heartbeat;
   the centre renews the lease while the runner's live connection still claims the job instead
   of requeueing it, and every job it requeues, expires or cancels is also cancelled on the
   runner. A late heartbeat therefore cannot discard finished work or leave the connection
   claimed by a job the queue has taken back, which would stall every following stage. A spec
   stage is done only when its own job submitted a spec: a job that returns without calling
   `submit_spec` retries instead of running the critic on the old text. A review pass runs one job
   per task (or the single document-review job of a research intent) and decides only when the last
   lens has voted: the first `changes` verdict no longer cancels the rest, so one rework sees every
   blocking finding instead of discovering one per cycle. A changes pass reopens the stage before
   `review`: `build` for an intent with a build stage, only for the tasks whose plan acceptance
   covers the findings (the other tasks already landed on the branch), and `research` for a research
   intent, so the report is rewritten with those findings. A pass with no blocking finding closes
   the findings and starts acceptance. When `spec_critic` or `review` reaches its round
   limit the stage becomes `blocked` and the human decides:
   `POST /api/intents/{id}/stages/resume` gives the stage its next real input — the grill when the
   card still has open questions, otherwise the writer with the open findings; a blocked review
   carries its findings and reopens the stage before `review` with them, `build` or `research`,
   instead of re-running the reviewers on unchanged bytes; the blocked stage closes before the
   resume audit, so the round budget counts
   the new work. `POST /api/intents/{id}/spec/accept` accepts the spec as written, keeps the open
   spec findings as `waived` and continues to the plan.
6. Privacy: the centre receives intent/spec/AC/findings texts, statuses, metadata
   (path/symbol/blobSha), links and numbers — never file contents, diffs, logs, test output,
   transcripts or keys.

## Decision records

A decision is an ADR at `docs/adr/YYYY-MM-DD-topic.md` with the heading `# YYYY-MM-DD: Topic`; the
date is the decision date. There is no shared number, so two decisions made on one day get distinct
topic slugs, and a reference uses the file name. The rule is in `AGENTS.md`, in the agile plugin,
and in the Intentra prompts and agent seeds (`apps/api/src/agents/seed/agents.ts`,
`apps/api/src/orchestrator/prompts.ts`), so a project worked on by Intentra uses it. The work-type
pipelines and the discussion before start are recorded in
[2026-12-05: Orchestrator work-type pipelines](../adr/2026-12-05-orchestrator-work-type-pipelines.md);
the client side of the catalog is in
[2026-12-05: Web workflow catalog](../adr/2026-12-05-web-workflow-catalog.md).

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
