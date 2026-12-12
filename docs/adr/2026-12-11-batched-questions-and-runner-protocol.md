# 2026-12-11: Batched questions and the runner protocol

## Status

Status: Accepted

## Context

The UX overhaul asks every material question of one intake round in one batch, with the scope
question first. The centre stored one escalation row per question with no grouping, the DSH host
kept only the first entry of a `params.questions` array, and the centre sent the answered row to
every running job. A released runner still asks one question and must keep working, so the new
shape cannot break the old wire.

The 2026-12-09 ADR (`2026-12-09-intent-scope-and-batching.md`, decisions D4 and D5) fixed the batch
contract in the abstract. This record fixes the wire, the storage, the two routes, the host mapping
and the event names that deliver it.

## Decision

**D-1. The batch wire is additive.** `job.question.question` stays the legacy
`CreateEscalationInput` and accepts `QuestionBatchSchema = { batchId, questions }`.
`job.answer.answer` stays `{ escalationId, optionId, label }` and accepts
`{ batchId, answers: [{ optionId?, label }] }`. `PROTOCOL_VERSION` stays `1` and there is no version
gate. Both shapes are permanently tested on the TypeScript side
(`packages/contracts/test/runner-protocol.test.ts`) and the Rust side
(`crates/runner-core/src/protocol.rs`). The committed fixtures are
`fixtures/runner/job-question.json` and `fixtures/runner/job-answer-batch.json`; the legacy
`fixtures/runner/job-answer.json` stays the single answer and still parses. A released runner's
single-question path keeps working, and the centre mirrors the ask shape in its frame.

**D-2. Migration 0017 stores the batch on `escalations`.** The migration adds nullable
`batch_id text` and `kind text`, and `position integer NOT NULL DEFAULT 0`. It backfills
`batch_id = id` and `kind = 'decision'` and creates `escalations_intent_batch_idx` on
`(intent_id, batch_id)`. The rollback drops the three columns and the index; rows survive. The
nullable columns keep the previous api writing during the deploy window. A row the previous api
wrote keeps null `batch_id`/`kind`; the DTO falls back to `batchId = id` and `kind: "decision"`.

**D-3. Two routes carry the answer.** `POST /api/intents/{id}/answers` takes
`{ batchId, answers }` and answers every open question of the batch in one transaction. A partial,
unknown or duplicate answer set is `400 VALIDATION` with `details.missing`, `details.unknown` or
`details.duplicate`, and it writes nothing. A retried answer is `409 CONFLICT`. When every row of
the batch is `expired` the answer is `410 ESCALATION_EXPIRED`. `POST /api/intents/{id}/answer`
stays in the tree and in the OpenAPI document as `deprecated: true`. It answers exactly the
addressed open row under the intent lock and applies no completeness rule, so a batch can be
answered one row at a time through it. The completeness rule is the new route's alone.

**D-4. The frame follows the ask shape, not the route.** A legacy single-question row
(`batch_id = id`, and a null-batch previous-API row) sends the legacy
`{ escalationId, optionId, label }` frame immediately, whichever route answered it. A batch sends
one `{ batchId, answers }` frame, ordered by `position`, only when every row of the batch is
`answered` or `expired`. An answered row contributes its stored label and an expired row its
default label. A partial answer sends no frame; the last answer or the expiry pass sends it.

**D-5. The intent row lock is the one concurrency control.** The batch store and both answer routes
start their transaction with `SELECT id, status FROM intents WHERE id = $1 FOR UPDATE` and read the
status from that row. A terminal status writes nothing and answers `409 CONFLICT`; the batch store
maps it to `{ cancelled: true }` and still commits the `job.question` sequence. The expiry pass
takes the same lock in the same order, so a concurrent answer waits and then sees committed rows.
The lock makes the check-then-insert and the guarded
`UPDATE ... WHERE status = 'open' RETURNING id` atomic, so the batch index stays non-unique and a
retransmitted or concurrently duplicated frame stores one batch and publishes once.

**D-6. The side effects run after the commit.** The decisions, the escalation rows and the
`intent_projects` replace are one unit of work. After the commit, in order: the memory write per
decision (skipped for a null project, a failure is logged and not returned), one
`question.batch_answered`, `intent.updated`, the audit `intent.questions.answer { batchId, count }`
(the old route keeps `intent.escalation.answer`) and one notification resolution per question. No
memory call or SSE publish sits inside the transaction, so a rolled-back answer leaves no graph
node and a committed answer cannot miss its event.

**D-7. One 30-minute TTL per batch and four lazy triggers.** The expiry pass takes the intent lock,
loads the intent's open rows older than 30 minutes, and groups them by `batch_id ?? id`. It updates
only `status = 'open'` rows to `expired` and resolves one `provisional` default decision per
question it expires: `answerOption = defaultOption`, rationale
`Escalation timed out; the default option was applied`, evidence `timeout:<batchId>`. It then
publishes one `question.batch_answered` with `status: "expired"` and sends one `job.answer` per
batch. An answered row is never selected or rewritten, and two concurrent passes expire once. Four
triggers call the pass first: the detail `GET` (viewer), the old answer route, the new answer route,
and runner `job.question`. The 5-second sweep is not a trigger and no timer is added; the host waits
31 minutes for the batch.

**D-8. The scope answer is typed and written with the decisions.** A `scope` question answer
carries `projectKeys`, or an `optionId` whose option carries `projectKeys`. An option without keys
cancels the ask, and `customAnswer` or `unsure` on a scope question is `400`. Every key must belong
to `intent.workspaceId` and appear once. The answer replaces `intent_projects` in the same
transaction as the decisions: it deletes the intent's rows and inserts the keys at 0..n-1. The
runner label is `projectKeys.join(', ')`. An empty list clears the scope, stores the decision answer
`no projects` and sends the label `no projects`. A null-workspace intent answers `400`.

**D-9. The DSH host keys pending by `batchId`.** `batchId = "{jobId}:{start_nonce}:{n}"`, where
`start_nonce` is the host start time in nanoseconds captured once in `RunnerHost::new`, and `n` is a
per-host counter from 1. A restarted host has a new nonce, so a requeued job asks a new batch while
the centre dedupes a retransmitted frame on the batch id. The pending map is
`HashMap<batchId, PendingBatch>`, and `forget(jobId)` removes every entry with that job id. Each
`params.questions[i]` becomes one card: `kind` comes from `params.kind` when it is `scope` or
`decision`, else the exact text `Какие проекты затронуть?` makes it a `scope` question, else it is
`decision`. A scope option without a non-empty `projectKeys` list cancels the whole ask. The answer
removes the entry by `batchId`; entry `i` maps to the `i`-th stored question id, the DSH result is
`{ answers: [{ id, selected: [label] }] }`, and a length mismatch resolves the ask with
`{ cancelled: true }`.

**D-10. One SSE family names the batch.** `question.batch_created` replaces
`escalation.created` and `question.batch_answered` replaces `escalation.answered`. Each event
carries `batchId`, `questionIds`, `intentId` and the top-level `workspaceId`, and no per-question
escalation event is published. The web shell invalidates `["intents"], ["today"]` on creation and
`["intents"], ["today"], ["notifications"]` on answer. Notifications stay one row per question
until slice 10, and an anchorless intent skips the project-scoped notification instead of throwing.

## Consequences

- A released runner keeps its single question and its single answer, and the centre branches on the
  ask shape instead of the route. Both wire shapes stay tested, so an old runner keeps a proof.
- The new route answers a whole batch or nothing, and the old route stays a compatible one-row
  path. Removing the old route and the old shape is a later slice, not this one.
- The interim Front Office form answers a one-question batch through the new route. A multi-question
  post waits for the batch card in slice 9.
- The deploy window stays safe: the previous api writes rows with null `batch_id` and `kind`, and
  the DTO fallback reads them as one-question decision batches until the new api is in place.
- Expiry is lazy on four triggers. A batch with no viewer, no answer and no runner question expires
  on the next trigger, not on a timer.

## Alternatives

- **Bump `PROTOCOL_VERSION` and refuse old runners.** Rejected: a released runner cannot be updated
  from the centre at will, and the additive union keeps it working.
- **A `question_batches` table.** Rejected: two writes and a join in every read for a grouping the
  `batch_id` column already carries.
- **Replace the answer body in place.** Rejected: a released client posts the old body, and the
  deprecated route is the compatibility path.
- **Per-row `FOR UPDATE` plus a retry.** Rejected: two locks for no gain, and the intent row is the
  natural serialisation point for its questions.
- **A timer for expiry.** Rejected: four lazy triggers cover the same wait, and slice 7 can add a
  timer when unattended expiry is needed.
- **A nullable scope answer instead of the `no projects` sentinel.** Rejected: the journal keeps one
  string answer today, and the nullable form can wait until the journal must distinguish the empty
  scope.

## Rollback

`apps/api/drizzle/rollback/0017_batched_questions_down.sql` drops `escalations_intent_batch_idx`
and the three columns; the rows and their earlier data survive. The new route and the batch event
names stop; `POST /api/intents/{id}/answer` and the released-runner single-question path keep
working. Revert the web listener and the answer mutation with the rest of the diff.
