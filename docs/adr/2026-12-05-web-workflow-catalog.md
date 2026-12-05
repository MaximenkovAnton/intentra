# 2026-12-05: Web workflow catalog

- Status: accepted
- Date: 2026-12-05
- Extends: 2026-11-30-ux-refresh-workspace.md (four tabs, standalone task route)
- Supersedes: nothing

## Context

An intent carries `IntentDetail.intent.workflowId`, and a plan task carries an optional
`PlanTask.workflow`. The orchestrator runs the selected catalog workflow: five intent pipelines
(`delivery`, `quick-fix`, `bugfix`, `project-setup`, `research`) and six task pipelines
(`feature-delivery`, `quick-fix`, `bugfix`, `test-authoring`, `research`, `docs`). A workflow is
`{ id, title, scope, stages }`, and every stage is `{ id, kind, title, maxRounds? }`.
`GET /api/workflows` returns the whole catalog to any authenticated user; no project role applies.

The web shows the intent's stages as a rail and a task's jobs as steps. A second stage list in the
client would drift from the catalog: a workflow can omit `spec_critic`, start with `reproduce`, or
run `research` before `spec`, and the rail has to follow the workflow the orchestrator runs. The
same catalog supplies the human-readable title of a workflow, so the raw slug has no place on a
screen.

## Decision

1. **The catalog is the only source of stage order and workflow titles.** Every intent surface
   reads `GET /api/workflows`; the ordered stages of the intent's workflow, and of the task's
   workflow, define what the screen renders. No stage array, workflow id list or title table lives
   in the client; the one workflow id it names is the `feature-delivery` fallback for a plan task
   without a `workflow` id.
2. **One cache entry.** `apps/web/src/api/readModels.ts` exposes `useWorkflows()` under the query
   key `["workflows"]` with `staleTime: 5 * 60_000`. Intent mutations keep invalidating the
   intent, evidence and list queries; the catalog changes only with a deployment, so the
   five-minute window is the refresh policy.
3. **Pure mappers keep the rules testable.** `apps/web/src/pages/intentWorkflow.ts` holds
   `intentWorkflowOf(detail, catalog)` and `taskWorkflowOf(task, catalog)` (the catalog lookup,
   `feature-delivery` fallback), `workflowRail(workflow, stages)` (one step per catalog stage with
   the `done | current | queued` state, current = the running stage, else the last started stage,
   else the first unfinished stage), `orderedTaskSteps(task, jobs, workflow)` (a task's jobs in the
   workflow's stage order, then `review`) and `workflowTitleKey(id)`/`stageLabelKey(kind)` for
   localization. The module has no React dependency.
4. **Labels are localized by kind and by id.** A stage label is `intent.rail.nodes.<kind>`; a
   workflow title is `intent.workflows.<id>`, with the catalog `title` as the fallback for an id the
   resources do not translate. The catalog title is the source of truth; the resource is the
   translation of a known id.
5. **`StageRail` takes ordered items.** `apps/web/src/ui/primitives/StageRail.tsx` renders an
   `items` array of `{ kind, label, state }` with `state: done | current | queued`, sets
   `--stagerail-count` and `--stagerail-progress` on its shell, and sets `aria-valuemax` to
   `items.length`. The intent overview mounts the compact variant from the intent workflow.
6. **The ten aggregate dots stay.** The workspace header and every list row keep the ten
   `ProgressDots`; the rail is the per-workflow detail under «Обзор». The dots keep their
   `done | live | queued | regressed` vocabulary and the client-side computation from plan, jobs
   and verdicts.

## Consequences

- The catalog is read once per browser session and shared by the intent, execution, task and
  acceptance surfaces; a catalog edit reaches the web after the next deployment and a cache
  refresh, without a client release.
- A workflow the client cannot translate still renders its catalog title, so an added workflow
  degrades to English from the API rather than an empty label.
- The rail length follows the workflow, so `research` shows four steps, `quick-fix` shows seven and
  `delivery` shows eight, while the header keeps ten dots as the aggregate progress across phases.
- The rail and the ten dots describe different things on purpose: the rail is the workflow the
  orchestrator runs, the dots are the fixed ten-phase progress of the product.

## Upgrade conditions

- **A catalog title becomes user-editable.** Titles move from code to a stored, per-instance
  catalog; the web then needs a write path, cache invalidation after the write, and a
  fallback title for an edited row that a language resource does not cover.
- **One workflow carries the same kind twice.** The rail's `kind` key and `intent.rail.nodes.<kind>`
  label stop being unique. The rail and the step ordering then key on the stage `id` and the
  resource becomes `intent.rail.nodes.<stageId>`, or the catalog gains a rule that forbids a
  repeated kind.
