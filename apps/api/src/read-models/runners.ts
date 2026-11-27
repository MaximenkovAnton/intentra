import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type {
  ActiveJobRef,
  JobStatus,
  RunnerDetail,
  RunnerStatus,
  RunnerSummary,
  StageKind,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { toRunnerDto } from '../dto.js';
import {
  artifacts,
  intents,
  jobs,
  projects,
  projectRunners,
  runners,
  stages,
  type JobRow,
} from '../db/schema.js';
import { diffOf, linkOf, type ArtifactWithJob } from './intents.js';
import { activeJobOrder, isActiveJob, latestJobOrder } from './ordering.js';

const isoOrNull = (value: Date | string | null): string | null =>
  value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();

interface RunnerJobRow {
  readonly job: JobRow;
  readonly intentTitle: string;
  readonly stageKind: StageKind | null;
}

interface RunnerJobSelection {
  readonly activeJob: RunnerJobRow | null;
  readonly lastJob: RunnerJobRow | null;
}

const selectRunnerJobs = (rows: readonly RunnerJobRow[]): RunnerJobSelection => ({
  activeJob: rows
    .filter((row) => isActiveJob(row.job))
    .reduce<RunnerJobRow | null>(
      (best, row) => (best === null || activeJobOrder(row.job, best.job) < 0 ? row : best),
      null,
    ),
  lastJob: rows.reduce<RunnerJobRow | null>(
    (best, row) => (best === null || latestJobOrder(row.job, best.job) < 0 ? row : best),
    null,
  ),
});

const activeJobRef = (row: RunnerJobRow | null): ActiveJobRef | null =>
  row === null
    ? null
    : {
        id: row.job.id,
        intentId: row.job.intentId,
        intentTitle: row.intentTitle,
        stage: row.stageKind,
        status: row.job.status,
        startedAt: isoOrNull(row.job.startedAt),
      };

export type RunnerDetailResult =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'ok'; readonly detail: RunnerDetail };

export async function runnerDetail(
  db: Database,
  runnerId: string,
  allowedProjectIds: readonly string[],
  isAdmin: boolean,
  now: Date,
): Promise<RunnerDetailResult> {
  const [runner] = await db.select().from(runners).where(eq(runners.id, runnerId)).limit(1);
  if (!runner) return { kind: 'not-found' };
  const visibleRows =
    allowedProjectIds.length === 0
      ? []
      : await db
          .select({ projectId: projects.id, key: projects.key, createdAt: projects.createdAt })
          .from(projectRunners)
          .innerJoin(projects, eq(projectRunners.projectId, projects.id))
          .where(
            and(
              eq(projectRunners.runnerId, runnerId),
              inArray(projectRunners.projectId, allowedProjectIds),
            ),
          )
          .orderBy(asc(projects.key));
  if (visibleRows.length === 0 && !isAdmin) return { kind: 'forbidden' };
  const visibleProjectIds = visibleRows.map((row) => row.projectId);
  const jobRows =
    visibleProjectIds.length === 0
      ? []
      : await db
          .select({ job: jobs, intentTitle: intents.title, stageKind: stages.kind })
          .from(jobs)
          .innerJoin(intents, eq(jobs.intentId, intents.id))
          .leftJoin(stages, eq(jobs.stageId, stages.id))
          .where(and(eq(jobs.runnerId, runnerId), inArray(intents.projectId, visibleProjectIds)));
  const selection = selectRunnerJobs(jobRows);
  const active = selection.activeJob;
  let detailArtifacts: readonly ArtifactWithJob[] = [];
  if (active !== null) {
    detailArtifacts = await db
      .select({ artifact: artifacts, finishedAt: jobs.finishedAt, jobCreatedAt: jobs.createdAt })
      .from(artifacts)
      .leftJoin(jobs, eq(artifacts.jobId, jobs.id))
      .where(eq(artifacts.intentId, active.job.intentId));
  }
  const link = linkOf(detailArtifacts);
  return {
    kind: 'ok',
    detail: {
      runner: toRunnerDto(runner),
      projectKeys: visibleRows.map((row) => row.key),
      activeJob: activeJobRef(selection.activeJob),
      lastJob: activeJobRef(selection.lastJob),
      heartbeat: {
        lastSeenAt: isoOrNull(runner.lastSeenAt),
        ageMs: runner.lastSeenAt === null ? null : Math.max(0, now.getTime() - runner.lastSeenAt.getTime()),
      },
      branch: link.branch,
      commit: link.commit,
      prUrl: link.prUrl,
      diff: diffOf(detailArtifacts),
    },
  };
}

type RunnerSummaryRow = {
  readonly id: string;
  readonly name: string;
  readonly owner_user_id: string;
  readonly os: string;
  readonly arch: string;
  readonly version: string;
  readonly capabilities: string[];
  readonly status: RunnerStatus;
  readonly last_seen_at: string | Date | null;
  readonly revoked_at: string | Date | null;
  readonly project_keys: string[];
  readonly job_id: string | null;
  readonly job_intent_id: string | null;
  readonly job_status: JobStatus | null;
  readonly job_started_at: string | Date | null;
  readonly job_intent_title: string | null;
  readonly job_stage_kind: StageKind | null;
};

const runnerSummaryOf = (row: RunnerSummaryRow): RunnerSummary => ({
  id: row.id,
  name: row.name,
  ownerUserId: row.owner_user_id,
  os: row.os,
  arch: row.arch,
  version: row.version,
  capabilities: row.capabilities,
  status: row.status,
  lastSeenAt: isoOrNull(row.last_seen_at),
  revokedAt: isoOrNull(row.revoked_at),
  projectKeys: row.project_keys,
  activeJob:
    row.job_id === null ||
    row.job_intent_id === null ||
    row.job_intent_title === null ||
    row.job_status === null
      ? null
      : {
          id: row.job_id,
          intentId: row.job_intent_id,
          intentTitle: row.job_intent_title,
          stage: row.job_stage_kind,
          status: row.job_status,
          startedAt: isoOrNull(row.job_started_at),
        },
});

interface RunnerSummaryQuery {
  readonly projectId: string;
  readonly allowedProjectIds: readonly string[];
  readonly afterId: string | null;
  readonly order: 'today' | 'id';
  readonly limit: number;
}

const runnerSummaryRows = async (
  db: Database,
  query: RunnerSummaryQuery,
): Promise<readonly RunnerSummaryRow[]> => {
  const result = await db.execute<RunnerSummaryRow>(sql`
    select
      r.id, r.name, r.owner_user_id, r.os, r.arch, r.version, r.capabilities, r.status,
      r.last_seen_at, r.revoked_at,
      array_agg(distinct p.key order by p.key) as project_keys,
      j.id as job_id, j.intent_id as job_intent_id, j.status as job_status,
      j.started_at as job_started_at, j.intent_title as job_intent_title, j.stage_kind as job_stage_kind
    from runners r
    join project_runners scope_pr on scope_pr.runner_id = r.id and scope_pr.project_id = ${query.projectId}::uuid
    join project_runners pr on pr.runner_id = r.id
    join projects p on p.id = pr.project_id
    left join lateral (
      select j.id, j.intent_id, j.status, j.started_at, i.title as intent_title, s.kind as stage_kind
      from jobs j
      join intents i on i.id = j.intent_id
      left join stages s on s.id = j.stage_id
      where j.runner_id = r.id
        and j.status in ('offered', 'running')
        and i.project_id = any(${sql.param(query.allowedProjectIds)}::uuid[])
      order by j.started_at desc nulls last, j.id desc
      limit 1
    ) j on true
    where p.archived_at is null and p.id = any(${sql.param(query.allowedProjectIds)}::uuid[])
      and (${query.afterId}::uuid is null or r.id > ${query.afterId}::uuid)
    group by
      r.id, r.name, r.owner_user_id, r.os, r.arch, r.version, r.capabilities, r.status,
      r.last_seen_at, r.revoked_at,
      j.id, j.intent_id, j.status, j.started_at, j.intent_title, j.stage_kind
    order by ${
      query.order === 'today'
        ? sql`(r.status = 'online') desc, r.last_seen_at desc nulls last, r.name asc, r.id asc`
        : sql`r.id asc`
    }
    limit ${query.limit}
  `);
  return result.rows;
};

export async function todayRunnerSummaries(
  db: Database,
  projectId: string,
  allowedProjectIds: readonly string[],
): Promise<readonly RunnerSummary[]> {
  const rows = await runnerSummaryRows(db, {
    projectId,
    allowedProjectIds,
    afterId: null,
    order: 'today',
    limit: 20,
  });
  return rows.map(runnerSummaryOf);
}

export async function projectRunnerSummaries(
  db: Database,
  projectId: string,
  allowedProjectIds: readonly string[],
  cursor: string | null,
  limit: number,
): Promise<{ readonly items: RunnerSummary[]; readonly nextCursor: string | null }> {
  const rows = (
    await runnerSummaryRows(db, {
      projectId,
      allowedProjectIds,
      afterId: cursor,
      order: 'id',
      limit: limit + 1,
    })
  ).map(runnerSummaryOf);
  const page: RunnerSummary[] = rows.slice(0, limit);
  const last = page.at(-1);
  return { items: page, nextCursor: rows.length > limit && last !== undefined ? last.id : null };
}
