import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Acceptance, DodResult, VerifyReport } from '@intentra/contracts';
import type { QueryExecutor } from '../db/client.js';
import { dodRows, requirements, specs, type DodRowRow, type RequirementRow, type SpecRow } from '../db/schema.js';
import { toRequirementDto } from '../dto.js';

const currentSpec = async (db: QueryExecutor, intentId: string): Promise<SpecRow | null> => {
  const [spec] = await db
    .select()
    .from(specs)
    .where(eq(specs.intentId, intentId))
    .orderBy(desc(specs.version))
    .limit(1);
  return spec ?? null;
};

const specRequirements = async (db: QueryExecutor, specId: string): Promise<readonly RequirementRow[]> =>
  db.select().from(requirements).where(eq(requirements.specId, specId));

const requirementDodRows = async (
  db: QueryExecutor,
  requirementRows: readonly RequirementRow[],
): Promise<readonly DodRowRow[]> => {
  const ids = requirementRows.map((requirement) => requirement.id);
  return ids.length === 0 ? [] : db.select().from(dodRows).where(inArray(dodRows.requirementId, ids));
};

export async function acceptanceOf(db: QueryExecutor, intentId: string): Promise<Acceptance | null> {
  const spec = await currentSpec(db, intentId);
  if (spec === null) return null;
  const requirementRows = await specRequirements(db, spec.id);
  const requirementById = new Map(requirementRows.map((requirement) => [requirement.id, requirement]));
  const dodRowRows = await requirementDodRows(db, requirementRows);
  return {
    spec: { id: spec.id, version: spec.version },
    requirements: requirementRows.map(toRequirementDto),
    dodRows: dodRowRows.map((row) => ({
      id: row.id,
      requirementId: row.requirementId,
      acId: requirementById.get(row.requirementId)?.acId ?? '',
      testRef: row.testRef,
      probe: row.probe,
      status: row.status,
    })),
    met: requirementRows.filter((requirement) => requirement.status === 'met').length,
    total: requirementRows.length,
  };
}

export async function applyVerifyReport(
  db: QueryExecutor,
  intentId: string,
  report: VerifyReport,
): Promise<void> {
  const spec = await currentSpec(db, intentId);
  if (spec === null) return;
  const requirementRows = await specRequirements(db, spec.id);
  if (requirementRows.length === 0) return;
  const specDodRows = await requirementDodRows(db, requirementRows);
  const ownRows = new Map(specDodRows.map((row) => [row.id, row]));
  const reported = new Map<string, DodResult>();
  for (const result of report.dodRows) {
    if (ownRows.has(result.dodRowId)) reported.set(result.dodRowId, result);
  }
  if (reported.size === 0) return;
  const finalStatus = new Map<string, 'pending' | 'pass' | 'fail'>(
    specDodRows.map((row) => [row.id, row.status]),
  );
  for (const [dodRowId, result] of reported) {
    if (result.status === 'skipped') continue;
    finalStatus.set(dodRowId, result.status);
    await db.update(dodRows).set({ status: result.status }).where(eq(dodRows.id, dodRowId));
  }
  const touched = new Set<string>();
  for (const dodRowId of reported.keys()) {
    const own = ownRows.get(dodRowId);
    if (own !== undefined) touched.add(own.requirementId);
  }
  for (const requirement of requirementRows) {
    if (!touched.has(requirement.id) || requirement.status === 'waived') continue;
    const rows = specDodRows.filter((row) => row.requirementId === requirement.id);
    const met = rows.length > 0 && rows.every((row) => finalStatus.get(row.id) === 'pass');
    const status = met ? 'met' : 'open';
    if (status !== requirement.status) {
      await db.update(requirements).set({ status }).where(eq(requirements.id, requirement.id));
    }
  }
}

export async function resetAcceptance(db: QueryExecutor, intentId: string): Promise<void> {
  const spec = await currentSpec(db, intentId);
  if (spec === null) return;
  const requirementRows = await specRequirements(db, spec.id);
  const activeRequirementIds = requirementRows
    .filter((requirement) => requirement.status !== 'waived')
    .map((requirement) => requirement.id);
  if (activeRequirementIds.length > 0) {
    await db
      .update(dodRows)
      .set({ status: 'pending' })
      .where(inArray(dodRows.requirementId, activeRequirementIds));
  }
  const resetRequirementIds = requirementRows
    .filter((requirement) => requirement.status === 'open' || requirement.status === 'met')
    .map((requirement) => requirement.id);
  if (resetRequirementIds.length > 0) {
    await db
      .update(requirements)
      .set({ status: 'open' })
      .where(and(inArray(requirements.id, resetRequirementIds)));
  }
}
