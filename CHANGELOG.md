# Changelog

All notable changes to Intentra are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.14.0] - 2026-12-22

### Added

- Project study: creating a project starts one study intent over its repository and saved source
  set; a study research job writes source-linked claims through the internal claims API, upserts
  them by project and key, keeps protected claims unchanged, marks claims with missing or
  out-of-set sources stale, and stops at acceptance. `GET`/`PUT /api/projects/{key}/sources`,
  `GET /api/projects/{key}/study` and `POST /api/projects/{key}/study/refresh` serve and refresh
  the state, and the project memory page shows the latest study run and lets an editor or owner
  narrow the source set and refresh it.
- Runner study result: a research job reports a study through `submit_study` or the CLI final JSON
  `study` field. The runner validates it against the study schema limits and the relative
  existing-file rules for `codeRef`, and stores it in `job.result.study`.
- Runner gate cache: the gate cache lives outside the worktree in `.intentra/gate-cache` and is
  not committed. A passing gate result is keyed by the hash of files in its declared input paths,
  the command, the working directory and the environment passed to the gate; a matching pass is
  reused, failed gates rerun, and a tree change reruns only gates with a changed declared input
  path plus gates with no declared input paths.
- Runner parallel test packages: full intent verify runs independent test packages in parallel
  with isolated ports, databases and temporary directories. The report records each package's
  start and end time, no two packages running together share a port or database, and the combined
  result equals the sequential result.
- Runner worktree setup: each job worktree installs `node_modules` from a shared pnpm store
  outside the worktree with `pnpm install --offline --frozen-lockfile`; the store is populated
  from the lockfile before jobs start, no symlink or `.pnpm-store` enters the worktree or commit,
  and a package missing from the store fails the job with an explicit missing-package error.
- Runner default concurrency: the default `max_concurrent_jobs` is 3 and the runner advertises it
  to the centre in hello. With the default 20% workspace reservation the centre keeps two batch
  slots and one interactive reserve slot, so two independent task verify jobs of one build pass
  run at once while a dependent task verify waits for its dependency.

### Changed

- Intent verify: before verify the runner fetches `origin/main` and merges it into the intent
  branch through the existing resolver; a fetch or merge failure fails verify for retry with no
  fallback to the local base. Intent verify may change only the mechanical whitelist, which is
  files produced by a documented project generator and files changed by resolving a merge
  conflict; any other edit fails verify, leaves the intent branch tip unchanged and routes the
  rejected edit to its owning task. A failing e2e gate is retried once and both attempts are
  recorded without changing timeout settings or timeout files.
- The runner commits the worktree from a structured `commitMessage` in the job result: a non-empty
  structured message wins over the trimmed summary, and the task label is the fallback only when
  both are blank.
- Plan validation: each task owns its DoD files; a verify DoD file must lie inside its task paths
  and not in a dependency task's paths, and a dependent docs, research or tests task that covers a
  dependency's changed behaviour is rejected. The planner recommends one reviewer for small docs,
  research and test-authoring tasks.
- Commit messages: every runner commit describes the actual change in English, uses
  `taskId: description` when a task identifier exists or the description alone otherwise, and ends
  with the `Made-by: Intentra` trailer. The contract covers agent commits, clean task merges, base
  syncs and conflict resolutions, and rejects pipeline stage names, task labels and `intentra` as
  the description.

### Fixed

- The runner pushes the intent integration branch `intentra/<intent>-task` to `origin` after each
  stage merge so the human can review and merge it; the pre-push guard allows that branch while
  job branches (`intentra/*--*`) and worktree branches stay local.

## [0.13.1] - 2026-12-18

### Fixed

- The merge resolver waits up to 30 minutes for a large base sync and keeps its reason and the
  full conflicted-file list in the job error; only the git output is shortened.
- Each review job sees only its task's changed files and findings, and a review or verify diff
  report no longer replaces the task diff. The centre stores one finding per acceptance criterion
  and class in a review pass.
- Build prompts receive only the findings their task's acceptance covers, and a blocked review
  resume reopens only the tasks named by the latest pass; findings carried from an earlier pass no
  longer reopen finished tasks.

## [0.13.0] - 2026-12-17

### Changed

- Task verify is light: it runs the linters, the typecheck, the unit tests that cover the changed
  lines, the task compliance and the security blockers, and no longer runs the full suite, e2e or
  architecture tests. A task verify does not modify its worktree.
- The intent workflow verifies the merged branch once after review and before acceptance. The
  runner syncs the intent branch with the workspace base, the verifier rebuilds and runs the full
  unit and integration suite, e2e and architecture tests, checks every DoD row, fixes a cross-task
  integration issue in place when it is safe, or sends the tasks whose DoD rows failed back to
  build with the report as their context. Acceptance reads the intent verify report and keeps the
  task verify fallback for older intents.
- A quick-fix spec aims for 2-4 acceptance criteria and a shorter spec, and its plan prefers one
  task, with the tests and documents inside the task that changes the behaviour.
- The seeded verifier goal and the plan and build prompts describe the light task verify and the
  full intent verify.
- The landing page uses the approved eyebrow, headline, lead and step copy, with four steps in one
  row on desktop and a stack on phone. The desktop live footer shows the current workspace's online
  and offline runner counts. The intent message composer sits inside the open discussion card,
  below the scrolling messages, and spans the card width.

### Fixed

- A failed task verify of a test-authoring task returns to its `tests` stage instead of throwing
  on a hardcoded `build` stage and leaving the intent stuck in `building`.
- A task verify no longer commits its worktree; a verify that changes files fails and leaves the
  branch at the build tip. The repository ignores `.pnpm-store`, and the prompts keep package
  manager caches out of the worktree.
- The intent verify job has a two-hour budget, and a base sync conflict is resolved by the runner
  before the full verify starts.
- Browser Back closes the top dialog or sheet without leaving the route; panels keep their
  `?panel=` history, and a nested confirmation closes before the sheet below it.
- Deleting a workspace removes queued node, point and edge outbox rows and calls the memory
  adapters to delete the FalkorDB nodes and Qdrant points after the commit. Cleanup is best effort
  and the delete still returns 204; graph-edge rows without a project id remain replayable.

## [0.12.0] - 2026-12-16

### Added

- A visual regression gate with 56 Linux baselines for the authenticated and public surfaces; CI
  runs `web-visual` with its own artifacts, and `apps/web/e2e/visual/README.md` documents the
  update flow.
- Workspace memory reads and search: `GET /api/workspaces/{key}/memory` and
  `GET /api/workspaces/{key}/memory/search`, used by the memory surface to read workspace claims
  and decisions and to search across projects. The CLI `memory search --kind` accepts the contract
  kinds `rule` and `fact` and maps them to the stored `trap` and `claim` rows.
- Workspace danger zone: any member can leave through `POST /api/workspaces/{key}/leave`, and an
  owner can delete the workspace through `DELETE /api/workspaces/{key}` with transactional cleanup
  and an audit entry; the last owner gets 409.
- Project health and last activity: project and context read models expose `lastActivityAt` and
  `health` (`onlineRunners`, `totalRunners`, `activeJobs`, `failedChecks`), shown in the project
  list and project header.
- Agents carry a required `role` and a read-only `runs` count from jobs whose payload records the
  agent slug; the admin catalogue shows both, and migration 0022 backfills existing agents.
- An account density preference (`comfortable` or `compact`) through `PATCH /api/auth/me`, cached
  in the browser and synced across devices; migration 0022 adds `users.density` and `agents.role`.
- Acceptance criteria, DoD rows and gate checks carry project ids and keys from the API, and the
  intent panels group by those fields with the plan fallback.

### Changed

- The web UI follows the approved redesign and closes the high, medium and low findings of the UX
  audit across the shell, Work, Intent, projects, runners, memory, settings, agents, CLI and
  landing pages. The work includes the shared workspace switcher, command palette, notification
  grouping and live footer; attention summaries, the composer and queue strip on Work; the
  statement card, batch questions, collapsible conversation, separate composer, execution
  hierarchy, grouped checks and one acceptance decision on the intent screen; workspace memory,
  type filters, the freshness legend and search on memory; project-grouped runners with working,
  free and reserved slots; language, theme, animation and density settings; and a one-page
  landing page.
- The design system updates its tokens, typography, focus treatment, motion rules, dialogs,
  sheets, toasts and overlays, with unit tests for contrast, labels, reflow and motion. The shell
  and the phone layouts add keyboard, focus and read-only fixes for viewers.

### Fixed

- The reply banner, header status, state primary action, batch answers, accept and cancel
  confirmations, memory search and reader states now follow the approved contract on desktop,
  tablet and phone. Labels, touch targets, contrast and reflow regressions are covered by the web
  and accessibility suites.

## [0.11.0] - 2026-12-16

### Added

- Front office starts with the intent: creating an intent opens one stage-less `discuss` job, so
  the assistant answers immediately and can ask a structured batch through `user-question/ask`.
  While the intent has no project scope, the first question is the scope question with project
  keys and multi-select; the detected set is recommended, not preselected. An empty-scope intent's
  discussion job reaches a runner bound to any project of its workspace, the scope answer writes
  the scope and the anchor, and a front-office reply is offered before every other queued job. The
  assistant ends with a readiness sentence when the scope and the work are clear, and never starts
  the work itself. The conversation is a bounded scroll region anchored to the newest message, and
  the viewer's own messages align right without the «это я» badge or an author row. Decisions:
  [2026-12-15-front-office-starts-with-the-intent.md](docs/adr/2026-12-15-front-office-starts-with-the-intent.md).

### Changed

- Runner cards show the runner's working, free and reserved slots from the workspace queue instead
  of one active job. The runner detail lists every visible active job as a link to its intent;
  `RunnerSummary` drops `activeJob` and `RunnerDetail` replaces it with `activeJobs`.

## [0.10.0] - 2026-12-15

### Added

- Modern web guidance in the seeded catalogue: the `react-dev` agent carries the `modern-web-guidance`
  skill, which searches and retrieves GoogleChrome guidance for HTML, CSS, client-side JavaScript,
  accessibility, performance, security and PWA work with the `npx modern-web-guidance@latest`
  command, and its goal requires loading the skill before every HTML, CSS or client-side JavaScript
  change. Source: [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance).
  The built-in catalogue now holds 16 skills.
- External skill sources: a skill carries an optional HTTPS `sourceUrl` and a `sourceUpdatedAt`
  timestamp, shown in the agent team screen; `POST /api/admin/skills/{id}/refresh-source` fetches
  the source on the server, strips its front matter, replaces only the body and records a
  `skill.refresh` audit entry. The fetch is admin-only, uses HTTPS without redirects, blocks
  private DNS results, and caps time and response size. Decisions:
  [2026-12-15-skill-source-refresh.md](docs/adr/2026-12-15-skill-source-refresh.md).

### Fixed

- Retrying a failed build stage continues each task at its latest task run instead of starting
  every task at its first stage. A task whose verify succeeded is skipped because it already
  merged, a task whose next stage never ran resumes that stage on its branch, a failed verify
  sends the task back to build with the failed report, and a crashed work stage resumes on its
  branch. The review after the continued pass covers every task of the failed pass.
- The runner accepts a job when the workspace checkout has uncommitted changes to tracked files.
  The job worktree is created from a commit and the checkout's changes stay untouched, so a
  dirty checkout no longer fails an intent stage with `worktree is dirty`.
- The work read model orders intent scope project keys by their stored position, so attention
  cards do not depend on the database row order.

## [0.9.0] - 2026-12-14

### Added

- Automatic merge conflict resolution: when a finished task branch conflicts with the intent
  branch, the runner keeps the conflicted merge worktree and runs a non-interactive resolver
  session with the job's runtime and model in it. The resolver keeps both sides' behaviour and
  removes the markers; the runner stages the conflicted and tracked files, commits the merge,
  pushes the intent branch and records the conflict files in the job result. A resolver error,
  a remaining marker or a binary conflict aborts the merge, leaves both branches untouched and
  fails the job with the conflicted files in the error. Decisions:
  [2026-12-14-automatic-merge-conflict-resolution.md](docs/adr/2026-12-14-automatic-merge-conflict-resolution.md).

## [0.8.0] - 2026-12-13

### Added

- Intent scope: an intent belongs to one workspace and spans zero or more of its projects through
  `intent_projects`. One create stores the ordered scope, and the anchor project is optional
  (`projectId: null`, `projects: []`). Detail, list, today, overview, notifications, search, memory
  and SSE carry the workspace id, the workspace key and the ordered project list, and the assistant
  asks the scope question first. `POST /api/workspaces/{key}/intents` creates a workspace intent;
  the kept `POST /api/projects/{key}/intents` seeds the path project. A start answers `400
  VALIDATION` when the intent has neither an anchor nor a scope row. Decisions:
  [2026-12-10-intent-scope-and-workspace-settings.md](docs/adr/2026-12-10-intent-scope-and-workspace-settings.md).
- Workspace settings and invitations: the owner edits the name, the key and
  `reservedInteractiveShare`; a key collision answers `409` and an out-of-range share answers `400`.
  Invitations live in `workspace_invitations`: email-bound or link, single use, stored as
  `sha256(token)`, valid for 7 days. The raw token travels only in the accept body and in the
  emailed `/invite#<token>` fragment.
- Workspace member routes: `PATCH` and `DELETE /api/workspaces/{key}/members/{userId}` change and
  remove a membership with the last-owner guard. The project member `GET` keeps reading the derived
  `project_members` view as the inherited list; the project member `POST` and `DELETE` handlers are
  removed, so no project-level membership write exists.
- Runner binding sync: on every hello the centre binds the project keys the runner declares where
  its owner keeps editor or owner, marks a missing key stale in `project_runners.stale_at`, clears
  the mark when the key returns, deletes the row on lost access and writes no binding at
  registration. The dispatcher reads the active bindings at offer time, so a demoted owner stops
  receiving offers at once.
- Batched questions and the runner protocol: one intake round asks every material question in one
  `user-question/ask` call with the scope question first, and migration 0017 stores the batch on
  `escalations` (nullable `batch_id` and `kind`, `position`, one-question backfill).
  `POST /api/intents/{id}/answers` stores one decision per question, writes the scope
  `projectKeys` in the same transaction and rejects a partial batch; the kept
  `POST /api/intents/{id}/answer` answers one open row and stays `deprecated`. The wire carries
  `batchId`/`questions`/`answers` at `PROTOCOL_VERSION = 1`, a released runner's single-question
  path keeps working, the DSH host keys pending by `batchId`, and SSE publishes
  `question.batch_created`/`question.batch_answered`. Decisions:
  [2026-12-11-batched-questions-and-runner-protocol.md](docs/adr/2026-12-11-batched-questions-and-runner-protocol.md).
- Queue, interactive lane and batch pause: every job stores its lane (`batch` or `interactive`,
  written by one mapper), a capacity above 1 reserves interactive slots by the D6 formula from the
  workspace `reservedInteractiveShare`, and batch offers fill only the unreserved slots.
  `PUT /api/runners/{id}/batch-pause` pauses new batch offers for the runner owner while
  interactive work keeps flowing, and `GET /api/workspaces/{key}/queue` returns the per-project
  queue with position, reason, lane and `wait: null`, plus the bound runners and the workspace
  total. SSE publishes `queue.updated`. Decisions:
  [2026-12-12-queue-lane-and-read-model.md](docs/adr/2026-12-12-queue-lane-and-read-model.md).
- Work home: `/work` is the workspace-scoped home with one composer, five segments with server
  counts, the project filter, the attention cards with exact targets, the queue strip and system
  health. `GET /api/workspaces/{key}/work` is the one read model, `/api/today` stays the CLI read
  model, the bell and search are workspace-scoped, and `/overview`, `/today` and `/intents`
  redirect to `/work`. Decisions:
  [2026-12-12-work-home-and-read-model.md](docs/adr/2026-12-12-work-home-and-read-model.md).
- Remaining surfaces: `/workspace` composes the workspace name, key and `reservedInteractiveShare`
  edits, the member and invitation blocks and the project list, and the invite sheet returns the
  link without rendering the token. The public `/invite` page takes the token only from the link
  fragment and `sessionStorage["intentra.invite.token"]`, clears the fragment and survives the
  `returnTo` login round-trip. The public `/cli` page is a static transcript of the four jobs and
  the CLI flags. The project member `POST` and `DELETE` handlers and their web controls are
  removed; project access is the inherited workspace membership and
  `GET /api/projects/{key}/members` stays as the read-only list. The runner surface adds the
  capacity hero, the per-project queue table, the owner-only batch pause and the active and stale
  bindings, the memory surface adds `?workspace=`, and the time zone becomes a searchable
  `Combobox`. Decisions:
  [2026-12-12-remaining-surfaces-and-proof.md](docs/adr/2026-12-12-remaining-surfaces-and-proof.md).
- Project filter and keyboard help: `GET /api/me/context` carries `counts.openIntents`, the
  non-terminal intents of a project, and the `Есть открытые интенты` filter selects on it, so a
  project whose intents are all terminal no longer matches. `/settings` gains the persisted
  «Сочетания клавиш» switch and `?` opens the shortcuts help; off disables the single-letter `/`
  and `?` globally, while `Cmd/Ctrl+K` stays. Decisions:
  [2026-12-12-remaining-surfaces-and-proof.md](docs/adr/2026-12-12-remaining-surfaces-and-proof.md).
- Grouped bell: the bell reads `GET /api/workspaces/{key}/notifications/active`, one row per
  unseen decision (`intent:<id>`, `runner:<id>` or `notification:<id>`) with its question count and
  underlying ids, and marks every id of an opened group read. The badge is the group total, the
  Work attention count stays the unresolved decisions, and the Journal keeps one row per event.
  Decisions:
  [2026-12-12-remaining-surfaces-and-proof.md](docs/adr/2026-12-12-remaining-surfaces-and-proof.md).
- Push tag: a notification push carries `intent:<intentId>` when the source has an intent id, else
  `runner:<runnerId>`, else `digest`, so a later push of the same intent replaces the earlier
  notification and the tag stays an id inside the 2048 byte payload bound. Decisions:
  [2026-12-12-remaining-surfaces-and-proof.md](docs/adr/2026-12-12-remaining-surfaces-and-proof.md).
- Delivery proof: the surface matrix covers every owned surface and overlay at 1440, 1024 and
  390 px in both themes, `pulse-invite.spec.ts` and `pulse-cli.spec.ts` prove the two public
  pages, the 18 AA items run against the delivered tree, the PWA proof runs on the built image and
  the 120 ms skeleton gate closes the state-matrix gap. Decisions:
  [2026-12-12-remaining-surfaces-and-proof.md](docs/adr/2026-12-12-remaining-surfaces-and-proof.md).
- CLI client v3: `workspace` covers list, create, show, update, use and accept, `queue`, `work` and
  `workflow` are active, `notifications` covers list, unread-count, read, read-all and active,
  `intent` gains `pause`, `continue`, `answers`, `runner-groups`, `wait` and `watch`, `runner` gains
  `batch-pause` and `update-policy`, and `memory bundle` prints the project freshness claims and
  recent decisions. A coverage test maps every session-authenticated OpenAPI operation to a shipped
  command path or the named exclusion list and fails when either list drifts; `intentra agent-guide`
  prints the walkthrough for an agent; the public `/cli` page renders the committed
  `apps/web/src/generated/cli-catalogue.json`, which `scripts/cli-catalogue.sh` writes from the real
  binary. Both binaries run the CLI on a thread with an 8 MB stack, so `help`, the completions, the
  man pages and the REPL no longer overflow the one-megabyte main thread on Windows. Decisions:
  [2026-12-03-cli-client.md](docs/adr/2026-12-03-cli-client.md).
- Invitation revocation: the owner revokes a pending invitation through
  `DELETE /api/workspaces/{key}/invitations/{id}`. The row gains `revoked_at` and `revoked_by`, the
  invitation list reports `status: "revoked"` with `revokedAt`, a repeat revoke answers `204` and
  writes no second audit entry, an accepted invitation answers `409` and keeps the membership, and a
  revoked token answers `404` on accept like an unknown one. The web settings page offers Revoke on
  pending rows and the CLI adds `workspace invitations revoke`. Decisions:
  [2026-12-13-invitation-revocation.md](docs/adr/2026-12-13-invitation-revocation.md).
- Intent pause, continue and retry: `pausedAt` on the intent stops `nextQueuedJob` from offering
  its queued jobs and `claimJob` re-checks it, while the running job finishes; Continue clears the
  pause and offers the waiting job again; Retry restarts the latest failed stage of the same kind
  under the intent row lock with a fresh round budget and never restarts a `blocked` stage, which a
  resume reopens instead. The intent header shows the «На паузе» badge with Pause, Continue and
  «Повторить стадию» next to Cancel. Migration `0014` adds the nullable column, the API records
  `intent.pause` and `intent.resume` audits, and the contract and OpenAPI carry `pausedAt`.

### Changed

- One intent screen and the Journal: `/intents/:id` is the only intent route and carries the panels
  `spec`, `plan`, `execution`, `checks`, `files` and `acceptance` behind `?panel=`, one task behind
  `?panel=execution&task=<id>` and one question behind `?q=<id>`. Every legacy tab, the office page
  and the task page redirect with `replace`. One batch card answers every open question of a batch
  with one `POST /api/intents/:id/answers`, and the advanced runner groups live in «Детали». The
  no-longer-active notification rows become the read-only Journal at `/notifications`, grouped by
  date with exact targets, and `notificationTargetPath` is the one target rule for the bell, the
  Journal and every channel; `/runners?runner=<id>` scrolls to and highlights the row without
  opening the sheet. No migration and no new route. Decisions:
  [2026-12-12-single-intent-screen-and-journal.md](docs/adr/2026-12-12-single-intent-screen-and-journal.md).
- Migrations 0015 and 0016 take a read-only window. 0015 replaces `project_members` with a derived
  view and holds `ACCESS EXCLUSIVE` on `projects` for the whole file. 0016 runs as one transaction
  that starts with `SET lock_timeout = '10s';` and holds `ACCESS EXCLUSIVE` on `intents` and
  `decisions` until it commits, so reads and writes on both tables queue for the whole file. Above
  one million intents or decisions, or a measured window over the agreed budget, run
  `apps/api/drizzle/pre/0016_intent_scope_precreate.sql` before the deploy. `docs/operations/deploy.md`
  states the windows and the trigger. 0017 contracts the nullable workspace columns later.
- Migration 0019 takes a read-only window on `jobs` and `runners`. The first `ALTER TABLE "jobs"`
  holds `ACCESS EXCLUSIVE` for the whole file while it adds the lane column, validates its CHECK
  and rewrites the interactive rows; that backfill scans all of `jobs` once under the lock, even
  though only some rows change. Run the migration before the api rollout, and roll back the
  previous image first, then `rollback/0019_queue_lane_down.sql`. Above 500,000 jobs run
  `apps/api/drizzle/pre/0019_queue_lane_precreate.sql` first; it removes the CHECK validation
  scan, not the backfill scan. `docs/operations/deploy.md` states the window and the trigger.
- The CLI command groups are singular (`intent`, `project`, `runner`), and the plural aliases are
  removed, so a script that calls `intentra intents` must call `intentra intent`.
- The workspace version is now `0.8.0`; `intentra --version`, `intentra-runner --version` and the
  `hello` message report it.

### Fixed

- The verify job status is now the verdict of the verify: a report with a failing gate, a
  contradicted claim or a failed DoD row closes the job `failed`, keeps the report in
  `jobs.result` and sends the task back to build on the same branch, so a failed verify no longer
  shows as a green job. Decisions:
  [2026-12-08-verify-job-status.md](docs/adr/2026-12-08-verify-job-status.md).
- A retried build pass numbers its attempt above every attempt already journaled for the intent, so
  the unique index on `(intent, task, stage kind, attempt)` accepts the retry instead of answering
  `500`.
- The verify rework budget counts the verify rounds of the task inside the current build stage, not
  the journal attempt, so a human retry starts a fresh stage and a verify from an earlier pass does
  not count.

## [0.7.0] - 2026-12-07

### Added

- Parallel intent tasks: the centre marks every stage job with `isolation: "task"`, and the runner
  runs it in its own worktree on a branch cut from the intent branch, then merges it back and
  pushes the intent branch. Independent tasks of one build and the lenses of one review pass now
  run at the same time, bounded by the runner's `max_concurrent_jobs`; the runner advertises
  `parallelJobs` in its hello, and a runner without the capability still gets one job at a time.
  A merge conflict fails the job without moving the intent branch. An escalation answer now reaches
  every running job of the intent, because with parallel tasks the latest started job is not
  necessarily the one that asked.
- Per-task verify: a code task runs `build` and then `verify` on its own branch, and the runner
  merges the branch only when the report has no failing gate, no contradicted claim and no failed
  DoD row. A failed verify sends only that task back to `build` on the same branch
  (`worktreeMode: "resume"`), while the other tasks keep their merged work; the earlier stages of
  a task pipeline keep their branch unmerged (`mergeOnSuccess: false`). The intent-level `verify`
  stage is gone and acceptance reads the latest verify report of every task.
- Several reviewers per plan task: `reviewers` names up to five lenses, the review stage runs one
  job per lens in its own subagent, and the task passes only when all of them approve.

## [0.6.1] - 2026-12-07

### Fixed

- The runner's dsh adapter starts the job MCP server with the subcommand the invoked binary
  accepts: `daemon mcp` when the daemon runs from `intentra`, `mcp` when it runs from the
  `intentra-runner` alias. Since 0.5.0 it spawned `intentra mcp`, which exits with
  `error: unrecognized subcommand 'mcp'`, so the agent had no `submit_*` tools and intake and spec
  jobs finished without submitting their card or spec.

### Changed

- The workspace version is now `0.6.1`; `intentra --version`, `intentra-runner --version` and the
  `hello` message report it.

## [0.6.0] - 2026-12-06

### Added

- Intent priority: an intent carries `low`, `normal`, `high` or `urgent` (default `normal`), chosen
  at creation and editable by the author and project editors through `PATCH /api/intents/{id}`. The
  dispatcher serves queued runner jobs of a higher intent priority first (FIFO by `createdAt` and
  `id` for equals) without preempting an offered or running job, and the intent summaries carry the
  priority and the author for the list filter. Decisions:
  [2026-12-05-intent-priority-queue.md](docs/adr/2026-12-05-intent-priority-queue.md).
- Web intent index: the priority is chosen when an intent is created, shown on every row and in the
  intent header, and changed from the header by an editor; the index filters by author and defaults
  to the current user; the «В очереди» group orders by intent priority rank descending. Decisions:
  [2026-12-06-intent-index-priority-author.md](docs/adr/2026-12-06-intent-index-priority-author.md).

### Changed

- Plan and stage prompts carry the project expectations: the planner names the gates green at
  accept, the documents the delivery owes, the architecture test for each boundary and the
  isolated test environment; build, review and verify keep one proof per worktree, send a long
  log to a subagent and check the architecture test and the documents. The architect, planner,
  verifier and test-writer goals state the same rules.
- The MCP intake tool `submit_intent_card` now requires `kind`, `purpose`, `expectedOutcome` and a
  non-empty `alternatives` list, and `intentra intents wait` accepts the `dropped` status and the
  stage kinds `discuss`, `research`, `reproduce`, `tests` and `docs`.
- The workspace version is now `0.6.0`; `intentra --version`, `intentra-runner --version` and the
  `hello` message report it.

## [0.5.0] - 2026-12-04

### Added

- `intentra`, a command-line client for the control plane: OIDC device-code login with a
  long-lived bearer session, projects, the full intent lifecycle, runners,
  today/search/notifications, read-only memory, and layered help (`help`, `schema`,
  `agent-guide`), a REPL and generated completions and man pages. The daemon commands move under
  `intentra daemon`; `intentra-runner` stays as a compatibility alias. Install, command
  reference and gaps: [docs/development/cli.md](docs/development/cli.md); decisions:
  [2026-12-03-cli-client.md](docs/adr/2026-12-03-cli-client.md).
- Writing guides in the seeded catalogue: the skills `writing-ru` and `writing-en` are attached to
  every agent, so a job's skill catalogue carries the rules for Russian text a human reads (chat
  replies, questions, status reports) and for English text on disk (commit messages, MR/PR
  descriptions, docs, ADRs). The built-in catalogue now holds 15 skills, and the seed test allows
  a skill body up to the contract's 8 KiB.
- Work-type pipelines: an intent runs a pipeline selected from its card kind (`delivery`,
  `quick-fix`, `bugfix`, `project-setup`, `research`) and every plan task runs its own task
  workflow (`feature-delivery`, `quick-fix`, `bugfix`, `test-authoring`, `research`, `docs`). The
  catalog is data in `apps/api/src/workflows/catalog.ts` and `GET /api/workflows` serves it, so
  the web builds the stage rail and the task steps from it. Decisions:
  [2026-12-05-orchestrator-work-type-pipelines.md](docs/adr/2026-12-05-orchestrator-work-type-pipelines.md).
- Discussion before start: a new intent stays a `draft` with stage-less discuss jobs, `POST
  /api/intents/{id}/start` starts the intake grill, and `POST /api/intents/{id}/drop` closes the
  intent as `dropped` with a reason. The grill records the card's `kind`, `purpose`,
  `expectedOutcome` and `alternatives`, and rejects a card without a purpose or an outcome.
- Research intents run intake, research, review and human acceptance; the dated report
  `docs/research/YYYY-MM-DD-<slug>.md` stays on the branch and the centre stores its summary,
  changed files and link.

### Changed

- ADR files and headings are date-based: `docs/adr/YYYY-MM-DD-topic.md` with the heading
  `# YYYY-MM-DD: Topic`. Existing ADRs are renamed and their references updated, and the agile
  plugin uses the same rule for new decisions. The Intentra prompts and agent seeds carry the same
  rule.

### Changed

- The workspace version is now `0.5.0`; `intentra --version`, `intentra-runner --version` and the
  `hello` message report it.

## [0.4.0] - 2026-12-01

### Added

- UX/UI refresh around one model, «намерение → задачи → подзадачи»: the Overview, Intents and
  intent workspace surfaces, the ten-phase row, the four workspace tabs, the standalone Front
  Office page, the notification settings page and the owner-grouped Runners screen, all on the
  Pulse palette with custom listbox/checkbox/switch/radio controls, keyboard shortcuts, browser
  history and mobile/PWA parity.
- Front Office: every message carries its author and «это я», the intent participants are shown in
  the workspace and on the page, and an escalation can be answered with a free-text «Свой вариант»
  (`AnswerIntentInput.customAnswer`, persisted in `escalations.answer_custom`).
- Runner telemetry: the heartbeat carries the max concurrent jobs, CPU load, memory and the agent
  list; the Runners screen groups runners by their owner from membership and shows the host
  metrics, with an honest «Пока недоступно» until a runner reconnects with the new build.
- `PlanTask.workflow`, an optional stable slug the UI renders per task and that is compatible with
  a future workflow registry; no workflow engine is added.

### Changed

- The authenticated home is `/overview`; the old `/today` redirects to it. The Front Office is a
  standalone page at `/intents/:id/office`, the workspace has four tabs (Обзор, Контекст,
  Исполнение, Приёмка) and the plan is one intent → task → workflow-step hierarchy instead of
  per-stage cards. The legacy `?office=1` parameter is accepted and ignored.
- The workspace version is now `0.4.0`; `intentra-runner --version` and the `hello` message report it.

### Fixed

- Review convergence: a review pass now waits for every lens before it decides, so the first
  `changes` no longer cancels the remaining reviewers; a changes pass carries all its findings and
  reopens build only for the tasks those findings cover, instead of re-running the whole plan per
  finding. A blocked review now carries its findings and, when resumed, reopens the build with
  them instead of re-running the same reviewers on unchanged bytes, and a review approve is no
  longer dropped while a sibling lens still has a blocking finding open.
- The seeded review lenses name only finding classes the protocol accepts (`code-defect` was
  listed in their instructions but rejected by the schema, which closed the runner socket).
- Front Office: a successful answer now shows the «Ответ отправлен» card. The optimistic cache
  update that removed the escalation before the mutation's per-call success ran was dropped, so the
  server-confirmed refetch is the only writer of the answer cache.

## [0.3.0] - 2026-11-29

### Added

- AI agent team: the instance administrator edits a global catalogue of agents and skills in the
  «Команда агентов» screen; the orchestrator selects an agent by stage and, for build tasks, by
  stack (or by review lens), puts a matching agent section first in the job prompt and sends the
  agent's skill catalogue in the payload, so the runner MCP tools `skills_list`/`skill_load` can
  load only the skills the task needs.
- Built-in catalogue: 23 agents (the agile pipeline team plus the Intentra stage agents
  `product-front-office`, `spec-writer`, `planner`, `verifier`, `rust-dev` and the
  `general-purpose` fallback) and 13 skills, seeded once into an empty database.

### Changed

- Dev agents, including the `general-purpose` fallback, verify a change with the linters and only
  the unit/integration tests it touches; the full unit/integration suite, e2e and architecture
  tests run once at the `verify` stage.
- The workspace version is now `0.3.0`; `intentra-runner --version` and the `hello` message report it.

### Security

- The instance administrator (`users.is_admin`, members of the OIDC group `intentra-admins`) no
  longer bypasses project membership: project, intent, memory, runner, notification and SSE
  surfaces require a `project_members` row. Instance-wide administration, including the
  `/api/admin/agents*` and `/api/admin/skills*` catalogue, is guarded by `requireAdmin`; release
  publication stays behind the publish token. The decision, its consequences and the rollback are
  in [2026-11-29-intentra-administrator-and-agent-team.md](docs/adr/2026-11-29-intentra-administrator-and-agent-team.md).

## [0.2.0] - 2026-11-27

### Added

- Signed runner releases: one tag builds the `intentra-runner` binary for five targets, publishes
  the archives with their SHA-256 checksums and an Ed25519-signed `update-manifest.json` on GitHub
  Releases.
- Self-update: the runner checks the centre for a newer release, verifies the manifest signature and
  the archive checksum, replaces the binary only when no job is active, and rolls back when the new
  binary fails to start.

### Changed

- The workspace version is now `0.2.0`; `intentra-runner --version` and the `hello` message report it.

[Unreleased]: https://github.com/MaximenkovAnton/intentra/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/MaximenkovAnton/intentra/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.1.0...v0.2.0
