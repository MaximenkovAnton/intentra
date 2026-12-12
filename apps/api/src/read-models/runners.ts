import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type {
  ActiveJobRef,
  AdapterDescriptor,
  JobStatus,
  RunnerDetail,
  RunnerStatus,
  RunnerSummary,
  RunnerUpdate,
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
  runnerUpdateEvents,
  runners,
  stages,
  users,
  type JobRow,
  type RunnerRow,
  type RunnerUpdateEventRow,
} from '../db/schema.js';
import type { ReleaseService } from '../services/releases.js';
import { encodeIdCursor } from '../pagination.js';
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

const updateViewOf = async (
  db: Database,
  releases: ReleaseService,
  runner: RunnerRow,
): Promise<{ latestVersion: string | null; updateAvailable: boolean; lastUpdate: RunnerUpdateEventRow | null }> => {
  const update: RunnerUpdate = await releases.resolveUpdate({ runner, channel: 'stable', current: null });
  const [lastUpdate] = await db
    .select()
    .from(runnerUpdateEvents)
    .where(eq(runnerUpdateEvents.runnerId, runner.id))
    .orderBy(desc(runnerUpdateEvents.createdAt))
    .limit(1);
  return { latestVersion: update.latestVersion, updateAvailable: update.available, lastUpdate: lastUpdate ?? null };
};

export async function runnerDetail(
  db: Database,
  releases: ReleaseService,
  runnerId: string,
  allowedProjectIds: readonly string[],
  ownerUserId: string,
  now: Date,
): Promise<RunnerDetailResult> {
  const [row] = await db
    .select({ runner: runners, ownerName: users.name })
    .from(runners)
    .innerJoin(users, eq(users.id, runners.ownerUserId))
    .where(eq(runners.id, runnerId))
    .limit(1);
  if (!row) return { kind: 'not-found' };
  const runner = row.runner;
  const bindingRows =
    allowedProjectIds.length === 0
      ? []
      : await db
          .select({ projectId: projects.id, key: projects.key, staleAt: projectRunners.staleAt })
          .from(projectRunners)
          .innerJoin(projects, eq(projectRunners.projectId, projects.id))
          .where(
            and(
              eq(projectRunners.runnerId, runnerId),
              inArray(projectRunners.projectId, allowedProjectIds),
              isNull(projects.archivedAt),
            ),
          )
          .orderBy(asc(projects.key));
  if (bindingRows.length === 0 && runner.ownerUserId !== ownerUserId) return { kind: 'forbidden' };
  const activeRows = bindingRows.filter((binding) => binding.staleAt === null);
  const staleRows = bindingRows.filter((binding) => binding.staleAt !== null);
  const visibleProjectIds = activeRows.map((binding) => binding.projectId);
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
  const view = await updateViewOf(db, releases, runner);
  return {
    kind: 'ok',
    detail: {
      runner: toRunnerDto(runner, view),
      ownerName: row.ownerName,
      projectKeys: activeRows.map((binding) => binding.key),
      staleProjectKeys: staleRows.map((binding) => binding.key),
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
  readonly adapters: AdapterDescriptor[];
  readonly max_concurrent_jobs: number | null;
  readonly cpu_cores: number | null;
  readonly cpu_load_percent: number | null;
  readonly memory_used_bytes: number | null;
  readonly memory_total_bytes: number | null;
  readonly owner_name: string;
  readonly status: RunnerStatus;
  readonly last_seen_at: string | Date | null;
  readonly batch_paused_at: string | Date | null;
  readonly revoked_at: string | Date | null;
  readonly pinned_version: string | null;
  readonly auto_update: boolean;
  readonly update_from_version: string | null;
  readonly update_to_version: string | null;
  readonly update_status: string | null;
  readonly update_reason: string | null;
  readonly update_created_at: string | Date | null;
  readonly project_keys: string[];
  readonly stale_project_keys: string[];
  readonly job_id: string | null;
  readonly job_intent_id: string | null;
  readonly job_status: JobStatus | null;
  readonly job_started_at: string | Date | null;
  readonly job_intent_title: string | null;
  readonly job_stage_kind: StageKind | null;
};

const runnerSummaryOf = (row: RunnerSummaryRow, update: RunnerUpdate): RunnerSummary => ({
  id: row.id,
  name: row.name,
  ownerUserId: row.owner_user_id,
  os: row.os,
  arch: row.arch,
  version: row.version,
  capabilities: row.capabilities,
  adapters: row.adapters,
  maxConcurrentJobs: row.max_concurrent_jobs,
  cpuCores: row.cpu_cores,
  cpuLoadPercent: row.cpu_load_percent,
  memoryUsedBytes: row.memory_used_bytes,
  memoryTotalBytes: row.memory_total_bytes,
  ownerName: row.owner_name,
  status: row.status,
  lastSeenAt: isoOrNull(row.last_seen_at),
  batchPausedAt: isoOrNull(row.batch_paused_at),
  revokedAt: isoOrNull(row.revoked_at),
  pinnedVersion: row.pinned_version,
  autoUpdate: row.auto_update,
  latestVersion: update.latestVersion,
  updateAvailable: update.available,
  lastUpdate:
    row.update_status === null || row.update_from_version === null || row.update_to_version === null
      ? null
      : {
          fromVersion: row.update_from_version,
          toVersion: row.update_to_version,
          status: row.update_status as RunnerUpdateEventRow['status'],
          reason: row.update_reason,
          createdAt: isoOrNull(row.update_created_at) ?? '',
        },
  projectKeys: row.project_keys,
  staleProjectKeys: row.stale_project_keys,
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
      r.id, r.name, r.owner_user_id, r.os, r.arch, r.version, r.capabilities, r.adapters,
      r.max_concurrent_jobs, r.cpu_cores, r.cpu_load_percent,
      r.memory_used_bytes::double precision as memory_used_bytes,
      r.memory_total_bytes::double precision as memory_total_bytes,
      r.status, r.last_seen_at, r.batch_paused_at, r.revoked_at, r.pinned_version, r.auto_update,
      coalesce(array_agg(distinct p.key order by p.key) filter (where pr.stale_at is null), '{}'::text[]) as project_keys,
      coalesce(array_agg(distinct p.key order by p.key) filter (where pr.stale_at is not null), '{}'::text[]) as stale_project_keys,
      j.id as job_id, j.intent_id as job_intent_id, j.status as job_status,
      j.started_at as job_started_at, j.intent_title as job_intent_title, j.stage_kind as job_stage_kind,
      u.from_version as update_from_version, u.to_version as update_to_version,
      u.status as update_status, u.reason as update_reason, u.created_at as update_created_at,
      owner_user.name as owner_name
    from runners r
    join users owner_user on owner_user.id = r.owner_user_id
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
    left join lateral (
      select e.from_version, e.to_version, e.status, e.reason, e.created_at
      from runner_update_events e
      where e.runner_id = r.id
      order by e.created_at desc
      limit 1
    ) u on true
    where p.archived_at is null and p.id = any(${sql.param(query.allowedProjectIds)}::uuid[])
      and (${query.afterId}::uuid is null or r.id > ${query.afterId}::uuid)
    group by
      r.id, r.name, r.owner_user_id, r.os, r.arch, r.version, r.capabilities, r.adapters,
      r.max_concurrent_jobs, r.cpu_cores, r.cpu_load_percent,
      r.memory_used_bytes, r.memory_total_bytes,
      r.status, r.last_seen_at, r.batch_paused_at, r.revoked_at, r.pinned_version, r.auto_update,
      j.id, j.intent_id, j.status, j.started_at, j.intent_title, j.stage_kind,
      u.from_version, u.to_version, u.status, u.reason, u.created_at, owner_user.name
    order by ${
      query.order === 'today'
        ? sql`(r.status = 'online') desc, r.last_seen_at desc nulls last, r.name asc, r.id asc`
        : sql`r.id asc`
    }
    limit ${query.limit}
  `);
  return result.rows;
};

const summarizeRows = async (
  releases: ReleaseService,
  rows: readonly RunnerSummaryRow[],
): Promise<readonly RunnerSummary[]> => {
  if (rows.length === 0) return [];
  // decide() reads only version, pinnedVersion and autoUpdate; the summary SQL already carries them,
  // so no second `runners` read is needed (the /api/today query budget).
  const updates = await releases.resolveUpdates(
    rows.map((row) => ({
      runner: {
        id: row.id,
        version: row.version,
        pinnedVersion: row.pinned_version,
        autoUpdate: row.auto_update,
      } as unknown as RunnerRow,
      channel: 'stable',
      current: null,
    })),
  );
  return rows.map((row) => {
    const update = updates.get(row.id);
    if (update === undefined) throw new Error(`runner update resolution is missing for ${row.id}`);
    return runnerSummaryOf(row, update);
  });
};

interface GlobalRunnerQuery {
  readonly userId: string;
  readonly allowedProjectIds: readonly string[];
  readonly afterId: string | null;
  readonly limit: number;
}

const globalRunnerRows = async (
  db: Database,
  query: GlobalRunnerQuery,
): Promise<readonly RunnerSummaryRow[]> => {
  const result = await db.execute<RunnerSummaryRow>(sql`
    select
      r.id, r.name, r.owner_user_id, r.os, r.arch, r.version, r.capabilities, r.adapters,
      r.max_concurrent_jobs, r.cpu_cores, r.cpu_load_percent,
      r.memory_used_bytes::double precision as memory_used_bytes,
      r.memory_total_bytes::double precision as memory_total_bytes,
      r.status, r.last_seen_at, r.batch_paused_at, r.revoked_at, r.pinned_version, r.auto_update,
      coalesce(vk.project_keys, '{}'::text[]) as project_keys,
      coalesce(vk.stale_project_keys, '{}'::text[]) as stale_project_keys,
      j.id as job_id, j.intent_id as job_intent_id, j.status as job_status,
      j.started_at as job_started_at, j.intent_title as job_intent_title, j.stage_kind as job_stage_kind,
      u.from_version as update_from_version, u.to_version as update_to_version,
      u.status as update_status, u.reason as update_reason, u.created_at as update_created_at,
      owner_user.name as owner_name
    from runners r
    join users owner_user on owner_user.id = r.owner_user_id
    left join lateral (
      select
        coalesce(array_agg(distinct p.key order by p.key) filter (where pr.stale_at is null), '{}'::text[]) as project_keys,
        coalesce(array_agg(distinct p.key order by p.key) filter (where pr.stale_at is not null), '{}'::text[]) as stale_project_keys
      from project_runners pr
      join projects p on p.id = pr.project_id
      where pr.runner_id = r.id
        and p.archived_at is null
        and p.id = any(${sql.param(query.allowedProjectIds)}::uuid[])
    ) vk on true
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
    left join lateral (
      select e.from_version, e.to_version, e.status, e.reason, e.created_at
      from runner_update_events e
      where e.runner_id = r.id
      order by e.created_at desc
      limit 1
    ) u on true
    where (${query.afterId}::uuid is null or r.id > ${query.afterId}::uuid)
      and (
        r.owner_user_id = ${query.userId}::uuid
        or exists (
          select 1
          from project_runners visible_pr
          join projects visible_p on visible_p.id = visible_pr.project_id
          where visible_pr.runner_id = r.id
            and visible_p.archived_at is null
            and visible_p.id = any(${sql.param(query.allowedProjectIds)}::uuid[])
        )
      )
    order by r.id asc
    limit ${query.limit}
  `);
  return result.rows;
};

export async function globalRunnerSummaries(
  db: Database,
  releases: ReleaseService,
  userId: string,
  allowedProjectIds: readonly string[],
  cursor: string | null,
  limit: number,
): Promise<{ readonly items: RunnerSummary[]; readonly nextCursor: string | null }> {
  const rows = await globalRunnerRows(db, {
    userId,
    allowedProjectIds,
    afterId: cursor,
    limit: limit + 1,
  });
  const summarized = await summarizeRows(releases, rows);
  const page: RunnerSummary[] = summarized.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page,
    nextCursor: summarized.length > limit && last !== undefined ? encodeIdCursor(last.id) : null,
  };
}

export async function todayRunnerSummaries(  db: Database,
  releases: ReleaseService,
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
  return summarizeRows(releases, rows);
}

export async function projectRunnerSummaries(
  db: Database,
  releases: ReleaseService,
  projectId: string,
  allowedProjectIds: readonly string[],
  cursor: string | null,
  limit: number,
): Promise<{ readonly items: RunnerSummary[]; readonly nextCursor: string | null }> {
  const rows = await runnerSummaryRows(db, {
    projectId,
    allowedProjectIds,
    afterId: cursor,
    order: 'id',
    limit: limit + 1,
  });
  const summarized = await summarizeRows(releases, rows);
  const page: RunnerSummary[] = summarized.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page,
    nextCursor: summarized.length > limit && last !== undefined ? last.id : null,
  };
}
