import { eq, inArray } from 'drizzle-orm';
import {
  ProjectSourcesSchema,
  StudyResultSchema,
  type Claim,
  type ProjectSources,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { intents, projects } from '../db/schema.js';
import { readArtifactMeta, writeArtifact } from '../intents/artifacts.js';
import type { MemoryApi } from '../memory/index.js';
import {
  StudyClaimsError,
  type StudyClaimsClient,
} from './claims-client.js';
import { isClaimSourceOutside, isProtectedClaim } from './policy.js';
import { resolveProjectSources, sourceContains, STUDY_SOURCES_ARTIFACT } from './sources.js';

export class StudyExecutionError extends Error {
  override readonly name = 'StudyExecutionError';
}

export interface ExecuteStudyInput {
  readonly db: Database;
  readonly memory: MemoryApi;
  readonly studyClaims: StudyClaimsClient;
  readonly intentId: string;
  readonly projectId: string;
  readonly jobId?: string | null;
  readonly study: unknown;
  readonly commit: string | null;
  readonly branch: string | null;
}

interface WrittenStudyClaim {
  readonly claimId: string;
  readonly key: string;
  readonly statement: string;
}

export interface StudyExecutionHandle {
  readonly intentId: string;
  readonly projectId: string;
  readonly sources: ProjectSources;
  readonly existingClaims: readonly Claim[];
  readonly protectedClaims: readonly Claim[];
  readonly writtenClaims: readonly WrittenStudyClaim[];
}

const isRelativePath = (path: string): boolean =>
  path.length > 0 &&
  path === path.trim() &&
  !path.startsWith('/') &&
  !path.includes('\\') &&
  !path.split('/').includes('..');

const failureReason = (error: unknown, fallback: string): string => {
  if (error instanceof StudyClaimsError || error instanceof StudyExecutionError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim() !== '') return error.message;
  return fallback;
};

export async function executeStudy(input: ExecuteStudyInput): Promise<StudyExecutionHandle> {
  const parsed = StudyResultSchema.safeParse(input.study);
  if (!parsed.success) {
    throw new StudyExecutionError('the study result has no valid study object');
  }
  const result = parsed.data;
  if (result.reason !== undefined) {
    throw new StudyExecutionError(result.reason.trim() || 'the study reported a failure');
  }
  if (result.claims.length === 0) {
    throw new StudyExecutionError('the study produced no claims');
  }

  const [project] = await input.db
    .select()
    .from(projects)
    .where(eq(projects.id, input.projectId))
    .limit(1);
  if (project === undefined) {
    throw new StudyExecutionError('the project of the study no longer exists');
  }
  if (project.repoUrl === null) {
    throw new StudyExecutionError('the project has no repository');
  }
  const storedSources = await readArtifactMeta(input.db, input.intentId, STUDY_SOURCES_ARTIFACT);
  let sources: ProjectSources;
  if (storedSources === null) {
    sources = resolveProjectSources(project);
  } else {
    const parsedSources = ProjectSourcesSchema.safeParse(storedSources.sources);
    if (!parsedSources.success) {
      throw new StudyExecutionError('the study source snapshot is invalid');
    }
    sources = parsedSources.data;
  }
  if (sources.mode === 'empty') {
    throw new StudyExecutionError('the project has no source configured');
  }

  const missingPaths = new Set(result.missingPaths);
  for (const draft of result.claims) {
    const path = draft.codeRef.path;
    if (!isRelativePath(path)) {
      throw new StudyExecutionError(
        `the study claim ${draft.key} has an invalid codeRef path: ${path}`,
      );
    }
    if (!sourceContains(sources, path)) {
      throw new StudyExecutionError(
        `the study claim ${draft.key} references ${path} outside the source set`,
      );
    }
    if (missingPaths.has(path)) {
      throw new StudyExecutionError(
        `the study claim ${draft.key} references a missing path: ${path}`,
      );
    }
  }

  let existing: readonly Claim[];
  try {
    existing = await input.memory.claims.listAll(input.projectId);
  } catch (error: unknown) {
    throw new StudyExecutionError(failureReason(error, 'the project memory claims could not be read'));
  }
  const intentIds = [
    ...new Set(existing.flatMap((claim) => (claim.intentId === null ? [] : [claim.intentId]))),
  ];
  const workflowRows =
    intentIds.length === 0
      ? []
      : await input.db
          .select({ id: intents.id, workflowId: intents.workflowId })
          .from(intents)
          .where(inArray(intents.id, intentIds));
  const studyIntentIds = new Set(
    workflowRows.filter((row) => row.workflowId === 'study').map((row) => row.id),
  );
  const existingByKey = new Map(existing.map((claim) => [claim.key, claim]));
  const skippedProtectedKeys: string[] = [];
  const written: WrittenStudyClaim[] = [];

  for (const draft of result.claims) {
    const prior = existingByKey.get(draft.key);
    if (prior !== undefined && isProtectedClaim(prior, studyIntentIds)) {
      skippedProtectedKeys.push(draft.key);
      continue;
    }
    try {
      const created = await input.studyClaims.create({
        ...draft,
        projectId: input.projectId,
        intentId: input.intentId,
      });
      if (
        created === null ||
        created.intentId !== input.intentId ||
        created.statement !== draft.statement
      ) {
        skippedProtectedKeys.push(draft.key);
        continue;
      }
      written.push({ claimId: created.id, key: draft.key, statement: draft.statement });
    } catch (error: unknown) {
      throw new StudyExecutionError(failureReason(error, 'the study claim writer rejected the write'));
    }
  }

  const rewrittenKeys = new Set(written.map((claim) => claim.key));
  const staleKeys: string[] = [];
  for (const prior of existing) {
    if (rewrittenKeys.has(prior.key)) continue;
    if (isProtectedClaim(prior, studyIntentIds)) continue;
    if (prior.status === 'stale') continue;
    if (!isClaimSourceOutside(prior, sources, missingPaths)) continue;
    const runRef = (input.commit ?? `study:${input.intentId}`).slice(0, 200);
    try {
      const marked = await input.studyClaims.markStale({
        projectId: input.projectId,
        claimId: prior.id,
        runRef,
      });
      if (marked === null) continue;
      if (marked.status === 'stale' && marked.verifiedBy === 'study' && marked.commit === runRef) {
        staleKeys.push(prior.key);
      }
    } catch (error: unknown) {
      throw new StudyExecutionError(failureReason(error, 'the study claim could not be marked stale'));
    }
  }

  await writeArtifact(input.db, {
    intentId: input.intentId,
    kind: 'study',
    jobId: input.jobId ?? null,
    meta: {
      summary: result.summary,
      writtenKeys: written.map((claim) => claim.key),
      skippedProtectedKeys,
      staleKeys,
      sources,
      commit: input.commit,
      branch: input.branch,
    },
  });

  return {
    intentId: input.intentId,
    projectId: input.projectId,
    sources,
    existingClaims: existing,
    protectedClaims: existing.filter((claim) => isProtectedClaim(claim, studyIntentIds)),
    writtenClaims: written,
  };
}

export async function verifyStudyExecution(input: {
  readonly memory: MemoryApi;
  readonly handle: StudyExecutionHandle;
}): Promise<void> {
  const { memory, handle } = input;
  const reloaded = new Map<string, Claim>();
  for (const prior of handle.existingClaims) {
    let current: Claim | null;
    try {
      current = await memory.claims.get(handle.projectId, prior.id);
    } catch (error: unknown) {
      throw new StudyExecutionError(failureReason(error, 'the study claims could not be reloaded'));
    }
    if (current === null) {
      throw new StudyExecutionError(`the claim ${prior.key} was removed during the study`);
    }
    reloaded.set(prior.id, current);
  }
  for (const prior of handle.protectedClaims) {
    const current = reloaded.get(prior.id);
    if (
      current === undefined ||
      current.statement !== prior.statement ||
      current.status !== prior.status ||
      current.verifiedBy !== prior.verifiedBy ||
      current.verifiedAt !== prior.verifiedAt
    ) {
      throw new StudyExecutionError(`the protected claim ${prior.key} changed during the study`);
    }
  }
  for (const written of handle.writtenClaims) {
    let current = reloaded.get(written.claimId);
    if (current === undefined) {
      try {
        const fetched = await memory.claims.get(handle.projectId, written.claimId);
        if (fetched !== null) current = fetched;
      } catch (error: unknown) {
        throw new StudyExecutionError(failureReason(error, 'the study claims could not be reloaded'));
      }
    }
    if (current === undefined) {
      throw new StudyExecutionError(`the written claim ${written.key} was not saved`);
    }
    if (
      current.intentId !== handle.intentId ||
      current.key !== written.key ||
      current.statement !== written.statement
    ) {
      throw new StudyExecutionError(`the written claim ${written.key} was not saved as written`);
    }
    const path = current.codeRef?.path;
    if (path === undefined || !sourceContains(handle.sources, path)) {
      throw new StudyExecutionError(
        `the written claim ${written.key} references a path outside the source set`,
      );
    }
  }
}
