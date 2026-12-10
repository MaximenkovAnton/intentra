# 2026-12-09: Workspace membership

## Status

Accepted.

Supersedes: 2026-11-29-intentra-administrator-and-agent-team.md decision 2 (the source of project
access) only; the rest of that ADR stays accepted.

## Context

The UX contract moves access to the workspace level. A workspace holds projects, runners and
members, and the member role is owner, editor or viewer; projects inherit access
(`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:772`, `:822`). The tree has
project membership only, in `project_members`, and `projects.key` is unique across the installation
(`apps/api/src/db/schema.ts`).

The feasibility review found four blocking gaps in this part of the contract:

- The rule that maps a user's project roles to one workspace role was missing, so the migration
  could drop access or grant access the user never had (F1).
- `/projects/:key` resolves a project by key alone, so per-workspace project keys would make the
  route and every key lookup ambiguous (F2).
- "Owner-only" workspace settings and "a non-owner reads a summary" contradicted each other (F7).
- Workspace creation was an open gap (F8).

The decisions below close those gaps. The decision table in
`_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md:795-806` stays the source; this
record states the trade-off and the rejected alternatives.

## Decision

**D1.** The default workspace migration maps project roles to one workspace role: owner if the user
owns any project, else editor if the user edits any, else viewer if the user is a member of any; no
membership means no workspace membership. `project_members` stays as a derived compatibility view
for one release.

**D2.** Project keys stay globally unique in this phase. `/projects/:key` resolves without a
workspace; the workspace resolves from the project.

**D7.** Members see workspace settings: the owner edits, the editor and viewer read a summary; a
non-member gets the 403 panel.

**D8.** The instance admin creates workspaces; the migration seeds the default one; `/register`
stays closed and there is no public self-service creation in this phase.

The implementation keeps `workspace_members is the source of truth`: `project_members` is a
read-only derived view that joins `projects` and `workspace_members`, so PostgreSQL rejects any
write to it, and no route writes it. `workspace_members.direct` records a direct workspace
invitation; a project-route removal removes the membership only when the user has no other
non-archived project in the workspace and was not invited directly, and answers `409 CONFLICT`
otherwise.

## Consequences

- Access widens inside the workspace: a member of any project at 0014 reads every project of the
  default workspace at the single role D1 assigns. The migration test asserts the role mapping,
  and the release notes state the widening.
- `project_members` stays a derived compatibility view for one release.
- Project keys are globally unique in this phase. The old `/projects/:key` routes keep working
  without a workspace, and per-workspace keys need a later migration.
- The workspace settings entry is visible to every member. The owner edits; editors and viewers
  read the summary; a non-member gets the 403 panel.
- The migration seeds one default workspace. The instance admin creates further workspaces, the
  switcher lists memberships only, and `/register` stays closed.

## Alternatives

- Give every user in the default workspace the editor role. Rejected: it grants access beyond the
  projects where the user was a member.
- Keep per-project membership as the only model and add a workspace view over it. Rejected: the
  workspace is the access boundary for the workspace routes, and a view cannot enforce it.
- Use per-workspace project keys now. Rejected: the routes and the RBAC guard resolve a project by
  key alone (F2); per-workspace keys need the workspace on every lookup and a later migration.
- Make workspace settings owner-only and return 403 to editors and viewers. Rejected: members need
  the workspace summary, and the contract chose the read-only summary (F7).
- Open workspace creation to any user through `/register`. Rejected: registration stays closed in
  this phase, and the instance admin creates workspaces.

## Rollback

`apps/api/drizzle/rollback/0015_workspace_model.down.sql` copies the `project_members` view rows
back at the workspace role, restores `project_members` as a base table with its constraints and
indexes, and drops `workspace_members`, `projects.workspace_id`, `users.active_workspace_id` and
`workspaces`. The rehearsal is `apps/api/test/migrate.test.ts`.

The rollback cannot restore the per-project roles that D1 collapsed: every restored row carries the
workspace role, so a user who was owner of one project and viewer of another comes back as owner of
both. Every workspace other than the default loses its name and its membership. A rollback returns
the installation to project-level membership at the collapsed role, not to the exact rows it had
before 0015.
