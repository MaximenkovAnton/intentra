import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { jobs } from '../db/schema.js';

export async function agentRunCounts(
  db: Pick<Database, 'select'>,
  slugs: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  if (slugs.length === 0) return new Map();
  const slug = sql<string>`${jobs.payload}->'agent'->>'slug'`;
  const rows = await db
    .select({ slug, runs: sql<number>`count(*)::int` })
    .from(jobs)
    .where(sql`${slug} = any(${sql.param([...slugs])}::text[])`)
    .groupBy(slug);
  return new Map(rows.map((row) => [row.slug, row.runs]));
}
