import { and, desc, eq } from 'drizzle-orm';
import type { Decision } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { toDecisionDto } from '../dto.js';
import { decisions } from '../db/schema.js';

const MAX_DECISIONS = 20;

export interface RecentDecisionsInput {
  readonly projectId: string;
  readonly intentId?: string;
  readonly limit?: number;
}

export async function recentDecisions(
  db: Database,
  input: RecentDecisionsInput,
): Promise<readonly Decision[]> {
  const conditions = [eq(decisions.projectId, input.projectId)];
  if (input.intentId !== undefined) conditions.push(eq(decisions.intentId, input.intentId));
  const rows = await db
    .select()
    .from(decisions)
    .where(and(...conditions))
    .orderBy(desc(decisions.createdAt), desc(decisions.id))
    .limit(Math.min(input.limit ?? MAX_DECISIONS, MAX_DECISIONS));
  return rows.map(toDecisionDto);
}
