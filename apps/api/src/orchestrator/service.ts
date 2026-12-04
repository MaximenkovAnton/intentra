import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type {
  AnswerIntentInput,
  DropIntentInput,
  IntentAnswerResult,
  ReworkIntentInput,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import { intents, jobs, projects, type IntentRow, type StageRow } from '../db/schema.js';
import { answerEscalation, type Actor } from '../intents/service.js';
import { HttpError } from '../errors.js';
import {
  claimJob,
  jobPayloadOf,
  LEASE_MS,
  nextQueuedJob,
  requeueExpiredLeases,
  requeueJob,
  type OrchestratorDeps,
} from './jobs.js';
import { createRunnerHub, type RunnerConnectionView, type RunnerHub } from './hub.js';
import { handleRunnerMessage } from './ingest.js';
import {
  acceptBlockedSpec,
  resumeBlockedStage,
  retryIntake,
  startBuild,
  startIntent,
  startPlan,
  startStage,
} from './flow.js';
import { intentWorkflowFor, reworkTarget } from '../workflows/navigation.js';
import { cleanupNotifications } from '../notifications/service.js';
import { acceptIntent, cancelIntent, dropIntent, reworkIntent, type AcceptResult } from './verify.js';
import { enqueueDiscussion } from './discussion.js';
import { buildEvidence, renderPrometheusMetrics } from './metrics.js';

const TICK_MS = 5_000;

const runtimeOf = (adapters: ReadonlySet<string>): string => {
  if (adapters.has('dsh')) return 'dsh';
  const first = adapters.values().next();
  return first.done === true ? 'generic' : first.value;
};

export interface Orchestrator {
  readonly hub: RunnerHub;
  start(): void;
  close(): void;
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void;
  startIntent(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  discuss(intent: IntentRow): Promise<void>;
  dropIntent(actor: Actor, intent: IntentRow, input: DropIntentInput): Promise<IntentRow>;
  retry(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  resumeStage(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  acceptSpec(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  startPlan(intent: IntentRow): Promise<void>;
  startBuild(intent: IntentRow): Promise<StageRow>;
  dispatch(): Promise<void>;
  sweep(): Promise<number>;
  accept(actor: Actor, intent: IntentRow): Promise<AcceptResult>;
  answerEscalation(actor: Actor, intent: IntentRow, input: AnswerIntentInput): Promise<IntentAnswerResult>;
  rework(actor: Actor, intent: IntentRow, input: ReworkIntentInput): Promise<IntentRow>;
  cancel(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  evidence(intent: IntentRow): Promise<Awaited<ReturnType<typeof buildEvidence>>>;
  metrics(): Promise<string>;
}

export function createOrchestrator(deps: AppDeps): Orchestrator {
  const hub = createRunnerHub(deps);
  const orchestratorDeps: OrchestratorDeps = {
    db: deps.db,
    events: deps.events,
    memory: deps.memory,
    now: deps.now,
    logger: deps.logger,
    channels: deps.channels,
    cancelJob: (runnerId, jobId, reason) => {
      hub.cancelJob(runnerId, jobId, reason);
    },
  };
  let ticker: NodeJS.Timeout | null = null;
  let lastCleanupDay: string | null = null;

  const offer = async (session: RunnerConnectionView): Promise<void> => {
    if (session.activeJobId !== null || session.adapters.size === 0) return;
    const now = deps.now();
    const job = await nextQueuedJob(orchestratorDeps, session.projectIds, now);
    if (!job) return;
    const runtime = runtimeOf(session.adapters);
    const claimed = await claimJob(orchestratorDeps, job, session.runnerId, runtime, now);
    if (!claimed) return;
    const projectKey = await projectKeyOf(claimed.intentId);
    const sent = hub.sendOffer(session.runnerId, {
      type: 'job.offer',
      jobId: claimed.id,
      intentId: claimed.intentId,
      stage: jobPayloadOf(claimed).kind,
      runtime,
      payload: { ...claimed.payload, ...(projectKey === null ? {} : { projectKey }) },
      leaseUntil: new Date(now.getTime() + LEASE_MS).toISOString(),
    });
    if (!sent) await requeueJob(orchestratorDeps, claimed, now, 'runner disconnected');
  };

  const projectKeyOf = async (intentId: string): Promise<string | null> => {
    const [row] = await deps.db
      .select({ key: projects.key })
      .from(intents)
      .innerJoin(projects, eq(intents.projectId, projects.id))
      .where(eq(intents.id, intentId))
      .limit(1);
    return row?.key ?? null;
  };

  const dispatch = async (): Promise<void> => {
    for (const session of hub.sessions()) {
      await offer(session);
    }
  };

  const activeSessions = (): { readonly runnerId: string; readonly jobId: string }[] =>
    hub.sessions().flatMap((session) =>
      session.activeJobId === null ? [] : [{ runnerId: session.runnerId, jobId: session.activeJobId }],
    );

  /**
   * A connection may keep claiming a job that the centre already requeued, expired or cancelled
   * (a lost result, a stage cancellation, a previous control-plane process). Such a session would
   * never take another offer, so clear the dead claim and stop the runner's copy of the job.
   */
  const reconcileSessions = async (): Promise<void> => {
    const claimed = activeSessions();
    if (claimed.length === 0) return;
    const rows = await deps.db
      .select({ id: jobs.id, runnerId: jobs.runnerId })
      .from(jobs)
      .where(
        and(
          inArray(jobs.id, claimed.map((session) => session.jobId)),
          inArray(jobs.status, ['offered', 'running']),
        ),
      );
    const live = new Set(
      rows.flatMap((row) => (row.runnerId === null ? [] : [`${row.runnerId}:${row.id}`])),
    );
    for (const session of claimed) {
      if (!live.has(`${session.runnerId}:${session.jobId}`)) {
        hub.cancelJob(session.runnerId, session.jobId, 'job is no longer assigned to this runner');
      }
    }
  };

  hub.setHandler({
    onMessage: async (runnerId, message, control) => {
      try {
        await handleRunnerMessage(orchestratorDeps, runnerId, message, {
          setActiveJob: (jobId) => {
            control.setActiveJob(jobId);
          },
          dispatch,
          answer: (answer) => {
            hub.sendAnswer(runnerId, answer);
          },
        });
      } catch (error: unknown) {
        // A runner that reports on a job the centre no longer assigns it is still working on a
        // copy the centre has forgotten: stop it; the sweep frees the claim and re-dispatches
        // once the runner has acknowledged the cancel.
        if (error instanceof HttpError && error.code === 'NOT_FOUND' && 'jobId' in message) {
          hub.cancelJob(runnerId, message.jobId, 'job is no longer assigned to this runner');
        }
        throw error;
      }
    },
    onReady: async () => {
      await dispatch();
    },
    onDisconnect: async () => {
      await dispatch();
    },
  });

  const kickoff = async (
    intent: IntentRow,
    target: 'build' | 'plan',
    reworkReason?: string,
  ): Promise<void> => {
    try {
      const options = reworkReason === undefined ? {} : { reworkReason };
      const next = reworkTarget(intentWorkflowFor(intent), target);
      if (next === null) throw new HttpError('CONFLICT', `The ${intent.workflowId ?? 'delivery'} workflow has no ${target} stage`);
      await startStage(orchestratorDeps, intent, next.kind, options);
    } catch (error: unknown) {
      if (!(error instanceof HttpError) || error.code !== 'CONFLICT') throw error;
    }
    await dispatch();
  };

  const sweep = async (): Promise<number> => {
    const now = deps.now();
    await reconcileSessions();
    const claims = new Map(activeSessions().map((session) => [session.runnerId, session.jobId] as const));
    // A job whose lease ran out while its live connection still claims it is renewed, not
    // requeued: the heartbeat may simply have been late, and requeueing would discard the work
    // and leave the connection claimed by a job the queue has already taken back.
    const requeued = await requeueExpiredLeases(
      orchestratorDeps,
      now,
      (job) => job.runnerId !== null && claims.get(job.runnerId) === job.id,
    );
    await dispatch();
    const day = now.toISOString().slice(0, 10);
    if (day !== lastCleanupDay) {
      await cleanupNotifications(deps, now);
      lastCleanupDay = day;
    }
    return requeued;
  };

  const start = (): void => {
    if (ticker !== null) return;
    ticker = setInterval(() => {
      void sweep().catch((error: unknown) => {
        deps.logger.warn({ err: error }, 'orchestrator sweep failed');
      });
    }, TICK_MS);
    ticker.unref();
  };

  return {
    hub,
    handleUpgrade: (request, socket, head) => {
      hub.handleUpgrade(request, socket, head);
    },
    start,
    close: () => {
      if (ticker !== null) clearInterval(ticker);
      ticker = null;
      hub.close();
    },
    startIntent: async (actor, intent) => {
      const started = await startIntent(orchestratorDeps, actor, intent);
      await dispatch();
      return started;
    },
    discuss: async (intent) => {
      await enqueueDiscussion(orchestratorDeps, intent);
      await dispatch();
    },
    dropIntent: (actor, intent, input) => dropIntent(orchestratorDeps, actor, intent, input),
    retry: async (actor, intent) => {
      const retried = await retryIntake(orchestratorDeps, actor, intent);
      await dispatch();
      return retried;
    },
    resumeStage: async (actor, intent) => {
      const resumed = await resumeBlockedStage(orchestratorDeps, actor, intent);
      await dispatch();
      return resumed;
    },
    acceptSpec: async (actor, intent) => {
      const accepted = await acceptBlockedSpec(orchestratorDeps, actor, intent);
      await dispatch();
      return accepted;
    },
    startPlan: async (intent) => {
      await startPlan(orchestratorDeps, intent);
      await dispatch();
    },
    startBuild: async (intent) => {
      const stage = await startBuild(orchestratorDeps, intent);
      await dispatch();
      return stage;
    },
    dispatch,
    sweep,
    accept: (actor, intent) => acceptIntent(orchestratorDeps, actor, intent),
    answerEscalation: async (actor, intent, input) => {
      const result = await answerEscalation(orchestratorDeps, actor, intent, input);
      const [job] = await deps.db
        .select({ id: jobs.id, runnerId: jobs.runnerId })
        .from(jobs)
        .where(and(eq(jobs.intentId, intent.id), eq(jobs.status, 'running'), isNotNull(jobs.runnerId)))
        .orderBy(desc(jobs.startedAt))
        .limit(1);
      const answerOption = result.escalation.answerOption;
      if (job !== undefined && job.runnerId !== null && answerOption !== null) {
        // The custom branch sends its sentinel plus the stored text (the decision carries it); a
        // ready option keeps sending the option id and its label.
        const label =
          answerOption === 'custom'
            ? result.decision.answer
            : result.escalation.options.find((option) => option.id === answerOption)?.label ??
              answerOption;
        hub.sendAnswer(job.runnerId, {
          type: 'job.answer',
          jobId: job.id,
          answer: {
            escalationId: result.escalation.id,
            optionId: answerOption,
            label,
          },
        });
      }
      return result;
    },
    rework: async (actor, intent, input) => {
      const updated = await reworkIntent(orchestratorDeps, actor, intent, input);
      await kickoff(updated, input.target, input.reason);
      return updated;
    },
    cancel: async (actor, intent) => {
      const { intent: updated } = await cancelIntent(orchestratorDeps, actor, intent);
      return updated;
    },
    evidence: (intent) => buildEvidence(deps.db, intent, deps.now()),
    metrics: () => renderPrometheusMetrics(deps.db, deps.now()),
  };
}
