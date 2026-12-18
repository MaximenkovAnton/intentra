import { and, desc, eq } from 'drizzle-orm';
import type {
  Claim,
  ClaimStatus,
  CreateClaimInput,
  MemoryCodeRef,
  MemoryProbe,
  ValidateClaimInput,
} from '@intentra/contracts';
import type { Database, QueryExecutor } from '../db/client.js';
import { intents, memoryClaims, type MemoryClaimRow } from '../db/schema.js';
import { HttpError } from '../errors.js';
import type { MemoryRepository } from './graph.js';
import { memoryId } from './id.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export interface ClaimFilter {
  readonly status?: ClaimStatus;
  readonly intentId?: string;
  readonly limit?: number;
}

export interface ClaimServiceOptions {
  readonly db: Database;
  readonly repository: Pick<MemoryRepository, 'upsertClaim'>;
  readonly now: () => Date;
}

const toClaim = (row: MemoryClaimRow): Claim => ({
  id: row.id,
  projectId: row.projectId,
  intentId: row.intentId,
  key: row.key,
  statement: row.statement,
  probe: row.probe,
  expected: row.expected,
  status: row.status,
  codeRef: row.codeRef,
  verifiedBy: row.verifiedBy,
  verifiedAt: row.verifiedAt?.toISOString() ?? null,
  commit: row.commit,
  blobSha: row.blobSha,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const mirror = async (
  repository: Pick<MemoryRepository, 'upsertClaim'>,
  row: MemoryClaimRow,
  probe: MemoryProbe,
  codeRef: MemoryCodeRef | null,
): Promise<void> => {
  await repository.upsertClaim({
    projectId: row.projectId,
    claimId: row.id,
    key: row.key,
    intentId: row.intentId,
    statement: row.statement,
    expected: row.expected,
    probe: { type: probe.type, spec: probe.spec },
    status: row.status,
    codeRef,
    verifiedBy: row.verifiedBy,
    verifiedAt: row.verifiedAt,
    commit: row.commit,
    blobSha: row.blobSha,
  });
};

const isExecutor = (
  value: QueryExecutor | Omit<ClaimFilter, 'limit'>,
): value is QueryExecutor => typeof (value as QueryExecutor).select === 'function';

export class ClaimService {
  private readonly options: ClaimServiceOptions;

  constructor(options: ClaimServiceOptions) {
    this.options = options;
  }

  private async isStudyIntent(
    executor: QueryExecutor,
    intentId: string | undefined,
  ): Promise<boolean> {
    if (intentId === undefined) return false;
    const [row] = await executor
      .select({ workflowId: intents.workflowId })
      .from(intents)
      .where(eq(intents.id, intentId))
      .limit(1);
    return row?.workflowId === 'study';
  }

  private async isProtectedRow(
    executor: QueryExecutor,
    row: MemoryClaimRow,
  ): Promise<boolean> {
    if (row.verifiedAt !== null && row.verifiedBy !== 'study') return true;
    if (row.intentId === null) return true;
    const [intent] = await executor
      .select({ workflowId: intents.workflowId })
      .from(intents)
      .where(eq(intents.id, row.intentId))
      .limit(1);
    return intent?.workflowId !== 'study';
  }

  async create(input: CreateClaimInput): Promise<Claim> {
    const id = memoryId(input.projectId, 'claim', input.key);
    const codeRef = input.codeRef ?? null;
    const now = this.options.now();
    const row = await this.options.db.transaction(async (tx) => {
      const studyWrite = await this.isStudyIntent(tx, input.intentId);
      const [inserted] = await tx
        .insert(memoryClaims)
        .values({
          id,
          projectId: input.projectId,
          intentId: input.intentId ?? null,
          key: input.key,
          statement: input.statement,
          probe: input.probe,
          expected: input.expected,
          status: 'unverified',
          codeRef,
          verifiedBy: null,
          verifiedAt: null,
          commit: null,
          blobSha: codeRef?.blobSha ?? null,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: [memoryClaims.projectId, memoryClaims.key] })
        .returning();
      if (inserted !== undefined) return inserted;

      const [existing] = await tx
        .select()
        .from(memoryClaims)
        .where(
          and(eq(memoryClaims.projectId, input.projectId), eq(memoryClaims.key, input.key)),
        )
        .for('update');
      if (existing === undefined) throw new HttpError('INTERNAL', 'Claim conflict row is missing');
      if (studyWrite && (await this.isProtectedRow(tx, existing))) {
        throw new HttpError('CONFLICT', 'Claim is protected from study overwrite');
      }
      const [updated] = await tx
        .update(memoryClaims)
        .set({
          intentId: input.intentId ?? null,
          statement: input.statement,
          probe: input.probe,
          expected: input.expected,
          status: 'unverified',
          codeRef,
          verifiedBy: null,
          verifiedAt: null,
          commit: null,
          blobSha: codeRef?.blobSha ?? null,
          updatedAt: this.options.now(),
        })
        .where(eq(memoryClaims.id, existing.id))
        .returning();
      if (updated === undefined) throw new HttpError('INTERNAL', 'Claim update returned no row');
      return updated;
    });
    await mirror(this.options.repository, row, input.probe, codeRef);
    return toClaim(row);
  }

  async validate(projectId: string, claimId: string, input: ValidateClaimInput): Promise<Claim> {
    const studyStale = input.verifiedBy === 'study' && input.outcome === 'stale';
    const updated = await this.options.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(memoryClaims)
        .where(and(eq(memoryClaims.id, claimId), eq(memoryClaims.projectId, projectId)))
        .for('update');
      if (!existing) throw new HttpError('NOT_FOUND', 'Claim not found');
      if (studyStale && (await this.isProtectedRow(tx, existing))) {
        throw new HttpError('CONFLICT', 'Claim is protected from study overwrite');
      }

      const now = this.options.now();
      const status: ClaimStatus =
        input.outcome === 'passed' ? 'fresh' : input.outcome === 'failed' ? 'contradicted' : 'stale';
      const observedBlobSha = input.blobSha ?? existing.blobSha;
      const codeRef: MemoryCodeRef | null =
        existing.codeRef === null
          ? null
          : input.outcome === 'passed' && input.blobSha !== undefined
            ? { ...existing.codeRef, blobSha: input.blobSha }
            : existing.codeRef;
      const [row] = await tx
        .update(memoryClaims)
        .set({
          status,
          codeRef,
          verifiedBy: input.verifiedBy,
          verifiedAt: input.verifiedAt === undefined ? now : new Date(input.verifiedAt),
          commit: input.commit,
          blobSha: observedBlobSha,
          updatedAt: now,
        })
        .where(eq(memoryClaims.id, claimId))
        .returning();
      if (!row) throw new HttpError('INTERNAL', 'Claim update returned no row');
      return { row, existing, codeRef };
    });
    await mirror(
      this.options.repository,
      updated.row,
      updated.existing.probe,
      updated.codeRef,
    );
    return toClaim(updated.row);
  }

  async get(projectId: string, claimId: string): Promise<Claim | null> {
    const [row] = await this.options.db
      .select()
      .from(memoryClaims)
      .where(and(eq(memoryClaims.id, claimId), eq(memoryClaims.projectId, projectId)))
      .limit(1);
    return row ? toClaim(row) : null;
  }

  async listAll(
    projectId: string,
    options: QueryExecutor | Omit<ClaimFilter, 'limit'> = this.options.db,
  ): Promise<readonly Claim[]> {
    const executor = isExecutor(options) ? options : this.options.db;
    const filter = isExecutor(options) ? {} : options;
    const conditions = [eq(memoryClaims.projectId, projectId)];
    if (filter.status !== undefined) conditions.push(eq(memoryClaims.status, filter.status));
    if (filter.intentId !== undefined) conditions.push(eq(memoryClaims.intentId, filter.intentId));
    const rows = await executor
      .select()
      .from(memoryClaims)
      .where(and(...conditions))
      .orderBy(desc(memoryClaims.updatedAt), desc(memoryClaims.id));
    return rows.map(toClaim);
  }

  async list(projectId: string, filter: ClaimFilter = {}): Promise<readonly Claim[]> {
    const conditions = [eq(memoryClaims.projectId, projectId)];
    if (filter.status !== undefined) conditions.push(eq(memoryClaims.status, filter.status));
    if (filter.intentId !== undefined) conditions.push(eq(memoryClaims.intentId, filter.intentId));
    const rows = await this.options.db
      .select()
      .from(memoryClaims)
      .where(and(...conditions))
      .orderBy(desc(memoryClaims.updatedAt), desc(memoryClaims.id))
      .limit(Math.min(filter.limit ?? DEFAULT_LIMIT, MAX_LIMIT));
    return rows.map(toClaim);
  }

  async contradictedIds(projectId: string): Promise<ReadonlySet<string>> {
    const rows = await this.options.db
      .select({ id: memoryClaims.id })
      .from(memoryClaims)
      .where(and(eq(memoryClaims.projectId, projectId), eq(memoryClaims.status, 'contradicted')));
    return new Set(rows.map((row) => row.id));
  }
}
