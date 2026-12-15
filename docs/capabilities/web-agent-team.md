# web-agent-team

status: delivered
owner: web-agent-team

## What it is

The instance-admin surface for the global agent catalogue. The «Команда агентов» entry appears in
the sidebar, the compact rail, the phone «Ещё» sheet and the command palette only when
`GET /api/auth/me` (through `GET /api/me/context`) reports `isAdmin: true`; a non-admin who opens
`/agents` directly sees «Нужны права администратора интентра.» and the page issues no admin
request. An instance admin lists, creates, edits, enables and deletes agents and skills through the
already-merged admin API. An agent carries its slug, title, description, goal, stage set, stack set
and up to 20 skills; deleting an agent or skill asks for confirmation, the fallback agent is
protected on the client (disabled switch and delete) as well as by the server `409`, and `slug` is
immutable after creation. Both lists are read with `limit=50`; when `nextCursor` is not null the
page says that the first 50 entries are shown and offers «Обновить» (shortcut S-1). API errors
surface through the shared `useApiErrorMessage` banner and form validation stays inline. The header
carries the eyebrow «Каталог · только администраторы», the forbidden and empty states render in
place, and the surface is proved on the phone and tablet widths beside the desktop layout. A
skill can carry an HTTPS source URL and shows its last source update time; «Обновить из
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

tests:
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
