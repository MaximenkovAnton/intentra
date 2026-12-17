import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  ProjectSources,
  StudyOverview,
  StudyRefreshBlocker,
  StudyRun,
  StudyRunState,
} from '@intentra/contracts';
import type { Database, QueryExecutor } from '../db/client.js';
import {
  intents,
  jobs,
  projectRunners,
  runners,
  stages,
  type IntentRow,
  type ProjectRow,
  type StageRow,
} from '../db/schema.js';
import { resolveProjectSources } from './sources.js';

const ACTIVE_STAGE_STATUSES = ['pending', 'running'] as const;
const ACTIVE_JOB_STATUSES = ['queued', 'offered', 'running'] as const;

export async function latestStudyIntent(
  db: Database,
  projectId: string,
): Promise<IntentRow | null> {
  const [row] = await db
    .select()
    .from(intents)
    .where(and(eq(intents.projectId, projectId), eq(intents.workflowId, 'study')))
    .orderBy(desc(intents.createdAt), desc(intents.id))
    .limit(1);
  return row ?? null;
}

async function studyIntentById(
  db: Database,
  projectId: string,
  intentId: string,
): Promise<IntentRow | null> {
  const [row] = await db
    .select()
    .from(intents)
    .where(
      and(
        eq(intents.projectId, projectId),
        eq(intents.id, intentId),
        eq(intents.workflowId, 'study'),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function latestStage(executor: QueryExecutor, intentId: string): Promise<StageRow | null> {
  const [row] = await executor
    .select()
    .from(stages)
    .where(eq(stages.intentId, intentId))
    .orderBy(
      sql`${stages.startedAt} desc nulls last`,
      sql`${stages.finishedAt} desc nulls last`,
      desc(stages.id),
    )
    .limit(1);
  return row ?? null;
}

async function runnerOnline(db: Database, projectId: string): Promise<boolean> {
  const [row] = await db
    .select({ runnerId: runners.id })
    .from(projectRunners)
    .innerJoin(runners, eq(projectRunners.runnerId, runners.id))
    .where(and(eq(projectRunners.projectId, projectId), eq(runners.status, 'online')))
    .limit(1);
  return row !== undefined;
}

async function studyStageActive(executor: QueryExecutor, projectId: string): Promise<boolean> {
  const [row] = await executor
    .select({ id: stages.id })
    .from(stages)
    .innerJoin(intents, eq(stages.intentId, intents.id))
    .where(
      and(
        eq(intents.projectId, projectId),
        eq(intents.workflowId, 'study'),
        inArray(stages.status, [...ACTIVE_STAGE_STATUSES]),
      ),
    )
    .limit(1);
  return row !== undefined;
}

async function studyJobActive(executor: QueryExecutor, projectId: string): Promise<boolean> {
  const [row] = await executor
    .select({ id: jobs.id })
    .from(jobs)
    .innerJoin(intents, eq(jobs.intentId, intents.id))
    .where(
      and(
        eq(intents.projectId, projectId),
        eq(intents.workflowId, 'study'),
        inArray(jobs.status, [...ACTIVE_JOB_STATUSES]),
      ),
    )
    .limit(1);
  return row !== undefined;
}

export async function studyRunActive(
  executor: QueryExecutor,
  projectId: string,
): Promise<boolean> {
  if (await studyStageActive(executor, projectId)) return true;
  return studyJobActive(executor, projectId);
}

const runState = (
  intent: IntentRow | null,
  stage: StageRow | null,
  online: boolean,
): StudyRunState => {
  if (intent === null) return 'none';
  if (intent.status === 'accepted') return 'accepted';
  if (
    intent.status === 'rejected' ||
    intent.status === 'cancelled' ||
    intent.status === 'dropped'
  ) {
    return 'rejected';
  }
  if (stage?.status === 'failed' || stage?.status === 'blocked') return 'failed';
  if (intent.status === 'awaiting_acceptance') return 'awaiting_acceptance';
  if (stage?.kind === 'research') {
    if (stage.status === 'pending') return online ? 'researching' : 'waiting_runner';
    if (stage.status === 'running') return 'researching';
  }
  if (
    stage?.kind === 'review' &&
    (stage.status === 'pending' || stage.status === 'running')
  ) {
    return 'reviewing';
  }
  return 'none';
};

export interface StudyOverviewInput {
  readonly db: Database;
  readonly project: ProjectRow;
  readonly intentId?: string;
}

export async function buildStudyOverview(
  input: StudyOverviewInput,
): Promise<StudyOverview> {
  const { db, project } = input;
  const sources: ProjectSources = resolveProjectSources(project);
  const intent =
    input.intentId === undefined
      ? await latestStudyIntent(db, project.id)
      : await studyIntentById(db, project.id, input.intentId);
  const stage = intent === null ? null : await latestStage(db, intent.id);
  const [online, active] = await Promise.all([
    runnerOnline(db, project.id),
    studyRunActive(db, project.id),
  ]);
  const state = runState(intent, stage, online);
  const run: StudyRun = {
    intentId: intent?.id ?? null,
    intentStatus: intent?.status ?? null,
    state,
    stage: stage === null ? null : { kind: stage.kind, status: stage.status },
    reason: state === 'failed' ? (stage?.error ?? null) : null,
    updatedAt:
      stage?.finishedAt?.toISOString() ??
      stage?.startedAt?.toISOString() ??
      intent?.createdAt?.toISOString() ??
      null,
  };
  const refreshBlockedBy: StudyRefreshBlocker[] = [];
  if (!online) refreshBlockedBy.push('no_runner');
  if (sources.mode === 'empty') refreshBlockedBy.push('no_source');
  if (active) refreshBlockedBy.push('study_running');
  return {
    run,
    sources,
    runnerOnline: online,
    canRefresh: refreshBlockedBy.length === 0,
    refreshBlockedBy,
  };
}
