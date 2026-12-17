import { eq } from 'drizzle-orm';
import type { ProjectSources, StudyOverview } from '@intentra/contracts';
import type { Database, QueryExecutor } from '../db/client.js';
import { projects, type ProjectRow } from '../db/schema.js';
import { HttpError } from '../errors.js';
import type { MemoryApi } from '../memory/index.js';
import type { Actor } from '../intents/service.js';
import type { StudyClaimRef } from '../orchestrator/prompts.js';
import { buildStudyOverview, studyRunActive } from './read-model.js';
import { createStudyIntent, type StudySeed } from './seed.js';
import { resolveProjectSources } from './sources.js';

export type StudyRefreshReason = 'no_source' | 'study_running';

export interface StudyRefreshInput {
  readonly db: Database;
  readonly memory: Pick<MemoryApi, 'claims'>;
  readonly project: Pick<ProjectRow, 'id'>;
  readonly actor: Actor;
  readonly now: Date;
}

export interface StudyRefreshOutcome {
  readonly seed: StudySeed;
  readonly overview: StudyOverview;
}

const listExistingClaims = async (
  memory: Pick<MemoryApi, 'claims'>,
  projectId: string,
  executor: QueryExecutor,
): Promise<readonly StudyClaimRef[]> => {
  const claims = await memory.claims.listAll(projectId, executor);
  return claims.flatMap((claim) =>
    claim.codeRef === null ? [] : [{ key: claim.key, path: claim.codeRef.path }],
  );
};

const rejectionReasons = async (
  executor: QueryExecutor,
  project: ProjectRow,
  sources: ProjectSources,
): Promise<readonly StudyRefreshReason[]> => {
  const reasons: StudyRefreshReason[] = [];
  if (sources.mode === 'empty') reasons.push('no_source');
  if (await studyRunActive(executor, project.id)) reasons.push('study_running');
  return reasons;
};

export async function refreshStudy(input: StudyRefreshInput): Promise<StudyRefreshOutcome> {
  const locked = await input.db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(projects)
      .where(eq(projects.id, input.project.id))
      .for('update');
    if (row === undefined) throw new HttpError('NOT_FOUND', 'Project not found');
    const sources = resolveProjectSources(row);
    const reasons = await rejectionReasons(tx, row, sources);
    if (reasons.length > 0) {
      throw new HttpError('CONFLICT', 'The study cannot start now', { reasons });
    }
    const existingClaims = await listExistingClaims(input.memory, row.id, tx);
    const seed = await createStudyIntent(tx, {
      project: row,
      actor: input.actor,
      sources,
      existingClaims,
      now: input.now,
      auditAction: 'study.refresh',
    });
    return { project: row, seed };
  });
  const overview = await buildStudyOverview({
    db: input.db,
    project: locked.project,
    intentId: locked.seed.intent.id,
  });
  return { seed: locked.seed, overview };
}
