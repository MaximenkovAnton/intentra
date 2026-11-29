import { and, eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Database } from '../db/client.js';
import { agents } from '../db/schema.js';

export interface PlanChoiceDeps {
  readonly db: Database;
  readonly logger: FastifyBaseLogger;
}

export interface PlanChoices {
  readonly stacks: readonly string[];
  readonly lenses: readonly string[];
}

const EMPTY_CHOICES: PlanChoices = { stacks: [], lenses: [] };

export async function planChoices(deps: PlanChoiceDeps): Promise<PlanChoices> {
  try {
    const rows = await deps.db
      .select({ slug: agents.slug, stages: agents.stages, stacks: agents.stacks })
      .from(agents)
      .where(and(eq(agents.enabled, true), eq(agents.fallback, false)));
    const stacks = new Set<string>();
    const lenses = new Set<string>();
    for (const row of rows) {
      if (row.stages.includes('build')) for (const stack of row.stacks) stacks.add(stack);
      if (row.stages.includes('review')) lenses.add(row.slug);
    }
    return { stacks: [...stacks].sort(), lenses: [...lenses].sort() };
  } catch (error: unknown) {
    deps.logger.warn(
      { err: error },
      'agent catalogue choices failed; the plan prompt offers no stacks or lenses',
    );
    return EMPTY_CHOICES;
  }
}
