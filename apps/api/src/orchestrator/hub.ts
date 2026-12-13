import { and, eq, isNull } from 'drizzle-orm';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  RunnerToCenterMessageSchema,
  type JobAnswer,
  type JobIsolation,
  type JobOffer,
  type RunnerToCenterMessage,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import { findRunnerByToken, tokenFrom } from '../auth/runner-token.js';
import { projectRunners, runners } from '../db/schema.js';
import { syncRunnerBindings } from './bindings.js';
import { notifyRunnerOffline } from '../notifications/service.js';
import { requeueRunnerJobs } from './jobs.js';
import { isQueueStale } from './queue-rules.js';

export const RUNNER_WS_PATH = '/api/runners/ws';

export interface ActiveJobView {
  readonly jobId: string;
  readonly intentId: string;
  readonly isolation: JobIsolation;
}

export interface RunnerConnectionView {
  readonly runnerId: string;
  readonly activeJobs: readonly ActiveJobView[];
  /** How many jobs the centre may keep in flight on this connection at once. */
  readonly capacity: number;
  readonly projectIds: ReadonlySet<string>;
  readonly adapters: ReadonlySet<string>;
  readonly stale: boolean;
}

export interface StaleRunnerBinding {
  readonly runnerId: string;
  readonly projectIds: readonly string[];
}

export interface RunnerControl {
  /**
   * Free a job's slot when it reached a terminal state. Sending the offer already counted it, so
   * `active: true` is only a no-op confirmation from the runner.
   */
  setJobActive(jobId: string, active: boolean): void;
}

export interface RunnerHubHandler {
  onMessage(runnerId: string, message: RunnerToCenterMessage, control: RunnerControl): Promise<void>;
  onReady(runnerId: string): Promise<void>;
  onDisconnect(runnerId: string): Promise<void>;
}

export interface RunnerHub {
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void;
  setHandler(handler: RunnerHubHandler): void;
  sessions(): RunnerConnectionView[];
  sendOffer(runnerId: string, offer: JobOffer, isolation: JobIsolation): boolean;
  /**
   * Tell the runner to stop a job the centre has requeued, expired or cancelled, and drop the
   * connection's claim when it still holds it. Returns false when the runner is not connected.
   */
  cancelJob(runnerId: string, jobId: string, reason: string): boolean;
  sendAnswer(runnerId: string, answer: JobAnswer): boolean;
  online(runnerId: string): boolean;
  /**
   * Mark a connection whose heartbeat passed the staleness threshold offline once, without
   * requeueing its jobs, and report the bound projects for the queue event.
   */
  expireStale(now: Date): Promise<readonly StaleRunnerBinding[]>;
  close(): void;
}

interface Connection {
  readonly runnerId: string;
  readonly ws: WebSocket;
  readonly projectIds: Set<string>;
  readonly adapters: Set<string>;
  readonly activeJobs: Map<string, ActiveJobView>;
  capacity: number;
  hello: boolean;
  lastSeenAt: Date | null;
  queue: Promise<void>;
}

const reject = (socket: Duplex, status: number, message: string): void => {
  socket.write(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
};

const send = (ws: WebSocket, payload: unknown): boolean => {
  if (ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(payload));
  return true;
};

export function createRunnerHub(deps: AppDeps): RunnerHub {
  const wss = new WebSocketServer({ noServer: true });
  const connections = new Map<string, Connection>();
  let handler: RunnerHubHandler | null = null;

  const publishRunner = (projectIds: Iterable<string>, data: Record<string, unknown>): void => {
    for (const projectId of projectIds) {
      deps.events.publish({ type: 'runner.updated', projectId, data });
    }
  };

  const publishQueue = (projectIds: Iterable<string>, data: Record<string, unknown>): void => {
    for (const projectId of projectIds) {
      deps.events.publish({ type: 'queue.updated', projectId, data });
    }
  };

  const loadBindings = async (runnerId: string): Promise<Set<string>> => {
    const rows = await deps.db
      .select({ projectId: projectRunners.projectId })
      .from(projectRunners)
      .where(and(eq(projectRunners.runnerId, runnerId), isNull(projectRunners.staleAt)));
    return new Set(rows.map((row) => row.projectId));
  };

  const markOnline = async (connection: Connection, hello: boolean): Promise<void> => {
    const now = deps.now();
    connection.lastSeenAt = now;
    const [runner] = await deps.db
      .update(runners)
      .set({ status: 'online', lastSeenAt: now })
      .where(eq(runners.id, connection.runnerId))
      .returning();
    if (runner) {
      publishRunner(connection.projectIds, { runnerId: runner.id, status: 'online', version: runner.version });
      publishQueue(connection.projectIds, { runnerId: runner.id });
    }
    if (hello) {
      deps.logger.info({ runnerId: connection.runnerId }, 'runner connected');
    }
  };

  const handleHello = async (connection: Connection, message: RunnerToCenterMessage): Promise<void> => {
    if (message.type !== 'hello') return;
    for (const adapter of message.adapters) connection.adapters.add(adapter.id);
    connection.hello = true;
    connection.lastSeenAt = deps.now();
    // Without the isolation capability two jobs would share one branch and race on commits, so an
    // older runner keeps one job in flight however many it advertises.
    connection.capacity = message.parallelJobs === true ? Math.max(1, message.maxConcurrentJobs ?? 1) : 1;
    const [runner] = await deps.db
      .update(runners)
      .set({
        version: message.runnerVersion,
        os: message.os,
        arch: message.arch,
        capabilities: message.adapters.map((adapter) => adapter.id),
        adapters: message.adapters,
        maxConcurrentJobs: message.maxConcurrentJobs ?? null,
        capacity: connection.capacity,
        cpuCores: message.cpuCores ?? null,
        status: 'online',
        lastSeenAt: deps.now(),
      })
      .where(eq(runners.id, connection.runnerId))
      .returning();
    if (runner) {
      publishRunner(connection.projectIds, {
        runnerId: runner.id,
        status: 'online',
        version: runner.version,
      });
      publishQueue(connection.projectIds, { runnerId: runner.id });
    }
    const previous = new Set(connection.projectIds);
    const sync = await syncRunnerBindings(deps.db, {
      runnerId: connection.runnerId,
      declaredKeys: message.workspaces,
      now: deps.now(),
    });
    const current = await loadBindings(connection.runnerId);
    connection.projectIds.clear();
    for (const projectId of current) connection.projectIds.add(projectId);
    deps.logger.info(
      { runnerId: connection.runnerId, ...sync },
      'runner bindings synchronized',
    );
    publishRunner(previous, { runnerId: connection.runnerId, status: 'online' });
    publishRunner(connection.projectIds, { runnerId: connection.runnerId, status: 'online' });
    publishQueue(new Set([...previous, ...connection.projectIds]), { runnerId: connection.runnerId });
    if (handler) await handler.onReady(connection.runnerId);
  };

  const handleHeartbeat = async (
    connection: Connection,
    message: RunnerToCenterMessage,
  ): Promise<void> => {
    if (message.type !== 'heartbeat') return;
    const now = deps.now();
    connection.lastSeenAt = now;
    await deps.db
      .update(runners)
      .set({
        status: 'online',
        lastSeenAt: now,
        cpuLoadPercent: message.cpuLoadPercent ?? null,
        memoryUsedBytes: message.memoryUsedBytes ?? null,
        memoryTotalBytes: message.memoryTotalBytes ?? null,
      })
      .where(eq(runners.id, connection.runnerId));
  };

  const handleClose = async (connection: Connection): Promise<void> => {
    if (connections.get(connection.runnerId) !== connection) return;
    connections.delete(connection.runnerId);
    const now = deps.now();
    const [runner] = await deps.db
      .update(runners)
      .set({ status: 'offline', lastSeenAt: now })
      .where(eq(runners.id, connection.runnerId))
      .returning();
    publishRunner(connection.projectIds, { runnerId: connection.runnerId, status: 'offline' });
    publishQueue(connection.projectIds, { runnerId: connection.runnerId });
    const requeued = await requeueRunnerJobs(deps, connection.runnerId, now);
    if (runner !== undefined && requeued.length >= 1) {
      await notifyRunnerOffline(deps, {
        runnerId: runner.id,
        runnerName: runner.name,
        runnerOwnerId: runner.ownerUserId,
        jobs: requeued,
        episodeAt: now.toISOString(),
      });
    }
    deps.logger.info({ runnerId: connection.runnerId }, 'runner disconnected');
    if (handler) await handler.onDisconnect(connection.runnerId);
  };

  const handleMessage = async (connection: Connection, raw: RawData): Promise<void> => {
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw.toString());
    } catch {
      connection.ws.close(4400, 'invalid JSON');
      return;
    }
    const parsed = RunnerToCenterMessageSchema.safeParse(decoded);
    if (!parsed.success) {
      deps.logger.warn({ runnerId: connection.runnerId }, 'runner sent an invalid message');
      connection.ws.close(4400, 'invalid message');
      return;
    }
    const message = parsed.data;
    if (message.type === 'hello') {
      await handleHello(connection, message);
      return;
    }
    if (message.type === 'heartbeat') {
      await handleHeartbeat(connection, message);
      return;
    }
    if (!connection.hello) {
      connection.ws.close(4400, 'hello required');
      return;
    }
    const control: RunnerControl = {
      // Sending the offer already counts the job against the connection; the accept and the
      // terminal report only have to free the slot. A runner that accepted a job the centre no
      // longer tracks is covered by the runner's own capacity check, which declines the offer.
      setJobActive: (jobId, active) => {
        if (!active) connection.activeJobs.delete(jobId);
      },
    };
    if (handler) await handler.onMessage(connection.runnerId, message, control);
  };

  const register = (ws: WebSocket, runnerId: string, projectIds: Set<string>): void => {
    const previous = connections.get(runnerId);
    if (previous) previous.ws.close(4401, 'replaced by a newer connection');
    const connection: Connection = {
      runnerId,
      ws,
      projectIds,
      adapters: new Set(),
      activeJobs: new Map(),
      capacity: 1,
      hello: false,
      lastSeenAt: deps.now(),
      queue: Promise.resolve(),
    };
    connections.set(runnerId, connection);

    ws.on('message', (data) => {
      connection.queue = connection.queue
        .then(() => handleMessage(connection, data))
        .catch((error: unknown) => {
          deps.logger.warn({ err: error, runnerId }, 'runner message failed');
        });
    });
    ws.on('close', () => {
      void handleClose(connection).catch((error: unknown) => {
        deps.logger.warn({ err: error, runnerId }, 'runner disconnect failed');
      });
    });
    ws.on('error', (error) => {
      deps.logger.warn({ err: error, runnerId }, 'runner socket error');
    });
    void markOnline(connection, false);
  };

  const handleUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(request.url ?? '/', 'http://runner.invalid');
    if (url.pathname !== RUNNER_WS_PATH) return;
    const token = tokenFrom(request);
    if (token === null) {
      reject(socket, 401, 'Unauthorized');
      return;
    }
    void (async () => {
      const runner = await findRunnerByToken(deps.db, token);
      if (!runner) {
        reject(socket, 401, 'Unauthorized');
        return;
      }
      const projectIds = await loadBindings(runner.id);
      wss.handleUpgrade(request, socket, head, (ws) => {
        register(ws, runner.id, projectIds);
      });
    })().catch((error: unknown) => {
      deps.logger.warn({ err: error }, 'runner upgrade failed');
      socket.destroy();
    });
  };

  return {
    handleUpgrade,
    setHandler: (next) => {
      handler = next;
    },
    sessions: () =>
      [...connections.values()].map((connection) => ({
        runnerId: connection.runnerId,
        activeJobs: [...connection.activeJobs.values()],
        capacity: connection.capacity,
        projectIds: new Set(connection.projectIds),
        adapters: new Set(connection.adapters),
        stale: isQueueStale(connection.lastSeenAt, deps.now()),
      })),
    sendOffer: (runnerId, offer, isolation) => {
      const connection = connections.get(runnerId);
      if (connection === undefined) return false;
      const sent = send(connection.ws, offer);
      // An offer already counts against the connection's capacity: a second dispatch pass must
      // not oversell the runner while the first offer travels to it.
      if (sent && !connection.activeJobs.has(offer.jobId)) {
        connection.activeJobs.set(offer.jobId, {
          jobId: offer.jobId,
          intentId: offer.intentId,
          isolation,
        });
      }
      return sent;
    },
    cancelJob: (runnerId, jobId, reason) => {
      const connection = connections.get(runnerId);
      if (connection === undefined) return false;
      connection.activeJobs.delete(jobId);
      send(connection.ws, { type: 'job.cancel', jobId, reason });
      return true;
    },
    sendAnswer: (runnerId, answer) => {
      const connection = connections.get(runnerId);
      return connection !== undefined && send(connection.ws, answer);
    },
    online: (runnerId) => connections.has(runnerId),
    expireStale: async (now) => {
      const expired: StaleRunnerBinding[] = [];
      for (const connection of connections.values()) {
        if (!isQueueStale(connection.lastSeenAt, now)) continue;
        const [runner] = await deps.db
          .update(runners)
          .set({ status: 'offline' })
          .where(and(eq(runners.id, connection.runnerId), eq(runners.status, 'online')))
          .returning({ id: runners.id });
        if (!runner) continue;
        publishRunner(connection.projectIds, { runnerId: runner.id, status: 'offline' });
        publishQueue(connection.projectIds, { runnerId: runner.id });
        deps.logger.info(
          { runnerId: runner.id, lastSeenAt: connection.lastSeenAt },
          'runner heartbeat expired',
        );
        expired.push({ runnerId: runner.id, projectIds: [...connection.projectIds] });
      }
      return expired;
    },
    close: () => {
      handler = null;
      for (const connection of connections.values()) connection.ws.terminate();
      connections.clear();
      wss.close();
    },
  };
}
