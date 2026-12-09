# Workspace and multi-project intent: delta for the UX contract and mock (2026-12-09)

The human's review of the mock added a product-level requirement. This delta supersedes the
"one project per intent" reading in `target-model.md`, `EXPERIENCE.md` and `DESIGN.md`. The visual
identity stays Pulse; the UX and the information architecture change.

## 1. Terms and entities

- **Workspace ("Пространство")** is the active product/team context. It groups projects, runners and
  members. The top-left switcher changes it; every product surface is scoped to the active
  workspace. A workspace has a name, a key, a role for the viewer and a project count.
- **Project ("Проект")** is one repository with its own runner binding, branch policy and settings.
  The current Intentra "project" is this level. A workspace has many projects: for example a product
  with ten backend services in one repo, a separate API repo and a frontend repo.
- **Intent** belongs to one workspace and has a **scope**: one or more of the workspace's projects.
  The human writes one intent; the assistant determines which projects it touches and confirms the
  scope in the discussion. The plan then distributes tasks across those projects; the human never
  writes a copy of the same task per project.
- **Membership** is workspace-level (owner / editor / viewer); projects inherit access. The instance
  admin remains a separate flag and gets no project access without workspace membership. This is a
  product/API change, not only a screen.
- **Runner** is bound to one or more projects. The Runners screen groups by project; the workspace
  total is the sum. A task whose project has no runner waits and names that project.

## 2. Information architecture changes

- Work is the active workspace's home: `/work?workspace=<key>&project=<key>`. The workspace switcher
  is the primary context control and lives in the sidebar/top bar at every width. The project filter
  is a secondary control inside Work ("Все проекты (4)"), never the primary switcher.
- Projects is the list of the active workspace's repositories (`/projects`); a project opens
  `/projects/:key` with settings and runners. Workspace settings and members live at
  `/workspace` (owner), or a "Пространство" section in the account menu.
- Intent: `/intents/:id` adds the workspace name and the project chips to the header. The plan,
  execution and checks group by project; the acceptance aggregates per-project checks and one
  overall decision.
- Journal and notifications are workspace-scoped; a row carries the workspace and the project(s).
- The command palette and CLI take the workspace as context: `intentra work --workspace <key>`,
  `intentra new --workspace <key>`.

## 3. Work: changed anatomy

1. The header says "Работа" and names the active workspace in a switcher chip: `Пространство:
   Платформа` with the project count. A second line names the active project filter.
2. Create composer: label "Что нужно сделать?" with the workspace line "Пространство «Платформа» ·
   задачи распределятся по проектам". Controls: a project-scope chip ("Все проекты (4)" or
   "Ассистент определит"), a priority icon control, and "Создать". No native selects, no full
   priority words. The composer is one calm block, not a floating broken panel.
3. "Требует вас": one card per decision, naming the workspace and the project(s).
4. The intent list rows show the project chips (the scope) and the priority icon. The project
   filter is a chip row under the segments; "Все проекты" is the default.
5. Queue and system-health blocks stay below the list; the queue is per project.

## 4. Intent: scope and distribution

- Header: workspace breadcrumb, title, state, priority icon, project chips ("backend", "api", "web";
  "весь workspace" when all), participants, actions.
- The assistant asks one material scope question when the statement does not identify the projects:
  "Какие проекты затронуть?" with the detected options (backend + api + web recommended) and a free
  text. The answer is part of the single question batch; it becomes a decision the plan follows.
- The plan card groups tasks by project (a project heading, its tasks, its progress); each task names
  its project in details. The plan panel does the same; no flat list that hides the project.
- The execution card and panel group jobs by project; "Сейчас" names the active project and task.
- Checks and acceptance aggregate: a per-project check summary (backend green, api green, web
  waiting) plus one overall acceptance. A project without a runner shows "Нужен раннер проекта
  web" with a link to connect it.
- The intent remains one screen; the project grouping is a section, not a new page.

## 5. Projects, workspace and runners

- Projects: rows show the repository key, branch, runner, open intents and role. Creating a project
  is a workspace-owner action. Members are workspace-level; the project does not duplicate them.
- Workspace settings: name, key, members and roles, project list, default runner policy, the
  reserved interactive share. The instance admin still manages the agent catalogue separately.
- Runners: grouped by project; each runner card names its project; capacity and the reserved
  interactive share are shown per project and summed for the workspace.

## 6. Priority icon

- Priority is shown as an icon, not a full word: a four-bar glyph with 1–4 filled bars (low, normal,
  high, urgent), coloured low `text-faint`, normal `text-muted`, high `warning`, urgent `danger`.
- In rows, cards and the intent header the icon is compact; the full word appears in the tooltip,
  the accessible name and the details. The control is four icon segments with a selected ring and
  a tooltip per segment; the composer uses the same control. On phone each segment is at least
  44 px.
- Accessibility: the icon is not the only encoding of the level (the bar count encodes it), the word
  is in `aria-label`/tooltip, and a change is announced "Приоритет: Высокий".

## 7. Logo and visual assets

- Use the ready product assets, not a generated logo: `apps/web/public/brand/intentra-lockup-dark.png`
  and `-light.png` for the wide sidebar and the public header; `intentra-mark-dark.png` and
  `-light.png` for the rail, phone top bar and favicon-sized contexts. Copy them into the mock's
  `brand/` folder and reference them relative to the HTML; no recolor, no new mark, no "PULSE" text
  beside the logo.
- The rest of the Pulse visual identity stays.

## 8. Layout audit

- The current mock has blocks that sit too close or collide. Audit every surface at 1440, 1280,
  1024, 768 and 390 and at 200% zoom: no overlapping interactive elements, at least 8 px between
  neighbours, the composer meta row wraps instead of colliding, the attention cards, queue strip
  and system-health rows have clear gaps, the intent header meta does not collide with the actions,
  and the bottom bar/toast never covers a control.
- Fix the "Что нужно сделать?" composer specifically: it must read as one block with a label, a
  context line, a scope chip, a priority icon control and a button; it must not look like a broken
  floating panel or two stacked UIs.

## 9. Transitions and state

- Route change: 160 ms opacity/translateY 4 px, respecting reduced motion; the shell stays; no
  full-page flash.
- Work -> intent: preserve the filter, search and scroll; Back restores them.
- Intent -> panel: desktop slide from the right, phone slide from the bottom; Back closes the panel,
  not the intent.
- Answer submit: the card collapses to the summary with a height/opacity transition; the Work card
  and the notification leave with a short fade; the stage continues in place.
- Workspace switch: a quick crossfade of the Work content; the switcher closes and returns focus;
  the URL updates.
- Bell -> question: the popover closes, the target question is scrolled into view and focused; the
  row is already gone from the bell.
- Reduced motion: all of the above become instant; scroll and focus still move correctly.

## 10. Mock demo data

- Workspaces: "Платформа" (projects backend, api, web, infra) and "Дизайн-система" (projects
  tokens, components, docs). The switcher changes the Work list.
- One waiting intent spans backend + api + web: "Выгрузка интентов в Markdown". The plan card has
  three project groups; the header shows the three chips; the scope question appears in the batch.
- One intent is scoped to a single project; one project has no runner and shows "Нужен раннер".
- The priority icon replaces every priority word in Work and the intent header; the tooltip carries
  the word.

## 11. Implementation dependencies added by this delta

1. A workspace entity with name, key and membership; projects belong to a workspace; the migration
   groups existing projects into a default workspace per installation.
2. Workspace-level RBAC; project access inherited; the instance admin unchanged.
3. Intent scope: a workspace id and a list of project ids; the intent payload, list and read models
   carry the scope.
4. Plan tasks carry a project id; the planner distributes; the job payload carries the project; the
   dispatcher chooses a runner bound to that project and reports a project without a runner.
5. Read models: Work, intent, plan, execution, checks, acceptance, runners, notifications and the
   CLI include the workspace/project fields.
6. The acceptance aggregates per-project checks and one decision.
7. The priority icon is a client component; the data model already has the four levels.

This is a new capability in addition to the UX-2026-12-09 model. The later implementation task must
treat it as such, with its own contract decision and migration; the UX is the target.
