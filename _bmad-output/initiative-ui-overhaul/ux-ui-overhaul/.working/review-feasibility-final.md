# Implementation feasibility review: UX overhaul contract

Scope: `EXPERIENCE.md`, `DESIGN.md`, `.working/REPORT.md`, the mock
`mockups/ux-overhaul-v7-final.html` (the newest mock; v7 adds an all-screens catalogue and a probe
hook to v6 and changes no screen or demo data), and the tree at commit `dcb537c2`. I read the
router, web pages and components, contracts, API routes and services, the database schema,
migrations, the runner core and PWA code. I did not run the app, the mock or the test suites; the
review is static. I changed no file except this report.

The short answer: the architecture is feasible. The workspace model, the multi-project intent and
the one-screen intent fit the existing React/TanStack/Drizzle/Fastify stack. The blockers are
contract decisions, not technology. The runner protocol, the notification data model and the
workspace migration are the three places where "as written" needs another decision before code.

## Findings

| id | severity | evidence | issue | required change |
|---|---|---|---|---|
| F1 | blocking | `EXPERIENCE.md:38`, `:767`; `apps/api/src/db/schema.ts:141-157`; `packages/contracts/src/member.ts:4` | Workspace membership and its migration are undefined. The contract makes membership workspace-level and inherits project access, but the tree has only per-project memberships. There is no rule for turning a user's roles across several projects into one workspace role, so the migration either drops access or grants access to projects the user never had. That is an RBAC and privacy change. | Record the migration rule: role derivation per user (for example owner if owner of any project, else the highest role), the treatment of users with no membership, whether `project_members` is removed or kept as a derived view, and an explicit statement that access widens inside the workspace. Add a migration test that asserts the mapping. |
| F2 | blocking | `EXPERIENCE.md:815`, `:83`, `:105-106`; `apps/api/src/db/schema.ts:134`; `apps/api/src/auth/rbac.ts:126-139` | The contract scopes project keys to a workspace, but `/projects/:key` and `/work?project=:key` carry no workspace and say the workspace resolves from the project. `projects.key` is globally unique today and the guard looks a project up by key alone. Per-workspace keys make these routes ambiguous. | Choose one rule: keep project keys globally unique for this phase, or add the workspace to the project route and to every project-key lookup. Update Q2, the redirect table and the resolve-from-project rule. |
| F3 | blocking | `EXPERIENCE.md:246`, `:263`, `:800`; `apps/api/src/db/schema.ts:618-657`; `apps/api/src/notifications/service.ts:118-147` | Active notifications are one row per intent and the Journal is one row per event, while A13 says the Journal reads the same retained rows. One table cannot be both without a view or a second row kind. The current table creates one row per escalation source. | Define the active aggregate (one row per intent, with the project list and the open-question count) and the history row (one per resolution event). State which table or view each reads and adjust A13. |
| F4 | blocking | `EXPERIENCE.md:80`, `:325`, `:221`; `apps/web/src/components/TodayEscalationCard.tsx:63-88` | Work's primary action is "Answer an open question" and the attention card is said to remove itself when acted on, while the Questions section requires one card, one submit, in place, with no per-question dialog. The current Work card answers one question in a sheet. | State whether the Work card opens the intent question card or hosts the whole batch. If it answers in Work, reuse the batch card and the batch endpoint. If not, the Work action navigates to `?q=` and the "in place" wording changes. |
| F5 | blocking | `EXPERIENCE.md:773`; `crates/runner-core/src/adapters/host.rs:22`, `:132`, `:189-214`; `crates/runner-core/src/adapters/dsh.rs:336-348`, `:1056`; `packages/contracts/src/runner-ws.ts:161-169`, `:186-197` | The batch requirement reaches the runner. The DSH tool sends a `questions` array, but the adapter keeps only the first (`host.rs:132`), the host holds one pending question per job (`host.rs:22`, `:189-214`), and `job.answer` carries one escalation. Implementation dependency 7 names the contract and prompts, not the runner protocol, adapter and fixtures. | Add the runner protocol and adapter change to the dependency list and the batch slice: a batch question message, a batch answer or one answer per question with a batch id, a pending map keyed by batch, and protocol fixtures. Or scope batching to one card with several sequential questions and keep one answer per question at the wire level. |
| F6 | blocking | `EXPERIENCE.md:269`, `:791`; `apps/api/src/orchestrator/service.ts:102-104`; `apps/api/src/db/schema.ts:434-460` | The lane reserves 20% of concurrency, at least one slot, set by the workspace and "bounded by the runner". No rule says how to round, what "bounded" means, or what happens with one slot, where a reserved slot leaves batch at zero. The dispatcher fills up to capacity and has no job class. | Add the formula (floor or ceil, minimum one, cap), the precedence between workspace policy and the runner limit, the one-slot behaviour, and the display value per project and for the workspace. |
| F7 | blocking | `EXPERIENCE.md:392`, `:61`, `:131` | Workspace settings is "owner-only" and at the same time "a non-owner sees a read-only summary or the 403 panel", while the roles table lets a viewer read the workspace and More shows the entry only to an owner. | Pick the non-owner behaviour and apply it to the route, the More and avatar entries and the AA evidence. A read-only summary needs a read model; a 403 needs the access rule. |
| F8 | blocking | `EXPERIENCE.md:123`, `:393`, `:607`, `:814`; `mockups/ux-overhaul-v7-final.html:2649` | The switcher lists the workspaces the user belongs to and workspace settings offers leave and delete, but Q1 says creation is an open gap and there is no create API or UI. The v7 mock labels the register link "Создать пространство", which implies registration creates a workspace, while the contract says registration is closed. With the migration creating one workspace, the primary context control is dead for every user and AA4 cannot be exercised without seeded data. | Specify creation (workspace owner, instance admin, or the register flow), or state that this phase has exactly one workspace and hide or disable the switcher and the delete action. Update Q1, AA4 and the mock label. |
| F9 | blocking | `EXPERIENCE.md:82`, `:149`; `apps/web/src/router.tsx:327-332` | The task is listed as a surface at `/intents/:id/tasks/:taskId`, and the deep links say that same route redirects to `?panel=execution&task=`. Both are called canonical in one document. | Make one canonical: the route or the query parameter. The other is a redirect. Update the surface map, the redirect table, the tests and `docs/development/web-ui.md`. |
| N1 | nit | `EXPERIENCE.md:78-91`, `:471-478`, `:756` | CLI has a surface specification and mock evidence, but no row in the surface map and no route or entry point. The mock uses `#/cli`. | Add `/cli` to the surface map with an entry point, or remove the surface and the mock claim. |
| N2 | nit | `EXPERIENCE.md:149`, `:343-344`, `:739`; `DESIGN.md:675` | Panels are listed as `spec|plan|execution|checks|files|acceptance`, while acceptance owns per-project checks and changed files and the mock coverage calls `?panel=files` spine-only. | Name each panel and its content owner. Remove `checks` and `files` if acceptance hosts their content. |
| N3 | nit | `.working/workspace-model-delta.md:79-86`; `EXPERIENCE.md:205`, `:366-367`; `DESIGN.md:227-242` | The delta still describes a four-bar priority glyph and a four-segment control, superseded by the chip and menu in `priority-chip.md`. | Mark section 6 of the delta superseded, so an implementer does not build the old control. |
| N4 | nit | `DESIGN.md:26-68`; `apps/web/src/styles/tokens.css:5-24`, `:86-104`; `apps/web/src/styles/primitives.css:870-882`; `apps/web/src/styles/tokens.test.ts:52-80`; `apps/web/src/theme/theme.ts:11-14` | The token layer does not match the code. The light palette is the old one (light canvas `#F5F8FA`, pure white surface), `surface-hover`, `duration-route` and the back-row, sticky, panel, dialog, sheet and content-max tokens are missing, the dialog uses the 320 px project-switcher width, and the token and theme tests hardcode the old light values. | Add a token migration step that lands the DESIGN values and updates the token tests, the theme colours and the component widths. It is mechanical, but it gates everything visual. |
| N5 | nit | `apps/web/public/manifest.webmanifest:6`; `apps/web/src/pwa/manifest.test.ts:33`; `apps/web/src/components/shell/NotificationToasts.tsx:24-50`; `EXPERIENCE.md:261` | PWA surfaces still use `/overview`, and arrival toasts are still emitted although the contract bans them. The contract does not state the PWA start route or the offline copy. | Move `start_url` to `/work`, update the manifest test and the offline page, and remove the arrival toast path. Add the start route and the offline copy to the PWA section. |
| N6 | nit | `apps/web/src/components/CreateProjectDialog.tsx:56-63`; `apps/api/src/routes/projects.ts:61-64`; `packages/contracts/src/project.ts:17-24`; `EXPERIENCE.md:384`, `:64` | Project create is a dialog that sends key, name, description and branch, and the API only requires a signed-in user. The contract wants a sheet with a repository and a default runner, workspace owner only, and the input has no default-runner field. | Add the repository and default-runner fields and the owner guard, or mark the runner binding optional in the contract and defer it. |
| N7 | nit | `EXPERIENCE.md:70`, `:123`, `:512`; `packages/contracts/src/auth.ts:20-24`; `apps/api/src/db/schema.ts:60` | The contract carries the active workspace and project in the URL and the profile. The code stores only `activeProject`. The switch must persist the workspace and reset the project filter, so the profile project needs a rule. | Add `activeWorkspace` and decide whether the profile keeps an active project. Define precedence when `?project=` is absent and what the switch clears. |
| N8 | nit | `crates/runner-core/src/config.rs:107`; `packages/contracts/src/runner-ws.ts:24`; `packages/contracts/src/adapter.ts:8`; `EXPERIENCE.md:286` | The product term "workspace" collides with the runner's local `workspaces` map, which maps project keys to checkout paths, and with `hello.workspaces` and `workspacePath`. The CLI already has a global `--workspace` in the contract. | Disambiguate in the contract and the CLI: product workspace against runner checkout roots. Rename the runner config or document the two meanings at the command boundary. |
| N9 | nit | `apps/web/src/pages/SettingsPage.tsx:80-92`; `EXPERIENCE.md:369`; `DESIGN.md:266-267` | The time zone picker is a plain Listbox with hundreds of options; the contract requires a searchable combobox. | Add the combobox primitive and use it for the time zone and other long pickers, or record an explicit deviation. |
| N10 | nit | `EXPERIENCE.md:384`, `:741`; `mockups/ux-overhaul-v7-final.html:4907-4922` | The contract calls project create a sheet with a default runner; the mock implements `/projects/new` as a full page, and its runner field is a policy segmented control ("Подключить позже" / "Раннер уже есть"), not a default runner picker. The contract wins, but the mock is the placement reference. | Align the surface (sheet or page) and define whether "default runner" is a runner selector or the connect-later policy. Update the evidence names if the page stays. |
| N11 | nit | `EXPERIENCE.md:344`, `:803`, `:684-687` | The missing-runner rule says the project blocks its checks and acceptance "not the whole intent", while A16 says acceptance waits for the project and Flow 6 accepts only after every project is green. | State that the overall accept action is disabled while a scoped project has no runner or no checks, and that other projects continue. Use one wording in the surface spec, the Questions section and A16. |

Counts: 9 blocking, 11 nit.

## Exists

These parts can be reused; the contract should not rebuild them.

- Shell and auth. `apps/web/src/router.tsx` has the public branch, the authenticated branch with the `returnTo` guard, the 404 and the auth error route. `AuthenticatedShell`, `Sidebar`, `Rail`, `TopBar`, `BottomBar`, `MoreSheet`, `UserMenu`, `CommandPalette`, `NotificationBell`, `LiveRegions` and `RouteMetadata` exist. `PublicLayout`, landing, login, register and auth error pages exist. `Title`, `returnTo`, session expiry, theme and language controls exist.
- Work home data. `OverviewPage.tsx` already shows attention (escalations and awaiting acceptance), in-motion intents, runner counters, results and the stale/error states. `useToday` and `/api/today` provide the single home read model. `IntentRow`, `TodayEscalationCard`, `LiveStatusBanner` and `groupIntents` exist. The intent list with search, status, project, stage and author filters exists in `IntentsPage.tsx` and `intentList.ts`.
- Intent. `IntentShellPage` has the header, status, priority, pause/resume/retry/cancel/rework, the breadcrumb and the tab outlet. The four tab contents exist as components: overview, context, execution with the task page, acceptance with DoD, gates, verdicts, findings and diff summary. `FrontOfficePanel` already has message history, pagination, the composer, optimistic send, retry and read-only. `EscalationCard`, `EscalationAnswerForm` and `TodayEscalationCard` exist. The API has detail, answer, accept, rework, cancel, drop, pause, resume, retry, start, spec, findings, plan, jobs, evidence, overview, messages and spec versions.
- Contracts and data. Priority has four levels (`IntentPriority`). `Decision` already has `provisional`. `NotificationStatus` already has `unread`, `read` and `resolved`, so the seen/resolved split exists in the data. `Escalation` has `recommendation`, `defaultOption` and `expiresAt`, and expiry already writes a provisional decision with the default (`apps/api/src/intents/service.ts:594-647`). The schema has users, sessions, projects, project members, runners, project runners, intents, messages, specs, requirements, DoD rows, decisions, escalations, stages, jobs, task runs, findings, verdicts, artifacts, notifications, preferences, push subscriptions, Telegram links, agents and skills.
- Projects and members. `ProjectsPage`, the project shell with overview, members, settings and runners, `CreateProjectDialog`, `AddMemberForm`, `ProjectMembersPage`, `ProjectSettingsPage`, `ProjectRunnersPage` and the project memory page exist. The API has project CRUD, project members and project runners.
- Runners. `RunnersPage`, `RunnerCard`, `RunnerDetailSheet`, `ConnectRunnerDialog`, `RunnerOwnerGroups`, `RunnerTelemetry`, `RunnerUpdateCell` and the registration-token flow exist. The runner hub tracks capacity, leases, parallel jobs and heartbeat. The SSE stream and the notification events exist.
- Memory, settings, agents. Memory search, graph, claims, freshness, degraded banner and the "Почему так" claim sheet exist. Settings has profile, timezone, theme, language, motion and PWA install. Notification settings has the event matrix, channels, quiet hours and devices. Agents has the admin catalogue, skills, enable switch, create and edit sheets, and the API is admin-gated.
- PWA. `manifest.webmanifest`, `sw.js`, `offline.html`, the install store, the update manager, the read cache, the session bus and the push handler exist. Push subscriptions, VAPID, Telegram, email and quiet hours exist in the channels module.
- Design system. Tokens, Inter and JetBrains Mono, the brand PNG lockups and marks, the icon set, `Button`, `Input`, `Textarea`, `Listbox`, `Menu`, `Popover`, `Tooltip`, `Dialog`, `Sheet`, `Tabs`, `ProgressBar`, `StageRail`, `WeekPulse`, `DataTable`, `CodeChip`, `EmptyState`, `Skeleton`, `Toast`, `RadioGroup`, `Switch`, `Checkbox`, `Avatar`, `Badge`, `Banner`, `Card`, `ListRow`, `StatusDot` and `Breadcrumbs` exist. The theme provider, reduced motion, the design gallery, the token tests, the a11y tests and the e2e suite exist.
- Docs and process. `docs/development/web-ui.md`, `docs/capabilities/index.md` with 12 web capabilities, the ADR habit, the CHANGELOG and the docs tests exist. The gates are documented in `AGENTS.md`.

## Changes

These exist but must be modified for the contract.

- Routes. `/overview` becomes `/work`; `/today` and `/intents` redirect to `/work`; `/intents/:id/office` is removed; the old intent tab routes redirect to `?panel=`; `/projects/:key/intents` and `/projects/:key/memory` redirect with the workspace resolved from the project; new `/workspace`; new panel and task deep links. The search validators gain `workspace`, `panel`, `task` and `q`.
- Work. Merge `OverviewPage` and `IntentsPage` into one Work screen: header label, composer with the scope and priority chips, segments, project chip row, attention cards, intent rows with project chips and the priority glyph, queue strip, system health, and the role, offline, stale, empty and error states. Retire the create-intent dialog; submit opens the new intent. Keep filters, search and scroll when returning from an intent.
- Intent. Replace the four tabs with the timeline, the conversation card, the batch question card, the "Сейчас" aside and the artifact panels. Move the Front Office content into the conversation card. Add the acceptance panel with per-project checks and one decision. Add the task panel. Remove the office page and the tab CSS or reuse it for the segmented control.
- Shell. Move the workspace switcher to the bottom of the sidebar and rail and to the phone top bar; make the project filter a Work-only chip row; change the phone bar to Work, Projects, Runners, Memory, More; fix the tablet rail grid area; add the back row, the sticky action and the keyboard-aware composer; add the workspace entry to More and the avatar menu; give the palette the workspace context; remove arrival toasts; add counters where the contract asks.
- Notifications. Turn the inbox into the Journal: resolved and read rows, date groups, no actions, workspace scope. Add per-kind deep links (question, acceptance, failed task, runner sheet). Aggregate active rows per intent with the project list and the question count. Add the push tag. Keep the seen/resolved split.
- Projects and workspace. Add the workspace context to the Projects page. Make create a sheet with the repository and default runner, owner only. Make the project access section read the inherited workspace members. Add the workspace settings page, the member table, the invite sheet, the runner policy, the reserved share, the danger zone and the last-owner guard.
- Runners. Group by project, add the capacity hero, the queue table and the reserved share, add batch pause, widen the side sheet to 480 px, keep the runner owner actions.
- Memory. Scope to the workspace with an optional project filter, add the searchable type filter and the "Почему так" sheet, keep the degraded banner.
- Settings. Segment the theme and language controls, use a searchable combobox for the time zone, add the PWA and install rows, keep the notification matrix.
- Agents. Keep the admin gate and the CRUD; align the headings, rows, role and run columns with the contract.
- Public. Align the landing copy and demo with the workspace and project scope; keep the closed registration, auth error and 404; add the CLI page if the contract keeps it.
- Tokens and primitives. Replace the light palette with the DESIGN values, add the missing spacing, width, height and motion tokens, rename `--project-switcher-width`, widen dialogs, add the workspace switcher, project filter, project chip, priority icon, priority chip, priority menu, segmented control, panel, searchable combobox, inline edit, back row and sticky action.
- Server. Add the workspace model, membership, migration, RBAC and active workspace. Add the intent workspace and scope, the optional scope seed, the workspace-scoped project create, the workspace settings and policy, the per-project plan task and job, the project-aware dispatcher, the per-project acceptance summary, the batch question model and endpoint, the assistant scope detection, the queue read model, the lane and reservation, the runner batch pause, the notification aggregation and workspace scoping, and the workspace-aware search, memory and SSE.
- PWA. Move `start_url` to `/work`, update the manifest test and the offline page, and extend the read-cache key list to the new Work and workspace queries.
- Docs and tests. Update `docs/development/web-ui.md`, `docs/capabilities/index.md` and the capability files in the same diff as the behaviour, add the workspace ADRs, update `router.test.tsx`, `docs.test.ts`, `capabilities.test.ts`, `tokens.test.ts`, `manifest.test.ts`, the layout and a11y tests, and rewrite the e2e specs that hardcode `/overview`, "Обзор", the intent tabs and the office page.

## Missing

These do not exist in the tree and must be built.

- Workspace entity and membership: `workspaces`, `workspace_members`, `projects.workspace_id`, `users.active_workspace_id`; workspace key and name; owner, editor and viewer roles; workspace settings; membership management; invite; last-owner guard; workspace creation; default workspace migration; workspace policy (default runner policy and reserved interactive share).
- Intent scope: `intents.workspace_id` and the project list (`intent_projects` or equivalent); optional scope seed on create; workspace and scope in the detail, list, today, runner, notification, memory, search and CLI read models; project id on decisions.
- Plan and execution project binding: `projectId` on plan tasks; planner prompt and plan validation; `projectId` on the job payload; `projectKey` from the job, not the intent; dispatch to a runner bound to that project; the "project has no runner" state; per-project task, job and check grouping.
- Acceptance aggregation: per-project check summary, per-project task coverage and one overall decision, with the missing-runner project named and the rest continuing.
- Batched questions in the conversation card (the old front-office chat): a question kind (scope or decision), a batch id, the scope question as the first question, a batch answer endpoint, one decision per question, the unsure answer, the free-text path, the provisional default per question, and the recommendation not preselected.
- Assistant scope detection: a prompt that receives the workspace project list and proposes the scope; the intake path that produces the scope question first; the plan that waits for the confirmation; no per-project copies.
- Runner protocol and adapter: a batch question message, a batch answer message or a batch id on answers, a pending map keyed by batch, the DSH adapter change, the mock adapter change, fixtures and compatibility tests.
- Queue and lane: a job class or lane, position and wait range per project, the reason, the reserved share, batch pause state, queue events, the queue read model and the `/api/work` composition if Q4 picks one.
- Notifications: the active aggregate per intent with project list and question count, workspace id on rows, workspace scoping in the read model, the Journal read model, per-kind deep links, the push tag, and the replacement for arrival toasts.
- Web surfaces and primitives: the workspace switcher, project filter, priority chip, priority menu, priority icon, project chip, segmented control, panel, searchable combobox, inline edit, phone back row, sticky action, keyboard-aware composer, workspace settings page, invite sheet, Journal page, project create sheet with repository and default runner, runners capacity, queue and pause, and the CLI page.
- API endpoints: `/api/workspaces`, workspace members and invite, workspace settings and policy, workspace-scoped project create, workspace-scoped intent create with the optional scope seed, batch answer, queue, runner batch pause, notification aggregation and the workspace-aware read models.
- Proof: migration and RBAC tests, multi-project dispatch tests, batch question contract and runner tests, queue and lane tests, notification aggregation and Journal tests, workspace UI and e2e tests, and the 18 AA evidence items.

## Implementation slices

Ten slices, ordered by what unblocks the rest. Each slice updates its capability row, the relevant docs and the e2e tests in the same diff.

### Slice 1. Resolve the contract decisions

- Scope: close F1 to F9 and the naming nits in text. Add the ADRs and update the contract and the delta.
- Files: `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md`, `DESIGN.md`, `.working/workspace-model-delta.md`, `docs/adr/2026-12-09-workspace-membership.md`, `docs/adr/2026-12-09-intent-scope-and-batching.md`, `docs/adr/2026-12-09-queue-and-interactive-lane.md`, `docs/adr/2026-12-09-notifications-and-journal.md`.
- Depends on: nothing.
- Acceptance: each blocking finding has a recorded decision, no TBD remains, and a reader can name the project key rule, the role mapping, the notification model, the batch wire and the lane formula.
- Risk: the decisions need the human. Delay here blocks every later slice.

### Slice 2. Workspace model, RBAC and migration

- Scope: add `workspaces`, `workspace_members`, `projects.workspace_id`, `users.active_workspace_id`; the default workspace migration; the role mapping; workspace guards; `/api/workspaces`, workspace members and the me-context workspace list; workspace id on SSE, search and memory.
- Files: `packages/contracts/src/workspace.ts` (new), `auth.ts`, `member.ts`, `project.ts`, `read-models.ts`, `events.ts`; `apps/api/src/db/schema.ts`, the next numbered migration (`apps/api/drizzle/0015_*.sql`) and `meta`; `apps/api/src/auth/rbac.ts`; `apps/api/src/routes/workspaces.ts` (new), `routes/members.ts`, `routes/projects.ts`, `routes/read-models.ts`, `routes/events.ts`; `apps/api/src/read-models/context.ts`, `apps/api/src/read-models/search.ts`; `apps/api/test/migrate.test.ts`, `rbac.test.ts`, `read-models.test.ts`.
- Depends on: Slice 1.
- Acceptance: the migration groups every existing project into one default workspace and maps roles per the ADR; no user gains access outside the rule; `/api/me/context` returns the workspaces, the active workspace and the projects; a non-member cannot read a workspace project; the gates pass.
- Risk: the migration runs on live data and changes access. Rehearse on a production copy and keep a rollback.

### Slice 3. Intent scope and workspace-scoped projects

- Scope: `intents.workspace_id` and the project list; the optional scope seed on create; the workspace and scope in the detail, list, today and notification read models; workspace-scoped create; owner-only project create with repository and default runner; workspace settings and policy API; invite; owner-only acceptance.
- Files: `packages/contracts/src/intent.ts`, `read-models.ts`, `decision.ts`, `project.ts`, `member.ts`, `workspace.ts`; `apps/api/src/db/schema.ts`, new migration; `apps/api/src/intents/service.ts`; `apps/api/src/routes/intents.ts`, `projects.ts`, `workspaces.ts`; `apps/api/src/read-models/intents.ts`, `today.ts`; `apps/web/src/api/types.ts` and the generated schema; tests.
- Depends on: Slice 2.
- Acceptance: an API client can create one intent with two or three projects and read the scope back from the detail, the list and Today; a project create outside the owner role returns 403; workspace settings and invite work; the last-owner guard holds; the intent acceptance guard requires the workspace owner.
- Risk: the read-model churn touches every screen. Keep the old single-project shape as a compatibility branch until the UI migrates.

### Slice 4. Design foundation and shell

- Scope: the DESIGN tokens, the new light palette and the missing tokens; the theme colours and tests; the new primitives (workspace switcher, project filter, project chip, priority icon, chip and menu, segmented, panel, searchable combobox, inline edit, back row, sticky action); the shell (sidebar and rail switcher, phone top bar chip, phone bottom bar, tablet rail fix, Work navigation entry, More and avatar workspace entry, no arrival toasts); the i18n terms; the PWA start route and offline copy.
- Files: `apps/web/src/styles/tokens.css`, `tokens.test.ts`, `primitives.css`, `shell.css`, `screens.css`, `app.css`; `apps/web/src/ui/primitives/*` and `index.ts`; `apps/web/src/components/shell/*`; `apps/web/src/theme/theme.ts` and its tests; `apps/web/src/i18n/en.ts`, `ru.ts`; `apps/web/public/manifest.webmanifest`, `offline.html`, `apps/web/src/pwa/manifest.test.ts`; `apps/web/src/pages/DesignGalleryPage.tsx`.
- Depends on: Slice 1; the workspace switcher data on Slice 2. The visual primitives can start in parallel with Slice 2.
- Acceptance: the gallery shows the new primitives in both themes; the contrast script passes; the layout audit passes at 1440, 1280, 1024, 768, 720 and 390 and at 200 percent; the tablet rail sits in the left grid area; the phone bar has five slots; no arrival toast remains; the PWA starts at `/work`.
- Risk: the token and CSS refactor touches every screen and many tests. Land it before the screen work so later slices build on one system.

### Slice 5. Batched questions and assistant scope

- Scope: the question kind and batch model; the scope question with the detected set; one submit; one decision per question; the unsure answer, the free-text path, the provisional default and the recommendation not preselected; the assistant prompt with the workspace project list; the runner protocol and adapter; the batch answer endpoint; the SSE batch events.
- Files: `packages/contracts/src/escalation.ts`, `intent.ts`, `runner-ws.ts`; `apps/api/src/db/schema.ts` and a migration if the batch needs a table; `apps/api/src/intents/service.ts`; `apps/api/src/orchestrator/flow.ts`, `service.ts`, `ingest.ts`; `apps/api/src/prompts/templates.ts`; `apps/api/src/agents/seed/agents.ts`; `crates/runner-core/src/protocol.rs`, `adapters/host.rs`, `adapters/dsh.rs`, `adapters/mock.rs`; `fixtures/runner`; tests.
- Depends on: Slice 2 and Slice 3.
- Acceptance: one intake round produces one batch with the scope question first; one POST stores one decision per question; a batch with an unanswered question cannot submit; the timeout applies each default as a provisional decision; a mock runner asks and answers a batch; the old single-question path still works for an older runner.
- Risk: the protocol change must stay compatible with released runners. The model must reliably put every material question in one call. The 30 minute TTL applies to the whole batch.

### Slice 6. Project-bound planning, dispatch and acceptance

- Scope: `projectId` on plan tasks; the planner prompt and plan validation; `projectId` on the job payload; `projectKey` from the job; the dispatcher per project; the project-without-runner state; the per-project acceptance summary and one decision.
- Files: `packages/contracts/src/plan.ts`, `job.ts`, `evidence.ts`, `read-models.ts`; `apps/api/src/spec/plan.ts`; `apps/api/src/orchestrator/prompts.ts`, `flow.ts`, `service.ts`, `jobs.ts`; `apps/api/src/intents/acceptance.ts`; `apps/api/src/read-models/intents.ts`, `today.ts`; `crates/runner-core/src/job.rs` if the checkout key changes; tests.
- Depends on: Slice 3 and Slice 5.
- Acceptance: a plan for a three-project intent groups its tasks by project; a task job goes only to a runner bound to its project; a project with no runner keeps its tasks queued while other projects run; acceptance reports per-project checks and disables the overall action until every project is green.
- Risk: the orchestrator is the most sensitive code in the tree. Existing single-project intents must keep working, and the merge-on-success and parallel-task rules must not regress.

### Slice 7. Queue, interactive lane and batch pause

- Scope: a job lane or class; the reserved share; the workspace policy; the dispatcher reservation; runner batch pause; the queue read model with position, reason, lane and wait range; the queue events; the Runners API and the Work and Runners data.
- Files: `packages/contracts/src/job.ts`, `read-models.ts`, `runner.ts`; `apps/api/src/db/schema.ts` and a migration (lane, batch pause, workspace policy); `apps/api/src/orchestrator/jobs.ts`, `service.ts`, `hub.ts`; `apps/api/src/routes/runners.ts`; `apps/api/src/read-models/queue.ts` (new), `runners.ts`; `apps/web/src/api/readModels.ts`; tests.
- Depends on: Slice 6 and Slice 2.
- Acceptance: the queue shows per-project position and a range or unknown; an interactive job starts on the reserved slot and does not wait behind batch; batch fills only the unreserved slots; a one-slot runner follows the ADR; pausing batch stops new offers and is visible on the runner card and in the queue legend; no timer invents progress.
- Risk: starvation and rounding are user-visible promises. The queue position computation must not add an N+1 query. The runner pause is center-side only; state it.

### Slice 8. Work home and create

- Scope: the `/work` route and the redirects; the Work header, composer with the scope and priority chips, create, the segments, the project filter, the attention cards, the intent rows with the priority glyph and project chips, the queue strip, the system health block and all states and roles; create opens the new intent; the bell counts; the palette workspace context; retire the old Overview and Intents pages.
- Files: `apps/web/src/router.tsx`; `apps/web/src/pages/WorkPage.tsx` (new), `OverviewPage.tsx` and `IntentsPage.tsx` (remove or redirect); `apps/web/src/components/work/*` (new); `apps/web/src/components/intent/IntentRow.tsx`; `apps/web/src/components/shell/CommandPalette.tsx`, `NotificationBell.tsx`, `navigation.ts`; `apps/web/src/api/queries.ts`, `readModels.ts`; `apps/web/src/i18n/en.ts`, `ru.ts`; `router.test.tsx`, `docs.test.ts`; `apps/web/e2e/pulse-overview.spec.ts`, `pulse-intents.spec.ts`.
- Depends on: Slice 4, Slice 5 and Slice 7.
- Acceptance: Work is the post-login home; create opens the intent; the project filter scopes the list, the counts and the queue and resets on a workspace switch; the attention card opens the exact target; the priority menu works from the row and the chip; the layout audit and the a11y tests pass; `/overview`, `/today` and `/intents` redirect.
- Risk: it merges two pages and the e2e suite. The URL state (workspace, project, filters, search, scroll) is easy to lose. Keep the old list component until the new one is proven.

### Slice 9. One intent screen and the Journal

- Scope: the intent header with the workspace breadcrumb, the scope chips, the priority chip and the state actions; the timeline; the attention banner; the batch question card; the conversation card from the Front Office; the "Сейчас" aside; the panels (`spec`, `plan`, `execution`, `checks`, `files` or the decided set, `acceptance`); the task view; the per-project acceptance; the office and tab redirects; the back behaviour. The Journal page with the resolved and read rows, the date groups and the per-kind targets. The bell and push targets.
- Files: `apps/web/src/router.tsx`; `apps/web/src/pages/IntentShellPage.tsx`, `IntentRoutePages.tsx`, the tab pages and `IntentOfficePage.tsx` (remove or redirect); `apps/web/src/components/intent/*` (timeline, question card, now card, panel); `apps/web/src/pages/NotificationsPage.tsx` (Journal); `apps/web/src/components/shell/NotificationRow.tsx`, `NotificationBell.tsx`; `apps/web/src/api/queries.ts`, `readModels.ts`; `apps/web/src/i18n/en.ts`, `ru.ts`; `intent-workspace.spec.ts`, `pulse-office.spec.ts`, `pulse-notifications.spec.ts`.
- Depends on: Slice 4, Slice 5, Slice 6 and Slice 8.
- Acceptance: one intent screen holds the conversation, the batch, the plan, the checks, the changed files and the acceptance; a batch answer collapses the card and leaves Work and the bell; a panel deep link opens on load and Back closes the panel, not the intent; a viewer sees the same screen without mutation; the Journal has no actions and points to the old item; the notification row opens the exact question, acceptance, failed task or runner sheet.
- Risk: the panel URL state and history are fiddly, especially on phone. The question card has the most interaction states in the product. Keep the old tab content components and move them into panels to avoid a rewrite.

### Slice 10. Remaining surfaces, PWA and proof

- Scope: the workspace settings page, the invite sheet, the project create sheet, the project detail with inherited access, the runners capacity and queue UI, the runner pause, the memory workspace scope and the "Почему так" sheet, the settings combobox and segmented control, the agents polish, the public and CLI pages, the push tag, the full docs update, and the evidence run.
- Files: `apps/web/src/pages/WorkspaceSettingsPage.tsx` (new), `ProjectRoutePages.tsx`, `ProjectsPage.tsx`, `CreateProjectDialog.tsx` (or the new sheet), `RunnersPage.tsx`, `MemorySurfacePage.tsx`, `SettingsPage.tsx`, `AgentsPage.tsx`, the public pages and the new CLI page; `apps/web/src/components/*` for the invite, queue, capacity and pause; `apps/web/public/sw.js` and `offline.html`; `docs/development/web-ui.md`, `docs/capabilities/index.md` and the capability files, the ADRs and `CHANGELOG.md`; `apps/web/e2e/*` and the a11y and layout tests.
- Depends on: Slice 3, Slice 7 and Slice 9.
- Acceptance: every surface in the surface map exists at 1440, 1024 and 390 in both themes and with the role variants; `pnpm -w typecheck`, `lint`, `test`, `build`, `cargo fmt --check`, `cargo clippy -- -D warnings` and `cargo test` pass; the e2e suite is green; the 18 AA evidence items have a fresh result; `docs/capabilities` names only paths that exist.
- Risk: this is the widest slice. If the team keeps the ten-slice cap, split it internally into the workspace and project surfaces, the runners and memory surfaces, and the PWA, docs and proof. Do not leave the docs and the e2e rewrite to the last day; the docs tests fail on the first route change.

## Verdict

The contract is buildable on this stack, but not as written: nine blocking issues are missing or contradictory and must be resolved before the schema and the screens are built. The largest undisclosed cost is the runner protocol change for batched questions; the largest data change is the workspace migration with its access widening.

CHANGES: 9 blocking, 11 nit.

## Re-check (2026-12-09, after D1-D10)

Read the updated `EXPERIENCE.md` (858 lines), `DESIGN.md` (769 lines), `HANDOFF.md` (143 lines) and
the canonical mock. `mockups/ux-overhaul.html` and `mockups/ux-overhaul-v7-final.html` are
byte-identical; sha256 `5b31a3af3cf40bba49e7027db68b314bfe98ae51c8c72e5a91acea374e562bce` matches the
canonical value. D1-D10 are at `EXPERIENCE.md:797-806`; the ten slices are at `HANDOFF.md:82-126`.
I re-read the body text, not only the decision table.

| id | status | evidence | note |
|---|---|---|---|
| F1 | closed | D1 `EXPERIENCE.md:797`; body `:57-66`, `:773`; mock workspace settings read-only member view | Role mapping, access widening and the `project_members` compatibility view are recorded. The body and the mock match. No contradiction found. |
| F2 | closed | D2 `EXPERIENCE.md:798`; dependencies `:773-774`; Q2 `:839` | Globally unique project keys are stated in the decision, the dependency and the gap. `/projects/:key` still resolves without a workspace. |
| F3 | closed | D3 `EXPERIENCE.md:799`; model `:247`; Journal `:266`; dependency `:781` | The active row is a read model over unresolved event rows grouped by intent; the Journal lists the same event rows. A6 `:817` still says "one row per intent", but it reads as the active row, not storage. |
| F4 | closed | D4 `EXPERIENCE.md:800`; attention card `:330` | The card opens the intent at `?q=<firstQuestionId>`; the batch stays on the intent; no per-question sheet remains. The Work primary-action wording at `:80` is a job label, not a second answer surface. |
| F5 | closed | D5 `EXPERIENCE.md:801`; dependency 7 `:778` | `batchId` and `questions` array, adapter, fixtures and the single-question path are all recorded. The runner protocol cost is now in the contract and in `HANDOFF.md:130-131`. |
| F6 | open | D6 `EXPERIENCE.md:802`; exact rule `:274`; contradicted by `:270`, `:272`, `:527`, A4 `:815`, dependency 9 `:780`; mock copy `mockups/ux-overhaul.html:4510`; `HANDOFF.md:109-112` | The capacity-1 rule is stated, then contradicted. `EXPERIENCE.md:272` still says "at least one slot" and "An interactive job may use a reserved slot immediately". `:270` says interactive work "never waits behind batch work". `:527` says the interactive job "starts on its reserved slot". At capacity 1 `reserved = 0`, and a running batch job cannot be preempted, so interactive waits for it. The mock says the slots are reserved on every runner. `HANDOFF.md:110` repeats "interactive work does not wait behind batch" as an acceptance check. Required change: write the exception once and apply it in all five places: "at least one slot when capacity > 1; at capacity 1 interactive is dispatched first and a running batch job finishes first; the copy reads 'вне очереди, когда есть резерв'". |
| F7 | closed | D7 `EXPERIENCE.md:803`; body `:397`; More `:131`; mock non-owner read-only view | Members read the summary, the owner edits, non-members get 403, and the More and avatar entries are visible to every member. The mock implements the read-only member view. The mock-coverage row at `:747` is stale ("`/workspace` (owner)", "non-owner state pending"); update it, but the rule is not contradicted. |
| F8 | closed | D8 `EXPERIENCE.md:804`; dependency `:785`; Q1 `:838`; mock register `mockups/ux-overhaul.html:2672`, `:7235` | Instance-admin creation, the default seeded workspace and the closed `/register` are recorded. The canonical mock now labels the register entry "Регистрация закрыта" and has no "Создать пространство" string. The admin creation has no UI surface in the map; D8 makes it an administrative action and the switcher has no create item, so this is a gap in the plan, not a contradiction of D8. |
| F9 | closed | D9 `EXPERIENCE.md:805`; surface map `:82`; deep links `:150` | `?panel=execution&task=<taskId>` is canonical and `/intents/:id/tasks/:taskId` redirects. The router plan, the tests and the docs can follow one URL. |

### Other contradictions found (non-blocking)

- D10 is contradicted by two stale "runner sheet" references: `EXPERIENCE.md:286` ("Open the
  runner sheet, reconnect") and `:673` ("a link to the runner sheet"). D10 at `:806` says there is
  no runner sheet and the mock scrolls the runner row into view (`mockups/ux-overhaul.html:7196`).
  Replace both with "open the runner row".
- `EXPERIENCE.md:747` still describes workspace settings as owner-only and the non-owner state as
  pending. The body (`:397`) and the mock implement the member summary and the non-member 403.
- `DESIGN.md:712` still gives the workspace-settings header an "owner badge" and lists only owner
  actions. The read-only member summary has no line in the DESIGN surface table; the behaviour is
  specified in EXPERIENCE and the mock.
- The mock lane copy `mockups/ux-overhaul.html:4510` and the workspace capacity copy say the slots
  are reserved on every runner. The same capacity-1 exception from F6 applies.

Verdict: CHANGES. F1-F5 and F7-F9 are closed and not contradicted. F6 remains open because the
absolute lane promise and "at least one slot" contradict the capacity-1 rule that D6 adds; this is
a wording pass, not an architecture change.

CHANGES: 8 of 9 blocking ids closed, F6 open; 4 non-blocking stale points.

### F6 re-check (after the second wording pass)

Read the current `EXPERIENCE.md`, `HANDOFF.md` and the canonical mock. The canonical mock is
`mockups/ux-overhaul.html`, sha256
`e315f00e853b91d87f308e386713228726b8c12e0f9c328f40c2df55a97c04f3`; the v7 snapshot is
byte-identical (`cmp -s`). The message names `1b9e5c4f...`; the files changed again at 18:51:26, and
the current pair is `e315f00e...`. The main lane text is fixed: `EXPERIENCE.md:53`, `:270`, `:272`, `:274`,
`:527`, `:780` and `:815` now say the reservation is one slot only when capacity is greater than 1,
that capacity 1 reserves nothing, that a running batch job finishes first, and that interactive
runs before the next batch job. The promise copy is qualified in all eight mock occurrences, and
`HANDOFF.md:63-66` records the formula.

Three absolute copies remain, so F6 is not closed:

1. `EXPERIENCE.md:398` still says "reserved interactive share (default 20%, at least one slot,
   bounded by the runner)" with no "when capacity > 1" qualifier. This is the workspace settings
   content, not the lane section, and it contradicts D6 at capacity 1.
2. `HANDOFF.md:110` still says "interactive work does not wait behind batch" as the slice 7
   acceptance check. The qualified wording the message describes ("when a reservation exists;
   capacity 1 reserves nothing, a running batch job finishes first and interactive runs before the
   next batch job") is not in the file. A builder following this check would write a test that
   cannot pass on a one-slot runner while a batch job is running.
3. `mockups/ux-overhaul.html:5386` still says "Слоты под ответы и запуск на каждом раннере.
   Остальное уходит сборкам." On a one-slot runner no slot is reserved; the copy should say
   "когда у раннера есть резерв" or "на раннере с двумя и более слотами".

One minor conceptual line: `EXPERIENCE.md:53` now qualifies the first sentence ("when the runner
has a reservation") but the next sentence still says "The human's answer has a reserved lane"; at
capacity 1 the lane has no reserved slot. This is a wording issue, not a numeric rule.

To close F6, apply the same exception to the three copies above; the lane section itself no longer
needs work.

Result: F6 open. The contract body is mostly qualified, but the workspace settings line, the
handoff acceptance and the mock capacity copy still contradict D6.

CHANGES: F6 remains open; 8 of 9 blocking ids closed, 3 absolute copies left (EXPERIENCE.md:398,
HANDOFF.md:110, mockups/ux-overhaul.html:5386).

### F6 final re-check (canonical `dcc33f30...`)

The canonical mock is `mockups/ux-overhaul.html`, sha256
`dcc33f303b1d5fbfa8ba24d892584066062efed3cdde77f11d6548eccf8640e8`; `mockups/ux-overhaul-v7-final.html`
is byte-identical (`cmp -s`). All three residuals are fixed:

1. `EXPERIENCE.md:398` now reads "reserved interactive share (default 20%, at least one slot when
   capacity > 1, bounded by the runner)".
2. `HANDOFF.md:109-111` now reads "interactive work does not wait behind batch when a reservation
   exists; batch fills only unreserved slots; capacity 1 reserves nothing, a running batch job
   finishes first and interactive runs before the next batch job".
3. The mock capacity copy at `mockups/ux-overhaul.html:5387` now reads "Слоты под ответы и запуск,
   когда у раннера больше одного слота; остальное уходит сборкам."

The rest of the F6 surface is consistent: `EXPERIENCE.md:270`, `:272`, `:274`, `:527`, `:780` and
`:815` qualify the reservation the same way; all eight "вне очереди" mock occurrences say "когда
есть резерв"; no "на каждом раннере", "never waits" or "starts on its reserved slot" absolute
remains. One copy nuance only: `EXPERIENCE.md:53` still says "The human's answer has a reserved
lane", but the preceding clause qualifies it with "when the runner has a reservation; at capacity 1
it runs before the next batch job". It does not change the rule; change "reserved lane" to
"interactive lane" if a final copy edit is wanted.

F6 is closed. The contract and the mock no longer contradict the capacity-1 rule.

PASS: F6 closed; 9 of 9 blocking ids closed.
