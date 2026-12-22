# Architecture overview

Intentra turns an intent into reviewed, verified code without making a human read internal
documents. A **control plane** (web + API + Postgres) orchestrates the work; a **runner** on the
user's machine executes agent jobs locally. The control plane never receives code, diffs, logs,
transcripts or keys (privacy boundary, spec §3.3).

Status: the v1 slice and the work-type pipelines are implemented. The contracts package, the
control plane (OIDC + RBAC, projects/members, intents and the front office, the discussion from
creation and explicit start before the orchestrator, specs with AC/DoD and the mechanical critic that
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
| Postgres 18 | external instance | — | Users, sessions, workspaces, workspace members, `workspace_invitations`, projects, runners, `intent_projects`, and the intent, decision, spec, job and finding tables. Decisions carry their workspace, and an intent without a project carries `workspace_id` with `project_id` null. |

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
- Commit messages have one boundary per creator. `AGENTS.md` is the agent instruction source for
  lead, teammate, subagent and board-task stage agents: they write an English description of the
  actual change, `taskId: description` when a task identifier exists, the description alone
  otherwise, and the `Made-by: Intentra` trailer. The runner commit-message owner is
  `crates/runner-core/src/git.rs`, where `commit_message` builds the subject, omits an empty task
  identifier prefix, strips legacy `intentra:` prefixes and conflict markers, and adds the
  trailer. `crates/runner-core/src/job.rs` selects the description from the job result change summary
  for leftover agent changes and task merges, the base change summary for base sync, and the resolver
  summary for conflict resolution, with a changed-file or conflicted-file description as the
  fallback. The rule covers new commits only and adds no git hook or CI check.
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
3. Authenticated requests carry the session cookie; api resolves the workspace role from
   `workspace_members` (`owner`, `editor`, `viewer`), and project access is inherited from the
   project's workspace. An intent belongs to one workspace and spans zero or more of its projects
   through `intent_projects`; access resolves from the intent's workspace and, while
   `intents.workspace_id` is null between migrations 0016 and 0017, from the anchor project's
   workspace as a temporary fallback. `project_members` is a read-only derived view over `projects`
   and `workspace_members`, kept for one release: the database rejects every write to it. The
   project member `GET` serves the inherited members from that view; the project member `POST` and
   `DELETE` handlers are removed, so the workspace member routes are the only membership write
   path. The CLI
   sends the same session as `Authorization: Bearer <token>`: `requireUser` resolves it to the
   same user, and the web cookie and CSRF behaviour are unchanged. The instance-admin flag
   (`users.is_admin`) is not a workspace role and grants no project or workspace access without
   membership: an instance admin who is not a member is treated like any non-member (`403` on
   project and workspace surfaces). The flag only unlocks instance-wide administration — the
   agent and skill catalogue under `/api/admin/*` and workspace creation on `POST /api/workspaces`
   are guarded by `requireAdmin` — and labels the instance profile in the UI. On `/api/events`
   without `?project=`, an intent event reaches a member when its project is in the member's
   allowed projects, or, for a project-less event, when its `workspaceId` is in the member's
   allowed workspaces; `?project=` keeps project filtering. Both sets are recomputed from
   `workspace_members` on every event and heartbeat, so a removed member receives no further
   project-less frame.
4. Product reads: the web home reads one workspace-scoped read model,
   `GET /api/workspaces/{key}/work`. One response carries the workspace, its projects, the
   attention cards, the five segment counts, one page of intents, the queue and the system health,
   and the web composes nothing. `GET /api/today` is the CLI read model after this slice: the
   released `intentra` CLI reads it and the web stops calling it. The bell reads a second read
   model, `GET /api/workspaces/{key}/notifications/active`: `activeNotificationGroups` in
   `apps/api/src/read-models/notifications.ts` groups the unresolved rows by intent
   (`intent:<id>`), runner (`runner:<id>`) or loose row (`notification:<id>`), and its `total` is
   the unseen decision count, so it may differ from the Work attention count. A notification push
   carries a derived tag: `intent:<id>` for an intent row, `runner:<id>` for a runner row and
   `digest` for a digest. The decision is recorded in
   [2026-12-12: Work home and the workspace read model](../adr/2026-12-12-work-home-and-read-model.md)
   and [2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
5. Intent lifecycle: a new intent is stored as `draft` and opens one stage-less `discuss` job; it
   has no stage row and writes no user message. The front office reads the last 20 messages and the
   workspace projects, answers in chat, and may ask one batch of structured questions through
   `user-question/ask` (the scope question first while the intent has no project scope, with
   project keys and multi-select). Its reply becomes an assistant intent message. A message or a
   question answer arriving while that job is queued refreshes the job in place; a message arriving
   while it runs drains through one follow-up that answers the newest message. When the scope is
   set and the work is understood the reply ends with a readiness sentence in the human's
   language; the front office does not start the work. `POST /api/intents/{id}/start` cancels the
   queued or offered discuss jobs (a running one finishes and keeps its reply), requires a
   non-empty scope and starts the intake grill as the first stage.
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
   plan, build, review, verify and accept; `quick-fix` omits `spec_critic` and also verifies the
   intent after review; `bugfix` runs `reproduce` before spec; `project-setup` runs `research`
   before spec; the `research` pipeline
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

   A quick-fix intent gets a smaller spec (2-4 ACs and a short body) and its plan stays one task;
   `validatePlan` rejects a split quick-fix plan so the tests and documents stay in the task that
   changes the behaviour.
   The plan validator also enforces task ownership of DoD files: each task owns its DoD files,
   the DoD files its task verify checks must lie inside its task paths and not in a dependency
   task's paths, and a DoD file outside its paths or owned by a dependency task is a blocking
   finding. It rejects a dependent docs, research or tests task when its acceptance criteria or
   DoD cover a dependency's changed behaviour; an independent task or a setup-only dependent task
   stays valid. The planner prompt requires each task to own its DoD tests and forbids needless
   splits, and recommends one reviewer for small docs, research and test-authoring tasks; the
   validator sets no hard reviewer cap.
   The orchestrator takes each next stage from the workflow
   (`apps/api/src/workflows/navigation.ts`), and the human never picks a pipeline.
   Every plan task names a task workflow: `feature-delivery` or `quick-fix` (build then verify),
   `bugfix` (reproduce, build, verify), `test-authoring` (tests, verify), `research` (research) or
   `docs` (docs). `validatePlan` rejects an unknown id, and a task without one reads as
   `feature-delivery`. The build stage runs the stages of each task workflow in order, honours
   `dependsOn` and journals each task stage in a `task_runs` row per build attempt. The task verify
   is light: it runs the linters, the typecheck and the unit tests that cover the changed lines,
   checks the task spec, its DoD rows and security blockers, and does not run the full suite,
   e2e, architecture or database tests. It reports only the DoD rows its acceptance covers; the
   runner lands the branch on the intent branch only when that report passes, and a failing report
   sends only that task back to the stage before verify in its workflow (`tests` for
   test-authoring, `build` otherwise) on the same branch. A task verify does not modify its
   worktree; the runner refuses a task verify that changed it and keeps the branch at the build
   tip. The verify job status is the verdict of that verify, not a transport status: a report with
   no failing gate, no contradicted claim and no failed DoD row closes the job `succeeded` and the
   task run `succeeded`; a report with any of them closes the job `failed`, keeps the report in
   `jobs.result`, marks the task run `failed` and passes the report to the rework build as its
   verify context. A verify job that fails without a report (an agent error, or a merge conflict
   the runner could not resolve) still fails the job and the task run, and reworks the task with
   the error as the note. The rework budget counts the verify rounds of one task inside the
   current build stage: a task is reworked until that stage has seen three failed verifies of it,
   and a human retry starts a fresh build stage with a fresh budget, so a verify of an earlier
   stage never counts.
   The retry of a failed build stage continues the pass instead of restarting every task: it
   reads the latest task run of each task and gives an unfinished task one job at its resume
   point. A task whose latest run succeeded continues with the next stage of its workflow; a
   task whose latest run succeeded at the last stage of its workflow (verify for a code task)
   already merged and gets no job; a failed verify sends the task back to the stage before verify
   on its branch with the failed report; a cancelled stage and a failed work stage resume the same stage on
   the task branch; a task with no journal starts at its first stage. The new build stage has
   its own attempt number and a fresh verify budget, and the review that follows covers every
   task of the failed pass, not only the tasks the retry ran.
   The review stage runs one job per task and reviewer lens (`reviewers`, with
   `reviewLens` as the single-lens fallback) with the code, document or test review variant of its
   workflow. Each review job sees the changed files of its task and the findings its task accepts,
   and the task diff stays the build's diff; a review or verify job does not replace it. The centre
   stores one finding per AC and class in a review pass, so a second lens confirms the first
   record. A task passes only when every lens approves. A changes pass carries its findings,
   reopens the task workflow of the tasks whose acceptance covers the blocking findings filed in
   that pass, and re-reviews only those tasks. Findings carried from an earlier pass do not reopen
   tasks. After the review passes, the intent verify runs once on the merged intent branch. Before
   intent verify the runner fetches origin/main and merges it into the intent branch through the
   existing resolver; an automatic resolver handles a conflicting sync, and a fetch or merge
   failure fails the job for retry before the verifier with no fallback to the local base. The
   intent verify rebuilds the project, runs the full unit and integration suite, e2e and
   architecture tests, and checks every DoD row of the intent and the project expectations. Its
   job status is its verdict. Intent verify may change only the mechanical whitelist: files
   produced by a documented project generator command run during verify and files changed by
   resolving a merge conflict. A snapshot or e2e asset counts only when the documented generator
   produced it; a hand edit is a test edit and is rejected. Any other edit fails verify, leaves the
   intent branch tip unchanged and routes the rejected edit to the owning task; when no plan task
   owns the file, verify fails without task routing and returns the whole plan. A failing e2e gate
   is retried once and both attempts are recorded in the verify report without changing timeout
   settings or timeout files. A passing report commits and merges the verify branch. A rejected
   edit does not commit or merge, and the runner commits the worktree: a job result carries a
   structured `commitMessage`, a non-empty structured message wins over the trimmed summary, and
   the task label is the fallback only when both are blank. Every stage prompt requires no git
   commit and no other git write command, and the agent sandbox rejects writes to `.git`. A failed
   report maps its failed DoD rows to the plan tasks whose acceptance they cover and sends only
   those tasks back to `build` with the report as their verify context; a failed gate or claim
   with no failed DoD row sends the whole plan back. A failure that belongs to a task is reported
   as that task's failed DoD row. An intent verify without a report fails the stage for a human
   retry. Acceptance reads the latest intent verify report; an intent built before the
   split, with no intent verify job, falls back to the latest task verify reports. Every plan task
   and every task job carries the id of the project it serves
   (`PlanTask.projectId`, `JobPayload.projectId`); the planner prompt lists the intent scope
   projects and plan validation rejects a task project outside the scope and a scope project that
   no task serves, while a task without a project falls back to the intent anchor. The dispatcher
   resolves the job's project to its runner group and then to the pinned runner or to the
   automatic set actively bound to that project; a project without an online runner keeps its
   jobs queued and the intent `building`, and a pinned runner that is offline, unbound or revoked
   leaves its group waiting with the reason and the explicit continue-on-auto action, never a
   silent fallback. Acceptance carries the per-project check summary inside `Acceptance.projects`
   and the one accept action refuses with 409 naming every blocked project and its reason, so the
   overall acceptance waits for every project.
   The queue is a product object. Every job carries a lane: `intake` and `discuss` are
   `interactive`, every other stage kind is `batch`. The dispatcher orders front-office
   `discuss` jobs before every other kind of queued job, then by lane (interactive before batch),
   priority, age and id, and offers interactive work whenever a slot is free. An intent with no anchor and
   no scope rows is offered its stage-less discuss job to a runner with an active binding to any
   project of its workspace, and the offer names one such bound project as the job's project key. Batch
   work is offered only while the free slots stay above the reservation
   `reservedSlots(capacity, share) = min(capacity - 1, max(1, floor(capacity × share / 100)))`:
   at least one slot, bounded by the runner, and zero at capacity 1. The share is the workspace
   policy `workspaces.reservedInteractiveShare` (default 20); there is no runner policy. A runner
   owner can pause batch on one runner through `PUT /api/runners/{id}/batch-pause`; running jobs
   finish, only new batch offers stop, and interactive work keeps flowing. The heartbeat that
   renews a job lease also feeds the queue: a runner whose last heartbeat is older than three
   30 s beats is stale, the sweep marks it offline once without requeueing, and dispatch skips
   it. `GET /api/workspaces/{key}/queue` is the read model: per project the queued items with
   their position, lane, reason (`intent_paused`, `no_runner`, `runner_offline`, `batch_paused`,
   `reserved_for_interactive`, `waiting_slot`) and a nullable wait that stays unknown in this
   slice, plus the distinct bound runners with their capacity and reserved slots; the workspace
   total is the sum of its projects and a shared runner is counted once. The read model is
   recomputed on every read, so `queue.updated` SSE events are invalidation signals, not state.
   Every stage job is isolated: the runner checks out the intent branch `intentra/<intent>-task`,
   creates a job branch `intentra/<intent>-task--<task or stage>` from it in its own worktree, and
   when the job succeeds merges that branch back into the intent branch and pushes it. A job
   worktree is cut from a commit, not from a working tree, so uncommitted changes in the workspace
   checkout neither block a job nor reach it, and the job leaves them untouched. The merge
   commit is the job's commit, and a dependent task starts from the intent branch tip that already
   contains the merges of its dependencies, so independent tasks of one build run at the same
   time. A task pipeline merges only at its last stage: the earlier jobs run with
   `mergeOnSuccess: false`, keep their branch and hand it to the next job, which reattaches it
   with `worktreeMode: "resume"` and uses the merge-base with the intent branch as its diff base.
   A merge conflict is resolved automatically before it fails the job: the runner keeps the
   conflicted merge worktree and runs a non-interactive resolver session with the job's runtime and
   model in that worktree. The resolver edits the conflicted files, keeps the intent of both
   branches and removes every conflict marker; the runner then stages the conflicted and tracked
   files, commits the merge in the temporary worktree and pushes the intent branch. The job result
   records the conflict files and that the conflict was resolved. A resolver error, a remaining
   marker or a binary conflict aborts the merge, removes the worktree, leaves both branches
   untouched and fails the job; that failure reworks the task on its branch. Merges of one intent
   are serialized while a resolver works, so two merges cannot check out the intent branch in two
   worktrees at once. A runner that does not advertise `parallelJobs` keeps working on the intent
   branch directly and still gets one job at a time.
   The runner prepares `node_modules` in every job worktree from a shared pnpm store outside the
   worktree with `pnpm install --offline --frozen-lockfile`; the store is populated from the
   lockfile by an online install before jobs start, no manual symlink or `/tmp` store copy is
   used, and no `.pnpm-store` enters the commit. A package missing from the store fails with an
   explicit missing-package error and no symlink fallback; refresh the store online from the
   lockfile and retry.
   Intent status stays coarse and follows the artifact that moved it: the intake card sets
   `clarifying`, the spec `specified`, the critic `critiqued`, the plan `planned`, the build
   `building`, the intent verify `verifying` and the stage before acceptance
   `awaiting_acceptance`; a review pass that approves starts the intent verify, and a passing
   verify moves to `awaiting_acceptance`; the research workflow, which has no verify, moves from
   review straight to acceptance.
   `dropped` is a new terminal status next to `accepted`, `rejected` and `cancelled`, and the web
   lists it under the finished intents.
   An intent carries a priority `low`, `normal`, `high` or `urgent` (default `normal`), set at
   creation and changeable by a project editor: the dispatcher serves the queued jobs of a higher
   intent priority first and breaks ties by `createdAt` then `id`, never preempting an offered or
   running job, and the `GET /api/intents` and `GET /api/today` summaries carry the priority and
   the author.
   The dispatcher keeps up to `maxConcurrentJobs` jobs in flight on one runner connection, but
   only for a runner that advertises `parallelJobs`: every older runner shares one branch between
   jobs and stays at one. The default `max_concurrent_jobs` is 3 and the runner advertises it to
   the centre in hello. With the default 20% workspace reservation the centre keeps two batch
   slots and one interactive reserve slot, so two independent task verify jobs of one build pass
   run at once while a dependent task verify waits for its dependency. It never runs two jobs of
   one intent at the same time when one of them works on the intent branch directly, because that
   branch can only be checked out once; jobs of different intents have separate branches and run
   together.
6. Execution contracts: the intake, spec writer and spec critic prompts render the project memory
   context pack as it is at that stage, and every stage prompt carries the results of the stages
   before it: the writer revises the previous spec against the current findings and may change only
   the criteria those findings name (drift is a mechanical `scope` finding), the spec critic
   re-checks the findings of the rejected round, the
   planner revises its rejected plan with the plan findings, build sees the review findings its task
   accepts, the previous verify report, its previous attempt and a human rework reason, review
   re-checks the previous pass findings its task accepts and the previous verify, the task verify
   sees the changed files, the build links and its previous report, the intent verify sees the plan
   tasks, the merged diff, review results, open findings and its previous report, and a requeued job
   carries the reason it was requeued. The plan prompt names
   the project expectations, not only the tasks: the gates green at accept, the documents the
   delivery owes, the architecture test that holds each boundary and the isolated environment the
   tests need. Build, review and task verify keep one proof per worktree; the task verify runs only
   the light checks, while the intent verify runs the full suite, e2e and architecture tests once
   on the merged branch. The gate cache lives outside the worktree, is not committed and persists
   across verify jobs, retries and runner restarts. Its key is the hash of files in the gate's
   declared input paths, the command, the working directory and the exact environment passed to
   the gate. A passing gate with a matching key is reused without running the command, failed
   gates always rerun, and after a tree change only gates whose declared input paths contain a
   changed file plus gates with no declared input paths rerun; a command, directory or
   passed-environment change invalidates that gate. Full intent verify runs independent test
   packages in parallel with isolated ports and databases; the verify report records each
   package's start and end time, at least two packages overlap, no two simultaneously running
   packages share a port or database, and the combined result equals the sequential result. The
   gate set is `pnpm -w typecheck`, `pnpm -w lint`, `pnpm -w test`, `pnpm -w build`,
   `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test` and the affected e2e checks:
   `pnpm -w e2e` when the diff changes a browser-visible surface, a mocked API response consumed
   by a web e2e spec or an e2e spec; `pnpm -w e2e:visual` when a visual surface or baseline
   changes; `pnpm -w e2e:pwa` when PWA assets, the service worker, the manifest or push behaviour
   changes; the affected e2e set is empty when no such file changes. A command that prints a long
   log goes to a subagent that returns the exit code and the proving lines; a light task verify
   runs its checks directly and does not spawn subagents. The plan and verify check the
   architecture test and the documents the change owes.
   When a job is created, the orchestrator selects an agent from the global catalogue by stage — a
   build task also by its plan `stack`, review by a reviewer lens — except a build task
   whose plan entry has no `stack`, which runs with no agent section and the unchanged stage
   prompt. A matching agent
   section is prepended to the stage prompt and the agent's skill catalogue goes into the payload;
   the runner exposes the catalogue through the MCP tools `skills_list` and `skill_load`, and the
   agent loads the skills the task needs. A skill may declare an HTTPS `sourceUrl`; an administrator
   refreshes its body from that source through `POST /api/admin/skills/{id}/refresh-source`, which
   fetches on the server with private-address, size and time guards and keeps the name and
   description. A research stage returns a study result: the agent calls the MCP tool `submit_study`
   with a summary, source-linked claims and the paths it could not read, or a generic CLI puts the
   same object in the final JSON `study` field. The runner checks the object against the centre's
   `StudyResultSchema` limits (summary, claim, probe, `codeRef` and `missingPaths`) and the
   relative-path rule for `missingPaths`, and requires every `codeRef.path` to be a relative
   existing file inside the job worktree; a study with no claims needs a non-empty reason.
   `finish_job` puts the adapter's study, or the one the report stored, in `job.result.study`.
   Dev agents verify their change with the linters and the unit/integration tests it touches; the
   task verify runs only the light checks, and the full unit/integration suite, e2e and architecture
   tests run once at the intent verify.
   A failed stage has no automated exit: `POST /api/intents/{id}/retry` restarts the latest stage
   when its status is `failed`, creating a new stage of the same kind under the intent row lock,
   and a `draft` intent with no stage at all is retried into its intake stage. A failed build
   stage continues each task at its latest task run instead of starting every task again: a task
   whose verify succeeded is skipped, a failed verify sends the task back to the stage before
   verify with the report, and a crashed or cancelled task stage resumes on its branch. The other
   stages create their full job set again. A `blocked` stage is not retried — the failure block
   resumes it. The retry writes an `intent.retry` audit entry, which resets the round budget of the
   stage kinds that count rounds (`spec_critic`, `review`) exactly like a human resume. A job
   carries a 90 s lease that the runner renews with its heartbeat; the centre renews the lease
   while the runner's live connection still claims the job instead
   of requeueing it, and every job it requeues, expires or cancels is also cancelled on the
   runner. A late heartbeat therefore cannot discard finished work or leave the connection
   claimed by a job the queue has taken back, which would stall every following stage. A spec
   stage is done only when its own job submitted a spec: a job that returns without calling
   `submit_spec` retries instead of running the critic on the old text. A review pass runs one job
   per task (or the single document-review job of a research intent) and decides only when the last
   lens has voted: the first `changes` verdict no longer cancels the rest, so one rework sees every
   blocking finding instead of discovering one per cycle. A changes pass reopens the stage before
   `review`: `build` for an intent with a build stage, only for the tasks whose plan acceptance
   covers the blocking findings of the current pass (the other tasks already landed on the
   branch), and `research` for a research intent, so the report is rewritten with those findings.
   A pass with no blocking finding closes the findings and starts acceptance. The current pass
   alone drives that scope and the build prompts; a carried finding from an earlier pass does not
   reopen a finished task. When `spec_critic` or `review` reaches its round
   limit the stage becomes `blocked` and the human decides:
   `POST /api/intents/{id}/stages/resume` gives the stage its next real input — the grill when the
   card still has open questions, otherwise the writer with the open findings; a blocked review
   carries its findings and reopens the stage before `review` with the findings of its latest
   pass, `build` or `research`, instead of re-running the reviewers on unchanged bytes; the blocked
   stage closes before the resume audit, so the round budget counts
   the new work. `POST /api/intents/{id}/spec/accept` accepts the spec as written, keeps the open
   spec findings as `waived` and continues to the plan.
   A human may also pause a non-terminal intent without cancelling anything:
   `POST /api/intents/{id}/pause` sets the nullable `pausedAt` timestamp, which does not change the
   intent status, and `POST /api/intents/{id}/resume` clears it. While an intent is paused the
   dispatcher offers none of its queued jobs — `nextQueuedJob` skips the intent and the `claimJob`
   update re-checks the pause so an offer cannot overtake it — and every job that was already
   running keeps running and reports as usual. Both actions need the editor role and write an
   `intent.pause`/`intent.resume` audit entry; the intent payloads carry `pausedAt` so the client
   shows the paused state.
7. Privacy: the centre receives intent/spec/AC/findings texts, statuses, metadata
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
the opening front-office turn and the scope question before Start are in
[2026-12-15: Front office starts with the intent](../adr/2026-12-15-front-office-starts-with-the-intent.md);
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
