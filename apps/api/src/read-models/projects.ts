import { sql, type SQL } from 'drizzle-orm';
import type { ProjectHealth, ProjectHealthState } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { QUEUE_STALE_AFTER_MS } from '../orchestrator/queue-rules.js';
import { WORK_HEALTH_WINDOW_MS } from './work.js';

export interface ProjectSummary {
  readonly lastActivityAt: Date;
  readonly health: ProjectHealth;
}

const isoDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));

export const projectHealthFromCounts = (input: {
  readonly totalRunners: number;
  readonly onlineRunners: number;
  readonly activeJobs: number;
  readonly failedChecks: number;
}): ProjectHealth => {
  let state: ProjectHealthState;
  if (input.totalRunners === 0) state = 'missing_runner';
  else if (input.onlineRunners === 0) state = 'runner_offline';
  else if (input.activeJobs > 0) state = 'building';
  else if (input.failedChecks > 0) state = 'attention';
  else state = 'ready';
  return { state, ...input };
};

export const missingProjectHealth: ProjectHealth = {
  state: 'missing_runner',
  onlineRunners: 0,
  totalRunners: 0,
  activeJobs: 0,
  failedChecks: 0,
};

export interface ProjectSummaryExpressions {
  readonly lastActivityAt: SQL<Date | string | null>;
  readonly totalRunners: SQL<number>;
  readonly onlineRunners: SQL<number>;
  readonly activeJobs: SQL<number>;
  readonly failedChecks: SQL<number>;
}

export const projectSummaryExpressions = (
  projectId: SQL,
  now: Date,
): ProjectSummaryExpressions => {
  const staleBefore = new Date(now.getTime() - QUEUE_STALE_AFTER_MS);
  const failedBefore = new Date(now.getTime() - WORK_HEALTH_WINDOW_MS);
  const jobsProject = sql`coalesce(j.payload->>'projectId', i.project_id::text)`;
  return {
    lastActivityAt: sql<Date | string | null>`(
      select max(activity_at) from (
        select i.created_at as activity_at from intents i where i.project_id = ${projectId}
        union all
        select i.accepted_at from intents i where i.project_id = ${projectId} and i.accepted_at is not null
        union all
        select i.paused_at from intents i where i.project_id = ${projectId} and i.paused_at is not null
        union all
        select j.created_at from jobs j join intents i on i.id = j.intent_id where ${jobsProject} = ${projectId}::text
        union all
        select j.started_at from jobs j join intents i on i.id = j.intent_id where ${jobsProject} = ${projectId}::text and j.started_at is not null
        union all
        select j.finished_at from jobs j join intents i on i.id = j.intent_id where ${jobsProject} = ${projectId}::text and j.finished_at is not null
        union all
        select s.started_at from stages s join intents i on i.id = s.intent_id where i.project_id = ${projectId} and s.started_at is not null
        union all
        select s.finished_at from stages s join intents i on i.id = s.intent_id where i.project_id = ${projectId} and s.finished_at is not null
        union all
        select m.created_at from intent_messages m join intents i on i.id = m.intent_id where i.project_id = ${projectId}
        union all
        select e.created_at from escalations e join intents i on i.id = e.intent_id where i.project_id = ${projectId}
        union all
        select e.answered_at from escalations e join intents i on i.id = e.intent_id where i.project_id = ${projectId} and e.answered_at is not null
      ) activity
    )`,
    totalRunners: sql<number>`(
      select count(*)::int from project_runners pr join runners r on r.id = pr.runner_id
      where pr.project_id = ${projectId} and pr.stale_at is null and r.revoked_at is null
    )`,
    onlineRunners: sql<number>`(
      select count(*)::int from project_runners pr join runners r on r.id = pr.runner_id
      where pr.project_id = ${projectId}
        and pr.stale_at is null
        and r.revoked_at is null
        and r.status = 'online'
        and r.last_seen_at is not null
        and r.last_seen_at >= ${staleBefore}
    )`,
    activeJobs: sql<number>`(
      select count(*)::int from jobs j join intents i on i.id = j.intent_id
      where ${jobsProject} = ${projectId}::text and j.status in ('offered', 'running')
    )`,
    failedChecks: sql<number>`(
      select count(*)::int from jobs j join intents i on i.id = j.intent_id
      where ${jobsProject} = ${projectId}::text
        and j.payload->>'kind' = 'verify'
        and j.status = 'failed'
        and j.finished_at >= ${failedBefore}
    )`,
  };
};

export async function projectSummaries(
  db: Database,
  projectIds: readonly string[],
  now: Date,
): Promise<Map<string, ProjectSummary>> {
  const ids = [...new Set(projectIds)];
  const summaries = new Map<string, ProjectSummary>();
  if (ids.length === 0) return summaries;
  const uuidIds = sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
  const expressions = projectSummaryExpressions(sql`p.id`, now);
  const result = await db.execute<{
    id: string;
    created_at: Date | string;
    last_activity_at: Date | string | null;
    total_runners: number;
    online_runners: number;
    active_jobs: number;
    failed_checks: number;
  }>(sql`
    select
      p.id,
      p.created_at,
      ${expressions.lastActivityAt} as last_activity_at,
      ${expressions.totalRunners} as total_runners,
      ${expressions.onlineRunners} as online_runners,
      ${expressions.activeJobs} as active_jobs,
      ${expressions.failedChecks} as failed_checks
    from projects p
    where p.id in (${uuidIds})
  `);
  for (const row of result.rows) {
    summaries.set(row.id, {
      lastActivityAt: isoDate(row.last_activity_at ?? row.created_at),
      health: projectHealthFromCounts({
        totalRunners: Number(row.total_runners),
        onlineRunners: Number(row.online_runners),
        activeJobs: Number(row.active_jobs),
        failedChecks: Number(row.failed_checks),
      }),
    });
  }
  return summaries;
}
