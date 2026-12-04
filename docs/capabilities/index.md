# Capability map

What a user or operator can do with Intentra, where it starts in the code, and which test proves
it. `Status` is `delivered` (in the tree, proven), `partial` (works with a documented limit) or
`planned` (specced, not in the tree). A change that alters observable behaviour updates the row in
the same diff; entry points and test paths must exist in the tree, and the docs link is the
operator-facing description.

| Capability | Status | Entry points | Tests | Docs |
| --- | --- | --- | --- | --- |
| Runner releases: one tag builds the `intentra-runner` binary for five targets, publishes archives, checksums and an Ed25519-signed update manifest on GitHub Releases, and ingests the manifest into the control plane | delivered | `.github/workflows/release.yml`; `scripts/release/package.sh`; `scripts/release/manifest.mjs`; `POST /api/admin/releases`; `POST /api/admin/releases/:version/yank` | `pnpm -w test:release` (`scripts/release/release.test.mjs`); `apps/api/test/releases-publish.test.ts`; `packages/contracts/test/release.test.ts` | [`docs/operations/releases.md`](../operations/releases.md) |
| Runner updates: the runner checks the centre, verifies the signature and archive hash, applies only when no job is active and `autoUpdate` is on, restarts, confirms or rolls back; the channel comes from the runner's `[update]` config, the pin and auto-update policy are set only by the runner owner, yank is an admin action behind the release publish token, and the Runners screen shows the state | delivered | `intentra-runner update [--apply]` (`crates/runner/src/main.rs`); update daemon and apply/rollback (`crates/runner-core/src/update/`); `GET /api/runners/update`, `GET /api/runners/update/artifact/:fileName`, `POST /api/runners/update/report`, `PUT /api/runners/:id/update-policy` (`apps/api/src/routes/runner-updates.ts`); `RunnerUpdateCell` (`apps/web/src/components/RunnerUpdateCell.tsx`) | `cargo test -p intentra-runner-core update::`; `cargo test -p intentra-runner --test cli`; `apps/api/test/releases-policy.test.ts`, `release-artifacts.test.ts`, `release-report-policy.test.ts`; `apps/web/src/components/RunnerUpdateCell.test.tsx`; `scripts/release/e2e-update.sh`, `scripts/release/e2e-update.ts` | [`docs/operations/updates.md`](../operations/updates.md) |
| Intent stages: every runner job carries a 90 s lease renewed by the runner heartbeat; the centre renews it while the runner's live connection still claims the job, and a requeued, expired or cancelled job is cancelled on the runner too, so a late heartbeat cannot lose finished work or leave the connection claimed by a job the queue has taken back | delivered | `apps/api/src/orchestrator/service.ts`; `apps/api/src/orchestrator/jobs.ts`; `apps/api/src/orchestrator/hub.ts`; `apps/api/src/orchestrator/ingest.ts` | `apps/api/test/orchestrator.test.ts` (`renews the lease of a job a live runner still holds instead of requeueing it`, `frees a connection that still claims a job the centre has requeued, then re-offers it`, `stops a runner reporting on a job it no longer owns and keeps the connection usable`) | [`docs/architecture/overview.md`](../architecture/overview.md) |
| Intent gates: a spec stage is done only when its own job submitted a spec; a revision may change only the criteria the open findings name (a changed, added or removed unnamed criterion is a mechanical `scope` finding), and a stage that hit its round limit is not a dead end — a human resume gives the stage its next real input (the grill when the card still has open questions, otherwise the spec writer with the open findings) or accepts the spec as written, keeping the open spec findings as `waived`. A review pass decides only after every lens voted (the first `changes` no longer cancels the rest), carries its findings on a changes pass and reopens build only for the tasks those findings cover, and a blocked review resume opens that build rework instead of re-running the reviewers on unchanged bytes | delivered | `apps/api/src/orchestrator/flow.ts`; `apps/api/src/orchestrator/service.ts`; `apps/api/src/orchestrator/jobs.ts`; `apps/api/src/intents/service.ts`; `apps/api/src/routes/intents.ts`; `IntentShellPage` (`apps/web/src/pages/IntentShellPage.tsx`) | `apps/api/test/spec-flow.test.ts` (`rejects a revision that changes or adds a criterion no finding names`, `accepts a revision that changes only the criterion a finding names`); `apps/api/test/orchestrator.test.ts` (`retries a spec job that finishes without submitting a spec`, `reopens the spec writer for a blocked spec_critic stage`, `reopens the grill when a blocked spec_critic card still has open questions`, `accepts a blocked spec as written and continues to the plan`, `waits for every lens of a pass and reworks only the tasks its findings cover`, `collects the findings of every lens before one rework`, `blocks the review stage when the pass is at the round cap`, `reopens build with the review findings when a blocked review is resumed`, `records an approve from one lens while another lens has a blocking finding open`, `falls back to every build task when a finding names no criterion`) | [`docs/architecture/overview.md`](../architecture/overview.md) |
| Stage hand-off: every stage prompt carries the results of the stages before it, and the intake, spec writer and spec critic prompts render the project memory context pack for their stage — the planner revises its own rejected plan with the plan findings, the spec writer revises the previous spec against the current findings, the spec critic re-checks the findings of the round that rejected the previous spec, build sees the review findings, the previous verify report (failed or green), its previous attempt and a human rework reason, review re-checks its carried findings and the previous verify, verify sees the changed files, review verdicts and its previous report, and a requeued job carries the reason it was requeued | delivered | `apps/api/src/orchestrator/prompts.ts`; `apps/api/src/orchestrator/flow.ts`; `apps/api/src/orchestrator/service.ts`; `apps/api/src/prompts/templates.ts` | `apps/api/test/prompts.test.ts`; `apps/api/test/orchestrator.test.ts` (`retries the planner with the plan findings against the plan it submitted`, `waits for every lens of a pass and reworks only the tasks its findings cover`) | [`docs/architecture/overview.md`](../architecture/overview.md) |
| Intent grill: the front office keeps asking until every material question is answered and submits a card with empty `openQuestions`; a card that still has open questions is rejected into the same intake stage (up to three attempts, then a blocked stage a human resumes) and the remaining questions go back to the user. Answers, including a timed-out default applied as a provisional assumption, are carried into the next intake, spec writer and spec critic prompt. The grill runs only after an explicit `POST /api/intents/{id}/start`; until then the intent stays in `draft` and the front office answers the chat in discussion mode | delivered | `apps/api/src/prompts/templates.ts`; `apps/api/src/orchestrator/flow.ts`; `apps/api/src/orchestrator/discussion.ts`; `apps/api/src/intents/service.ts`; `apps/api/src/routes/intents.ts` | `apps/api/test/prompts.test.ts`; `apps/api/test/orchestrator.test.ts` (`sends an intake card with open questions back to the grill and blocks after three attempts`, `reopens the grill when a blocked spec_critic card still has open questions`, `carries a provisional decision from an expired escalation into the spec writer prompt`); `apps/api/test/intents.test.ts`; `apps/api/test/intents-api.test.ts` (`starts the intake stage and cancels the queued discuss job`) | [`docs/architecture/overview.md`](../architecture/overview.md) |
| Intent discussion before start: an intent stays in `draft` with no job and no stage until the human starts it; each pre-start message enqueues at most one stage-less `discuss` job whose summary becomes an assistant message, and a burst drains with one follow-up that answers the newest message; `start` creates the intake stage and cancels queued discuss jobs; `drop` closes the intent as `dropped` with the reason in an accepted decision and the audit and cancels its jobs | delivered | `apps/api/src/orchestrator/discussion.ts`; `apps/api/src/orchestrator/flow.ts`; `apps/api/src/orchestrator/verify.ts`; `apps/api/src/routes/intents.ts`; `apps/api/src/prompts/templates.ts` | `apps/api/test/intents-api.test.ts`; `apps/api/test/orchestrator.test.ts` (`enqueues one stage-less discuss job for one message`, `stores the discuss summary as an assistant message`, `drains a burst of three messages with one follow-up`, `keeps a running discuss reply when the intent starts`); `apps/api/test/prompts.test.ts` (`renders a discussion prompt that answers the chat and submits no card`) | [`docs/architecture/overview.md`](../architecture/overview.md) |
| AI agent team: the instance administrator owns a global catalogue of agents and skills, the orchestrator picks an agent by stage and stack (or review lens) while a build task without a stack keeps the unchanged prompt, the runner loads the selected agent's skills on demand through MCP, and dev agents verify with the linters and the tests their change touches while the full suite, e2e and architecture tests run at verify, and every seeded agent carries `writing-ru` and `writing-en` for prose a human reads | delivered | `packages/contracts/src/agent.ts`, `packages/contracts/src/job.ts` (`agent`, `skills`); `apps/api/src/routes/agents.ts`; `apps/api/src/agents/resolve.ts`, `prompt.ts`, `seed/index.ts`; `apps/api/src/orchestrator/prompts.ts`; `crates/runner-core/src/daemon.rs`; `AgentsPage` (`apps/web/src/pages/AgentsPage.tsx`) | `pnpm --filter @intentra/api exec vitest run agents-admin agents-orchestration agents-seed prompt`; `cargo test -p intentra-runner-core daemon::`; `apps/web/src/pages/AgentsPage.test.tsx`; `apps/api/test/rbac.test.ts`, `apps/api/test/read-models.test.ts` | [`docs/adr/0009-intentra-administrator-and-agent-team.md`](../adr/0009-intentra-administrator-and-agent-team.md) |
| CLI client: one `intentra` binary covers auth, projects, the intent lifecycle, runners, today/search/notifications and memory reads without the web UI, with layered help, a JSON catalogue, an agent guide, a REPL, completions and man pages; device-code login stores a bearer session, and `intentra-runner` is an alias for the `intentra daemon` group | delivered | `crates/runner/src/bin/intentra.rs`; `crates/runner/src/cli/`; `apps/api/src/routes/auth.ts` (device start and poll); `apps/api/src/auth/device-login.ts`; `apps/api/src/auth/rbac.ts` (bearer session) | `cargo test -p intentra-runner --test cli_foundation --test cli_intents --test cli_platform --test cli --test cli_proof`; `apps/api/test/cli-auth.test.ts`; `scripts/cli-e2e.sh`; `pnpm -w test:release` | [`docs/development/cli.md`](../development/cli.md); [`docs/adr/0013-cli-client.md`](../adr/0013-cli-client.md) |


## Web UI capabilities

The product capabilities of the web SPA, one row per capability, each with its own file in this
directory. The map is the shared index between board tasks: the board task that ships a
capability flips its own row to `status: delivered`, names the entry points and tests that exist
at that moment, and later tasks update only their row and file.

Rules:

- Exactly 12 capability ids; every id has a file named after it in this directory.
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
| 12 | `web-agent-team` | status: delivered | `web-agent-team` | [`web-agent-team.md`](web-agent-team.md) |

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
