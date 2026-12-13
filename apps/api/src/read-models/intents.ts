import { and, desc, eq, exists, inArray, like, or, sql } from 'drizzle-orm';
import type {
  ActiveJobRef,
  DiffSummary,
  IntentMessageList,
  IntentOverview,
  IntentParticipant,
  IntentStatus,
  IntentSummary,
  LastEvent,
  SpecVersionList,
  StageKind,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { isTerminalStatus } from '../intents/state.js';
import { intentScope, intentScopes } from '../intents/scope.js';
import { afterCreatedAt, createdAtText, encodeCursor, pageOf } from '../pagination.js';
import { intentPriorityOf, toIntentAuthorDto, toIntentDto, toIntentMessageDto } from '../dto.js';
import type { IntentScopeDto } from '../dto.js';
import { intentWorkflowFor, nextStageOf } from '../workflows/navigation.js';
import {
  activeJobOrder,
  compareDatesDesc,
  isActiveJob,
  latestJobOrder,
  latestStageOrder,
} from './ordering.js';
import type { SQL } from 'drizzle-orm';
import {
  artifacts,
  dodRows,
  escalations,
  findings,
  intentMessages,
  intentProjects,
  intents,
  jobs,
  workspaceMembers,
  projects,
  requirements,
  runners,
  specs,
  stages,
  users,
  type ArtifactRow,
  type IntentRow,
  type JobRow,
  type StageRow,
  type UserRow,
} from '../db/schema.js';

const iso = (value: Date): string => value.toISOString();
const isoOrNull = (value: Date | null): string | null => (value === null ? null : value.toISOString());

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const stringOf = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const numberField = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

export interface IntentSummaryCursor {
  readonly createdAt: string;
  readonly id: string;
}

export interface IntentSummaryViewer {
  readonly id: string;
}

export interface IntentSummaryFilter {
  readonly viewer: IntentSummaryViewer;
  readonly projectId?: string;
  readonly workspaceId?: string;
  readonly status?: IntentStatus;
  readonly statuses?: readonly IntentStatus[];
  readonly stage?: StageKind;
  readonly conditions?: readonly SQL[];
  readonly orderBy?: 'created' | 'accepted';
  readonly cursor?: IntentSummaryCursor;
  readonly limit: number;
}

export interface IntentSummaryPage {
  readonly items: IntentSummary[];
  readonly nextCursor: string | null;
}

export interface IntentRowWithProject {
  readonly intent: IntentRow;
  readonly projectKey: string | null;
  readonly projectName: string | null;
  readonly author: Pick<UserRow, 'id' | 'name' | 'avatarUrl'>;
}

export interface ArtifactWithJob {
  readonly artifact: ArtifactRow;
  readonly finishedAt: Date | null;
  readonly jobCreatedAt: Date | null;
}

export interface JobWithRunner {
  readonly job: JobRow;
  readonly runnerName: string | null;
}

const fileEntries = (meta: Record<string, unknown> | null): readonly Record<string, unknown>[] => {
  if (meta === null) return [];
  const files = meta.files;
  if (!Array.isArray(files)) return [];
  return files.flatMap((entry) => (isRecord(entry) ? [entry] : []));
};

const isLaterArtifact = (a: ArtifactWithJob, b: ArtifactWithJob): boolean => {
  const finished = compareDatesDesc(a.finishedAt, b.finishedAt);
  if (finished !== 0) return finished < 0;
  const created = compareDatesDesc(a.jobCreatedAt, b.jobCreatedAt);
  if (created !== 0) return created < 0;
  return a.artifact.id > b.artifact.id;
};

const latestPerTask = (
  artifactsForIntent: readonly ArtifactWithJob[],
  prefix: string,
): readonly ArtifactWithJob[] => {
  const byTask = new Map<string, ArtifactWithJob>();
  for (const entry of artifactsForIntent) {
    if (!entry.artifact.kind.startsWith(prefix)) continue;
    const taskId = entry.artifact.kind.slice(prefix.length);
    const previous = byTask.get(taskId);
    if (previous === undefined || isLaterArtifact(entry, previous)) byTask.set(taskId, entry);
  }
  return [...byTask.values()];
};

export const diffOf = (artifactsForIntent: readonly ArtifactWithJob[]): DiffSummary => {
  const latest = latestPerTask(artifactsForIntent, 'diff_summary:');
  return latest.reduce<DiffSummary>(
    (total, entry) => {
      const files = fileEntries(entry.artifact.meta);
      return {
        files: total.files + files.length,
        additions: total.additions + files.reduce((sum, file) => sum + numberField(file.additions), 0),
        deletions: total.deletions + files.reduce((sum, file) => sum + numberField(file.deletions), 0),
      };
    },
    { files: 0, additions: 0, deletions: 0 },
  );
};

export const linkOf = (artifactsForIntent: readonly ArtifactWithJob[]): {
  branch: string | null;
  commit: string | null;
  prUrl: string | null;
} => {
  const latest = latestPerTask(artifactsForIntent, 'link:').reduce<ArtifactWithJob | null>(
    (best, entry) => (best === null || isLaterArtifact(entry, best) ? entry : best),
    null,
  );
  if (latest === null) return { branch: null, commit: null, prUrl: null };
  const meta = isRecord(latest.artifact.meta) ? latest.artifact.meta : null;
  if (meta === null) return { branch: null, commit: null, prUrl: null };
  const rawPrUrl = stringOf(meta.prUrl);
  return {
    branch: stringOf(meta.branch),
    commit: stringOf(meta.commit),
    prUrl: rawPrUrl !== null && /^https?:\/\//.test(rawPrUrl) ? rawPrUrl : null,
  };
};

const summaryOf = (
  row: IntentRowWithProject,
  scope: {
    readonly workspaceId: string;
    readonly workspaceKey: string;
    readonly projects: readonly { readonly id: string; readonly key: string; readonly name: string }[];
  },
  now: Date,
  latestStage: StageRow | null,
  intentJobs: readonly JobWithRunner[],
  counts: { readonly open: number; readonly blocking: number } | undefined,
  intentArtifacts: readonly ArtifactWithJob[],
): IntentSummary => {
  const latestJob = intentJobs.reduce<JobRow | null>(
    (best, entry) => (best === null || latestJobOrder(entry.job, best) < 0 ? entry.job : best),
    null,
  );
  const activeJob = intentJobs
    .map((entry) => entry.job)
    .filter(isActiveJob)
    .reduce<JobRow | null>(
      (best, job) => (best === null || activeJobOrder(job, best) < 0 ? job : best),
      null,
    );
  const runnerJob = activeJob ?? latestJob;
  const runnerEntry =
    runnerJob === null
      ? undefined
      : intentJobs.find((entry) => entry.job.id === runnerJob.id);
  const activeSince =
    activeJob !== null
      ? activeJob.startedAt ?? activeJob.createdAt
      : latestStage?.startedAt ?? row.intent.createdAt;
  const link = linkOf(intentArtifacts);
  return {
    id: row.intent.id,
    workspaceId: scope.workspaceId,
    workspaceKey: scope.workspaceKey,
    project:
      row.projectKey === null || row.projectName === null || row.intent.projectId === null
        ? null
        : { id: row.intent.projectId, key: row.projectKey, name: row.projectName },
    projects: [...scope.projects],
    title: row.intent.title,
    status: row.intent.status,
    priority: intentPriorityOf(row.intent.priority),
    author: toIntentAuthorDto(row.author),
    stage: latestStage === null ? null : { kind: latestStage.kind, status: latestStage.status },
    runner:
      runnerJob === null || runnerJob.runnerId === null || runnerEntry?.runnerName == null
        ? null
        : { id: runnerJob.runnerId, name: runnerEntry.runnerName },
    activeSince: iso(activeSince),
    elapsedMs: Math.max(0, now.getTime() - activeSince.getTime()),
    findings: { open: counts?.open ?? 0, blocking: counts?.blocking ?? 0 },
    diff: diffOf(intentArtifacts),
    branch: link.branch,
    commit: link.commit,
    prUrl: link.prUrl,
    createdAt: iso(row.intent.createdAt),
    acceptedAt: isoOrNull(row.intent.acceptedAt),
    pausedAt: isoOrNull(row.intent.pausedAt),
  };
};

export async function projectIntentSummaries(
  db: Database,
  rows: readonly IntentRowWithProject[],
  now: Date,
  existingScopes?: ReadonlyMap<string, IntentScopeDto>,
): Promise<readonly IntentSummary[]> {
  const ids = rows.map((row) => row.intent.id);
  if (ids.length === 0) return [];
  const [stageRows, jobRows, findingRows, artifactRows] = await Promise.all([
    db.select().from(stages).where(inArray(stages.intentId, ids)),
    db
      .select({ job: jobs, runnerName: runners.name })
      .from(jobs)
      .leftJoin(runners, eq(jobs.runnerId, runners.id))
      .where(inArray(jobs.intentId, ids)),
    db
      .select({
        intentId: findings.intentId,
        open: sql<number>`count(*)::int`,
        blocking: sql<number>`count(*) filter (where ${findings.severity} = 'blocking')::int`,
      })
      .from(findings)
      .where(and(inArray(findings.intentId, ids), inArray(findings.status, ['open', 'carried'])))
      .groupBy(findings.intentId),
    db
      .select({ artifact: artifacts, finishedAt: jobs.finishedAt, jobCreatedAt: jobs.createdAt })
      .from(artifacts)
      .leftJoin(jobs, eq(artifacts.jobId, jobs.id))
      .where(
        and(
          inArray(artifacts.intentId, ids),
          or(like(artifacts.kind, 'diff_summary:%'), like(artifacts.kind, 'link:%')),
        ),
      ),
  ]);

  const stagesByIntent = new Map<string, StageRow[]>();
  for (const stage of stageRows) {
    const list = stagesByIntent.get(stage.intentId) ?? [];
    list.push(stage);
    stagesByIntent.set(stage.intentId, list);
  }
  const jobsByIntent = new Map<string, JobWithRunner[]>();
  for (const entry of jobRows) {
    const list = jobsByIntent.get(entry.job.intentId) ?? [];
    list.push(entry);
    jobsByIntent.set(entry.job.intentId, list);
  }
  const countsByIntent = new Map(findingRows.map((row) => [row.intentId, row]));
  const artifactsByIntent = new Map<string, ArtifactWithJob[]>();
  for (const entry of artifactRows) {
    const list = artifactsByIntent.get(entry.artifact.intentId) ?? [];
    list.push(entry);
    artifactsByIntent.set(entry.artifact.intentId, list);
  }

  const scopes = existingScopes ?? (await intentScopes(db, rows.map((row) => row.intent)));
  return rows.map((row) => {
    const scope = scopes.get(row.intent.id) ?? {
      workspaceId: row.intent.workspaceId ?? '',
      workspaceKey: '',
      projects: [],
    };
    const intentStages = stagesByIntent.get(row.intent.id) ?? [];
    const latestStage = intentStages.reduce<StageRow | null>(
      (best, stage) => (best === null || latestStageOrder(stage, best) < 0 ? stage : best),
      null,
    );
    return summaryOf(
      row,
      scope,
      now,
      latestStage,
      jobsByIntent.get(row.intent.id) ?? [],
      countsByIntent.get(row.intent.id),
      artifactsByIntent.get(row.intent.id) ?? [],
    );
  });
}

export interface ProjectIntentCandidate {
  readonly intent: IntentRow;
  readonly cursorAt: string;
}

export interface ProjectIntentCandidateFilter {
  readonly projectId: string;
  readonly cursor?: IntentSummaryCursor;
  readonly conditions?: readonly SQL[];
  readonly limit: number;
}

export async function projectIntentCandidates(
  db: Database,
  filter: ProjectIntentCandidateFilter,
): Promise<{ readonly page: readonly ProjectIntentCandidate[]; readonly nextCursor: string | null }> {
  const shared = [...(filter.conditions ?? [])];
  if (filter.cursor !== undefined) {
    shared.push(afterCreatedAt(intents.createdAt, intents.id, filter.cursor));
  }
  const selection = { intent: intents, cursorAt: createdAtText(intents.createdAt) };
  const [anchored, scoped] = await Promise.all([
    db
      .select(selection)
      .from(intents)
      .where(and(eq(intents.projectId, filter.projectId), ...shared))
      .orderBy(desc(intents.createdAt), desc(intents.id))
      .limit(filter.limit + 1),
    db
      .select(selection)
      .from(intentProjects)
      .innerJoin(intents, eq(intentProjects.intentId, intents.id))
      .where(
        and(
          eq(intentProjects.projectId, filter.projectId),
          sql`${intents.projectId} is distinct from ${filter.projectId}`,
          ...shared,
        ),
      )
      .orderBy(desc(intents.createdAt), desc(intents.id))
      .limit(filter.limit + 1),
  ]);
  const merged = [...anchored, ...scoped].sort((left, right) => {
    if (left.cursorAt !== right.cursorAt) return left.cursorAt < right.cursorAt ? 1 : -1;
    if (left.intent.id === right.intent.id) return 0;
    return left.intent.id < right.intent.id ? 1 : -1;
  });
  return pageOf(merged, filter.limit, (row) =>
    encodeCursor({ createdAt: row.cursorAt, id: row.intent.id }),
  );
}

const summaryRows = (db: Database) =>
  db
    .select({
      intent: intents,
      projectKey: projects.key,
      projectName: projects.name,
      author: { id: users.id, name: users.name, avatarUrl: users.avatarUrl },
      cursorAt: createdAtText(intents.createdAt),
    })
    .from(intents)
    .leftJoin(projects, eq(intents.projectId, projects.id))
    .innerJoin(users, eq(intents.createdBy, users.id));

const summaryConditions = (filter: IntentSummaryFilter): SQL[] => {
  const conditions: SQL[] = [
    sql`not exists (select 1 from ${projects} where ${projects.id} = ${intents.projectId} and ${projects.archivedAt} is not null)`,
    sql`exists (select 1 from ${workspaceMembers} where ${workspaceMembers.workspaceId} = coalesce(${intents.workspaceId}, (select ${projects.workspaceId} from ${projects} where ${projects.id} = ${intents.projectId})) and ${workspaceMembers.userId} = ${filter.viewer.id})`,
  ];
  if (filter.workspaceId !== undefined) {
    conditions.push(
      sql`coalesce(${intents.workspaceId}, (select ${projects.workspaceId} from ${projects} where ${projects.id} = ${intents.projectId})) = ${filter.workspaceId}`,
    );
  }
  if (filter.status !== undefined) conditions.push(eq(intents.status, filter.status));
  if (filter.statuses !== undefined) conditions.push(inArray(intents.status, [...filter.statuses]));
  if (filter.stage !== undefined) {
    conditions.push(
      sql`(select s.kind from ${stages} s where s.intent_id = ${intents.id} order by s.started_at desc nulls last, s.id desc limit 1) = ${filter.stage}`,
    );
  }
  conditions.push(...(filter.conditions ?? []));
  return conditions;
};

export interface IntentSummaryRows {
  readonly page: readonly IntentRowWithProject[];
  readonly nextCursor: string | null;
}

export async function intentSummaryRows(
  db: Database,
  filter: IntentSummaryFilter,
): Promise<IntentSummaryRows> {
  const conditions = summaryConditions(filter);
  if (filter.projectId !== undefined) {
    const { page, nextCursor } = await projectIntentCandidates(db, {
      projectId: filter.projectId,
      cursor: filter.cursor,
      conditions,
      limit: filter.limit,
    });
    const ids = page.map((row) => row.intent.id);
    if (ids.length === 0) return { page: [], nextCursor };
    const rows = await summaryRows(db).where(inArray(intents.id, ids));
    const byId = new Map(rows.map((row) => [row.intent.id, row]));
    return {
      page: page.flatMap((row) => {
        const hydrated = byId.get(row.intent.id);
        return hydrated === undefined ? [] : [hydrated];
      }),
      nextCursor,
    };
  }
  if (filter.cursor !== undefined) {
    conditions.push(afterCreatedAt(intents.createdAt, intents.id, filter.cursor));
  }
  const order =
    filter.orderBy === 'accepted'
      ? [desc(intents.acceptedAt), desc(intents.id)]
      : [desc(intents.createdAt), desc(intents.id)];
  const rows = await summaryRows(db)
    .where(and(...conditions))
    .orderBy(...order)
    .limit(filter.limit + 1);
  return pageOf(rows, filter.limit, (row) =>
    encodeCursor({ createdAt: row.cursorAt, id: row.intent.id }),
  );
}

export async function listIntents(
  db: Database,
  filter: IntentSummaryFilter,
  now: Date,
): Promise<IntentSummaryPage> {
  const { page, nextCursor } = await intentSummaryRows(db, filter);
  return { items: [...(await projectIntentSummaries(db, page, now))], nextCursor };
}

const lastEventOf = (
  intentJobs: readonly (readonly [JobRow, StageKind | null])[],
  stageRows: readonly StageRow[],
  escalationRows: readonly (typeof escalations.$inferSelect)[],
): LastEvent | null => {
  interface Candidate {
    readonly event: LastEvent;
    readonly priority: number;
    readonly at: Date;
  }
  const candidates: Candidate[] = [];
  for (const [job, stageKind] of intentJobs) {
    const at = job.finishedAt ?? job.startedAt ?? job.createdAt;
    candidates.push({
      at,
      priority: 0,
      event: {
        type: 'job.updated',
        at: iso(at),
        id: job.id,
        stage: stageKind,
        status: job.status,
      },
    });
  }
  for (const stage of stageRows) {
    const at = stage.finishedAt ?? stage.startedAt;
    if (at === null) continue;
    candidates.push({
      at,
      priority: 1,
      event: { type: 'stage.updated', at: iso(at), id: stage.id, stage: stage.kind, status: stage.status },
    });
  }
  for (const escalation of escalationRows) {
    const answered = escalation.answeredAt !== null;
    const at = escalation.answeredAt ?? escalation.createdAt;
    candidates.push({
      at,
      priority: answered ? 2 : 3,
      event: {
        type: answered ? 'escalation.answered' : 'escalation.created',
        at: iso(at),
        id: escalation.id,
        stage: null,
        status: escalation.status,
      },
    });
  }
  if (candidates.length === 0) return null;
  const best = candidates.reduce((current, candidate) => {
    const time = candidate.at.getTime() - current.at.getTime();
    if (time !== 0) return time > 0 ? candidate : current;
    if (candidate.priority !== current.priority) return candidate.priority < current.priority ? candidate : current;
    return candidate.event.id > current.event.id ? candidate : current;
  });
  return best.event;
};

export async function intentOverview(
  db: Database,
  intent: IntentRow,
): Promise<IntentOverview> {
  const scope = await intentScope(db, intent);
  const [stageRows, jobRows, escalationRows] = await Promise.all([
    db.select().from(stages).where(eq(stages.intentId, intent.id)),
    db
      .select({ job: jobs, stageKind: stages.kind })
      .from(jobs)
      .leftJoin(stages, eq(jobs.stageId, stages.id))
      .where(eq(jobs.intentId, intent.id)),
    db.select().from(escalations).where(eq(escalations.intentId, intent.id)),
  ]);
  const orderedStages = [...stageRows].sort((a, b) => {
    if (a.startedAt === null && b.startedAt === null) return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    if (a.startedAt === null) return 1;
    if (b.startedAt === null) return -1;
    return a.startedAt.getTime() - b.startedAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  const latestStage = stageRows.reduce<StageRow | null>(
    (best, stage) => (best === null || latestStageOrder(stage, best) < 0 ? stage : best),
    null,
  );
  const activeJob = jobRows
    .map((entry) => entry.job)
    .filter(isActiveJob)
    .reduce<JobRow | null>(
      (best, job) => (best === null || activeJobOrder(job, best) < 0 ? job : best),
      null,
    );
  const activeJobRef: ActiveJobRef | null =
    activeJob === null
      ? null
      : {
          id: activeJob.id,
          intentId: activeJob.intentId,
          intentTitle: intent.title,
          stage:
            activeJob.stageId === null
              ? null
              : jobRows.find((entry) => entry.job.id === activeJob.id)?.stageKind ?? null,
          status: activeJob.status,
          startedAt: isoOrNull(activeJob.startedAt),
        };
  const nextKind: StageKind | null =
    intent.status === 'awaiting_acceptance'
      ? 'accept'
      : isTerminalStatus(intent.status)
        ? null
        : nextStageOf(intentWorkflowFor(intent), latestStage === null ? null : latestStage.kind)?.kind ??
          null;
  return {
    intent: toIntentDto(intent, scope),
    workspaceId: scope.workspaceId,
    workspaceKey: scope.workspaceKey,
    project: intent.projectId === null ? null : (scope.projects[0] ?? null),
    projects: [...scope.projects],
    stages: orderedStages.map((stage) => ({
      id: stage.id,
      intentId: stage.intentId,
      kind: stage.kind,
      status: stage.status,
      attempt: stage.attempt,
      startedAt: isoOrNull(stage.startedAt),
      finishedAt: isoOrNull(stage.finishedAt),
      error: stage.error,
    })),
    activeJob: activeJobRef,
    lastEvent: lastEventOf(
      jobRows.map((entry) => [entry.job, entry.stageKind] as const),
      stageRows,
      escalationRows,
    ),
    next: nextKind === null ? null : { kind: nextKind },
  };
}

export async function messageList(
  db: Database,
  intentId: string,
  cursor: IntentSummaryCursor | null,
  limit: number,
): Promise<IntentMessageList> {
  const conditions = [eq(intentMessages.intentId, intentId)];
  if (cursor !== null) conditions.push(afterCreatedAt(intentMessages.createdAt, intentMessages.id, cursor));
  const rows = await db
    .select({
      message: intentMessages,
      author: users,
      cursorAt: createdAtText(intentMessages.createdAt),
    })
    .from(intentMessages)
    .leftJoin(users, eq(users.id, intentMessages.authorUserId))
    .where(and(...conditions))
    .orderBy(desc(intentMessages.createdAt), desc(intentMessages.id))
    .limit(limit + 1);
  const { page, nextCursor } = pageOf(rows, limit, (row) =>
    encodeCursor({ createdAt: row.cursorAt, id: row.message.id }),
  );
  return {
    items: page.map((row) =>
      toIntentMessageDto(row.message, row.author === null ? null : toIntentAuthorDto(row.author)),
    ),
    nextCursor,
  };
}

/**
 * The intent's participants, derived per read: the creator as `owner`, plus every distinct user who
 * answered an escalation or wrote in the Front Office. Project membership is deliberately not read
 * (an idle member is not a participant) and neither is `decisions.author_id` (the answer itself
 * already records the answerer). Users a foreign key cannot resolve are omitted.
 */
export async function intentParticipants(
  db: Database,
  intent: IntentRow,
): Promise<readonly IntentParticipant[]> {
  const answered = exists(
    db
      .select({ one: sql`1` })
      .from(escalations)
      .where(
        and(eq(escalations.intentId, intent.id), eq(escalations.answeredBy, users.id)),
      ),
  );
  const wrote = exists(
    db
      .select({ one: sql`1` })
      .from(intentMessages)
      .where(
        and(eq(intentMessages.intentId, intent.id), eq(intentMessages.authorUserId, users.id)),
      ),
  );
  const rows = await db
    .selectDistinct({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(or(eq(users.id, intent.createdBy), answered, wrote));
  const participants: IntentParticipant[] = rows.map((row) => ({
    userId: row.id,
    name: row.name,
    avatarUrl: row.avatarUrl,
    role: row.id === intent.createdBy ? 'owner' : 'participant',
  }));
  return participants.sort((a, b) => {
    if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
    if (a.name !== b.name) return a.name < b.name ? -1 : 1;
    if (a.userId === b.userId) return 0;
    return a.userId < b.userId ? -1 : 1;
  });
}

interface SpecCountRow {
  readonly specId: string;
  readonly count: number;
}

export async function specVersionList(db: Database, intentId: string): Promise<SpecVersionList> {
  const specRows = await db
    .select()
    .from(specs)
    .where(eq(specs.intentId, intentId))
    .orderBy(desc(specs.version))
    .limit(50);
  const specIds = specRows.map((spec) => spec.id);
  let requirementCounts: readonly SpecCountRow[] = [];
  let dodCounts: readonly SpecCountRow[] = [];
  if (specIds.length > 0) {
    [requirementCounts, dodCounts] = await Promise.all([
      db
        .select({ specId: requirements.specId, count: sql<number>`count(*)::int` })
        .from(requirements)
        .where(inArray(requirements.specId, specIds))
        .groupBy(requirements.specId),
      db
        .select({ specId: requirements.specId, count: sql<number>`count(*)::int` })
        .from(requirements)
        .innerJoin(dodRows, eq(dodRows.requirementId, requirements.id))
        .where(inArray(requirements.specId, specIds))
        .groupBy(requirements.specId),
    ]);
  }
  const requirementBySpec = new Map(requirementCounts.map((row) => [row.specId, row.count]));
  const dodBySpec = new Map(dodCounts.map((row) => [row.specId, row.count]));
  return {
    items: specRows.map((spec) => ({
      id: spec.id,
      intentId: spec.intentId,
      version: spec.version,
      status: spec.status,
      sha256: spec.sha256,
      createdAt: iso(spec.createdAt),
      requirements: requirementBySpec.get(spec.id) ?? 0,
      dodRows: dodBySpec.get(spec.id) ?? 0,
    })),
  };
}
