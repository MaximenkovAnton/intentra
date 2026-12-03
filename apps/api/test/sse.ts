export interface EventStream {
  readonly contentType: string | null;
  readUntil(predicate: (buffer: string) => boolean): Promise<string>;
  waitForEnd(): Promise<string>;
  abort(): void;
}

type ReadResult = Awaited<ReturnType<ReadableStreamDefaultReader<Uint8Array>['read']>>;

export const readWithTimeout = async (
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs = 5_000,
): Promise<ReadResult> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`SSE read timed out after ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export interface EventStreamOptions {
  /** Project key for the project-scoped stream; omit for the user-scoped stream. */
  readonly project?: string;
  /** Replay the buffered events after this event id. */
  readonly lastEventId?: string;
  /** Bearer session token; when set the helper sends no cookie. */
  readonly authorization?: string;
}

/**
 * The existing `apps/api/test/app.test.ts` calls open a project stream for
 * `acme` without options; keep that default. A user-scoped stream passes `{}`
 * so no `project` parameter is sent.
 */
const DEFAULT_OPTIONS: EventStreamOptions = { project: 'acme' };

export async function openEventStream(
  address: string,
  cookie: string,
  options: EventStreamOptions = DEFAULT_OPTIONS,
): Promise<EventStream> {
  const query = new URLSearchParams();
  if (options.project !== undefined) query.set('project', options.project);
  if (options.lastEventId !== undefined) query.set('lastEventId', options.lastEventId);
  const search = query.size === 0 ? '' : `?${query.toString()}`;
  const controller = new AbortController();
  const response = await fetch(`${address}/api/events${search}`, {
    headers:
      options.authorization === undefined
        ? { cookie }
        : { authorization: `Bearer ${options.authorization}` },
    signal: controller.signal,
  });
  if (response.status !== 200 || !response.body) throw new Error(`SSE handshake failed: ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const pump = async (): Promise<ReadResult> => {
    const result = await readWithTimeout(reader);
    if (!result.done) buffer += decoder.decode(result.value, { stream: true });
    return result;
  };
  return {
    contentType: response.headers.get('content-type'),
    async readUntil(predicate) {
      while (!predicate(buffer)) {
        if ((await pump()).done) throw new Error(`SSE stream ended before the expected frame: ${buffer}`);
      }
      return buffer;
    },
    async waitForEnd() {
      while (!(await pump()).done) {
        continue;
      }
      return buffer;
    },
    abort() {
      controller.abort();
    },
  };
}

/**
 * Assert that the stream closes on its own within `timeoutMs` and return
 * everything buffered before it ended. Used for the heartbeat-driven close of
 * the user-scoped stream (AC-RM-13).
 */
export async function streamEnded(stream: EventStream, timeoutMs = 2_000): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      stream.waitForEnd(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`SSE stream did not end within ${timeoutMs} ms`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
