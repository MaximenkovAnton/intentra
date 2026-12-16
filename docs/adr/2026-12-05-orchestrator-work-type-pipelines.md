# 2026-12-05: Orchestrator work-type pipelines

- Status: accepted
- Date: 2026-12-05
- Extends: 2026-11-30-ux-refresh-workspace.md (the workspace tabs) and
  2026-11-27-pulse-screen-data-flow.md (the read models)
- Supersedes: nothing
- Superseded in part: D5 (a new intent opens a front-office discussion) by
  2026-12-15-front-office-starts-with-the-intent.md

## Context

Intentra v1 ran every intent through one fixed chain: intake, spec, spec_critic, plan, build,
review, verify, accept. The order lived in `apps/api/src/orchestrator/flow.ts`, the stage kinds in
`packages/contracts/src/job.ts` and the status machine in `apps/api/src/intents/state.ts`. A bugfix
and a research question paid for the same stages. A plan task already carried `PlanTask.workflow`
in the contract, but the planner did not emit it and the orchestrator did not read it.

The v1 chain also started at creation. `POST /api/projects/:key/intents` enqueued the intake job
immediately, so the human had no place to discuss the idea, narrow it or decide that the work was
not needed. The grill asked about the text of the task, not about its purpose or its alternatives.

The DSH agile plugin is the reference for work types: a board task selects a pipeline by its kind,
and the pipeline is data with stages, agents and limits. Intentra needs the same model at two
levels, the intent and the plan task. The plugin has no research pipeline; Intentra adds one.

ADR files used sequential numbers and several decisions shared one number, so two authors adding an
ADR in parallel collided.

## Decision

**D1: Two levels and a data catalog.** A workflow is `{ id, title, scope, stages }` and a stage is
`{ id, kind, title, maxRounds? }` (`packages/contracts/src/workflow.ts`). The catalog is TypeScript
data in `apps/api/src/workflows/catalog.ts`, with no database table and no admin surface.
`GET /api/workflows` serves it to any authenticated user (`apps/api/src/routes/workflows.ts`). The
web derives the stage rail and the task steps from this payload, so the client holds no stage list.

**D2: Five intent workflows.** `delivery` runs intake, spec, spec_critic, plan, build, review,
verify, accept. `quick-fix` omits spec_critic. `bugfix` runs reproduce before spec.
`project-setup` runs research before spec. `research` runs intake, research, review, accept.

**D3: Six task workflows.** Every plan task carries a `workflow` from the task catalog:
`feature-delivery` (build), `quick-fix` (build), `bugfix` (reproduce, build), `test-authoring`
(tests), `research` (research) and `docs` (docs). The build stage runs the pre-review stages of the
task workflow in order and honours `dependsOn`; review, verify and accept stay at the intent level
in phase 1. A changes pass reopens the task workflow of every task whose acceptance covers its
findings and re-reviews only those tasks. The centre journals each task stage in a `task_runs` row
per build attempt (`apps/api/src/db/schema.ts:461`, migration
`apps/api/drizzle/0012_blushing_king_bedlam.sql`).

**D4: Routing by rules, no selector.** The intent card carries a `kind`: `feature`, `bugfix`,
`quick-fix`, `research` or `project-setup`. A static table maps the kind to the intent workflow
(`apps/api/src/workflows/catalog.ts:118`): feature to delivery, bugfix to bugfix, quick-fix to
quick-fix, research to research, project-setup to project-setup; a missing kind reads as feature.
The card is chosen when the grill submits it, so the human does not pick a pipeline. `validatePlan`
rejects a task `workflow` outside the catalog with a contradiction finding
(`apps/api/src/spec/plan.ts:84`), and a task without the field reads as `feature-delivery`.

**D5: Discussion before the orchestrator.** Creating an intent stores it as `draft` and enqueues
nothing. A user message in `draft` or `clarifying` enqueues at most one stage-less `discuss` job.
The job answers with the front-office prompt from the last 20 messages, has no stage row, and its
reply becomes an assistant intent message. A burst drains through one follow-up when a newer user
message exists (`apps/api/src/orchestrator/discussion.ts:208`). `POST /api/intents/{id}/start`
cancels queued discuss jobs, keeps a running reply, and starts the intake grill as the first stage
(`apps/api/src/orchestrator/flow.ts:321`). `POST /api/intents/{id}/drop` records the reason as an
accepted decision and in the audit, cancels the active work and closes the intent as `dropped`
(`apps/api/src/orchestrator/verify.ts:206`).

**D6: The grill asks why.** The card gains `kind`, `purpose`, `expectedOutcome` and `alternatives`
(`packages/contracts/src/intent.ts:102`). The contract requires a non-empty purpose and expected
outcome and at least one alternative. The front office states what it already knows and asks only
questions that change scope, cost, priority or the decision to do the work. A card with an empty
purpose or outcome fails the card schema and retries with the rejection note; at the attempt cap
the stage fails and the human retries the draft intent (`POST /api/intents/{id}/retry`). A card
with open questions goes back into the grill and, after three attempts, blocks the stage for a
human resume (`POST /api/intents/{id}/stages/resume`). When the answer says the work is not
needed or should be done differently, the front office says so and does not submit a card; the
human drops the intent or restates it.

**D7: Execution and statuses.** The orchestrator derives the next stage from the intent workflow
(`apps/api/src/workflows/navigation.ts:15`) and starts the stage kind the workflow names, including
the new `research` and `reproduce` starters. Intent status stays coarse: the intake card moves a
draft to `clarifying`, the spec to `specified`, the critic to `critiqued`, the plan to `planned`,
the build to `building`, verify to `verifying` and the stage before acceptance to
`awaiting_acceptance`. `dropped` is a new terminal status next to `accepted`, `rejected` and
`cancelled` (`apps/api/src/intents/state.ts`). A research intent writes its report to
`docs/research/YYYY-MM-DD-<slug>.md` on the branch; the centre stores the summary, the changed
files and the link as `Evidence.research`, and the review stage runs a document review.

**D8: ADR names carry the date.** The file is `docs/adr/YYYY-MM-DD-topic.md` and the heading is
`# YYYY-MM-DD: Topic`; the date is the decision date. There is no sequential number. Two decisions
made on one day get distinct topic slugs, and a reference uses the file name. Existing ADR files,
headings and references are renamed. The agile plugin applies the same rule and bumps
`PROMPTS_VERSION` so existing installations adopt it on their next start. The Intentra prompts and
agent seeds state the same rule (`apps/api/src/agents/seed/agents.ts`,
`apps/api/src/orchestrator/prompts.ts`). This ADR follows its own rule.

## Consequences

- A new intent does no work before start, and the human has a place to discuss, narrow or drop it.
- The stage chain is data: a new work type is a catalog entry and, for a new stage kind, a prompt
  and a starter. The web needs a localized label for the new kind and no code change for a new
  workflow.
- A plan can mix task workflows, so a bugfix task adds a reproduction and a docs task edits
  documents while the intent keeps one review, verify and accept pass.
- Old intents keep working: migration 0012 backfills `workflow_id='delivery'`, and a plan task
  without `workflow` reads as `feature-delivery`.
- The review stage is shared, so a per-task review is still a follow-up. A task workflow owns only
  the stages before review.
- Date-named ADRs remove the shared counter and the parallel-write collision. A stale reference is
  now a filename typo, which the docs tests catch for the main documents.
- The catalog is compiled into the API: changing it needs a deployment, and an instance cannot
  edit its pipelines without a release.

## Rejected alternatives

- **A single chain with optional stages or flags.** The v1 chain hid the differences in
  conditionals, so a reader could not see the shape of a work type. A data catalog makes each
  pipeline visible and matches the agile plugin the team already uses.
- **A manual pipeline selector.** The intent kind already classifies the work. A second control
  lets the human contradict it and adds a screen and a validation path for no new information.
- **A database-backed workflow catalog with an admin UI.** Nothing edits pipelines at runtime, and
  a second store would need a migration, permissions, cache invalidation and a fallback for a
  broken row.
- **Sequential ADR numbers with a lock file or a reservation step.** The collision stays possible
  when two authors work in parallel and neither runs the tool. A date and a topic slug need no
  shared state.
- **A per-task review and verify in phase 1.** The shared pass already reviews the whole branch
  once, and the plan acceptance maps findings to tasks. A per-task pass multiplies review cost and
  needs a task-level verdict store.
- **Storing research report bodies in the centre.** The privacy boundary keeps file content on the
  runner; the branch holds the report and the centre holds the link and the summary.

## Rollback

- Code: revert the orchestrator, contracts and web changes to the previous release. Keep the
  additive parts of the migration: `intents.workflow_id` is nullable, `task_runs` is a new table,
  and a null `workflow_id` already reads as `delivery`.
- Data: before the code rollback, change `dropped` rows to `cancelled`, because the previous status
  machine has no `dropped` value. The drop reason stays in the accepted decision and the audit.
- ADR names: no code reads an ADR file name. A rollback renames the files and their references
  only; no stored data or test path depends on the date form.
- Plugin: reinstall the previous plugin build, or set the stored prompts version back and restart
  DSH. New projects created while the date rule was active keep their date-named ADRs.

## References

- [2026-12-05: Web workflow catalog](2026-12-05-web-workflow-catalog.md): the client side of the
  catalog.
- [2026-12-05: Intent list terminal statuses](2026-12-05-intent-list-terminal-statuses.md): the
  `dropped` status in the list model.
- [2026-11-30: UX refresh foundation](2026-11-30-ux-refresh-foundation.md): the workspace the rail
  lives in.
