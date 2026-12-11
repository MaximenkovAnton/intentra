import { and, desc, eq } from 'drizzle-orm';
import type { Decision } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { toDecisionDto } from '../dto.js';
import { decisionScope } from '../intents/decisions.js';
import { intentProjectKeys } from '../intents/scope.js';
import { decisions } from '../db/schema.js';

const MAX_DECISIONS = 20;

export interface RecentDecisionsInput {
  readonly workspaceId?: string | null;
  readonly projectId?: string | null;
  readonly intentId?: string;
  readonly limit?: number;
}

export async function recentDecisions(
  db: Database,
  input: RecentDecisionsInput,
): Promise<readonly Decision[]> {
  const conditions = [
    decisionScope({ workspaceId: input.workspaceId ?? null, projectId: input.projectId ?? null }),
  ];
  if (input.intentId !== undefined) conditions.push(eq(decisions.intentId, input.intentId));
  const rows = await db
    .select()
    .from(decisions)
    .where(and(...conditions))
    .orderBy(desc(decisions.createdAt), desc(decisions.id))
    .limit(Math.min(input.limit ?? MAX_DECISIONS, MAX_DECISIONS));
  const scopeKeys = await intentProjectKeys(
    db,
    rows.flatMap((row) => (row.intentId === null ? [] : [row.intentId])),
  );
  return rows.map((row) =>
    toDecisionDto(row, row.intentId === null ? [] : (scopeKeys.get(row.intentId) ?? [])),
  );
}
