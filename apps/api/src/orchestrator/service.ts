import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type {
  AnswerBatchInput,
  AnswerIntentInput,
  DropIntentInput,
  IntentAnswerResult,
  IntentBatchAnswerResult,
  JobAnswer,
  JobIsolation,
  ReworkIntentInput,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import {
  decisions,
  escalations,
  intents,
  jobs,
  runners,
  workspaces,
  type EscalationRow,
  type IntentRow,
  type JobRow,
  type StageRow,
} from '../db/schema.js';
import {
  answerEscalation,
  answerQuestionBatch,
  batchFilter,
  expireDueEscalations,
  type Actor,
} from '../intents/service.js';
import { HttpError } from '../errors.js';
import {
  claimJob,
  jobPayloadOf,
  LEASE_MS,
  loadIntent,
  nextQueuedJob,
  requeueExpiredLeases,
  requeueJob,
  type OrchestratorDeps,
} from './jobs.js';
import { createRunnerHub, type RunnerConnectionView, type RunnerHub } from './hub.js';
import { activeBindingProjectIds } from './bindings.js';
import { reservedSlots } from './queue-rules.js';
import { handleRunnerMessage } from './ingest.js';
import {
  acceptBlockedSpec,
  pauseIntent,
  resumeBlockedStage,
  resumeIntent,
  retryLatestStage,
  startBuild,
  startIntent,
  startPlan,
  startStage,
} from './flow.js';
import { intentWorkflowFor, reworkTarget } from '../workflows/navigation.js';
import { cleanupNotifications } from '../notifications/service.js';
import { acceptIntent, cancelIntent, dropIntent, reworkIntent, type AcceptResult } from './verify.js';
import { enqueueAnswerDiscussion, enqueueDiscussion, enqueueOpeningDiscussion } from './discussion.js';
import { buildEvidence, renderPrometheusMetrics } from './metrics.js';

const TICK_MS = 5_000;

const SYSTEM_ACTOR: Actor = { kind: 'system', id: 'system:expiry' };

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
  openDiscussion(intent: IntentRow): Promise<void>;
  discuss(intent: IntentRow): Promise<void>;
  dropIntent(actor: Actor, intent: IntentRow, input: DropIntentInput): Promise<IntentRow>;
  retry(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  pause(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  resume(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  resumeStage(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  acceptSpec(actor: Actor, intent: IntentRow): Promise<IntentRow>;
  startPlan(intent: IntentRow): Promise<void>;
  startBuild(intent: IntentRow): Promise<StageRow>;
  dispatch(): Promise<void>;
  sweep(): Promise<number>;
  accept(actor: Actor, intent: IntentRow): Promise<AcceptResult>;
  answerEscalation(actor: Actor, intent: IntentRow, input: AnswerIntentInput): Promise<IntentAnswerResult>;
  answerQuestionBatch(
    actor: Actor,
    intent: IntentRow,
    input: AnswerBatchInput,
  ): Promise<IntentBatchAnswerResult>;
  expireDue(intent: IntentRow): Promise<void>;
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
    studyClaims: deps.studyClaims,
  };
  let ticker: NodeJS.Timeout | null = null;
  let lastCleanupDay: string | null = null;

  // The centre never hands out two jobs that would write to the same branch at once. An isolated
  // job merges its own branch into the intent branch, and a shared job checks that branch out
  // directly, so the two cannot overlap for one intent. Jobs of different intents are safe
  // together: each has its own branch, and the runner serialises the git operations.
  const canRunTogether = (session: RunnerConnectionView, intentId: string, isolation: JobIsolation): boolean => {
    const sameIntent = session.activeJobs.filter((active) => active.intentId === intentId);
    if (isolation === 'shared') return sameIntent.length === 0;
    return sameIntent.every((active) => active.isolation === 'task');
  };

  const workspaceShareOf = async (job: JobRow): Promise<number> => {
    const [row] = await deps.db
      .select({ share: workspaces.reservedInteractiveShare })
      .from(intents)
      .innerJoin(workspaces, eq(workspaces.id, intents.workspaceId))
      .where(eq(intents.id, job.intentId))
      .limit(1);
    return row?.share ?? 20;
  };

  const batchPausedOn = async (runnerId: string): Promise<boolean> => {
    const [row] = await deps.db
      .select({ batchPausedAt: runners.batchPausedAt })
      .from(runners)
      .where(eq(runners.id, runnerId))
      .limit(1);
    return row?.batchPausedAt != null;
  };

  const offer = async (session: RunnerConnectionView): Promise<boolean> => {
    if (session.stale) return false;
    if (session.adapters.size === 0) return false;
    const free = session.capacity - session.activeJobs.length;
    if (free < 1) return false;
    const now = deps.now();
    const projectIds = new Set(await activeBindingProjectIds(deps.db, session.runnerId));
    const offerJob = await nextQueuedJob(
      orchestratorDeps,
      { runnerId: session.runnerId, projectIds },
      now,
    );
    if (!offerJob) return false;
    const job = offerJob.job;
    if (job.lane === 'batch') {
      if (await batchPausedOn(session.runnerId)) return false;
      const share = await workspaceShareOf(job);
      if (free <= reservedSlots(session.capacity, share)) return false;
    }
    const payload = jobPayloadOf(job);
    const isolation = payload.isolation ?? 'shared';
    if (!canRunTogether(session, job.intentId, isolation)) return false;
    const runtime = runtimeOf(session.adapters);
    const claimed = await claimJob(orchestratorDeps, job, session.runnerId, runtime, now);
    if (!claimed) return false;
    const projectKey = offerJob.projectKey;
    const sent = hub.sendOffer(session.runnerId, {
      type: 'job.offer',
      jobId: claimed.id,
      intentId: claimed.intentId,
      stage: payload.kind,
      runtime,
      payload: { ...claimed.payload, ...(projectKey === null ? {} : { projectKey }) },
      leaseUntil: new Date(now.getTime() + LEASE_MS).toISOString(),
    }, isolation);
    if (!sent) {
      await requeueJob(orchestratorDeps, claimed, now, 'runner disconnected');
      return false;
    }
    return true;
  };

  // Offer passes are chained: a pass that ran while another was claiming a job could count the
  // same free slot twice and oversell the runner. Each pass re-reads the sessions, because the hub
  // marks a sent offer active immediately.
  let dispatchTail: Promise<void> = Promise.resolve();

  const runDispatch = async (): Promise<void> => {
    for (let pass = 0; pass < 100; pass += 1) {
      let offered = false;
      for (const session of hub.sessions()) {
        if (await offer(session)) offered = true;
      }
      if (!offered) return;
    }
  };

  const dispatch = (): Promise<void> => {
    const run = dispatchTail.then(runDispatch, runDispatch);
    dispatchTail = run.catch(() => undefined);
    return run;
  };

  const followUpDiscussion = async (intentId: string): Promise<void> => {
    const current = await loadIntent(deps.db, intentId);
    if (current === null) return;
    if (await enqueueAnswerDiscussion(orchestratorDeps, current)) await dispatch();
  };

  const activeSessions = (): { readonly runnerId: string; readonly jobId: string }[] =>
    hub.sessions().flatMap((session) =>
      session.activeJobs.map((active) => ({ runnerId: session.runnerId, jobId: active.jobId })),
    );

  const batchRows = async (
    intentId: string,
    batchId: string,
  ): Promise<readonly EscalationRow[]> =>
    deps.db
      .select()
      .from(escalations)
      .where(and(eq(escalations.intentId, intentId), batchFilter(batchId)))
      .orderBy(asc(escalations.position), asc(escalations.id));

  const decisionAnswers = async (
    rows: readonly EscalationRow[],
  ): Promise<ReadonlyMap<string, string>> => {
    const ids = rows.flatMap((row) => (row.decisionId === null ? [] : [row.decisionId]));
    if (ids.length === 0) return new Map();
    const stored = await deps.db
      .select({ id: decisions.id, answer: decisions.answer })
      .from(decisions)
      .where(inArray(decisions.id, ids));
    return new Map(stored.map((row) => [row.id, row.answer]));
  };

  const labelOf = (
    row: EscalationRow,
    answers: ReadonlyMap<string, string>,
  ): string => {
    const decisionAnswer = row.decisionId === null ? undefined : answers.get(row.decisionId);
    if (decisionAnswer !== undefined) return decisionAnswer;
    if (row.answerOption === 'custom') return row.answerCustom ?? row.question;
    const option = row.options.find((item) => item.id === row.answerOption);
    return option?.label ?? row.answerOption ?? row.defaultOption;
  };

  const readyForAnswer = (row: EscalationRow): boolean =>
    row.status === 'answered' || row.status === 'expired';

  // Report whether a running job actually received the answer: a job that took it may finish
  // before the caller checks the active discussion, and it must not spawn a duplicate reply.
  const broadcastAnswer = async (
    intent: IntentRow,
    answer: JobAnswer['answer'],
  ): Promise<boolean> => {
    const running = await deps.db
      .select({ id: jobs.id, runnerId: jobs.runnerId })
      .from(jobs)
      .where(and(eq(jobs.intentId, intent.id), eq(jobs.status, 'running'), isNotNull(jobs.runnerId)));
    let delivered = false;
    for (const job of running) {
      if (job.runnerId === null) continue;
      if (hub.sendAnswer(job.runnerId, { type: 'job.answer', jobId: job.id, answer })) delivered = true;
    }
    return delivered;
  };

  const sendBatchAnswer = async (intent: IntentRow, batchId: string): Promise<boolean> => {
    const rows = await batchRows(intent.id, batchId);
    if (rows.length === 0) return false;
    const first = rows[0];
    if (first === undefined) return false;
    const answersByDecision = await decisionAnswers(rows);
    if (rows.length === 1) {
      const row = first;
      const legacy = row.batchId === null || row.batchId === row.id;
      if (legacy) {
        if (!readyForAnswer(row) || row.answerOption === null) return false;
        return broadcastAnswer(intent, {
          escalationId: row.id,
          optionId: row.answerOption,
          label: labelOf(row, answersByDecision),
        });
      }
      if (!rows.every(readyForAnswer)) return false;
      return broadcastAnswer(intent, {
        batchId,
        answers: [
          {
            ...(row.status === 'answered' && row.answerOption !== null && row.answerOption !== 'custom'
              ? { optionId: row.answerOption }
              : {}),
            label: labelOf(row, answersByDecision),
          },
        ],
      });
    }
    if (!rows.every(readyForAnswer)) return false;
    return broadcastAnswer(intent, {
      batchId,
      answers: rows.map((row) => ({
        ...(row.status === 'answered' && row.answerOption !== null && row.answerOption !== 'custom'
          ? { optionId: row.answerOption }
          : {}),
        label: labelOf(row, answersByDecision),
      })),
    });
  };

  const expireDue = async (intent: IntentRow): Promise<void> => {
    const expired = await expireDueEscalations(orchestratorDeps, SYSTEM_ACTOR, intent);
    const batchIds = [...new Set(expired.map((row) => row.batchId ?? row.id))];
    for (const batchId of batchIds) await sendBatchAnswer(intent, batchId);
  };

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
          setJobActive: (jobId, active) => {
            control.setJobActive(jobId, active);
          },
          dispatch,
          expireDue,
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
    await hub.expireStale(now);
    const claims = new Set(activeSessions().map((session) => `${session.runnerId}:${session.jobId}`));
    // A job whose lease ran out while its live connection still claims it is renewed, not
    // requeued: the heartbeat may simply have been late, and requeueing would discard the work
    // and leave the connection claimed by a job the queue has already taken back.
    const requeued = await requeueExpiredLeases(
      orchestratorDeps,
      now,
      (job) => job.runnerId !== null && claims.has(`${job.runnerId}:${job.id}`),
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
    openDiscussion: async (intent) => {
      if (await enqueueOpeningDiscussion(orchestratorDeps, intent)) await dispatch();
    },
    discuss: async (intent) => {
      if (await enqueueDiscussion(orchestratorDeps, intent)) await dispatch();
    },
    dropIntent: (actor, intent, input) => dropIntent(orchestratorDeps, actor, intent, input),
    retry: async (actor, intent) => {
      const retried = await retryLatestStage(orchestratorDeps, actor, intent);
      await dispatch();
      return retried;
    },
    pause: async (actor, intent) => pauseIntent(orchestratorDeps, actor, intent),
    resume: async (actor, intent) => {
      const resumed = await resumeIntent(orchestratorDeps, actor, intent);
      await dispatch();
      return resumed;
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
      const delivered = await sendBatchAnswer(intent, result.escalation.batchId);
      if (!delivered) await followUpDiscussion(intent.id);
      return result;
    },
    answerQuestionBatch: async (actor, intent, input) => {
      const result = await answerQuestionBatch(orchestratorDeps, actor, intent, input);
      const delivered = await sendBatchAnswer(intent, result.batchId);
      if (!delivered) await followUpDiscussion(intent.id);
      return result;
    },
    expireDue,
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
