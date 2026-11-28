import type { Pool } from 'pg';

/**
 * One SQL statement observed on the pool: its text and the values bound to it.
 * Both the string form (`query(text, values)`) and the config form
 * (`query({ text, values })`) are recorded.
 */
export interface CapturedQuery {
  readonly text: string;
  readonly params: unknown;
}

export interface QueryCapture<T> {
  readonly count: number;
  readonly queries: readonly CapturedQuery[];
  readonly result: T;
}

interface QueryConfigShape {
  readonly text: string;
  readonly values?: unknown;
}

const isQueryConfig = (value: unknown): value is QueryConfigShape =>
  typeof value === 'object' && value !== null && 'text' in value && typeof (value as { text?: unknown }).text === 'string';

/**
 * Wrap `pool.query` for the duration of `run`, recording every statement the
 * application sends through the pool. The original method is restored in
 * `finally`, so a throwing `run` cannot leave the pool instrumented.
 *
 * The result of `run` is returned with the observed statements, which lets a
 * test both assert the payload and the query budget of one request.
 */
export async function captureQueries<T>(pool: Pool, run: () => Promise<T>): Promise<QueryCapture<T>> {
  const original = pool.query;
  const queries: CapturedQuery[] = [];
  const forward = original as unknown as (...args: unknown[]) => Promise<unknown>;
  const patched = function (this: Pool, ...args: unknown[]): unknown {
    const [first, second] = args;
    if (typeof first === 'string') {
      queries.push({ text: first, params: second ?? null });
    } else if (isQueryConfig(first)) {
      queries.push({ text: first.text, params: first.values ?? null });
    }
    return forward.apply(pool, args);
  };
  pool.query = patched as unknown as Pool['query'];
  try {
    const result = await run();
    return { count: queries.length, queries, result };
  } finally {
    pool.query = original;
  }
}
