import { and, desc, eq, inArray } from 'drizzle-orm';
import type {
  ProjectSources,
  StudyOverview,
  StudyRefreshBlocker,
  StudyRun,
  StudyRunState,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import {
  intents,
  jobs,
  projectRunners,
  runners,
  stages,
  type IntentRow,
  type JobRow,
  type ProjectRow,
  type StageRow,
} from '../db/schema.js';
import { resolveProjectSources } from './sources.js';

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

async function latestStage(db: Database, intentId: string): Promise<StageRow | null> {
  const [row] = await db
    .select()
    .from(stages)
    .where(eq(stages.intentId, intentId))
    .orderBy(desc(stages.startedAt), desc(stages.id))
    .limit(1);
  return row ?? null;
}

async function activeStudyJob(db: Database, intentId: string): Promise<JobRow | null> {
  const [row] = await db
    .select()
    .from(jobs)
    .where(
      and(eq(jobs.intentId, intentId), inArray(jobs.status, [...ACTIVE_JOB_STATUSES])),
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

const runState = (
  intent: IntentRow | null,
  stage: StageRow | null,
): StudyRunState => {
  if (intent === null) return 'none';
  if (intent.status === 'accepted') return 'accepted';
  if (intent.status === 'rejected' || intent.status === 'cancelled' || intent.status === 'dropped') {
    return 'rejected';
  }
  if (intent.status === 'awaiting_acceptance') return 'awaiting_acceptance';
  if (stage?.status === 'failed' || stage?.status === 'blocked') return 'failed';
  if (stage?.kind === 'review') return 'reviewing';
  if (stage?.kind === 'research') {
    return stage.status === 'pending' ? 'waiting_runner' : 'researching';
  }
  return 'waiting_runner';
};

export interface StudyOverviewInput {
  readonly db: Database;
  readonly project: ProjectRow;
}

export async function buildStudyOverview(
  input: StudyOverviewInput,
): Promise<StudyOverview> {
  const { db, project } = input;
  const sources: ProjectSources = resolveProjectSources(project);
  const intent = await latestStudyIntent(db, project.id);
  const stage = intent === null ? null : await latestStage(db, intent.id);
  const state = runState(intent, stage);
  const run: StudyRun = {
    intentId: intent?.id ?? null,
    intentStatus: intent?.status ?? null,
    state,
    stage: stage === null ? null : { kind: stage.kind, status: stage.status },
    reason:
      (state === 'failed' ? (stage?.error ?? null) : null) ??
      (intent?.status === 'rejected' || intent?.status === 'cancelled' || intent?.status === 'dropped'
        ? (stage?.error ?? null)
        : null),
    updatedAt:
      stage?.finishedAt?.toISOString() ??
      stage?.startedAt?.toISOString() ??
      intent?.createdAt?.toISOString() ??
      null,
  };
  const online = await runnerOnline(db, project.id);
  const active = intent === null ? false : (await activeStudyJob(db, intent.id)) !== null;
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
