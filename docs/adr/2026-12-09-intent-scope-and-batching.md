# 2026-12-09: Intent scope and batching

## Status

Accepted.

Supersedes: 2026-11-30-ux-refresh-workspace.md decision 2 (the standalone task route) only; the
rest of that ADR stays accepted.

## Context

The contract keeps one intent with a scope of one or more projects in the workspace. The assistant
detects the scope from the statement and the workspace, the scope question is the first question in
the batch, and the plan waits for the answer
(`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:774`, `:826`). The answer must be
consistent across the UI, the API and the runner protocol.

The feasibility review found three blocking gaps:

- The Work attention card answered one question in a sheet, while the contract requires one batch
  in one place (F4).
- The DSH tool sends a `questions` array, but the adapter kept only the first question, and the
  runner host held one pending question per job (F5).
- The task route and `?panel=execution&task=` were both called canonical (F9).

The decisions below close those gaps. The decision table in
`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:795-806` stays the source; this
record states the trade-off and the rejected alternatives.

## Decision

**D4.** The Work attention card's "Ответить" opens the intent at `?q=<firstQuestionId>`; the batch
is answered only on the intent screen.

**D5.** A batch is one payload with `batchId` and a `questions` array; the answer is one POST with
one answer per question. The runner protocol, the DSH adapter, the mock adapter and the fixtures
carry the batch. The single-question path stays for released runners.

**D9.** The task deep link is `?panel=execution&task=<taskId>`; `/intents/:id/tasks/:taskId`
redirects to it.

**A15.** The assistant determines the intent scope from the statement and the workspace; the scope
question is the first question in the batch ("Какие проекты затронуть?" with the detected set
recommended, not preselected); the composer defaults to "Ассистент определит"; "Все проекты (N)" is
an explicit choice. The human can always adjust the scope in the batch.

## Consequences

- One batch surface. Work opens the intent at `?q=<firstQuestionId>`; the intent screen hosts the
  card and the answer. There is no per-question sheet in Work.
- One batch wire. One payload carries `batchId` and a `questions` array; one POST carries one answer
  per question. The runner protocol, the DSH adapter, the mock adapter and the fixtures change in
  the batch slice. A released runner keeps the single-question path.
- One canonical task link. The router, the tests and the docs use
  `?panel=execution&task=<taskId>`; `/intents/:id/tasks/:taskId` redirects to it.
- One intent has one scope. The plan waits for the scope answer, and the same task is not copied
  per project.

## Alternatives

- Answer the batch inside Work and reuse the batch card. Rejected: the contract keeps one batch
  surface on the intent screen, and the Work card opens the intent (F4).
- Send one question per message with one answer at a time, and keep one card. Rejected: the batch
  needs a `batchId` and a `questions` array on the wire, and the pending map and the fixtures carry
  the batch (F5).
- Keep both task link forms canonical. Rejected: the router, the tests and the docs need one
  canonical form, and the other redirects (F9).
- Let the human preselect the scope in the composer and skip the question. Rejected: the detected
  set is recommended rather than preselected, the composer defaults to "Ассистент определит", and
  the human adjusts the scope in the batch (A15).
- Create one intent per project for a multi-project change. Rejected: one intent has one scope and
  one plan, and the plan groups tasks by project (A15).
