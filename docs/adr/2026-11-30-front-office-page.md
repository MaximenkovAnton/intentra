# 2026-11-30: Front Office page: authors, derived participants and a free-text answer

- Status: accepted
- Date: 2026-11-30
- Extends 2026-11-30-ux-refresh-foundation.md (UX-refresh foundation) and 2026-11-30-ux-refresh-workspace.md (four tabs, standalone task route);
  keeps 2026-11-27-pulse-design-foundation.md (design foundation), 2026-11-27-public-authenticated-routing.md (public and authenticated routing) and 2026-11-27-pulse-screen-data-flow.md
  (screens consume read models) intact. Supersedes nothing.

## Context

The approved mock `docs/mockups/ux-refresh-v2.html` draws a standalone front-office screen with its
own breadcrumb, `h1`, «К обзору», an inline escalation block and a composer (office page
`:2027-2042`). 2026-11-30-ux-refresh-foundation.md decision 4 reserved `/intents/:id/office` for this task and left a
`?office=1` drawer as the interim surface. The mock's message bubbles carry role labels («Intentra»,
«Вы»), which are not an author model, and the «Контекст» tab shows a placeholder instead of the
intent's participants. The human decided the participant source, the free-answer contract, the
surface and the routing (Q1–Q8, recorded); those decisions are not reopened here.

## Decisions

1. **The page is the only front-office surface.** `/intents/:id/office` is a lazy standalone
   sibling route under `authenticatedRoute`, not a child of `intentRoute`: it renders its own
   breadcrumb «Намерения › … › Front Office», `h1` «Front Office», «К обзору» and no workspace
   tablist, so browser Back returns to the workspace. `FrontOfficeDrawer`, its test, the
   `RouteStubs` office stub and the `intentSearch.office` validator are deleted. `?office=1` is
   accepted and ignored — it opens the default «Обзор» tab and no dialog — and the header, the
   overview and the context link to the page instead. Upgrade: a `beforeLoad` redirect if a
   bookmark or notification link still depends on the parameter.
2. **Participants are derived server-side, never stored.** `IntentDetail.participants` = the
   creator as `owner` plus the distinct users from `escalations.answered_by` and
   `intent_messages.author_user_id`, minus the creator; names and avatars come from `users`, and an
   id no foreign key can resolve is omitted rather than rendered raw. Order is owner first, then
   `name`, then `userId` (a total order, no locale collation). Observers, invitations and
   `project_members` are deliberately not read: an idle project member is not a participant.
   Upgrade: an `intent_participants` table seeded from this derivation when invitations, explicit
   intent roles or observers become a real feature.
3. **Authors are nullable and never backfilled.** `intent_messages.author_user_id` is a nullable FK
   to `users(id)` with `ON DELETE SET NULL`; new user messages store the poster, assistant and
   legacy rows stay `NULL`, and `IntentMessage.author` is `{userId,name,avatarUrl} | null`. No
   backfill: the truth is not recoverable and inventing the creator would be fabricated authorship.
   The web renders «Автор не указан» for the null case, «Intentra» for the assistant and «это я»
   only for the viewer's own message. The rollback of this ADR drops the column, so authorship
   written while the new schema was live is lost with it; custom-answer text survives through
   `decision.answer`.
4. **The free answer is a first-class contract field.** `AnswerIntentInput` (and the unused twin
   `AnswerEscalationInput`) accept exactly one of `optionId` or `customAnswer` (trimmed, 1..2000)
   with `note` as the optional rationale. The custom branch stores `answer_option='custom'` and
   `escalations.answer_custom`, records the text as `decision.answer` and forwards
   `{optionId:'custom', label:<text>}` to the runner within the existing `JobAnswerSchema` bounds.
   One `EscalationAnswerForm` serves the page and the «Обзор» sheet. The sentinel is internal:
   `answer_custom` is not exposed on `EscalationSchema`, and the agent-prompt reader resolves
   `answer_custom ?? decision.answer ?? an option literally labelled 'custom'`, never the raw
   sentinel — so a custom-answered row that survives a down + re-apply still reads as its text.
   Upgrade: expose `answerCustom` when an escalation-history surface needs it.
5. **One CSP-safe avatar rule.** `Avatar` renders `<img src>` only for a single-leading-`/`
   same-origin path or a `data:image/…` URI and falls back to initials otherwise. The pinned
   `img-src 'self' data:` is never widened for the OIDC `picture` (a remote URL) and no avatar proxy
   is added. Upgrade: a same-origin avatar proxy when real photos are wanted; the guard and the CSP
   stay.
6. **Additive and reversible.** One generated migration adds the two nullable columns; no table,
   backfill, index, endpoint, event, permission or configuration is added. API → web is a safe
   rollout because a new web reads an absent `author`/`participants` as `null`/`[]`; `git revert`
   of the merged change removes the schema, DTOs, page, components, generated artifacts and docs
   together, and a custom-answered row keeps its text through `decision.answer`.

## Consequences

The Front Office page composes existing read models and primitives; the only new UI files are the
page, `IntentParticipants` and `EscalationAnswerForm`, plus one rule inside `Avatar`. The web loses
the drawer and the honest participants gap sentence, and gains i18n keys for the page, the
participants and the custom answer. The page is covered by `IntentOfficePage.test.tsx`, the two
components by their page tests, the CSP rule by `Avatar.test.tsx`, the contracts by
`packages/contracts/test`, the derivation, authors and custom answer by `apps/api/test`, and the
surface, Back and phone parity by `apps/web/e2e/intent-workspace.spec.ts`.
