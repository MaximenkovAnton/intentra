# UX mock v2

`ux-refresh-v2.html` — clickable mock of the Intentra UX refresh. Open it in a browser.
All data is demo data; the page says so. The brand mark is embedded, so the file works
offline and on its own.

## What the mock encodes

- **Workspace tabs:** Обзор / Контекст / Исполнение / Приёмка. Spec and Critic are not
  top-level tabs; spec is part of a task workflow, critic is not shown on the overview.
- **Execution is one hierarchy:** intent → tasks → subtasks, all rendered with the same
  row (title, 10 dots, time in state, navigation, indentation, collapse). Each task has its
  own workflow pill and opens a task page with a task-specific workflow (Текстовый,
  Frontend, API, QA). There are no pipeline cards or a separate subtask list.
- **10 dots:** 1 grill, 2 spec + review, 3 plan, 4–7 task execution (lit = done, pulsing =
  in progress, dark = queued; can regress), 8 DoD verification, 9 tests, 10 done.
- **Intents:** sticky local search and filters, groups В работе / В очереди / Завершённые,
  one continuous list with progressive loading; completed sorted by completion time.
  Titles wrap on mobile instead of being truncated.
- **Controls:** custom listbox, checkbox, switch and radio; no native select/checkbox/date
  input. People/date filters are intentionally absent until the data model exists.
- **Front Office** is a separate page, not a drawer.
- **Global search:** wide topbar field that opens the same Ctrl K palette; local Intents
  search stays separate.
- **Mobile:** bottom nav + «Ещё» sheet, full-width search, no horizontal overflow; long
  hashes and paths use a prefix + copy button.

## What is intentionally not in the mock

- Real API wiring, auth, PWA install flows, the landing page and the brand icon (unchanged).
- Participant/date filters (no data model yet) and the date picker.
- A workflow field on `PlanTask`: the current contract has no per-task workflow, so the mock
  shows the target model. The implementation needs a contract decision.
- Navigation changes: existing sections are kept and marked «аудит отдельно».

## Open questions for review

1. Navigation: which current sections stay global, which move into a project/context?
2. Local search: add `q` to `GET /api/intents`, or reuse `/api/search` with a summary
   projection?
3. Task workflow: extend `PlanTask` with a workflow/orchestrator reference, or derive it from
   the stack/agent? This changes the plan contract.
4. Front Office route name: `/intents/:id/office` versus a nested route.
5. Light theme: the mock is dark only (current palette); the app keeps both themes.
