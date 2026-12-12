import { asc, eq, sql } from 'drizzle-orm';
import type { ContextRole, MeContext, MeContextProject, WorkspaceRef } from '@intentra/contracts';
import type { Database, QueryExecutor } from '../db/client.js';
import type { AuthUser } from '../auth/session.js';
import { workspaceMembers, workspaces } from '../db/schema.js';

type ProjectContextRow = {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly role: string;
  readonly intents: number;
  readonly members: number;
  readonly runners: number;
  readonly open_escalations: number;
};

const roleOf = (value: unknown): ContextRole =>
  value === 'owner' || value === 'editor' || value === 'viewer' ? value : 'viewer';

export interface WorkspaceMembership {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly role: ContextRole;
}

export async function workspaceMemberships(
  db: QueryExecutor,
  userId: string,
): Promise<readonly WorkspaceMembership[]> {
  const rows = await db
    .select({
      id: workspaces.id,
      key: workspaces.key,
      name: workspaces.name,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaces.key));
  return rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    role: roleOf(row.role),
  }));
}

export const effectiveWorkspace = (
  memberships: readonly WorkspaceMembership[],
  activeWorkspace: string | null,
): WorkspaceMembership | null => {
  const stored =
    activeWorkspace === null
      ? null
      : (memberships.find((membership) => membership.key === activeWorkspace) ?? null);
  return stored ?? memberships.at(0) ?? null;
};

export async function meContext(db: Database, user: AuthUser): Promise<MeContext> {
  const result = await db.execute<ProjectContextRow>(sql`
    select
      p.id,
      p.key,
      p.name,
      pm.role as role,
      (select count(*)::int from intents i where i.project_id = p.id) as intents,
      (select count(*)::int from project_members m where m.project_id = p.id) as members,
      (select count(*)::int from project_runners pr where pr.project_id = p.id) as runners,
      (select count(*)::int
         from escalations e
         join intents i on i.id = e.intent_id
        where i.project_id = p.id and e.status = 'open') as open_escalations
    from projects p
    join project_members pm on pm.project_id = p.id and pm.user_id = ${user.id}
    where p.archived_at is null
    order by p.key asc
  `);
  const projects: MeContextProject[] = result.rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    role: roleOf(row.role),
    counts: {
      intents: Number(row.intents),
      members: Number(row.members),
      runners: Number(row.runners),
      openEscalations: Number(row.open_escalations),
    },
  }));
  const memberships = await workspaceMemberships(db, user.id);
  const workspaceRefs: WorkspaceRef[] = memberships.map((membership) => ({
    key: membership.key,
    name: membership.name,
    role: membership.role,
  }));
  const effective = effectiveWorkspace(memberships, user.activeWorkspace);
  const activeWorkspace: WorkspaceRef | null =
    effective === null
      ? null
      : { key: effective.key, name: effective.name, role: effective.role };
  const stored =
    user.activeProject === null
      ? null
      : (projects.find((project) => project.key === user.activeProject) ?? null);
  const active = stored ?? projects[0] ?? null;
  const activeProject = stored?.key ?? null;
  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      locale: user.locale,
      isAdmin: user.isAdmin,
      theme: user.theme,
      timezone: user.timezone,
      activeProject,
      activeWorkspace: user.activeWorkspace,
    },
    workspaces: workspaceRefs,
    activeWorkspace,
    activeProject:
      active === null ? null : { id: active.id, key: active.key, name: active.name, role: active.role },
    projects,
  };
}

export interface AllowedProject {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly role: ContextRole;
  readonly createdAt: Date;
}

export async function allowedProjects(db: Database, user: AuthUser): Promise<readonly AllowedProject[]> {
  const result = await db.execute<{
    id: string;
    key: string;
    name: string;
    role: string;
    created_at: string | Date;
  }>(sql`
    select
      p.id,
      p.key,
      p.name,
      pm.role as role,
      p.created_at
    from projects p
    join project_members pm on pm.project_id = p.id and pm.user_id = ${user.id}
    where p.archived_at is null
    order by p.key asc
  `);
  return result.rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    role: roleOf(row.role),
    createdAt: new Date(row.created_at),
  }));
}
