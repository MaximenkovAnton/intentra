# 2026-12-12: Single intent screen and the Journal

- Status: Accepted
- Date: 2026-12-12
- Supersedes: `docs/adr/2026-11-30-ux-refresh-workspace.md` decision 1 (four routed tabs, replaced by
  one `/intents/:id` screen with `?panel=`), decision 2 (the standalone task route, replaced by
  `?panel=execution&task=` rendered by `TaskView`) and decision 3 (the legacy redirect map, replaced
  by the redirect table below); `docs/adr/2026-11-30-front-office-page.md` decision 1 (the standalone
  office page is the only front-office surface, replaced by the conversation in the screen timeline
  and an `/intents/:id/office` redirect).
- Keeps intact: `docs/adr/2026-12-09-intent-scope-and-batching.md`,
  `docs/adr/2026-12-09-notifications-and-journal.md`,
  `docs/adr/2026-12-10-runner-binding-and-intent-groups.md` and
  `docs/adr/2026-12-12-work-home-and-read-model.md`. The batch wire keeps
  `docs/adr/2026-12-11-batched-questions-and-runner-protocol.md`.

## Context

The UX contract turns `/intents/:id` into one screen: header, timeline, the "Сейчас" aside and six
panels. The four routed tabs split one intent across four pages and two conversation surfaces. The
standalone task page and the standalone office page repeat the workspace header and make Back depend
on where the reader came from. The front office is a conversation, so it belongs to the timeline of
the screen, not to a second route.

The Journal is the history behind the bell. The bell shows active decisions, and the inbox mixes
unread, read and resolved rows with one optimistic mark-read action. A human who wants the history
reads rows that carry no decision, and a mutation the reader cannot undo competes with the bell.
`docs/adr/2026-12-09-notifications-and-journal.md` decided the Journal shape and the exact targets;
the web did not implement them. `docs/adr/2026-12-10-runner-binding-and-intent-groups.md` decided
that the runner groups live in "Детали"; the block had no web surface.

The intent screen and the Journal need no new write path. The intent read, the batch answer, the
runner-group endpoints, the queue and the acceptance data already exist.

## Decision

1. **One URL and six panels.** `/intents/:id` is the one intent screen. The search carries
   `?panel=spec|plan|execution|checks|files|acceptance`, `?task=<taskId>` for one task inside the
   execution panel and `?q=<questionId>` for one question in the batch card. The router keeps the
   one `/intents/$id` route and the `intentSearch` validator. The screen composes the header
   (workspace breadcrumb, scope chips, priority chip, participants, lifecycle actions), the
   timeline (batch card, conversation, plan, progress, checks and acceptance summaries), the
   "Сейчас" aside and the "Детали" sheet. `intentScreen.ts` holds the pure mappers, and the panel
   registry covers every `INTENT_PANELS` key. Opening a panel from the screen pushes history, so
   Back closes it; a deep link opens the panel on load.
2. **Every legacy URL redirects into the one screen.** The redirects run in `beforeLoad` with
   `replace: true`, so the old URL never enters history:

   | Old URL | Target |
   | --- | --- |
   | `/intents/:id/office` | `/intents/:id` |
   | `/intents/:id/spec` | `?panel=spec` |
   | `/intents/:id/critic` | `?panel=spec`, `hash: "spec-check"` |
   | `/intents/:id/plan` | `?panel=plan` |
   | `/intents/:id/build` | `?panel=execution` |
   | `/intents/:id/execution` | `?panel=execution` |
   | `/intents/:id/acceptance` | `?panel=acceptance` |
   | `/intents/:id/memory` | `?panel=spec` |
   | `/intents/:id/context` | `?panel=spec` |
   | `/intents/:id/evidence` | `?panel=acceptance` |
   | `/intents/:id/tasks/:taskId` | `?panel=execution&task=:taskId` |

   No `Outlet`, tablist or child route remains. An unknown route stays the public 404.
3. **One batch card, one POST.** `BatchQuestionCard` renders one card per `batchId` in the server
   order and answers every open question of the batch with one
   `POST /api/intents/:id/answers` body `{batchId, answers}`. Nothing is preselected, there is no
   per-question submit, the draft survives a reload in `localStorage`, and success replaces the card
   with "Ответы отправлены · этап продолжается" and invalidates the intent, Work and bell reads. A
   viewer sees the options disabled and sends no mutation.
4. **Runner groups live in "Детали".** `RunnerGroupsBlock` reads
   `GET /api/intents/:id/runner-groups`, keeps a draft and saves the whole partition with one `PUT`.
   It splits the scope, moves projects, pins a group only to a runner bound to every project of the
   group, continues a waiting group on auto and merges adjacent groups. A waiting group names its
   reason and keeps its actions. A viewer reads the block and sees no control.
5. **The Journal is read-only history.** `/notifications` lists only read or resolved rows, grouped
   by date, with the filters "Все / Решённые / Прочитанные" mapped to `status=history|resolved|read`
   and the workspace scope. Every row is an anchor with its final state and its exact target. The
   page renders no action and calls no mark-read mutation. The bell sends `unread=true`, so a
   resolved or read row never occupies its slots, and opening a bell row still marks it read.
6. **One target rule.** `notificationTargetPath` in `packages/contracts/src/notifications.ts` maps
   every kind to its target; the web row and the API channel renderer both call it. An `escalation`
   opens `/intents/{id}?q={questionId}`, an `acceptance` opens `/intents/{id}?panel=acceptance`, a
   `gate_failed` opens `/intents/{id}?panel=execution` plus `&task={taskId}` when it has one, and a
   `runner_offline` opens `/runners?runner={runnerId}`. A missing pointer falls back to
   `/notifications`. The push payload stays kind, project, title and deep link.
7. **The Runners deep link scrolls and highlights, it does not open the sheet.**
   `/runners?runner=<id>` scrolls `#runner-<id>` into view and adds `p-runner-row--highlight`. The
   card's own "Детали" still opens `RunnerDetailSheet`, and closing it no longer rewrites the URL.
8. **No migration and no new route.** The schema stays at `0019_queue_lane.sql`. The task id comes
   from `jobs.payload.taskId`, and the Journal is a read model over the existing
   `notifications.source_id`. The batch, runner-group, queue and acceptance wires are unchanged. The
   API and the web deploy together; the new notification fields are nullable and the new `status`
   parameter is optional, so an old client keeps the unscoped read.

## Consequences

The intent becomes one screen: one URL answers where the intent is, what it waits for, and what the
human can do. Back closes a panel instead of leaving the intent. The Journal loses its actions and
becomes the history the bell promises; the bell keeps marking rows read. One target helper replaces
two copies of the URL shape. The cost is a web rework, the deleted tab pages, the task page, the
office page and the single-answer form, and one `jobs` lookup per Journal page and per `gate_failed`
delivery. The API keeps the single-answer route for released runners; the web no longer calls it.

## Shortcuts and upgrade conditions

- One open batch per intent. Upgrade: a batch selector when the intake can open two.
- The task id comes from `jobs.payload`, not a column. Upgrade: a `notifications.task_id` column.
- The bell keeps one row per event. Upgrade: a read model grouped by intent.
- A missing pointer falls back to `/notifications`. Upgrade: a stored target on the row.
- The `files` panel is an alias that renders the execution panel at its changed-files block.
  Upgrade: a typed file-level read model.
- A panel close replaces and a panel open pushes. Upgrade: a history-index check if Back ever leaves
  a duplicate base entry.
- The "Сейчас" queue position is one workspace queue read filtered to the intent. Upgrade: a
  per-intent queue read.

## Rollback

Rollback is `git revert` of the merged branch. The additive contract fields, the generated
artifacts, the web screen, the redirects and these documents revert together. An old web ignores
the extra notification fields and keeps the old tabs. No migration runs, so no schema rollback is
needed. The Journal returns to the inbox with its mark-read action, and the deleted pages return
with the revert.
