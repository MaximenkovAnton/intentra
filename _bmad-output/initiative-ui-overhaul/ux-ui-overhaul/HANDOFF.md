# UX overhaul: development handoff

Status: accepted for development on 2026-12-09. This folder is the contract; the implementation task
owns the code. Written in English per the repository rule for disk artifacts.

## What is final

- `EXPERIENCE.md` - the behaviour contract: information architecture, flows, states, roles,
  accessibility floor, dependencies, decisions D1-D10.
- `DESIGN.md` - the visual contract: Pulse tokens, the softer light palette, the light primary
  override, components and surface layouts.
- `mockups/ux-overhaul.html` - the clickable mock, self-contained, 1440/1024/390, both themes,
  demo data, no network.
- `mockups/ux-overhaul-v7-final.html` - the versioned snapshot of the same mock.
- `mockups/screens.html` - every screen, panel, overlay, role, state and frame as a direct link.
- `mockups/tests/` - the automated check: `screens.mjs` is the source of truth for the catalog and
  the test, `build-catalog.mjs` regenerates the catalog, `run.mjs` opens every case in headless
  Chrome.
- `docs/adr/` - the decision records that close the contract decisions:
  [`docs/adr/`](../../../docs/adr/).

The three independent reviews are `.working/review-ux-final.md`,
`.working/review-a11y-final.md` and `.working/review-feasibility-final.md`. Their blocking findings
are closed by the contract decisions D1-D10 and the mock fixes.

## Verification

Run from `mockups/`:

```bash
node tests/run.mjs
```

Expected result on this tree: 163 of 163 cases pass, 37 of 37 contrast pairs pass, 405 of 405
catalog links exist. A failure names the screen, the issue and the probe payload. Set
`CHROME=/path/to/chrome` if headless Chrome is not at the default path. Use `node tests/run.mjs work`
to run one group.

The test covers every screen and state kind, the register notice, the scope batch, the runner-row
target, the skip link, the modal focus trap and focus restore. It checks the screen kind, the `h1`,
the overlay, console errors, horizontal overflow, duplicate ids and accessible names. It computes
WCAG contrast from the token blocks; it does not replace a screen-reader pass.

Known warnings: 59 cases report inline text links with a 22 px line box. WCAG 2.5.8 exempts links
inside a sentence; buttons and standalone controls are 24 px on desktop and 44 px on phone.

## Decisions the build must follow

D1: the migration maps project roles to one workspace role (owner if owner of any project, else
editor, else viewer); access widens inside the workspace; `project_members` stays as a derived view
for one release.

D2: project keys are globally unique in this phase; `/projects/:key` resolves without a workspace.

D3: active attention is a read model over unresolved notification events grouped by intent; the
Journal lists the same rows after they resolve or are read.

D4: the Work attention card opens the intent at `?q=<firstQuestionId>`; the batch is answered only on
the intent screen.

D5: a batch is one payload with `batchId` and a `questions` array; one POST carries one answer per
question; the runner protocol, adapters and fixtures change with it; the single-question path stays
for released runners.

D6: `reserved = min(capacity - 1, max(1, floor(capacity × share)))` for capacity > 1, and `0` for
capacity 1, where interactive is offered first.

D7: members see workspace settings; the owner edits, editors and viewers read a summary, non-members
get the 403 panel.

D8: the instance admin creates workspaces; the migration seeds one; `/register` stays closed.

D9: `?panel=execution&task=<taskId>` is the canonical task link; `/intents/:id/tasks/:taskId`
redirects.

D10: a runner-offline notification opens `/runners?runner=<id>`, scrolls the row into view and
highlights it; there is no runner sheet.

D11: runner bindings come from the project keys the runner declares in `hello`, validated by the
runner owner's editor or owner role; the web shows bindings, never paths or files. There is no
workspace runner policy and no machine picker in project create.

D12: intent runner groups live in the intent details advanced block; a group pins one runner bound to
all its projects; a pinned runner is not replaced silently; the intent offers continue-on-auto,
choose another runner, or split the group.

## Implementation order

The ten slices follow the feasibility review and are ordered by what unblocks the rest. Each slice
updates its row in `docs/capabilities/` and the affected e2e tests in the same diff.

1. **Contract decisions and ADRs.** Record D1-D10 as ADRs, update the delta and remove the
   superseded four-bar priority section. Acceptance: no blocking finding lacks a decision; no TBD
   remains.
   Files: `_bmad-output/.../EXPERIENCE.md`, `DESIGN.md`, `.working/workspace-model-delta.md`,
   `docs/adr/2026-12-09-*.md`.
2. **Workspace model, RBAC and migration.** Add `workspaces`, `workspace_members`,
   `projects.workspace_id`, `users.active_workspace_id`; run the role mapping; add workspace guards
   and `/api/workspaces`. Acceptance: the migration maps every user by D1, no access outside the
   rule, a migration test passes. Files: `packages/contracts/src/workspace.ts`,
   `apps/api/src/db/schema.ts`, a new migration, `auth/rbac.ts`, `routes/workspaces.ts`, tests.
3. **Intent scope, workspace projects and runner bindings.** Add `intents.workspace_id` and the
   project list, the optional scope seed, workspace-scoped project create (connect a runner now or
   later, no machine picker), settings, invite and owner-only acceptance. Sync `project_runners` on
   `hello`: add the declared projects where the runner owner has editor or owner role; a missing key
   marks the row stale (`stale_at`) and keeps it for the read model; delete only on loss of access, a
   revoked runner or a deleted project; never expose a path.
   Acceptance: one intent reads back two or three projects from every read model; a non-owner project
   create returns 403. Files: `packages/contracts/src/intent.ts`, `read-models.ts`,
   `apps/api/src/intents/service.ts`, `routes/*`, web API types.
4. **Design foundation and shell.** Land the DESIGN tokens and the new light palette, the missing
   primitives, the workspace switcher placement, the tablet rail fix, the phone bar, the back row,
   the sticky action and the keyboard-aware composer. Acceptance: the token tests and the contrast
   script pass; the layout audit passes at 1440/1280/1024/768/390 and 200%; the PWA starts at `/work`.
5. **Batched questions and assistant scope.** Add the question kind and batch model, the scope
   question, one submit, the unsure and free-text paths, the provisional default, the assistant
   prompt and the runner protocol/adapters. Acceptance: one intake produces one batch with the scope
   question first; one POST stores one decision per question; a mock runner asks and answers a batch;
   the old single-question path still works.
6. **Project-bound planning, dispatch, runner groups and acceptance.** Add `projectId` to plan
   tasks and jobs, `intent_runner_groups` (one group per project, default one auto group), a group
   pin to a runner bound to all its projects, the per-project dispatcher and the per-project
   acceptance summary. Acceptance: a three-project plan
   groups by project; a job goes only to a runner bound to its project; a project without a runner
   keeps its tasks queued while others run; the overall acceptance waits for every project.
7. **Queue and interactive lane.** Add the lane, the reservation formula, the workspace reservation
   policy (not a runner policy), the runner batch pause and the queue read model. Acceptance: interactive work does not wait behind batch when a reservation exists; batch fills only unreserved slots; capacity 1 reserves nothing, a running batch job finishes first and interactive runs before the next batch job; the queue shows position and a
   range or "unknown"; no timer invents progress.
8. **Work home and create.** Add `/work`, the redirects, the composer, the project filter, the
   attention cards, the intent rows with the priority glyph and the queue strip. Acceptance: create
   opens the intent; the project filter scopes the list, counts and queue; `/overview`, `/today` and
   `/intents` redirect; the layout and a11y tests pass.
9. **One intent screen and the Journal.** Merge the office and the tabs into the single screen: the
   timeline, the batch question card, the conversation, the "Сейчас" aside, the panels and the
   per-project acceptance. Add the advanced runner groups in "Детали" (split the scope, pin a
   group, continue on auto). Add the Journal over resolved and read rows and the per-kind targets.
   Acceptance: a panel deep link opens on load and Back closes the panel; a batch answer collapses
   the card and leaves Work and the bell; the Journal has no actions.
10. **Remaining surfaces, PWA and proof.** Workspace settings, invite, project create, project
    detail, runners capacity and queue with the project bindings of each runner, memory scope,
    settings combobox, agents polish, public and CLI pages, push tag, docs, capabilities and the
    evidence run. Acceptance: every surface in the
    map exists at 1440/1024/390 in both themes and role variants; all repository gates pass; the
    18 AA evidence items have a fresh result.

## Risks

- The runner protocol change is the largest hidden cost. The batch needs a `batchId`, a question
  array, a pending map and fixtures; released runners need the single-question path.
- The workspace migration changes access on live data. Rehearse it on a copy, keep a rollback, and
  test the role mapping.
- The read-model churn touches every screen. Keep the old single-project shape as a compatibility
  branch until the UI migrates.
- The orchestrator is the most sensitive code. Existing single-project intents must keep working.
- Do not start schema or screen work before Slice 1 records the decisions.

## Not built

The mock is a prototype: state is in memory, the assistant detection, runner connect and registration
end at the Pocket ID step, and there is no API, SSE, push or PWA. Those are implementation work, not
mock claims. The delivered artifact is the contract, the mock, the catalog and the test.
