---
name: Intentra
description: 'The behaviour contract for Intentra: a workspace groups projects, runners and members; one intent spans one or more projects; Work is the workspace home; questions are batched; notifications are pointers; the interactive lane keeps answers out of the batch queue. English on disk; the product UI is RU/EN.'
status: draft
updated: '2026-12-09'
sources:
  - .working/target-model.md
  - .working/workspace-model-delta.md
  - .memlog.md
  - .working/current-state-audit.md
  - .working/patterns-research.md
  - mockups/ux-overhaul.html
  - mockups/ux-overhaul.css
  - mockups/ux-overhaul.js
  - DESIGN.md
  - ../../../docs/development/web-ui.md
  - ../../../docs/capabilities/index.md
  - ../../../docs/capabilities/web-*.md
  - ../../../docs/architecture/overview.md
  - ../../../AGENTS.md
---

# Intentra — Experience Spine

This is the behaviour contract for Intentra after the 2026-12-09 UX rethink and the workspace delta. It defines information architecture, states, interactions, accessibility and the key flows. Visual values live in `DESIGN.md`; this document references them as `{colors.accent}`, `{components.priority-icon.*}`, `{spacing.dialog-md}`. The contract is English on disk per the repository language rule; the product UI is RU with an EN mirror.

Form factor: responsive web plus PWA, three breakpoint classes: desktop ≥1200, tablet 768–1199, phone <768 (reference 390×844). Every screen ships with capability parity across the three classes; the phone is not a viewer. There is no native app in this phase.

The clickable mock is [mockups/ux-overhaul.html](mockups/ux-overhaul.html) with its CSS and JS: 1440, 1024 and 390 frames, both themes, demo data, no network. The mock shows intent; this document and `DESIGN.md` are the contract when they disagree. The mock may still change; the surfaces and states named here stay the source of truth.

## Foundation

Intentra turns an intent into reviewed, verified work. A human states what is needed, an agent team works on a local runner, the system asks only the material questions, and the human accepts evidence. The control plane never receives code, diffs, logs, test output, transcripts or keys: the runner reports statuses, findings, metadata and a content-free diff summary. Privacy is restated at the point of doubt, next to acceptance, changed files and runners, not only on the landing.

**The entities.** A **workspace** ("Пространство") is the active product/team context. It groups projects, runners and members, has a name, a key, the viewer's role and a project count, and scopes every product surface. A **project** ("Проект") is one repository with its own runner binding, branch policy and settings. An **intent** belongs to one workspace and has a **scope**: one or more of that workspace's projects. A **runner** is bound to one or more projects. **Membership** is workspace-level (owner / editor / viewer); projects inherit access. The **instance admin** is a separate flag and gets no project access without workspace membership.

**The 2026-12-09 decisions (including the workspace delta).** Work is the active workspace's home: it merges the overview, the intent list and active notifications. The workspace switcher is the primary context control; the project filter is secondary inside Work. An intent is one route with a conversation timeline and a "Сейчас" aside; artifacts are panels, not tabs; the standalone Front Office page is removed. Questions are asked in one batch and answered in one pass; the assistant determines the intent's projects and confirms the scope in that batch. A notification is a pointer to a decision and leaves the active surfaces when the decision is answered or accepted. Phone root surfaces keep the bottom bar; detail surfaces use a back row and a sticky primary action; tablet uses the left icon rail. Terms are simplified: Front Office becomes "Обсуждение" and its actor "Ассистент"; gate becomes "проверка"; stage becomes "этап"; AC and DoD become plain words; "раннер" stays technical with a one-line explanation. Priority is a four-bar icon, not a word. Notification history is a separate Journal. The brand uses the ready PNG lockup and mark, not a generated logo and not "PULSE" text. The mockups are clickable HTML for every surface, and the landing is in scope as one screen. `AGENTS.md` already makes the mobile web and PWA first-class; this contract adds full capability parity.

**The four jobs and the secondary jobs.** Primary: create an intent; see where intents stand; open a notification and answer; find what failed and recover. Secondary: switch workspace and project; browse, filter and sort intents; discuss an idea and decide whether to start it; manage workspace membership; check runners and their load. Every primary job starts on Work and ends on one intent screen. A notification is never a second inbox.

**The ten principles.**

1. One object, one place. The workspace is context, the intent is the object; an intent has one URL and one screen, and its questions, plans, failures and acceptance live in it.
2. Plan before work. The human starts explicitly; the scope is confirmed in the batch; build starts only after a visible plan. A draft intent runs no stages and only discusses.
3. Ask in one batch, answer in one pass, in place. The scope control is part of the batch; there is no interrogation and no per-question submit.
4. Human first, depth behind "Детали" and panels. Plain words by default; ids, sha, events and stage ids on demand.
5. Show the state machine honestly. Current stage, what happens now, what is next, what waits and the queue position; unknown is a value, not a spinner.
6. Evidence ends the task. Acceptance shows the content-free summary and the checks; code stays on the runner.
7. Interrupt only for decisions. Durable attention lives in Work and in the intent; a notification resolves with the item, not with a dismiss.
8. Interactive beats batch. The human's answer has a reserved lane; the UI promises it and shows capacity honestly.
9. Capability parity, not layout parity. Desktop, tablet and phone expose the same functions and analogous paths; the phone is not a compressed desktop.
10. One block, one focus. A calm composer, 8 px between neighbours, no overlapping hit areas; colour and motion mean state, and reduced motion keeps every meaning.

**Roles.** Membership is workspace-level; project access is inherited. The UI hides unavailable controls but never relies on hiding for authorisation; the API checks the same rules. The instance admin is not a workspace role and gets no project access without membership. A runner is managed by its owner.

| Action | Viewer | Editor | Workspace owner | Instance admin |
|---|---|---|---|---|
| Read the workspace, its projects, intents, timeline, panels, memory, runners | ✓ | ✓ | ✓ | only with workspace membership |
| Create, discuss, start, answer, send, pause/continue, retry, cancel/drop an intent | — | ✓ | ✓ | — |
| Confirm or adjust the intent scope | — | ✓ | ✓ | — |
| Accept, rework, create a project, edit project settings, manage workspace members and settings, registration token | — | — | ✓ | — |
| Rename, rotate or revoke a runner, pause its batch lane | — | — | — | runner owner only |
| Agent and skill catalogue | — | — | — | instance admin only |

**Interface system.** The Pulse token layer in `DESIGN.md` is the only source of visual values. Dark is the default; light is an equal mode; "Системная" follows the OS. Language is RU primary and EN mirror through `react-i18next`; dates and numbers use `Intl`; `document.documentElement.lang` follows the active locale. PWA install, offline read, push for decisions, reduced motion and WCAG 2.2 AA are part of the contract, not add-ons. The brand uses the ready assets in `apps/web/public/brand`: the lockup for the wide sidebar and public header, the mark for the rail and phone top bar, no generated mark and no "PULSE" text.

**Technical frame that shapes behaviour.** React 19 SPA, TanStack Router/Query, one SSE stream at `/api/events` (heartbeat 20 s, reconnect with `Last-Event-ID`, backoff 1–30 s), Web Push, OIDC Pocket ID without passwords. The active workspace and project are carried in the URL and the user profile. Mutations are optimistic where safe (an answer, a priority change, a mark-seen) and pending-then-confirmed where irreversible (acceptance, cancel, delete). The centre and runner split is the privacy boundary.

## Information Architecture

Every surface is available at every breakpoint class. The phone column says whether the surface is a root (bottom bar) or a detail (back row + sticky action).

### Surface map

| Surface | Route | Purpose | Primary action | Phone |
|---|---|---|---|---|
| Work | `/work?workspace=<key>&project=<key>` | The active workspace's home: what needs the human, what is in motion, what is queued, what finished; create an intent | Answer an open question; open an intent; create | root |
| Intent | `/intents/:id` | The whole case: workspace, project scope, conversation, questions, state, plan, checks, acceptance | Answer, start, pause, retry, accept | detail |
| Intent task | `/intents/:id/tasks/:taskId` | Deep link into one plan task inside the same intent screen | Back to the intent | detail |
| Projects | `/projects`, `/projects/:key` | The active workspace's repositories; a project's settings and runner binding | Open a project; create a project (workspace owner) | root; project section detail |
| Workspace settings | `/workspace` | Workspace name, key, members and roles, project list, default runner policy, reserved interactive share | Invite, change role, configure | detail |
| Runners | `/runners?workspace=<key>&project=<key>` | Capacity by project, the queue, the reserved interactive lane and the workspace total | Connect, pause batch, inspect a job | root |
| Memory | `/memory?workspace=<key>&project=<key>` | Claims and decisions; search; freshness; scoped to the workspace and optionally one project | Search, open a source | root |
| Settings | `/settings`, `/settings/notifications` | User profile, language, theme, motion, time zone, channels, PWA | Change a preference | detail |
| Agents | `/agents` | Instance-admin catalogue of agents and skills | Enable, edit | root |
| Journal | `/notifications?workspace=<key>` | The workspace's history of resolved and read notifications; no actions | Open an old item | root |
| Public | `/`, `/login`, `/register`, `/auth/error` | Explain, enter, recover | Sign in | public |

### Redirects and old routes

| Old route | New target | Rule |
|---|---|---|
| `/overview`, `/today`, `/intents` | `/work` | Keep `?workspace=` and `?project=` when present |
| `/intents/:id/office` | `/intents/:id` | The standalone office page is removed |
| `/intents/:id/spec` | `/intents/:id?panel=spec` | Spec panel |
| `/intents/:id/critic` | `/intents/:id?panel=spec` | The spec panel opens on its "Проверка спецификации" section |
| `/intents/:id/plan` | `/intents/:id?panel=plan` | Plan panel, grouped by project |
| `/intents/:id/build`, `/intents/:id/execution` | `/intents/:id?panel=execution` | Execution panel, grouped by project |
| `/intents/:id/acceptance` | `/intents/:id?panel=acceptance` | Acceptance panel, per-project checks |
| `/intents/:id/evidence` | `/intents/:id?panel=acceptance` | Checks and evidence are summarised in acceptance |
| `/intents/:id/context`, `/intents/:id/memory` | `/intents/:id?panel=spec` | Decisions, claims and bounds live in the spec panel |
| `/projects/:key/intents` | `/work?project=:key` | Project-scoped Work; the workspace resolves from the project |
| `/projects/:key/memory` | `/memory?project=:key` | Project-scoped memory; the workspace resolves from the project |
| — | `/workspace` | New: workspace settings and members |

Redirects use `replace: true` and run before render. An unknown route is the public 404, not an empty shell.

### Navigation

| Range | Shell | Contents and rules |
|---|---|---|
| ≥1200, D | 240 px sidebar + 56 px top bar | Sidebar: workspace switcher at the top (primary), create button, Work, Projects, Runners, Memory, Settings; Agents for an instance admin. Top bar: search/palette trigger, bell, avatar. |
| 768–1199, T | 72 px icon rail on the left + top bar | The workspace mark or avatar at the top of the rail, the create action, the same sections; icon tooltips on hover/focus and the same names in `aria-label`. The rail occupies the left grid area at every tablet width; it never renders at the bottom right. No bottom bar. |
| <768, P | 5-slot bottom bar: Work, Projects, Runners, Memory, More | Root surfaces keep the bar. Detail surfaces (intent, project section, workspace settings, settings section) replace it with a back row and a sticky primary action. The composer sits above the safe area and the keyboard. |

Shell rules: the workspace switcher is the primary context control at every width; the active workspace is visible in its chip and in the top bar. The project filter is a secondary control inside Work, never the primary switcher. The command palette is an accelerator, never the only path. The bell is a shortcut to active attention; its "Все" link opens the Journal. Counts update by SSE without reload; zero is hidden. The active section follows the route. The back row contains a 44 px back button, breadcrumbs and one overflow action menu. The sticky action repeats the primary action of the current state and a "Детали" button.

### Workspace switcher, project filter, palette, bell, More

**Workspace switcher.** The primary context control. It shows the workspace avatar, name, key, the viewer's role and "N проектов"; the list is searchable and lists the workspaces the user belongs to. The trigger has `aria-haspopup`, `aria-expanded` and `aria-controls`. Choosing a workspace crossfades the Work content, persists the active workspace, updates `?workspace=`, closes the layer and returns focus to the trigger. It is not the project filter and never lists projects.

**Project filter.** Secondary and local to Work. A chip row under the segments: "Все проекты (4)" by default, then one chip per project, with the selected chip using an accent border and tint. It scopes the list, the counts and the queue strip; it updates `?project=` and never changes the workspace. The composer default follows it: "Все проекты (N)", a chosen project, or "Ассистент определит". No native select.

**Command palette.** `⌘K`/`Ctrl+K` everywhere except inside an open modal layer; a top-bar trigger; a full-screen search sheet on phone. Groups: Actions, Go, Intents, Projects, Runners, Memory. The workspace is the context; the palette can switch it, but it never silently changes the workspace. Search is server-side with 150 ms debounce and 50 results; when search is unavailable, commands and local navigation remain with the line "Поиск недоступен — доступны команды". `↑/↓` move, `Enter` opens, `⌘/Ctrl+Enter` opens a new tab, `Esc` closes and returns focus. `Tab` stays inside the palette.

**Bell.** Shows active, unseen notifications in the active workspace: open questions, acceptance ready, failed check, runner offline or a project without a runner. Opening an item marks it seen and removes it from the bell and the badge; Work keeps the active card until the decision resolves. The badge is the unseen count, capped "99+"; the accessible name includes the visible number ("Уведомления, 2 новых"). A row names the workspace and the project(s) and points to the exact target. "Все" opens `/notifications` (the Journal). On phone the bell is a bottom sheet with a 44 px close button.

**More.** A bottom sheet on phone: Work, Projects, Journal (with the unseen count that matches the bell), Settings, "Пространство" for the workspace settings and members when the user is an owner, Agents for an admin, language, theme, install the app when available, sign out. The avatar menu carries the same "Пространство" entry for an owner, plus Settings, language/theme and sign out. Height by content, maximum 85vh, internal scroll, close button 44 px.

### Old intent tabs → panels

| Old tab | Old route | New target | Content |
|---|---|---|---|
| Обзор | `/intents/:id` | `/intents/:id` | The conversation timeline, scope and "Сейчас" |
| Спека | `/intents/:id/spec` | `?panel=spec` | Spec, acceptance criteria, "что должно быть готово", version, sha |
| Критик | `/intents/:id/critic` | `?panel=spec` (check section) | Findings, verdict, rounds, "что улучшили" |
| План | `/intents/:id/plan` | `?panel=plan` | Tasks grouped by project, dependencies, statuses, runner |
| Исполнение | `/intents/:id/build` | `?panel=execution` | Jobs grouped by project, live statuses, findings, changed files, links |
| Память | `/intents/:id/memory` | `?panel=spec` (decisions) | Claims, decisions, freshness, sources |
| Доказательства | `/intents/:id/evidence` | `?panel=acceptance` | Per-project checks, verdicts, links, cost, one acceptance |

The base `/intents/:id` is no longer a tab. It is the single intent screen and the target of every intent link.

### Deep links

- `/intents/:id` is the one intent URL. Panels: `?panel=spec|plan|execution|checks|files|acceptance`. A task: `?panel=execution&task=<taskId>`; the canonical `/intents/:id/tasks/:taskId` redirects to it. A question: `?q=<questionId>` scrolls to that field in the question card and focuses its legend.
- `/work?workspace=<key>&project=<key>` scopes Work; the workspace is primary, the project is secondary. `?workspace=` and `?project=` are preserved across redirects. `?returnTo=` survives a 401 and returns the user to the exact target after login.
- `/workspace` opens the workspace settings and members for an owner. `/runners?workspace=<key>&project=<key>` scopes the capacity and queue; `/memory?workspace=<key>&project=<key>` scopes memory; `/notifications?workspace=<key>` scopes the Journal.
- Notification and push links use the exact target: question, acceptance panel, failed task, runner sheet. If the target is gone, a 404 panel says "Здесь ничего нет. Возможно, ссылка устарела." with "К работе"; it is never an empty screen.
- External links (PR, docs) open in a new tab with `rel="noopener noreferrer"`.

## Voice and Tone

The voice is calm, exact, second person and active. No exclamation marks, no "успешно", no raw error codes or internal ids at the first level. State the consequence in one line. Explain a technical term the first time in human words.

| Do | Don't |
|---|---|
| "Скажите, что нужно. Получите проверенный результат." | "Революция в разработке! 🚀" |
| "Пространство «Платформа» · задачи распределятся по проектам." | "Project: platform; workspace: …" mixed in one line |
| "Все проекты (4)" / "Ассистент определит" | A native select with four projects or a hidden default |
| "Какие проекты затронуть? Рекомендуем backend + api + web." | "Выберите репозитории (multi-select)" |
| "Ответ запомнится как правило пространства." | "Настройки успешно сохранены!" |
| "Нужен раннер проекта web. Подключите машину — остальные проекты продолжают." | "Runner missing" / "Ошибка 503" |
| "Пока тихо. Сформулируйте первый интент — это одна фраза." | "Нет данных" / "Список пуст" |
| "Ждёт свободный слот. Позиция 2, примерно 8–12 минут." | "No active stage" / "Почти готово" |
| "Изменённые файлы: 4 файла, +186 / −24." | "Diff: 4 files changed" at the first level |
| "Принято. Эпизод записан в память проекта." | "Задача успешно завершена ✓" |
| "Вы наблюдатель: можно смотреть, но не менять." | "Недостаточно прав (403)." |

### Terms

One term per concept, mirrored in RU/EN.

| RU | EN | Not used |
|---|---|---|
| Пространство | Workspace | проект, организация, команда (for the context) |
| Проект | Project (repository) | пространство, репозиторий (in human text; repo allowed in details) |
| Область интента | Intent scope | набор репозиториев, мультипроект |
| Проекты интента | Intent projects | копии задачи, подзадачи по проектам |
| Интент | Intent | задача, тикет (for the object) |
| Намерение | Intent statement | промпт |
| Обсуждение | Discussion | Фронт-офис, чат, чат-бот (for the surface) |
| Ассистент | Assistant | бот, ИИ, фронт-офис (for the actor) |
| Этап | Stage | стадия, фаза, шаг пайплайна |
| Проверка | Check / verification | гейт, валидация |
| Спецификация | Spec | спека (in human text; short form allowed in details), ТЗ |
| Критерии приёмки | Acceptance criteria | AC in human text; AC-1 allowed in details |
| Что должно быть готово | Definition of Done | DoD in human text; DoD allowed in details |
| Приёмка | Acceptance | аппрув, подписание |
| Вопрос | Question | эскалация, блокер |
| Рекомендация | Recommendation | дефолт, предвыбранный вариант |
| Допущение | Assumption | гипотеза, дефолт |
| Очередь, позиция в очереди | Queue, queue position | ETA as a precise promise |
| Интерактивная полоса | Interactive lane | приоритетный поток, VIP-очередь |
| Раннер | Runner | агент, сервер, воркер; explain once: "машина, где выполняется работа" |
| Память проекта | Project memory | база знаний |
| Изменённые файлы | Changed files | дифф (before "Детали") |
| Детали | Details | дополнительно, ещё |
| Наблюдатель | Viewer | гость, читатель |
| Владелец / Редактор пространства | Workspace owner / Editor | админ (for a workspace) |

**Status words are always dot + word.** "Идёт исполнение", "Ждёт ответа", "Ждёт вас", "В работе", "В очереди", "На паузе", "Принят", "Возвращён в работу", "Отменён". Runners: "собирает", "простаивает", "подключается", "офлайн". Claims: "свежо", "устарело", "противоречит", "не проверено". Priority: the word appears in the tooltip and details ("Низкий", "Обычный", "Высокий", "Срочный"), never as a full word in rows or cards.

**Numbers and time.** Duration "2 мин 14 с", "1 ч 40 мин"; date "27 ноября"; time "18:43"; relative "2 с назад"; diff "+186 / −24"; coverage "4 из 7". Numbers, ids, branches and sha use `{typography.mono-sm.fontSize}` with tabular numerals. At the first level ids are hidden behind "Детали".

**Landing.** The public promise aligns with the product: state → agent team → questions → a reviewed result, now for a workspace and its projects. The demo shows the real loop (one question batch, a scope question, a progress card, an acceptance card) with sample data labelled as illustrative. No fake metrics, no live-looking counters without a source. The CTA is the same sign-in.

**EN.** Mirrors the tone, not word for word. User content (intent statements, specs, findings, messages) is not translated and carries its own `lang`.

## Questions

The agent asks every material independent question in one batch. A batch has 1–4 questions by default; more only when the questions are truly independent, and the card shows the count. Each non-scope question has 2–4 visible options and a free-text "Свой вариант"; the scope control is the exception: it lists the detected project set as toggleable project chips with one recommended set, plus a free-text variant. Every option states its consequence in one line (reversible, cost, scope). One recommendation is marked with a text label and one reason: "Почему это рекомендуется: …". The recommendation is never preselected.

**Scope question.** The assistant determines which projects the intent touches from the statement, the workspace and the project list. The batch always shows the scope control, pre-filled with the detected set and the header chips; the human can confirm or adjust it before submit. When the statement does not identify the projects, the control becomes the question "Какие проекты затронуть?" with the detected project chips (one recommended set) and a free-text path. The answer becomes a decision the plan follows. The human writes one intent; there are no per-project copies. If a selected project has no runner, the intent shows "Нужен раннер проекта X" and that project's tasks wait; the other projects continue.

**Question first.** When the batch is open, the question card is the first card after the statement; the conversation follows it. The decision is not buried under history.

**One card, one submit.** The question card holds every open question and the scope control (a question when the projects are unclear), numbered, with a progress line "Отвечено 0 из 2". "Ответить все" is enabled only when every question has an answer, and the disabled reason is visible. There is no per-question submit, no dialog per question and no page change.

**Unsure and default.** "Не знаю, решите сами" is a valid answer and records an intent decision the plan follows. A timed-out default is shown as a provisional decision ("Ответ не пришёл вовремя — применили рекомендацию: …") and is never silent. The card and the decision record name it as provisional.

**Draft and offline.** A draft answer survives navigation and reload; it is kept in local storage per intent and per question. When the connection is down, submit is disabled with the reason "Нет связи. Ответы сохранятся; отправим, когда связь вернётся." The draft retries automatically when the connection returns; no offline mutation queue is promised.

**After submit.** The card shows an optimistic "Отправлено", then collapses to a summary of the answers ("Ответы отправлены · этап продолжается"). The notification resolves and leaves Work and the bell. The stage resumes; if the submit fails, the card reopens with the selected answers intact and an inline "Не отправилось. Проверьте связь и попробуйте снова."

| Question state | What the human sees | What they can do |
|---|---|---|
| Open, unanswered | Full card; progress 0 of N; submit disabled with the reason | Answer, "Позже", open "Детали" |
| Scope pre-filled | The detected project chips with one recommended set; the scope row is part of the batch | Confirm, adjust, write a variant |
| Scope unresolved | "Какие проекты затронуть?" with detected project chips | Confirm the recommended set, adjust, write a variant |
| Partly answered | Progress k of N; the remaining questions highlighted | Finish, change answers, leave and return |
| Submitting | Button `aria-busy`, answers locked, card keeps its height | Wait; no double submit |
| Submitted | Collapsed summary of every answer and the time | Read; the card leaves when the stage moves on |
| Failed | Card open, inline error, selections kept | Retry |
| Expired or provisional | "Применили рекомендацию: …" and a "допущение" label | Read; a new question is needed to change it |
| Project without a runner | "Нужен раннер проекта web" and a connect link | Connect a runner, wait; the other projects continue |
| Viewer | Options visible, disabled; no submit | Read; the line "Наблюдатель не может отвечать" |

## Notifications

A notification is a pointer to a decision, not a record. It carries workspace, kind, project(s), intent, the question or the failed step, and age. Active attention appears in Work (one card per decision) and in the intent (banner and question card). The bell shows unseen active notifications in the workspace; the badge is the unseen count. The Journal is the workspace's history.

**Kinds and targets.** One row per intent, not per question: a new question on the same intent updates the row in place ("2 вопроса"). Push uses one tag per intent, so a newer push replaces the older one.

| Kind | Row text example | Deep link | Leaves the bell when |
|---|---|---|---|
| Questions | "Нужен ответ · 2 вопроса · backend + api + web · Выгрузка в Markdown" | `/intents/:id?q=<questionId>` | Opened, submitted or resolved elsewhere |
| Acceptance ready | "Готова приёмка · web ждёт · Мобильная навигация" | `/intents/:id?panel=acceptance` | Opened, accepted or returned to work |
| Failed check | "Проверка не прошла · api · lint · попытка 2 из 3" | `/intents/:id?panel=execution&task=<taskId>` | Opened, retried successfully or cancelled |
| Runner offline | "Раннер офлайн · api · ci-builder · 2 задачи ждут" | `/runners?runner=<id>` (runner sheet) | Opened, reconnected or the blocking intent paused/cancelled |

Opening marks the row seen and clears its bell row and badge. The decision stays in Work and in the intent until it is answered, accepted or the cause resolves; then the Work card leaves.

A project without a runner is a state, not a separate notification kind: the intent and Work name "Нужен раннер проекта web" with a connect link, and the runner-offline row can point to the same sheet.

**Lifecycle.** Opening the target marks the notification seen and removes it from the bell and the badge immediately; Work keeps the active card until the decision is answered, accepted or the cause resolves. That is when the Work card leaves. The badge is the unseen count; the Work attention count is the unresolved decisions, so the two may differ. The Journal keeps seen and resolved rows until the fixed 90-day retention removes them.

**No arrival toasts.** Background events do not produce toasts. Toasts are only for user-initiated feedback and dismiss after 4 s, or stay for an error or an action until dismissed. Push is for time-critical decisions; progress stays in the app. Quiet hours (22:00–08:00 in the profile time zone) and per-event channels stay; the in-app channel is always on and cannot be disabled.

**Journal.** `/notifications` is a workspace-scoped history with no actions: "Решённые" and "Прочитанные", grouped by date, one row per event with the workspace, project(s) and final state. An empty Journal says "Здесь пусто. В журнал попадают решённые уведомления. Активные — в колоколе и «Работе»." The Journal is reachable from the bell and from "Ещё"; it is not an inbox and never carries a pending decision.

## Queue and the Interactive Lane

Work runs in two lanes. **Batch** covers stages, builds, reviews and verification. **Interactive** covers discussion, answers and start/resume after a human answer. Interactive work never waits behind batch work.

The queue is per project, and the workspace total is the sum of its projects. Each runner reserves a share of its concurrency for interactive work: default 20%, at least one slot, configurable by the workspace owner (the workspace default) and bounded by the runner. Batch work fills the rest. An interactive job may use a reserved slot immediately. The promise is shown in words: "Ответы и запуск идут вне очереди." Capacity is shown in work units (slots, jobs), never tokens.

The queue is a product object: position, reason, and expected wait as a range or "unknown". The intent "Сейчас" card and the Runners screen show it; Work shows the honest state "Ждёт свободный слот" instead of "No active stage". Position and wait update on queue events and on capacity changes, not on a timer that invents progress. "Unknown" is allowed when there is no basis for a range.

A human can pause batch work on a runner; the pause is visible on the runner card and in the queue legend. Pausing an intent stays as today: `pausedAt`, visible as "На паузе", and the running job finishes. A queued job never reads as idle, and a paused job never reads as running.

| Queue state | Copy example | What the human can do |
|---|---|---|
| Queued, position known | "api · позиция 2 · примерно 8–12 минут · две задачи впереди" | Wait, pause the intent, open Runners |
| Queued, wait unknown | "Ждёт свободный слот · время неизвестно · очередь обновится" | Wait, open Runners, pause batch |
| Interactive reserved | "Ваш ответ идёт вне очереди: полоса зарезервирована" | Answer, start, resume |
| Project without a runner | "Нужен раннер проекта web. Остальные проекты продолжают." | Connect the runner, wait for that project |
| Runner offline | "Раннер офлайн. Работа ждёт машину с 18:42." | Open the runner sheet, reconnect |
| Runner batch paused | "Сборки на паузе · ответы и запуск идут" | Resume batch, answer |

## CLI

The CLI mirrors the four jobs with the same words as the UI: `intentra work --workspace <key>` (attention and intents), `intentra open <id>`, `intentra answer <id>` (one batch, flags or prompts), `intentra start|pause|resume|retry <id>`, `intentra runners --workspace <key>`, `intentra notifications --workspace <key>`, `intentra memory --workspace <key>`, `intentra projects --workspace <key>`, `intentra login`. Human-first output by default: a status word and colour, the exact web target, and a one-line next step. `--json` for machines, `--no-color` for logs, stable exit codes, and no password or token in output. Help, `schema`, `agent-guide`, completions and the REPL use the same terms and the same status words. The workspace is the default context from the login or the profile; a command never silently switches it.

| Job | Command | Output example |
|---|---|---|
| Create | `intentra new "<statement>" --workspace platform` `[ASSUMPTION]` | "Интент создан · INT-146 · backend + api + web · откроется в браузере" |
| See state | `intentra work --workspace platform` | "Пространство «Платформа» · 4 проекта"; "Требует вас · 2 вопроса · INT-142 · backend+api+web"; "В очереди · 2 · api 1, web 1" |
| Answer | `intentra answer INT-142` | The batch prompts, including the scope; then "Ответы отправлены. Этап продолжается." and the exact `/intents/...` link |
| Recover | `intentra retry INT-131` | "Проверка не прошла · api · lint · попытка 2 из 3"; "Повтор с последнего шага · позиция 2" |
| Inspect | `intentra runners --workspace platform` | "backend · macbook-antona собирает · 1 из 2 · резерв 1"; "web · раннер не подключён" |

`[ASSUMPTION]` `intentra new` and `intentra logs` appear in the mock transcript but not in the model's command list; the later CLI task either ships them as aliases or removes them from the mock. `[ASSUMPTION]` exit codes: 0 success, 1 failed operation, 2 usage, 3 authentication, 4 not found. The later CLI task confirms the values and documents them in `help`.

## Public Surface

`/` explains the product in one screen: hero, one explanation, the real loop as a labelled demo, three guarantees (privacy, no passwords, RU/EN), the four steps and the sign-in CTA. No fake metrics; sample numbers are labelled illustrative. `/login` starts Pocket ID with `returnTo`; `/register` explains that registration is closed and links to Pocket ID; `/auth/error` states the failure, the consequence and a retry. There are no passwords, no password reset and no stored IdP credentials. A signed-in visitor on `/` or `/login` goes to `/work` with their last workspace; a signed-out visitor on any product route goes to `/login?returnTo=<path+search+hash>`.

## Component Patterns

Behaviour, not appearance. Visual tokens are in `DESIGN.md`; the English key in this table maps to the component key there.

### Shell

| EN key | Where | Behaviour |
|---|---|---|
| Workspace switcher | Sidebar (desktop), rail (tablet), top bar (phone), Work header | The primary context control. Shows the workspace avatar, name, key, role and project count; searchable; `aria-expanded`/`aria-controls`; selection persists, crossfades Work, updates `?workspace=`, closes the layer and returns focus. It never lists projects. |
| Project filter | Work, under the segments | Secondary: a chip row "Все проекты (N)" plus one chip per project. Scopes the list, counts and queue strip; updates `?project=`; never changes the workspace. On phone it wraps and each chip is a 44 px target. |
| Nav shell | Every app surface | Active section follows the route, not local state. Switching sections keeps the active workspace. Counts update by SSE; zero is hidden. `aria-current="page"`; the rail names every icon in `aria-label`; the bottom bar labels are always visible. |
| Breadcrumbs / back row | Surfaces below the first level | Every segment is a link except the current one. The intent breadcrumb starts with the workspace. On phone the back button is 44 px and the row replaces the bottom bar; the browser and system back return to the previous surface. |
| Command palette | Overlay | Accelerator for navigation and actions; the workspace is the context and can be switched; `Tab` stays inside; `Esc` returns focus; when search fails, commands remain with the honest line. |
| Notification bell | Top bar | Unseen active notifications in the workspace; badge = unseen; an opened item leaves the bell and the badge but stays in Work until resolved; "Все" opens the Journal; on phone a bottom sheet with a 44 px close. |
| Workspace settings | `/workspace` | Owner-only: name, key, members and roles, project list, default runner policy and the reserved interactive share. It uses the same forms, member table and dialogs as the rest of the product. |

### Work

| EN key | Where | Behaviour |
|---|---|---|
| Work header | Work, top | "Работа", the workspace switcher chip ("Пространство: Платформа · 4 проекта"), a one-line system status ("2 ответа ждут · 1 исполнитель свободен") and the create action. The second line names the active project filter. |
| Create composer | Work header | One calm block: label "Что нужно сделать?", context line "Пространство «Платформа» · задачи распределятся по проектам", scope chip "Все проекты (4)" or "Ассистент определит", priority icon control, "Создать". No native selects, no full priority words. Statement is required; an optional title can be added. Submit creates the intent and opens it. Offline keeps the draft and disables submit with the reason. |
| Filter bar | Work | Segments "Все / Ждёт меня / В работе / В очереди / Завершённые" with counts; a project chip row under them ("Все проекты (4)" default); a search field. All visible, no "Filters" popover. The workspace is not changed by the project filter. On phone the segment row scrolls inside its track and the chip row wraps. |
| Attention card | Work, desktop rail first | One card per decision: questions (N), acceptance ready, failed check, runner offline that blocks a project, project without a runner. Names the workspace, the project(s), the intent, the age and one action. Acting or resolving removes it in place. |
| Intent row | Work list, search | State dot + words, project chips (up to three and "+N"), priority icon, stage, time in state, author, inline pause/retry. The title is the only link; the action menu is a sibling with a 44 px target. Opening a row keeps filter, search and scroll. No full priority words. |
| Queue strip | Work, owners | Queue per project, free slots, reserved interactive share and a link to Runners. Capacity in slots and jobs; the workspace total is the sum of the projects. The legend names batch, interactive and free; the promise is written in words. |
| System health | Work, below the list | Last results, checks in the last day, runners online by project. Compact rows, not dashboard cards. A stale snapshot shows its as-of time and "Обновить". |

### Intent

| EN key | Where | Behaviour |
|---|---|---|
| Intent header | Intent screen | Breadcrumb with the workspace, title, status dot + words, project scope chips ("backend", "api", "web"; "весь workspace" when all), priority icon, participants and the actions that apply: Начать, Пауза, Продолжить, Повторить, Принять. Cancel and drop are behind one overflow menu with a confirmation that names the consequence. The meta row wraps and never collides with the actions. |
| Attention banner | Intent, above the timeline | A single banner when questions are open: "2 вопроса ждут ответа. Ответьте на всё одной отправкой." Scrolls to the card and focuses its heading; disappears after submit. |
| Scope control | Question card | The batch always shows the scope control, pre-filled with the detected project chips and one recommended set; it becomes the question "Какие проекты затронуть?" when the projects are unclear. It has a free-text path and "Не знаю, решите сами". The answer becomes a decision the plan follows; the human can adjust the scope in the batch. No per-project copies. |
| Timeline | Intent | Durable cards, not an endless chat. When questions are open, the question card is the first card after the statement and the conversation follows it; otherwise the order is conversation, plan, progress, verification, acceptance. System cards collapse to one line and expand on demand. The composer is the last element. |
| Conversation | Timeline card | One discussion card; collapses to a one-line summary on a working intent. Markdown is sanitised; "Печатает…" is an indicator, not a deadline. `Enter` sends, `Shift+Enter` makes a newline; a failed send keeps the text and offers "Повторить". |
| Question card | Timeline | Every open question in one card, numbered, including the scope control (pre-filled; a question when the projects are unclear); each non-scope question has 2–4 options with a consequence line; the scope control uses toggleable project chips with one recommended set; one "Ответить все". The recommendation is marked, not preselected; "Не знаю, решите сами" is a valid answer. |
| Question option | Question card | The whole row is the target; the selected option uses a 2 px accent border and a tint. Non-scope options only; the scope control uses project chips. A recommendation label is text, not a badge. Arrows move, `Space` selects. |
| Plan / execution / checks | Timeline and panels | Grouped by project with a project heading ("backend", "api", "web"), its tasks/jobs, its progress and its checks. Each task names its project in details. No flat list that hides the project; no new page per project. |
| Now card ("Сейчас") | Intent aside | Current stage, the active project and task, what is happening, what is next, time in state, queue position and reason, the lane promise, and the primary action ("Принять" when acceptance is ready). On tablet and phone it moves above the timeline and loses stickiness. |
| Artifact panel | Intent overlay | Spec, Plan, Execution, Checks, Changed files, Acceptance. 760 px on desktop, full screen on tablet/phone. `?panel=` deep link; the task view is execution focused on `?task=`. Opening a panel pushes history, so Back closes it. No artifact tabs. |
| Acceptance card | Timeline and acceptance panel | Per-project check summary (backend green, api green, web waiting), the changed-files summary, the privacy line and the consequence ("Ветка останется на раннере, мерж — вручную"). One overall decision; only a workspace owner sees the action. A project without a runner shows "Нужен раннер проекта web"; it blocks that project's checks and acceptance, not the whole intent. |

### Notifications, forms and feedback

| EN key | Where | Behaviour |
|---|---|---|
| Bell row | Bell sheet, Journal | Workspace, kind icon, title, project(s), age, final state in the Journal. A tap opens the exact target; the row leaves the active surfaces on resolution. |
| Inline edit | Title, workspace name, project name, settings | Current value becomes an input in place; `Enter` saves, `Esc` cancels with no write. The save is optimistic with rollback and an inline error; focus returns to the value. A modal is never used for one field. |
| Sheet | Phone bottom layers; desktop side sheet | Bottom sheet with a handle, a 44 px close button, `Esc` and scrim. Connect a runner uses a 480 px side sheet on desktop and a bottom sheet on phone. Also More, the phone bell and a phone confirmation. Not for routine edits. |
| Dialog | Destructive or blocking decisions | Accept, cancel, drop, revoke, delete, remove a member. Title is a question; consequence is one line; the primary names the verb; focus starts on the safe action; `Esc` cancels; no nested dialogs. |
| Toast | Global | Only user-initiated feedback: success/info auto-dismiss after 4 s; an error or action toast persists until dismissed. Max 3; hover/focus pauses. A toast never carries the only copy of an error. |
| Banner | A surface with a state | Offline, live paused, stale, memory degraded, no runner for a project: text + one action, `role="status"`, dismissible only when it does not block. One banner per surface. |
| Skeleton | Every surface | Repeats the target geometry, appears only after 120 ms, `aria-busy` on the container, shapes `aria-hidden`. Reduced motion keeps the fill and the outline. Background refresh keeps old data and shows a thin indicator instead. |
| Empty / error / offline | Every surface | Empty: title + one sentence + one action. Error: what happened, consequence, next step, "Повторить"; a later-page error keeps loaded rows. Offline: cached data + "Нет связи. Показаны последние загруженные данные." and a retry. |

### Controls and data

| EN key | Where | Behaviour |
|---|---|---|
| Segmented | Work filters, theme, settings, Journal | One tab implementation for 2–5 exclusive choices. `role="group"`, `aria-pressed`; arrows move, `Enter/Space` choose. On phone it scrolls inside its own track with an edge mask; no colour-only active state. |
| Project chip | Intent header, Work rows, scope question, project filter | A text chip with the project key; up to three chips plus "+N" on a row; the selected state uses an accent border and tint. Never colour-only; the key is text. On phone a chip is a 44 px target. |
| Priority icon | Work rows, intent header, cards, details | Four bars, 1–4 filled; colour reinforces the level (low `text-faint`, normal `text-muted`, high `warning`, urgent `danger`). The full word is in the tooltip and `aria-label`; the bar count is a second encoding. On phone a 44 px hit area. No full priority word in the row. |
| Priority control | Intent header, Work composer | Four icon segments with a selected ring, a tooltip per segment and an `aria-label` ("Приоритет: Высокий"). `←/→` move, `Enter/Space` select; the change is optimistic and announced. On phone each segment is at least 44 px. |
| Input / combobox | Forms, time zone, long pickers | Visible label, helper, error with `aria-invalid` + `aria-describedby`; focus moves to the first error. Time zone and long pickers are searchable comboboxes, never hundreds-item listboxes. The workspace switcher and project filter are custom lists and chips, not native selects. |
| Switch / checkbox / radio | Settings, questions, channels | Native semantics, visible label, `Space` toggles, arrows move radio. A change applies immediately; an error rolls back and explains inline. |
| Menu / tooltip / popover | Rows, header, rail | Trigger with `aria-haspopup`/`aria-expanded`/`aria-controls`; `Esc` and outside click close and return focus. A tooltip is never the only name; the priority word lives there and in `aria-label`. No popover over a dialog. |
| Table / card | Queue, workspace members, projects, runners | The Projects rows show the repository key, branch, runner, open intents and the caller's role. Rows never open on click; the row title is a link, actions are separate 44 px buttons. Sortable headers carry `aria-sort`; below 768 the same DOM becomes cards with `data-label` captions and no horizontal scroll. Pagination is "Показать ещё 50". |
| Progress | Queue, execution | Determinate with `aria-valuenow` and a text version; indeterminate only when there is no estimate, with `aria-valuetext="Прогресс неизвестен"`. Paused stops animation and keeps the label. |

Compositions: the nav shell (workspace switcher + nav items + count badge), Work home (composer + segmented + project filter + attention card + intent row + queue strip), intent screen (timeline + conversation + scope question + project groups + now card + panel), question flow (question card + option + one submit), queue view (project capacity + table + runner rows), PWA prompt.

## State Patterns

Every surface defines loading, empty, error, offline, read-only, stale and success. No state is a bare spinner; every wait names its reason. A later-page error keeps the loaded rows. A queued job never reads as idle.

| Surface | Loading | Empty | Error | Offline | Read-only / stale | Success |
|---|---|---|---|---|---|---|
| Work | Skeleton of status line, composer and 4 rows | "Пока тихо. Сформулируйте первый интент — это одна фраза." + composer CTA | Inline panel + "Повторить"; loaded rows stay | Cached + banner; create/answer disabled with a saved draft | Viewer: composer disabled with a line; stale "Данные на 18:40" + "Обновить" | New row appears and links to the intent |
| Intent | Skeleton of header, aside and 3 cards | Draft: "Работа ещё не начата." + "Начать работу" | 404 "Интент не найден" + "К работе"; inline retry | Cached timeline + banner; composer keeps the draft | Viewer: no composer/actions + "Вы наблюдатель…"; stale badge on the aside | The stage changes, the timeline card updates, `aria-live` announces |
| Panels | Skeleton by panel | "Спецификация ещё готовится", "Плана ещё нет", "Проверок пока нет" | Inline panel + retry | Cached panel + banner | Viewer read-only; stale version/sha with a date | New spec version, verdict, check or acceptance state |
| Projects | List/page skeleton | "В пространстве пока нет проектов. Создайте первый репозиторий." | 403/404 rules; no retry for 403 | Cached + banner | No create/invite for a viewer; stale "Обновлено N мин назад" | Project created → open it; role updated |
| Workspace settings | Form/member skeleton | "Пока один проект. Добавьте второй или пригласите участника." | Inline + retry; a failed save rolls back | Changes wait for the network; submit disabled with a reason | Owner-only; stale "Обновлено N мин назад" | Member invited, role changed, policy saved |
| Runners | Card skeleton grouped by project | "Ни одного раннера. Подключите машину, где лежит код." | Inline + retry | Cached list, heartbeat frozen, "нет связи" + "Обновить" | Actions hidden for a viewer; stale heartbeat; offline after three missed beats (`[ASSUMPTION]` ≈45 s) | Runner connected, card live, toast; project group gets a runner |
| Memory | Result skeleton | "Память пуста. Решения появятся после первой приёмки." | Inline + retry | Cached + banner + retry | Read and search only; stale/contradicted claim badge | Results for the query, filters applied |
| Journal | Row skeleton | "Здесь пусто. В журнал попадают решённые уведомления." | Inline + retry | Cached + banner | Read-only history; no actions | Older rows, grouped by day |
| Settings | Form skeleton | — | Inline + retry; a failed save rolls back | Changes wait for the network; submit disabled with a reason | Own settings available to a viewer | "Сохранено" toast without "успешно" |
| Agents | Row skeleton | "Каталог пуст" + add action | Inline + retry | Cached + banner | Non-admin: "Нужны права администратора" and no admin request | Agent enabled or edited |

### Global states

| State | Trigger | What the human sees | What they can do | Exit |
|---|---|---|---|---|
| Workspace switch | The switcher changes the workspace | Work content crossfades; the header names the new workspace; the URL updates | Read; the project filter resets to "Все проекты" | The switcher closes; focus returns; the new workspace's list loads |
| SSE reconnect | `/api/events` drops | Thin banner: "Живые обновления приостановлены. Переподключаемся…"; data stays | Read; "Обновить" after 3 failures | Auto-reconnect 1→30 s with `Last-Event-ID`; banner disappears without a toast |
| Live updates off | Browser or network blocks SSE | "Нет живых обновлений" on the intent aside and Work | "Обновить" | Polling 15 s until restored |
| Push denied | Permission = denied | Settings channel off + "Разрешение выключено в браузере" + how to enable | Enable in browser/OS; use in-app | In-app always works; ask again only after a settings change |
| PWA offline | No network | "Нет связи. Показаны последние загруженные данные." | Read cache; drafts persist; "Обновить" on root lists | Network returns: banner disappears, data refetches |
| PWA update | New service worker | "Доступна новая версия" + "Обновить" | Defer; update | Defers on any unsaved form or open layer; focus and scroll restore after reload |
| 401 | Session expired | Redirect to `/login?returnTo=…` + "Сессия истекла. Войдите снова." | Sign in | Return to the exact path, workspace and project |
| Viewer | Role viewer | No mutation controls; "Вы наблюдатель…" on cards | Read, search, open panels | — |
| Long job | Job > 60 s | "Исполнение идёт 4 мин. Можно закрыть — вернёмся с уведомлением." | Leave without losing progress | Notification "Готова приёмка" or "Проверка не прошла" |
| No runners | No online project runner | "Нет раннеров в проекте web. Работа в этом проекте не начнётся." + "Подключить" | Copy the command, open the sheet; other projects continue | Runner appears → live |
| Interactive lane wait | Batch fills the slots | "Ответы и запуск идут вне очереди: полоса зарезервирована" | Answer, start, resume | The interactive job starts on its reserved slot |
| Question expired | Timeout without an answer | "Ответ не пришёл вовремя — применили рекомендацию: …" + "допущение" | Read; a new question is needed to change it | Card becomes history |
| Scope unresolved | The batch is open and the projects are unclear | "Какие проекты затронуть?" with detected chips | Confirm, adjust, "Не знаю, решите сами" | The answer becomes a decision; the plan follows |
| Memory degraded | FalkorDB/Qdrant/Ollama unavailable | "Память работает в упрощённом режиме: {причина}" | Search the available source | Banner disappears on recovery |
| Stale claim | Code changed, claim not rechecked | "устарело" next to the statement | Open the source; wait for a check | Runner updates the claim |
| Acceptance success | Owner accepted | "Принят", toast "Принято. Эпизод записан в память проекта." | Open memory or the branch link | — |
| 5xx | Server error | Inline panel "Не получилось загрузить. Данные не потеряны — попробуйте ещё раз." | "Повторить" | Retry succeeds |

## Interaction Primitives

### Keyboard

Every surface works fully from the keyboard; mouse and touch are alternatives, not prerequisites. Shortcuts never fire inside text fields except `⌘K`/`Ctrl+K` and `Esc`. Single-letter `/` and `?` follow the "Горячие клавиши" setting (persisted, on by default); when off, only `⌘K`/`Ctrl+K` and `Esc` work.

| Key | Action | Where |
|---|---|---|
| `⌘K` / `Ctrl+K` | Open or close the command palette | Global, except inside an open modal layer |
| `/` | Focus the current surface search; otherwise the palette | Lists, memory, intents |
| `Esc` | Close the top layer; cancel an inline edit; "Позже" in a sheet | Global |
| `↑` / `↓` | Move through results, rows, menu items, options | Palette, tables, menus, questions |
| `Enter` | Activate the highlighted item; send in a single-line field | Palette, menu, question option, composer |
| `Space` | Toggle a switch or checkbox; select a radio | Forms, settings, questions |
| `Tab` / `Shift+Tab` | Reading order; inside the palette it stays between the field and the footer | Global |
| `←` / `→` | Move the segmented control, priority control and radio group | Filters, priority, questions |
| `Home` / `End` | First or last item in a list, menu or segmented group | Lists, menus |
| `⌘/Ctrl+Enter` | Send a message or form; open a palette result in a new tab | Composer, forms, palette |
| `?` | Show the shortcut help | Global when shortcuts are on |

**Focus order.** Skip link "К содержимому" → workspace switcher → shell navigation → header (palette, bell) → page title and primary action → project filter → content → aside → composer. In a modal layer: first interactive element → content → actions; focus trap; return to the trigger on close. On route change focus moves to the `h1` (`tabindex="-1"`); on returning Back, scroll is restored. The order matches the visual order at every breakpoint.

### Touch

- Minimum target 44×44 px; at least 8 px between neighbours; no overlapping interactive elements; secondary row actions are also 44 px, not 24.
- Phone bottom bar: 5 slots, the whole slot is the hit area, the active slot has a surface fill and a label. Height 64 px plus `env(safe-area-inset-bottom)`; `{spacing.bottom-bar-height-safe}` already includes the inset.
- The sticky action on a detail surface is one primary button plus "Детали", inside the thumb zone, with `env(safe-area-inset-bottom)` and bottom padding equal to its height.
- Sheets have a handle and a 44 px close button; swipe down or a scrim tap also closes. No hidden gestures: every gesture has a button.
- Project chips and priority segments are 44 px targets on phone; the composer meta row wraps rather than colliding.
- Pull-to-refresh is an improvement, not the only path: root lists show "Обновить" when stale or offline. The gesture does not block scrolling and is disabled inside layers.

### Live updates

- One SSE stream per tab; events `intent.updated`, `stage.updated`, `job.updated`, `question.*`/`escalation.*`, `finding.created`, `runner.updated`, `memory.updated` invalidate the matching query prefixes. Notifications are workspace-scoped; the stream is user-scoped and the client filters to the active workspace.
- Three permanent polite live regions: (a) progress, throttled to ≤1 message per 5 s; (b) questions and decisions, one announcement per new batch or resolution; (c) connectivity and mode (SSE drop, offline, degraded, stale). Form and action errors are `role="alert"` in context; timer ticks and heartbeats are never announced.
- An optimistic answer shows "Отправлено" and locks the options; on failure it rolls back, re-enables the card and keeps the selection. A conflict from another session replaces the card with "Ответ: {вариант}" without an error.
- A toast is confirmation, not the only feedback: the success is visible in the card or row itself.

### Transitions and navigation

- Route change: the content fades over `{components.motion.duration-route}` with a 4 px upward shift; the shell stays; `document.title` updates; focus moves to the `h1`. Back restores scroll. No full-page flash.
- Work → intent preserves the filter, search and scroll; Back restores them. The workspace switcher's state is untouched by this navigation.
- A sheet, dialog or panel pushes history: system Back and the browser Back close the layer, not the surface. A panel slides from the right on desktop and from the bottom on phone. This is checked on phone and in the installed PWA.
- Answer submit: the question card collapses to its summary with a height/opacity transition; the Work card and the notification leave with a short fade; the stage continues in place.
- Workspace switch: the Work content crossfades; the switcher closes and returns focus; the URL updates; the project filter resets to "Все проекты". Bell → question: the popover closes, the target question is scrolled into view and focused, and the row is already gone from the bell.
- Reduced motion: all of the above become instant; scroll and focus still move correctly.
- The phone bottom bar is hidden on detail surfaces and restored on the root; the active slot always matches the current section.

### Reduced motion

`prefers-reduced-motion: reduce` disables pulse, shimmer, background drift, the orb ring, route and panel slides, and the answer/workspace fades; state changes become instant, the dot becomes static and the numeric progress stays. Skeletons and the progress track keep a visible fill and outline (`{colors.surface-muted}` + `{colors.border-strong}`; `forced-colors` → `CanvasText`). The "Анимация" setting (persisted, on by default) disables decorative motion; live status pulses are essential and are replaced by a static dot plus text. `aria-live` updates still work.

## Accessibility Floor

- **Target: WCAG 2.2 AA** on every surface and both themes. Text ≥4.5:1; large text and non-text UI (field borders, icons, focus) ≥3:1. Every token pair is checked in `DESIGN.md`; a failing pair changes the value, not the wording.
- **Priority is not colour-only:** the four-bar glyph encodes the level by bar count, the full word is in the tooltip and `aria-label`, and a change is announced "Приоритет: Высокий". The control's selected ring is not the only cue.
- **Project scope is not colour-only:** project chips carry the project key as text; the scope control names the projects in words; "весь workspace" is text when all projects are selected.
- **Focus is always visible:** 2 px `{colors.focus}` with 2 px offset in both themes. `scroll-padding-top` = top bar + safe-area top + 2 px; `scroll-padding-bottom` = sticky bar + 16 px. Sticky bars never obscure a focused control.
- **Keyboard completeness:** the workspace switcher, project filter, palette, segmented, priority, questions, sheets, dialogs, menus, popovers and tables work without a mouse; no keyboard traps; `Esc` closes the top layer and returns focus; the skip link is first.
- **Screen readers:** one `h1` per surface; landmarks (`main`, `nav`, `aside` with `aria-label`); named icon buttons ("Уведомления, 2 новых", "Приоритет: Высокий"); `aria-current` on the active navigation; `aria-modal` + `aria-labelledby` on layers; table `caption` and `th scope`; decorative SVGs, dots and priority bars `aria-hidden` with a text name.
- **Live regions:** three polite regions as above; banners `role="status"`; form and action errors `role="alert"` in context; success/info toasts `role="status"`, error toasts `role="alert"`; timers are not announced.
- **Status is never colour-only:** dot + word; the unread state is text plus weight, not a coloured dot alone; the diff `+/−` is labelled; every chart or progress bar has a text equivalent and a table alternative where it carries data.
- **Layout and overlap:** at least 8 px between neighbouring interactive elements, no overlapping hit areas, the composer meta row wraps, the bottom bar and toasts never cover a control, and no page-level horizontal scroll. Audited at 1440, 1280, 1024, 768 and 390 px and 200% zoom.
- **RU/EN length:** +30% width reserve; buttons, segments, chips and labels have no fixed width; critical labels wrap to two lines; `min-height` not fixed height; ellipsis only for long titles with `title` and the full accessible name.
- **Touch:** ≥44×44 on phone; ≥24×24 for checkboxes/radios/switches and secondary inline controls on desktop; enough spacing to avoid false hits.
- **Scale and reflow:** 200% text with no loss of content; WCAG text-spacing (line-height 1.5×, letter-spacing .12em, word-spacing .16em) does not clip labels; reflow to 320 px with no page-level horizontal scroll; 390 px is the reference; tables become cards, not sideways scroll.
- **Forms:** visible label, requiredness in words, `autocomplete`/`type`/`inputmode` where relevant, named radio group, error linked to the field and group, focus to the first error. No passwords or registration.
- **Motion:** reduced motion and the "Анимация" switch are honoured by every animation; nothing flashes more than three times per second.
- **2.2 specifics:** single-letter shortcuts can be turned off and remapped (2.1.4); focus is not hidden under sticky bars (2.4.11); no action requires dragging (the plan is not a kanban); help is in the same place on every surface ("?"); authentication does not require a cognitive test.
- **Document language:** `<html lang>` follows the active locale; each container of user content carries its own `lang`; all `aria-label`, `alt` and live-region strings are i18n keys with Russian plural forms.

### AA evidence (acceptance)

1. **Token contrast:** a script reads the token layer, composites alpha and `color-mix()` over every declared surface and checks text ≥4.5:1 and UI ≥3:1 in both themes; it reruns on every token change.
2. **Priority icon:** the four-bar glyph, the tooltip, the `aria-label` and the announced change agree; the bar count alone distinguishes low/normal/high/urgent; the control is keyboard-operable and 44 px on phone; the selected ring is visible in both themes and `forced-colors`.
3. **Project scope:** the scope control names the projects; the header chips match the answer; "весь workspace" appears when all projects are selected; a project without a runner shows "Нужен раннер проекта X" and other projects continue.
4. **Workspace switch:** the switcher lists only workspaces the user belongs to; selection updates `?workspace=`, crossfades Work, resets the project filter, closes and returns focus; Back restores the previous workspace and scroll.
5. **Layout audit:** at 1440, 1280, 1024, 768 and 390 px and 200% zoom, no overlapping interactive elements, at least 8 px between neighbours, no page-level horizontal scroll, the composer meta row wraps, the bottom bar and toasts cover no control.
6. **Shortcuts (2.1.4):** `/` and `?` do not fire in inputs, textareas, comboboxes or contenteditable; the setting off disables them globally; the setting survives reload.
7. **Language (3.1.1/3.1.2):** RU→EN changes `<html lang>`; every user-content container has a non-empty `lang`; no hard-coded Cyrillic in `aria-label`/`alt`/live regions in the EN build; plural forms for N = 1, 2, 5, 11, 21.
8. **Live regions (4.1.3):** exactly one progress region, one question/decision region and one connectivity region; a burst of stage events and one question in 2 s announces the question and throttles progress; offline, SSE drop and memory degraded each announce once.
9. **Keyboard:** skip link first; visible 2 px ring on every focusable; no trap outside layers; `Esc` closes the top layer and returns focus; `Tab` stays in the palette; segmented and priority move with arrows; route change focuses the `h1`.
10. **Focus not obscured (2.4.11):** Tab through a long list at 390 px: the first, tenth and last items are not covered by the top bar, bottom bar or sticky action; repeat after `End` and with a simulated mobile keyboard.
11. **Targets (2.5.8/2.5.1):** 390×844 and 320×568; effective targets ≥44×44, neighbours ≥8 px, every icon button has a name; checkbox, radio, switch, project chip and priority segment are included.
12. **Text spacing / 200% (1.4.12):** inject the WCAG text-spacing styles at 390 px and at 200% zoom (RU and EN); no clipped labels and no page horizontal scroll; controls use `min-height`.
13. **Reduced motion:** under `reduce` no pulse, shimmer, route/panel slide or crossfade runs; skeletons and the progress track keep ≥3:1 and a visible outline; a stage change is still announced.
14. **Forced colours:** `forced-colors: active` keeps skeleton placeholders, focus rings, field borders, priority bars and status text visible.
15. **Forms:** label linked to field; requiredness in words; invalid submit focuses the summary; field gets `aria-invalid`, `aria-describedby` and `role="alert"`; radio group named; `autocomplete`/`type`/`inputmode` present.
16. **State matrix:** one check per cell (10 surfaces + the global states): a skeleton appears only after 120 ms and sets `aria-busy`; empty = title + sentence + action; error = what/consequence/next + retry; offline = banner + cached data; viewer = no mutations + explanation; degraded banner dismisses; a later-page error keeps loaded rows.
17. **PWA/push:** denied permission is not re-asked; the update toast defers on unsaved work with an explanation; after reload focus returns to the previous control (or the `h1`) and the scroll offset is restored; the install banner never steals focus.
18. **Contrast annex:** the key pair matrix lives in `DESIGN.md` ("Contrast: key pairs"); the gate reruns on every token change.

## Key Flows

The four primary flows map to the four jobs. Each has a protagonist, a real device mix and one climax beat. Decisions below refer to the confirmed 2026-12-09 list and the workspace delta.

### Flow 1 — Marina, 41, product manager (create)

Role: workspace owner of "Дизайн-система". Device: PC, then phone. Job: create an intent that spans projects.

1. Marina signs in through Pocket ID and lands on Work. The workspace switcher says "Пространство: Дизайн-система · 3 проекта"; the status line says "2 ответа ждут · 1 исполнитель свободен".
2. She types in the composer: "Хочу шаблоны интентов для команды". The context line says "Пространство «Дизайн-система» · задачи распределятся по проектам"; the scope chip says "Все проекты (3)"; the priority icon shows "Обычный" in its tooltip.
3. She presses "Создать". The intent screen opens with the statement card, the project chips ("tokens", "components", "docs") and the discussion card. The assistant confirms the detected projects.
4. She presses "Начать работу". The batch includes the scope control pre-filled with the detected set; she confirms it, answers the other question and presses "Ответить все" once. The plan card groups tasks by project.
5. **Climax:** one idea became one intent with a three-project scope and a grouped plan, without a copy of the task per repository and without leaving the screen. Decision: workspace above project; one intent, one scope; the scope control is in the batch and becomes a question when the projects are unclear.
6. On the phone later, Work shows the intent with three project chips; opening it shows the same timeline and the same "Сейчас". Error: offline keeps the draft and disables submit with the reason; the draft survives reload.

### Flow 2 — Anton, 34, team lead (see state)

Role: workspace owner of "Платформа". Device: phone, then PC. Job: see where intents stand across projects.

1. At 08:40 on the phone, the workspace switcher says "Платформа · 4 проекта"; Work says "3 ответа ждут · 2 исполнителя свободны". The "Требует вас" rail has one card per decision, each naming the workspace and the project(s).
2. He switches to "Дизайн-система"; Work crossfades, the URL updates to `?workspace=design`, and the project filter resets to "Все проекты (3)".
3. He taps "Ждёт меня" and the project chip "api". The queued row says "api · в очереди · примерно 8–12 минут"; the priority icon shows a high level, and its tooltip says "Высокий".
4. He opens the intent. "Сейчас" says "api · задача 2 из 4 · ждёт свободный слот" and "Ответы и запуск идут вне очереди". The header shows the project chips.
5. **Climax:** in under a minute he knows which workspace, which project and which decision need him, and the queue is honest. Decision: workspace is the primary context; project chips are the scope; status is dot + words and priority is an icon.
6. On the PC he pauses batch work on one runner; the phone updates by SSE; the queue legend says "сборки на паузе · ответы идут". Back from the intent restores the filter, search and scroll. Error: if SSE drops, the banner says "Живые обновления приостановлены"; data stays and "Обновить" works.

### Flow 3 — Ilya, 38, workspace owner (answer)

Role: workspace owner of "Платформа". Device: phone in a meeting, then PC. Job: open a notification and answer.

1. A push arrives: "Нужен ответ: 2 вопроса · backend + api + web · Выгрузка в Markdown". He taps it; the session is valid, so `/intents/i-markdown?q=q1` opens the exact question. If the session had expired, the target would survive through `returnTo`.
2. The banner says "2 вопроса ждут ответа"; the question card holds both questions. The first is the scope "Какие проекты затронуть?" with backend + api + web recommended; the second is the file path. Each option has a one-line consequence; "В папку проекта" is marked "Рекомендация" with a reason and is not preselected.
3. He confirms the scope, answers the second, and presses "Ответить все". One submit for the batch.
4. **Climax:** one submit resolved the scope and the decision; the card collapsed to a summary, the plan grouped tasks by backend + api + web, the stage resumed, and the Work card left; the notification had already left the bell when he opened it. Decision: batch answers include the scope; a notification is a pointer and resolves with the decision.
5. At the PC the same screen shows the answers summary and the grouped plan. Error: with no connection, submit is disabled with "Нет связи. Ответы сохранятся; отправим, когда связь вернётся." and retries on reconnect.

### Flow 4 — Viktor, 29, developer (recover)

Role: owner of his runner and a workspace editor. Device: PC. Job: find what failed and recover.

1. Work shows a "Сбой проверки" card: "api · lint · попытка 2 из 3 · 32 мин"; the row state is "Сбой" and the project chip says "api". A second attention card says "Нужен раннер проекта web" for a queued intent.
2. He opens the failed intent. The header shows "api"; "Сейчас" says "api · проверка не прошла: lint" and "Дальше: исправить и повторить". The timeline failure card names the project, the check, the attempt and the file; it does not show central logs.
3. He opens "Проверки" (`?panel=checks`) and the task (`?panel=execution&task=<taskId>`): the api group shows exit code, duration, the finding and the last step. On the Runners screen the web project has no runner; the queued intent waits and names "Нужен раннер проекта web".
4. He presses "Повторить" for api. The queue says "api · позиция 2 · примерно 8–12 минут"; the retry starts from the last step, not from zero. He connects a runner for web; that project's queued work starts.
5. **Climax:** he cleared a failed check in one project and a missing runner in another as two named, local states; neither stopped the workspace. Decision: checks group by project; a project without a runner blocks only that project.
6. Error: the runner goes offline mid-build — "Раннер офлайн. Работа ждёт машину" with a link to the runner sheet; after reconnect the work continues.

### Flow 5 — Lena, 26, designer (viewer)

Role: viewer in "Дизайн-система"; projects inherit access. Device: phone. Job: follow a case without changing it.

1. She opens a link from a colleague. The intent screen shows the workspace breadcrumb, the project chips, the timeline, the question card (options visible, disabled) and the "Сейчас" aside. The composer is replaced by "Вы наблюдатель: можно смотреть, но не менять."
2. She opens "Детали" and the acceptance panel: per-project checks, changed files as names and line counts only. The privacy line is the same as for an owner. She can switch the workspace only to the ones she belongs to.
3. **Climax:** she can follow the scope, the decisions and the per-project evidence end to end without a single dead control. Decision: capability parity, not layout parity; workspace membership is the only access path.
4. Error: the workspace is not hers — the 403 panel says "Нет доступа к этому пространству. Попросите владельца добавить вас." with "К проектам"; retry is not offered because retrying cannot grant membership.

### Flow 6 — Anton, workspace owner (acceptance)

Role: workspace owner of "Платформа". Device: PC. Job: accept on evidence across projects.

1. The bell shows "Готова приёмка · web ждёт · Выгрузка в Markdown"; Work has the same attention card with the project chips.
2. He opens `/intents/i-markdown?panel=acceptance`: the per-project check summary (backend green, api green, web waiting), the changed files (+/− and branch) and the privacy line. The web group says "Нужен раннер проекта web" with a connect link.
3. He connects a runner for web; the web checks run. When all three projects are green, he presses "Принять результат". The dialog states the consequence: "Эпизод запишется в память проекта. Ветки останутся на раннере; мерж — отдельным действием."
4. He confirms. The status becomes "Принят"; the toast confirms; the Work card leaves, the bell row had already gone when he opened it, and the Journal keeps the row.
5. **Climax:** acceptance was one decision on per-project evidence, and a missing runner blocked one project, not the case. Decision: acceptance aggregates per project; the Journal is a separate workspace-scoped route.
6. Error: another owner accepted first — the conflict panel says "Этот интент уже принят" with "Обновить"; no duplicate action and no error toast.

## Responsive & Platform

| Range | Shell | Content grid | What changes |
|---|---|---|---|
| ≥1200 | Sidebar 240 + top bar 56 | Work: attention rail beside the list; intent: timeline + 360 aside; panels 760 | Maximum density; tables; sticky aside; popovers; workspace switcher in the sidebar |
| 768–1199 | Left rail 72 + top bar | One column; the aside sections move above the timeline; sheets centred at 480–560 | The rail is left-aligned in its grid area; workspace mark at the top; tooltips and `aria-label`; no bottom bar |
| <768 | Bottom bar 5 slots on roots; back row + sticky action on details | One column, 358 px at 390, 16 px gutters | Tables become cards; the composer meta row wraps; the workspace switcher is in the top bar; no page horizontal scroll |

**Phone.** No page-level horizontal scroll; the only sideways movement is the segmented filter track and long mono strings with a visible prefix and a copy button. The detail surfaces replace the bottom bar with a 56 px back row and a 52 px sticky action plus safe-area padding. The composer respects `visualViewport` so the keyboard never covers the input; its meta row wraps to two lines; project chips and priority segments are 44 px. Bottom sheets have a 44 px close button; the gesture is an alternative. In the installed PWA the top bar does not duplicate the system status bar.

**Tablet.** The 72 px rail is always on the left, never at the bottom right. It has the workspace mark, the create action and the same sections; labels appear on hover/focus and are always in `aria-label`. The intent is one column with the "Сейчас" sections above the timeline. Sheets are centred at 480–560 px. The workspace switcher opens from the rail.

**Tables → cards.** Below 768 every table has a card equivalent: the row becomes a card with a title, the project chip, two key fields and an action menu; sorting becomes "Сначала новые / Сначала старые"; pagination is "Показать ещё". No horizontal scroll.

**PWA.** Installable: manifest, icons, standalone, offline shell and the persisted read cache. Install is offered only from "Ещё" and Settings; there is no automatic banner. Update: a waiting worker shows "Доступна новая версия" with "Обновить"; the update defers on any unsaved form or open layer; after reload focus returns to the initiator and scroll to the saved offset. If the toast is dismissed, "Доступно обновление" remains in Settings. Offline: cached reads plus an honest banner; answers and messages wait for the network with a saved draft; no offline mutation queue is promised.

**Web Push.** Permission is asked once at a clear moment (install or notification settings), never on first load. Denial does not block the product: in-app and other channels remain. A denied permission is not re-asked; Settings explains how to enable it. A subscription belongs to a device and is listed in Settings. Quiet hours default 22:00–08:00 `[ASSUMPTION]` with only questions passing through; channels are Web Push, Telegram, Email and in-app (always on). A push names the workspace and the project(s) and resolves with its decision.

### Layout audit

The explicit acceptance rules: at least 8 px between neighbouring interactive elements; no overlapping interactive elements; the composer meta row wraps instead of colliding; attention cards, queue strip and system-health rows have clear 16 px gaps; the intent header meta does not collide with the actions; the bottom bar and toasts never cover a control; no page-level horizontal scroll. Audit every surface at **1440, 1280, 1024, 768 and 390 px** and at **200% zoom**, in both themes and RU/EN. A failure is a defect, not a visual preference.

## Inspiration & Anti-patterns

- **From Linear:** the command palette as a control centre, keyboard discipline, calm density, workspace as the top-level context.
- **From Notion:** a workspace holds repositories and members; the workspace switcher is the primary context and a project is a page inside it.
- **From Claude Code:** plan-first exploration, one batch of questions with 2–4 options, a review surface at the end.
- **From Copilot Workspace:** a content-free change summary for the human and the full diff behind "Детали".
- **From Vercel:** honest queue position, a range or "unknown" instead of an invented ETA, and capacity visible before the wall.
- **From GitHub Actions:** evidence as a table of check → exit code → duration → attempt, grouped by project, without logs in the centre.
- **From mobile OS:** a bottom sheet for a decision, safe area, Back closing a layer, 44 px targets.
- **Rejected — project as the top-level context:** the workspace is the product/team context; a project is one repository inside it.
- **Rejected — one intent per repository or per-project copies:** one intent has a scope and one plan; the plan is grouped by project.
- **Rejected — a full priority word in rows:** the four-bar icon carries the level; the word is in the tooltip and `aria-label`.
- **Rejected — a composer as a stack of selects:** one calm block with a context line, a scope chip, a priority icon and a button.
- **Rejected — a generated logo or "PULSE" text:** the ready PNG lockup/mark, no recolour, no new mark.
- **Rejected — overlapping blocks and a toast over the bottom bar:** 8 px between neighbours, no overlap, no covered control.
- **Rejected — chat as the main screen:** the conversation is a timeline card inside the case, not an endless page.
- **Rejected — a second inbox:** a notification is a pointer; active attention lives in Work and in the intent.

## Mock Coverage

The mock is a clickable HTML file at 1440/1024/390, both themes, demo data, no network. The workspace delta adds the workspace switch, the multi-project intent, the priority icon and the real brand assets. The demo menu exposes the states below. If the mock changes, this table is updated; a surface is never dropped silently.

| IA surface | Mock screen or state | Notes |
|---|---|---|
| Work | `/work` default; demo "Обычная работа", "Пусто", "Ошибка загрузки", "Офлайн" | Workspace "Платформа" (backend, api, web, infra); composer, workspace switcher, project filter, attention rail, list, queue strip, health |
| Workspace switch | Switcher in the sidebar/top bar; "Платформа" ↔ "Дизайн-система" (tokens, components, docs) | Crossfade, URL update, project filter reset; the mock may show it as a menu |
| Intent | `i-draft` (discussion), `i-markdown` (waiting answer; backend + api + web; later multi-project acceptance), `i-onboarding` (building, single project), `i-queue` (queued; web needs a runner), `i-failed` (check failed in api, single project), `i-mobile` (acceptance, single project), `i-search` (paused), `i-done` (accepted); "Наблюдатель" | Header project chips, scope control, priority icon, grouped plan/checks, "Нужен раннер проекта web" |
| Panels | Demo "Панель спецификации", "Панель исполнения · задача", "Панель проверок", "Панель приёмки" | Plan/execution/checks group by project; changed files live inside acceptance in the mock; a separate `?panel=files` is spine-only |
| Projects | `/projects`; project overview, members, settings, runners | Rows show the repository key, branch, runner, open intents, role; project creation is a workspace-owner action and spine-only in the mock |
| Workspace settings | `/workspace` (owner) | Name, key, members and roles, project list, default runner policy, reserved share; spine-only if the mock does not render it |
| Runners | `/runners` capacity by project, queue table, runner rows, pause batch | Queue per project and workspace total; "web · раннер не подключён" |
| Memory | `/memory` list, search, type filter, freshness legend | Workspace-scoped, optional project filter |
| Journal | `/notifications` with filters, date groups, empty state | Workspace-scoped history, not the active inbox |
| Settings | `/settings` general and `/settings/notifications` | User preferences; workspace settings are separate at `/workspace` |
| Agents | `/agents` catalogue with enable switches and edit sheet | Instance-admin surface |
| Public | `/` landing, `/login`; CLI transcript at `/cli` | `/register`, `/auth/error`, public 404 are spine-only |
| Brand | Lockup PNGs in the wide sidebar and public header; mark PNGs in the rail and phone top bar | `apps/web/public/brand`; no generated mark, no "PULSE" text |
| Overlays | Palette, bell, workspace switcher, project filter, user menu, time zone combobox, More sheet, connect-runner sheet, details sheet, invite/member/agent sheets, accept and cancel dialogs, toasts | Changed-files separate panel, inline edit, 403, offline answer draft are spine-only |

Honest gaps in the mock: the UI is a single-file prototype with demo data and hash routes; it does not prove real SSE, push, PWA install, server-side RBAC, the workspace migration, the batch-answer API or the per-project dispatcher. Those are contract dependencies below, not mock claims.

## Implementation Dependencies

The later implementation task needs this contract and API work. This delta is a new capability in addition to the 2026-12-09 UX model.

1. **Workspace entity and migration.** Add a workspace with name, key and membership; projects belong to a workspace. The migration groups existing projects into a default workspace per installation. The active workspace is stored in the profile and carried in `?workspace=`.
2. **Workspace RBAC.** Membership is workspace-level (owner/editor/viewer); project access is inherited; the instance admin flag is unchanged and grants no project access without membership. The API enforces the same rules and the UI hides only after the API agrees.
3. **Intent scope.** The intent carries a workspace id and a list of project ids. The create payload, intent detail, list and every read model carry the scope; the assistant proposes the scope and the batch answer stores one decision.
4. **Plan-task and job project.** Plan tasks carry a project id; the planner distributes and groups by project; the job payload carries the project; the dispatcher chooses a runner bound to that project and reports a project without a runner instead of failing the intent.
5. **Read models.** Work, intent, plan, execution, checks, acceptance, runners, notifications and the CLI include the workspace and project fields. The per-project queue and the workspace total come from the same read model.
6. **Acceptance aggregation.** Acceptance shows the per-project check summary and one overall decision. A project without a runner blocks that project's checks and acceptance, not the whole intent.
7. **Batched questions.** The contract and prompts must let one round carry several questions, including the scope control (a question when the projects are unclear); the answer endpoint accepts a batch and stores one decision per question. The intent payload exposes every open question with options, a consequence line, the recommendation, a free-text path, an "unsure" path and a provisional default.
8. **Queue read model.** Expose queued jobs per project with position, reason, lane (`batch`/`interactive`), expected wait as a range or unknown, runner capacity and the reserved share. Work needs the honest "Ждёт свободный слот" state; Runners groups by project and sums the workspace.
9. **Interactive lane reservation.** Add a job class and a reservation policy in the dispatcher: default 20% of concurrency, at least one slot, bounded by the runner and the workspace policy. Add a per-runner pause for batch work.
10. **Notification lifecycle.** Workspace-scoped rows with the project(s), per-kind deep links, resolution on answer/accept or on the cause resolving, active versus history, one row per intent with an in-place question count, a push tag per intent, and the "seen" state separate from "resolved".
11. **One intent screen.** Merge the office and the workspace; remove the tab routes and keep the redirects; add panel deep links (`?panel=`, `?task=`) and the task panel; one composer; one conversation read model and one batch answer endpoint. `/intents/:id` stays the single intent URL.
12. **Shell, primitives and layout.** The workspace switcher, project filter and priority icon; one segmented control, one count badge, one button family, one dialog/sheet family, one toast; fix the tablet rail grid area; add the phone back row, sticky action, keyboard-aware composer and `visualViewport`; remove arrival toasts; prove the 8 px/no-overlap audit at 1440/1280/1024/768/390 and 200%.
13. **Transitions.** The 160 ms route fade/translate, Work → intent preservation, panel slide from the right/bottom with Back closing the panel, the answer collapse/fade, the workspace crossfade, and instant reduced-motion variants.
14. **Telemetry for the four jobs.** Measure time to create, time to see state, time to answer, time to recover and time to accept, with the workspace and project as dimensions. Add no analytics that collect content; privacy applies to telemetry too.

## Decisions & Gaps

### Assumptions fixed in the contract

| ID | Assumption | What it means for implementation |
|---|---|---|
| A1 | `[ASSUMPTION]` Work lists the active workspace's intents across all its projects by default; the project chip row scopes it; the composer defaults to "Все проекты (N)", a chosen project, or "Ассистент определит". | The workspace is the primary context; the project filter is local to Work. |
| A2 | `[ASSUMPTION]` URLs: `?workspace=<key>` primary, `?project=<key>` secondary; panels use `?panel=`, a task uses `?task=`, a question uses `?q=`. | Deep links, Back and the workspace switch; no artifact tab routes. |
| A3 | `[ASSUMPTION]` Draft answers and composer drafts live in local storage per intent; there is no offline mutation queue. | Submit retries when the connection returns; the draft survives reload. |
| A4 | `[ASSUMPTION]` The interactive share is 20% by default, at least one slot, set by the workspace policy and bounded by the runner. | The dispatcher needs a policy; the UI shows the promise and the result. |
| A5 | `[ASSUMPTION]` Queue wait is a range or "unknown", computed per project, and updates on queue and capacity events, not on a timer. | No invented ETA; the intent and Runners show the same value. |
| A6 | `[ASSUMPTION]` Notifications keep one row per intent, workspace-scoped, with the project(s); a new question updates the count in place. | The row carries the workspace, the project(s), the open-question count and the exact link. |
| A7 | `[ASSUMPTION]` "Seen" is separate from "resolved": opening marks the notification seen and removes it from the bell and the badge; Work keeps the active card until the decision is answered, accepted or the cause resolves. The 2026-12-09 decision names opening as a reaction that removes the notification. | The bell badge is the unseen count; the Work attention count is the unresolved decisions; they may differ. |
| A8 | `[ASSUMPTION]` Toast duration is 4 s for user-initiated success/info; errors and action toasts persist. | No arrival toast for a background event. |
| A9 | `[ASSUMPTION]` Dark is the default; light is an equal mode; "Системная" follows the OS. | Both themes are tested at every breakpoint. |
| A10 | `[ASSUMPTION]` Phone reference is 390×844; the minimum supported reflow is 320 px. | Both sizes are tested. |
| A11 | `[ASSUMPTION]` Membership is workspace-level: owner, editor, viewer; projects inherit. Acceptance, rework, project creation, workspace members/settings and registration tokens are owner-only; editors create, discuss, start, answer, pause, retry and cancel; viewers read. The instance admin is separate. | UI hiding plus server-side RBAC; the workspace is the access boundary. |
| A12 | `[ASSUMPTION]` The composer title is optional; when empty, the first sentence of the statement becomes the title, trimmed at 60 characters. | The create payload may omit the title; the server or the client derives it once. |
| A13 | `[ASSUMPTION]` Notification retention is 90 days, matching the current inbox; the Journal is workspace-scoped. | The Journal reads the same retained rows. |
| A14 | `[ASSUMPTION]` A timed-out question applies its default as a provisional decision and records it as an assumption. | The decision payload needs a `provisional` flag and the default source for display. |
| A15 | `[ASSUMPTION]` The assistant determines the intent scope from the statement and the workspace; the batch always shows a scope control, pre-filled with the detected set; it becomes the question "Какие проекты затронуть?" when the projects are unclear; the human can always adjust it in the batch. | One intent, one scope; no per-project copies. |
| A16 | `[ASSUMPTION]` A project without a runner blocks only that project's tasks and checks; the other projects continue and acceptance waits for the project. | The dispatcher reports the project; the UI names it; no global stop. |
| A17 | `[ASSUMPTION]` The workspace switcher is 360 px, 44 px trigger; the priority icon is a 16 px four-bar glyph; the brand lockup displays at 214×54 and the mark at 32×32 (28 px in the phone top bar). | Values from the mock and the 2x assets; the mock is the source for exact placement. |
| A18 | `[ASSUMPTION]` The layout audit is an acceptance test at 1440/1280/1024/768/390 and 200% zoom; 8 px between neighbours, no overlap, no page-level horizontal scroll. | A failure is a defect, not a preference. |
| A19 | `[ASSUMPTION]` The scope control is part of the same batch, not a wizard; it becomes a question when the projects are unclear; the recommendation is a marked detected set, not a preselected answer. | The question card holds it with the other questions. |

### Real gaps

| ID | Gap | What the contract does now |
|---|---|---|
| Q1 | Workspace creation and onboarding: who creates the first workspace, how a second one appears, how the default workspace is named. | The switcher lists existing workspaces; creation is a gap for the product/API task. `[ASSUMPTION]` the migration creates a default workspace per installation. |
| Q2 | Workspace key uniqueness and project key collisions across workspaces. | The key is scoped to the workspace; the URL carries `workspace` and `project`. The API task defines the rules. |
| Q3 | Moving a project between workspaces. | Not in this UX; the workspace settings project list is read-only for moves. A gap for the API task. |
| Q4 | A single Work read model: attention cards, queue strip and health in one payload versus composing from notifications, intents and runners. | The UI composes from the existing read models; if it costs more than one round trip per surface, add `/api/work`. |
| Q5 | The batch-answer wire shape: `answer` per question, one action with an array, or several mutation calls; the scope answer's shape. | The contract defines the UX; the later API task chooses the shape and documents it in `packages/contracts`. |
| Q6 | The interactive lane policy and the per-runner batch pause are not in the dispatcher yet. | The contract fixes the visible promise and the default; the dispatcher work is a dependency. |
| Q7 | Telegram bot ownership in self-hosting. | The UI describes the code link and the toggle; bot ownership is an operations question. |
| Q8 | Pricing on the landing. | v1 is self-hosted with no prices; no price block is designed. |
| Q9 | Avatar upload versus the Pocket ID `picture`; the workspace avatar source. | Use the IdP avatar for people; the workspace avatar is an initial plate until a source exists. |
| Q10 | Analytics beyond the four-job telemetry. | No third-party analytics; public counters exist only if the server exposes real ones. |
| Q11 | Spec version history beyond the latest version. | The spec panel shows the latest version and sha; history is an API question. |
| Q12 | Conversation history across sessions and retention. | `GET /api/intents/:id/messages` exists; the panel shows what the endpoint returns and says "Показаны сообщения этой сессии" when it cannot show older rows. |
| Q13 | The artifact endpoint: changed files and diff summary are read from `job.result`. | Panels read the existing result payload; a dedicated endpoint is an implementation option. |
| Q14 | `AUTH_MODE=dev` indicator. | No badge; `/api/auth/me` exposes no auth mode. |
| Q15 | Email templates, sending domain and quiet-hours time zone. | The UI has toggles, an address and the read-only effective zone; templates and SMTP are operations. |
| Q16 | Completeness of the EN mirror for user content. | The interface is mirrored; intent statements, specs, findings and messages are not translated and carry their own `lang`. |
| Q17 | Cost display. | A time/token estimate without currency in the acceptance panel; the unit and precision are an API question. |
| Q18 | Which primitive library backs the components. | The contract fixes behaviour and tokens; the first implementation task chooses the library and proves keyboard and axe behaviour. |
| Q19 | Whether `intentra new` and `intentra logs` ship as CLI aliases. | The CLI transcript shows them; the command list in this contract is the model's list. The later CLI task confirms or removes them. |
| Q20 | Runner batch pause API and the workspace default policy storage. | The contract fixes the visible pause and the 20% default; the dispatcher, runner protocol and settings storage change is a dependency. |
| Q21 | Cross-workspace search and cross-workspace intent lists. | Every surface is scoped to the active workspace; the palette can switch the workspace but does not merge results. |
