import { sql } from 'drizzle-orm';
import type { ContextRole, MeContext, MeContextProject } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import type { AuthUser } from '../auth/session.js';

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
  value === 'owner' || value === 'editor' || value === 'viewer' || value === 'admin' ? value : 'viewer';

export async function meContext(db: Database, user: AuthUser): Promise<MeContext> {
  const result = await db.execute<ProjectContextRow>(sql`
    select
      p.id,
      p.key,
      p.name,
      case when ${user.isAdmin} then 'admin' else pm.role end as role,
      (select count(*)::int from intents i where i.project_id = p.id) as intents,
      (select count(*)::int from project_members m where m.project_id = p.id) as members,
      (select count(*)::int from project_runners pr where pr.project_id = p.id) as runners,
      (select count(*)::int
         from escalations e
         join intents i on i.id = e.intent_id
        where i.project_id = p.id and e.status = 'open') as open_escalations
    from projects p
    left join project_members pm on pm.project_id = p.id and pm.user_id = ${user.id}
    where p.archived_at is null and (${user.isAdmin} or pm.user_id is not null)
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
  const active =
    projects.find((project) => project.key === user.activeProject) ?? projects[0] ?? null;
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
      activeProject: user.activeProject,
    },
    activeProject: active === null ? null : { key: active.key, name: active.name, role: active.role },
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
      case when ${user.isAdmin} then 'admin' else pm.role end as role,
      p.created_at
    from projects p
    left join project_members pm on pm.project_id = p.id and pm.user_id = ${user.id}
    where p.archived_at is null and (${user.isAdmin} or pm.user_id is not null)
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
