# 2026-11-29: Intentra administrator and the AI agent team

Status: accepted

File: `docs/adr/2026-11-29-intentra-administrator-and-agent-team.md`

## Context

Intentra already has an **instance administrator**: `users.is_admin`, derived on every login from
membership in the OIDC group `intentra-admins` (`apps/api/src/auth/provisioning.ts:12`). It is not
a project role, and there is no screen for assigning it or managing users. Until this change the
flag also opened project surfaces: the API resolved a project role for an instance admin who was
not a `project_members` row and returned the project, its intents, memory, notifications and
runners to them. That made the administrator able to read and change any customer project without
being invited to it.

At the same time the pipeline has a team of AI agents, but only inside the agile pipeline plugin:
its goals are not part of the product, nothing declares which agent handles which stage or stack,
and the repository ships no skills for them. An operator cannot tune the team without editing the
plugin, and the orchestrator has no way to hand a job to a pre-configured agent.

The runtime of a job is not known when the centre enqueues it (`runtime: 'auto'`): it may be DSH,
a generic CLI, or the mock. The existing stage prompts are the working contract, so the new agent
layer must be additive: without a selected agent the prompt must stay byte-for-byte what it is
today.

## Decision

The decisions agreed with the human on 2026-11-29; the implementation that carries them is the
`agent-contracts`, `agent-seed-catalog`, `api-agent-team`, `rbac-membership`, `runner-skills-mcp`,
`orchestration-agent-selection`, `web-agent-team` and `agent-team-docs` work.

**D1 — Who the administrator is.** `users.is_admin`, provisioned from the OIDC group
`intentra-admins` (`apps/api/src/auth/provisioning.ts:12`, `apps/api/src/db/schema.ts`). This ADR
adds no separate assignable instance role, no user-management screen and no password path; sign-in
stays OIDC-only.

**D2 — RBAC: the administrator does not bypass membership.** The only source of project access is
a `project_members` row; `is_admin` never replaces it. The instance admin is treated as a
non-member on project, intent, memory, members, runner, notification and SSE surfaces: `403` on an
existing and on a missing/archived project alike, and no rows for other people's projects in read
models and lists. The gates that used to branch on `is_admin` (`apps/api/src/auth/rbac.ts`,
`apps/api/src/routes/auth.ts`, `apps/api/src/routes/projects.ts`, `apps/api/src/routes/runners.ts`,
`apps/api/src/read-models/`, `apps/api/src/routes/events.ts`) are removed. The flag now only labels
the instance profile and unlocks instance-wide administration (D3, D8). Instance-wide surfaces —
the agent and skill catalogue under `/api/admin/agents*` and `/api/admin/skills*` — remain
administrator-only through `requireAdmin`, the first real consumer of that guard. Release
publication is unchanged and stays behind `RELEASE_PUBLISH_TOKEN`, not the role.

**D3 — The team lives in the centre.** Postgres tables `agents`, `skills` and `agent_skills`
(migration `apps/api/drizzle/0008_strong_darkhawk.sql`), the `/api/admin` API and the admin screen.
The runner stores no team rules; it receives the selected material with the job.

**D4 — Delivery into a job.** When a job is created, the orchestrator selects an agent for the
job's stage, prepends the agent section to the stage prompt and puts the agent reference and the
catalogue of that agent's skills into the job payload (`JobPayloadSchema.agent` /
`JobPayloadSchema.skills` in `packages/contracts/src/job.ts`). A build task is selected by its plan
`stack`; a build task whose plan entry has no `stack` is not resolved at all and runs with no agent
section and the unchanged stage prompt (`apps/api/src/orchestrator/flow.ts`). Both payload fields
are optional, so stored payloads and retried jobs without them still parse; without an agent the
prompt is the stage prompt of the intent's pipeline, not a fixed byte-for-byte one — the quick-fix
build runs its own build variant ([2026-12-05: Orchestrator work-type
pipelines](2026-12-05-orchestrator-work-type-pipelines.md),
`apps/api/src/orchestrator/prompts.ts`).

**D5 — Agent selection.** An agent declares the stages it serves, the stacks it serves and a
`sortOrder`; the fallback agent is one row. The selector (`apps/api/src/agents/resolve.ts`) filters
enabled non-fallback agents by stage, filters by stack (an empty stack set means any stack, and a
stack-specific agent wins over a universal one), and matches `reviewLens` for review by exact agent
slug. Plan tasks carry an optional `stack` from `PlanTaskSchema`; a build task with a stack that
matches no agent falls back instead of failing the plan, while a build task without a `stack` gets
no agent at all (D4). On the stages that resolve an agent, no match means `general-purpose`
(fallback) and the existing stage rules, and a job never fails because the catalogue is empty.

**D6 — Skills.** Skills are not entered per job. The selected agent receives the catalogue of its
own skills, and the runtime decides what to load through the runner MCP tools `skills_list` (slug,
title, description) and `skill_load` (`{slug}` → body); the catalogue travels in the job payload.
The prompt names the tools but does not list the skills, so the context stays small. The centre
bounds the catalogue at the trust boundary (goal ≤ 8000, title ≤ 200, description ≤ 200, body
≤ 8192, ≤ 20 skills per agent, ≤ 48 KB of bodies) both on save and on job creation; the runner
re-validates the same limits when it accepts an offer and declines an oversized or malformed
catalogue with a reason (`crates/runner-core/src/job.rs`). CLI adapters without MCP get only the
prompt — a documented limit, not a failed job.

**D7 — Catalogue freshness.** Built-in agents and skills are seeded from the repository
(`apps/api/src/agents/seed/`) only when the `agents` table is empty, in one transaction at API
start; a second start inserts nothing. Afterwards the administrator edits the rows, and there is
no automatic sync with the repository or the agile plugin and no versioning of the built-in
catalogue.

**D8 — Scope.** The team is one global catalogue for the instance. There are no per-project agents,
no inheritance and no project-level override; the UI and the API do not take a project.
Built-in agents are ordinary rows the administrator may edit or delete, except `general-purpose`,
which cannot be deleted, disabled or lose the fallback flag (`409 CONFLICT`). An agent slug and a
skill slug are immutable after creation.

### Scoped verification policy

Dev agents — the stack-specific seeded ones and the generic `general-purpose` — verify a change
with the linters and only the unit/integration tests that the change touches. The full
unit/integration suite, e2e and architecture tests run once at the `verify` stage, which is
Intentra's single gate stage (there is no separate `testing` stage; if one appears later, the full
unit/integration set moves there). Exceptions: the task itself is to write or change such a test,
or a test that used to pass now fails — then it is run. The rule lives in `buildPrompt`
(`apps/api/src/orchestrator/prompts.ts:41`), shared by every dev agent including the generic one,
and is repeated in the goal of each seeded build agent and of `general-purpose`
(`apps/api/src/agents/seed/agents.ts:16`). No separate generic-dev agent is added: fallback plus
the build rules cover it.

## Consequences

- **Security: no break-glass.** An instance admin who is not a member loses access to customer
  projects; this is deliberate. An orphaned project is prevented by the last-owner guard, which
  refuses to remove the last `owner` of a project (`apps/api/src/routes/members.ts`); recovering a
  project whose only owner has left the organisation is a manual SQL operation for the operator,
  not an application path. Removing a member also clears their `active_project_id` and their
  runner bindings in the same transaction, so a removed member's runner stops receiving jobs.
- **Sign-in.** Membership in `intentra-admins` still makes the user an instance admin; users are
  added to that group in Pocket ID, outside the app (`docs/operations/idp.md`).
- **Catalogue content in git.** The seed is committed content (23 agents, 16 skills, roughly
  103 KB). It is inserted only into an empty table, so later edits by the administrator are never
  overwritten by a deploy; a database restored from an older backup keeps its older catalogue.
- **Payload size.** The payload carries the agent reference and the skill bodies of the selected
  agent. The zod limits bound the worst case at roughly 120 KB; an oversized catalogue fails
  `insertJob` with a validation error before a runner is offered the job, instead of breaking the
  dispatch of a stored job.
- **No per-project teams.** Every project uses the same agents. A customer that needs different
  rules needs a catalogue change that affects every project.
- **Model choice stays with the runner.** An agent does not pin an LLM model or provider; it only
  carries goal, stages, stacks and skills.
- **Skills only through MCP.** DSH and generic-CLI runtimes that connect
  `intentra-runner mcp --job` get the catalogue; a bare CLI adapter gets the prompt alone, and the
  DSH profile is not materialised with native skills.
- **Fallback and plan portability.** A plan task without `stack` is still valid: its build job
  runs with no agent section and the stage prompt of its workflow, so old stored plans keep
  running.
- **Display names.** The flag is labelled «Администратор интентра» in the UI (RU/EN), and the
  instance-only «Команда агентов» entry appears in the sidebar, rail, «Ещё» sheet and command
  palette only for that user.

## Rollback

Revert the feature branch. RBAC needs no data migration: membership rows are untouched, and the
previous image simply reinstates the `is_admin` bypass of `project_members` for project access —
reads and writes alike: the old `projectAccess` returned an admin before the membership and role
check, so owner-only write routes open as well. The catalogue schema rolls back with the
committed down SQL (`apps/api/drizzle/rollback/0008_agent_catalog.down.sql`:
`SET lock_timeout = '10s';` then `DROP TABLE IF EXISTS "agent_skills"`, `"skills"`, `"agents"`).
Order: stop the new API, run the down SQL, keep the previous image — it never reads the three
tables. Only catalogue rows created after the deploy are lost; no project, intent, memory or runner
row is touched. The job payload stays backward compatible in both directions: the old runner
ignores the unknown `agent`/`skills` fields (serde defaults) and the old centre omits them. A
revert of `rbac-membership` alone is not a supported partial rollback: the catalogue consumers stay
in the tree and remain active — agent selection in `apps/api/src/orchestrator/flow.ts`, the
`/api/admin` routes in `apps/api/src/routes/agents.ts` and the admin screen
(`apps/web/src/pages/AgentsPage.tsx`) — so the catalogue stays wired and in use; only reverting the
whole feature branch removes them.
