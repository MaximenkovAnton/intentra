# 2026-12-15: Front office starts with the intent and owns the conversation

- Status: accepted
- Date: 2026-12-15
- Extends: 2026-12-05-orchestrator-work-type-pipelines.md (the discussion before start),
  2026-12-09-intent-scope-and-batching.md (A15, the assistant determines the scope) and
  2026-12-12-queue-lane-and-read-model.md (the interactive lane)
- Supersedes: 2026-12-05-orchestrator-work-type-pipelines.md decision D5 in part (a new intent
  enqueues an opening front-office turn; the human still starts the intake stage explicitly) and
  2026-11-30-front-office-page.md decision 3 in part (the viewer's own message no longer renders the
  «это я» label; the null-author and assistant labels stay)

## Context

The front office was a stage-less `discuss` job that ran only after a user message. It answered in
markdown, could not ask a structured question, and the intent screen rendered the conversation as
one long page block. The front office had no way to learn why the work exists or what outcome the
human wants before `Start`, and the "Ассистент определит" composer choice left the scope empty.

An empty scope was a dead end. `POST /api/intents/{id}/start` requires a project anchor, the
scope question lived only in the intake stage, and intake could not run before the start. In
addition, the dispatcher only offered jobs whose intent anchor or scope project matched a runner
binding, so a project-less discussion job was never offered. Answering a scope question wrote
`intent_projects` but left `intents.project_id` null, so the next stage still read no anchor.

The user asked for seven changes: the front office is an LLM that answers, user messages look
like a normal messenger, its replies are the highest-priority work, it starts as soon as the
intent exists, "the assistant decides" works with multi-select project options, it can say it is
ready to start, and the chat scrolls and opens at the newest message.

## Decision

1. **An opening front-office turn starts at creation.** `POST /api/workspaces/{key}/intents` and
   `POST /api/projects/{key}/intents` enqueue one stage-less `discuss` job after inserting the
   draft. The opening job writes no user message. A queued opening job is refreshed in place when
   the human posts a message or answers a question batch, so one job answers the newest input.
   While a discuss job is running, the existing burst rule keeps one follow-up for the newest
   message. `Start` cancels queued or offered discuss jobs and lets a running reply finish.
2. **The front office owns structured discovery.** The discussion prompt lets the agent call
   `ask_user_question` (`user-question/ask`) and forbids the submission tools. It must answer the
   human directly, gather the card template (`kind`, `purpose`, `expectedOutcome`,
   `alternatives`, `objective`, `users`, `jobs`, `inScope`, `outOfScope`, `constraints`,
   `successSignals`, `assumptions`, `risks`) and ask every material question in one batch. While
   the intent has no scope, the first question is `kind: scope`, `Какие проекты затронуть?`,
   with two to four options, every option carrying `projectKeys`; the detected project set comes
   first as the recommendation, is never preselected, and the answer accepts several projects.
   When the intent already has a scope, the scope question is not asked again. Once the scope is
   set and the work is understood, the agent ends with the readiness sentence in the human's
   language: `Я всё понял, готов приступить к выполнению.` or `I understand the task and am ready
   to start.` The agent never starts the work itself.
3. **A scope-less intent is dispatchable.** `nextQueuedJob` offers a stage-less job of an intent
   with no anchor and no `intent_projects` rows to a runner that has an active binding to any
   project of the intent's workspace. The offer names one bound project of that workspace as
   `projectKey`, so the runner has a checkout to read. Only this empty-scope case falls back to
   the workspace; scoped intents, runner groups and pinned runners keep their project matching.
   `replaceIntentScope` sets `intents.project_id` to the first selected project (or null for an
   empty scope) in the same transaction as the answer, and the flow resolves
   `intentPromptAnchor` where it used the anchor column, so an already-scoped intent with a null
   anchor still progresses. `Start` still requires a non-empty scope.
4. **A front-office reply is the first work offered.** A `discuss` job is ordered before `intake`
   and every other interactive job, independent of the intent priority. The interactive lane, the
   workspace reservation, batch pause and the intent priority order within the remaining jobs do
   not change. The dispatch query and the queue read model share this order.
5. **The conversation is a messenger, not a page log.** `FrontOfficePanel` renders the history in
   a bounded scroll region with a maximum block size and vertical overflow. It opens at the
   newest message, follows new messages to the bottom and preserves the reading position when an
   earlier page is loaded. The viewer's own messages align right without an author row, name,
   avatar or the «это я» / «that's me» badge; the assistant stays left as `Intentra`, other users
   stay left with their name and avatar, and a legacy row without an author keeps «Автор не указан».
   The `Start` action requires a non-empty scope and ignores a stage-less discuss job while it is
   active, because the front office does not start the work and should not hide the human's
   action; an active stage job still blocks it.
6. **No new wire.** This change adds no endpoint, contract field, database column or migration.
   The scope answer uses the existing `POST /api/intents/{id}/answers`, the opening job uses the
   existing `discuss` payload, and the queue uses the existing lane and priority fields.

## Consequences

The front office speaks first and can collect the scope and the intent card through the same
question surface the intake stage uses. A workspace intent created with "Ассистент определит" has
a working path: the opening job runs on a workspace-bound runner, asks the scope batch, writes the
scope and the anchor, and the Start action then enables and the intake stage proceeds. The user
sees an answer even when no project was named at creation, and the conversation no longer makes
the timeline tens of screens long. The cost is one extra stage-less job per created intent, a
workspace fallback in dispatch for un-scoped intents, and a priority rule that lets a front-office
reply precede an urgent intent's intake job.

A queued opening job is refreshed instead of accumulating a queue of old prompts. One active
discuss job per intent stays the rule. A runner bound to only part of a workspace can run an
un-scoped front-office job and read the workspace project it is bound to; the scope question
gives the human the full workspace project list. The readiness sentence is prompt behaviour, not
a parsed protocol field: the human presses the existing `Start` action.

## Alternatives

- **Keep the front office as a message-only chat and let intake start only after Start.**
  Rejected: the user has to press Start before the assistant asks why the work exists, and the
  "assistant decides" scope question stays unreachable.
- **Start intake automatically at creation.** Rejected: the human must keep the explicit start
  decision; the opening job is a conversation turn, not a stage, and the intake stage still owns
  the card.
- **Let the discuss job submit the card.** Rejected: the card is the intake stage's contract and
  selects the workflow; submitting it before Start would move the intent through stages the user
  has not started.
- **Offer a project-less job to every runner.** Rejected: a runner with no binding in the
  intent's workspace has no checkout for that work. The fallback is limited to runners with an
  active binding in the same workspace.
- **Drop the anchor column.** Rejected: it is read by scope, notification and dispatch paths; the
  scope answer keeps it consistent with the first scope project and the flow resolves the scope
  when the column is null.
- **Parse the readiness sentence in the web to add a separate start control.** Rejected: the
  existing Start action already sits in the header and "Сейчас" aside and now stays available
  while the front office runs. Parsing localized prose would add a coupling without a new action.

## Rollback

Revert the API, prompt, web, tests and documentation changes together. No migration or contract
change is involved. A queued stage-less discuss job without `replyToMessageId` is still a valid
old payload; the old result handler posts its summary as an assistant message and skips the
follow-up drain. An old web restores the inline message log and the «это я» badge.
