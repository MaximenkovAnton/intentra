import { eq, inArray } from 'drizzle-orm';
import type { Claim, CreateClaimInput, StudyResult, ValidateClaimInput } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { intents, projects } from '../db/schema.js';
import { resolveProjectSources, sourceContains } from './sources.js';

export interface StudyClaimsClient {
  list(projectId: string): Promise<readonly Claim[]>;
  create(input: CreateClaimInput): Promise<Claim>;
  validate(claimId: string, input: ValidateClaimInput): Promise<Claim>;
}

export class StudyResultError extends Error {
  override readonly name = 'StudyResultError';
}

export interface StudyApplyOutcome {
  readonly written: number;
  readonly skipped: number;
  readonly stale: number;
}

const isRelativePath = (path: string): boolean =>
  path.length > 0 &&
  path === path.trim() &&
  !path.startsWith('/') &&
  !path.includes('\\') &&
  !path.split('/').includes('..');

const protectedClaim = (claim: Claim, studyIntentIds: ReadonlySet<string>): boolean =>
  claim.status !== 'unverified' ||
  claim.verifiedBy !== null ||
  claim.verifiedAt !== null ||
  claim.intentId === null ||
  !studyIntentIds.has(claim.intentId);

export async function applyStudyResult(input: {
  readonly db: Database;
  readonly intentId: string;
  readonly projectId: string;
  readonly result: StudyResult;
  readonly claims: StudyClaimsClient;
  readonly commit: string | null;
}): Promise<StudyApplyOutcome> {
  const { db, intentId, projectId, result, claims, commit } = input;
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (project === undefined) throw new StudyResultError('the project of the study no longer exists');
  if (project.repoUrl === null) throw new StudyResultError('the project has no repository');
  const sources = resolveProjectSources(project);
  if (sources.mode === 'empty') throw new StudyResultError('the project has no source configured');
  if (result.claims.length === 0) {
    const reason = result.reason?.trim();
    throw new StudyResultError(
      reason !== undefined && reason !== '' ? reason : 'the study produced no claims',
    );
  }
  for (const claim of result.claims) {
    const path = claim.codeRef.path;
    if (!isRelativePath(path)) {
      throw new StudyResultError(`the study claim ${claim.key} has an invalid codeRef path: ${path}`);
    }
    if (!sourceContains(sources, path)) {
      throw new StudyResultError(
        `the study claim ${claim.key} references ${path} outside the source set`,
      );
    }
  }

  const existing = await claims.list(projectId);
  const intentIds = [
    ...new Set(existing.flatMap((claim) => (claim.intentId === null ? [] : [claim.intentId]))),
  ];
  const rows =
    intentIds.length === 0
      ? []
      : await db
          .select({ id: intents.id, workflowId: intents.workflowId })
          .from(intents)
          .where(inArray(intents.id, intentIds));
  const studyIntentIds = new Set(
    rows.filter((row) => row.workflowId === 'study').map((row) => row.id),
  );
  const existingByKey = new Map(existing.map((claim) => [claim.key, claim]));
  const refreshed = new Set(result.claims.map((claim) => claim.key));

  let written = 0;
  let skipped = 0;
  for (const claim of result.claims) {
    const prior = existingByKey.get(claim.key);
    if (prior !== undefined && protectedClaim(prior, studyIntentIds)) {
      skipped += 1;
      continue;
    }
    await claims.create({
      projectId,
      intentId,
      key: claim.key,
      statement: claim.statement,
      probe: claim.probe,
      expected: claim.expected,
      codeRef: claim.codeRef,
    });
    written += 1;
  }

  const missing = new Set(result.missingPaths);
  let stale = 0;
  for (const prior of existing) {
    if (refreshed.has(prior.key)) continue;
    const path = prior.codeRef?.path;
    if (path === undefined) continue;
    if (!missing.has(path) && sourceContains(sources, path)) continue;
    if (prior.status === 'stale') continue;
    const verifiedBy = prior.verifiedBy ?? `study:${intentId}`;
    await claims.validate(prior.id, {
      projectId,
      outcome: 'stale',
      verifiedBy: verifiedBy.slice(0, 200),
      commit: (commit ?? `study:${intentId}`).slice(0, 200),
      ...(prior.blobSha === null ? {} : { blobSha: prior.blobSha }),
      ...(prior.verifiedAt === null ? {} : { verifiedAt: prior.verifiedAt }),
    });
    stale += 1;
  }
  return { written, skipped, stale };
}
