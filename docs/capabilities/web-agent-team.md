# web-agent-team

status: delivered
owner: web-agent-team

## What it is

The instance-admin surface for the global agent catalogue. The «Агенты» entry appears in the
sidebar, the compact rail, the phone «Ещё» sheet and the command palette only when
`GET /api/auth/me` (through `GET /api/me/context`) reports `isAdmin: true`; a non-admin who opens
`/agents` directly sees «Нужны права администратора интентра.» and the page issues no admin
request. The page header carries the title «Агенты», the eyebrow «Каталог · только администраторы»
and the purpose «Кто выполняет работу и какие навыки включены.». An instance admin lists, creates,
edits, enables and deletes agents and skills through the already-merged admin API. An agent carries
its slug, title, role, description, goal, stage set, stack set and up to 20 skills. The catalogue
row shows the name, role, description, stages, skill titles, run count, the enabled switch, the
updated time and the «Изменить» action, with the fallback and built-in badges beside the name. The
create and edit sheets carry a required role of 1–120 characters; the role is required by
`CreateAgentInput` and optional by `UpdateAgentInput`. `AgentSchema` exposes `role` and `runs`;
`runs` is read-only and counts the jobs whose payload records the agent slug, including queued,
running and finished jobs. A disabled agent keeps its run count, a new agent starts at zero, and
the run count does not change when another field is edited. The database column is
`agents.role` (`text`, not null, default empty); at startup an agent with an empty role takes its
seeded role or, for a custom agent, its title. Deleting an agent or skill asks for confirmation, the fallback agent is protected
on the client (disabled switch and delete) as well as by the server `409`, and `slug` is immutable
after creation. Both lists are read with `limit=50`; when `nextCursor` is not null the page says
that the first 50 entries are shown and offers «Обновить» (shortcut S-1). API errors surface through
the shared `useApiErrorMessage` banner and form validation stays inline. The forbidden and empty
states render in place, and the surface is proved on the phone and tablet widths beside the desktop
layout. A skill can carry an HTTPS source URL and shows its last source update time; «Обновить из
источника» fetches the skill body on the server, keeps the name and description, and records a
`skill.refresh` audit entry. The fetch rejects non-HTTPS URLs, private addresses, redirects and
oversized responses.

## Entry points

entry points:
- `apps/web/src/pages/AgentsPage.tsx`
- `apps/web/src/components/agents/AgentFormSheet.tsx`
- `apps/web/src/components/agents/SkillFormSheet.tsx`
- `apps/web/src/components/shell/navigation.ts`
- `apps/web/src/api/readModels.ts`
- `apps/api/src/routes/agents.ts`
- `apps/api/src/agents/service.ts`
- `apps/api/src/agents/dto.ts`
- `apps/api/src/agents/seed/agents.ts`
- `apps/api/src/read-models/agents.ts`

tests:
- `apps/api/test/agents-admin.test.ts`
- `apps/api/test/agents-resolve.test.ts`
- `apps/api/test/agents-seed.test.ts`
- `apps/web/src/pages/AgentsPage.test.tsx`
- `apps/web/src/components/agents/AgentFormSheet.test.tsx`
- `apps/web/src/components/agents/SkillFormSheet.test.tsx`
- `apps/web/src/components/shell/AppShell.test.tsx`
- `apps/web/src/components/shell/MoreSheet.test.tsx`
- `apps/web/src/components/shell/CommandPalette.test.tsx`
- `apps/web/src/pages/screens.a11y.test.tsx`
- `apps/web/e2e/agents.spec.ts`
- `apps/web/e2e/pulse-surfaces.spec.ts`

## Acceptance

The surface ships with AC-1 (the surface proof matrix, including the phone and tablet widths) and
AC-5 (the capability and documentation gates) of
[2026-12-12: Remaining surfaces and the delivery proof](../adr/2026-12-12-remaining-surfaces-and-proof.md).
