import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { JobPayloadSchema, type IntentCard, type JobPayload, type JobResultStatus } from '@intentra/contracts';
import type { QueryExecutor } from '../db/client.js';
import {
  decisions,
  escalations,
  intentMessages,
  intentProjects,
  intents,
  jobs,
  projects,
  stages,
  type IntentRow,
  type JobRow,
} from '../db/schema.js';
import { intentPromptAnchor } from '../intents/scope.js';
import { readArtifactMeta } from '../intents/artifacts.js';
import { readStoredCard } from '../intents/card.js';
import { INTENT_CARD_ARTIFACT, postMessage, type Actor } from '../intents/service.js';
import {
  assembleDiscussionPrompt,
  type DiscussionMode,
  type ResolvedQuestion,
} from '../prompts/templates.js';
import {
  finishJob,
  insertJob,
  jobPayloadOf,
  publishJob,
  retryOrBlock,
  type OrchestratorDeps,
} from './jobs.js';

const ORCHESTRATOR: Actor = { kind: 'system', id: 'orchestrator' };
const RECENT_MESSAGE_LIMIT = 20;
const ACTIVE_DISCUSS_STATUSES = ['queued', 'offered', 'running'] as const;

interface RecentMessages {
  readonly messages: readonly {
    readonly role: 'user' | 'assistant';
    readonly body: string;
  }[];
  readonly newestUserId: string | null;
}

const recentMessages = async (
  executor: QueryExecutor,
  intentId: string,
): Promise<RecentMessages> => {
  const rows = await executor
    .select({ id: intentMessages.id, role: intentMessages.role, body: intentMessages.body })
    .from(intentMessages)
    .where(eq(intentMessages.intentId, intentId))
    .orderBy(desc(intentMessages.createdAt), desc(intentMessages.id))
    .limit(RECENT_MESSAGE_LIMIT);
  const newestUser = rows.find((row) => row.role === 'user');
  return {
    messages: rows.map((row) => ({ role: row.role, body: row.body })).toReversed(),
    newestUserId: newestUser?.id ?? null,
  };
};

// The grill reads the answers it already got. Escalations are the only record of the
// question-and-answer loop: `intent_messages` carries the human's chat, not the cards.
export const escalationAnswers = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<readonly ResolvedQuestion[]> => {
  const rows = await deps.db
    .select({
      question: escalations.question,
      options: escalations.options,
      answerOption: escalations.answerOption,
      answerCustom: escalations.answerCustom,
      answerNote: escalations.answerNote,
      status: escalations.status,
      decisionAnswer: decisions.answer,
    })
    .from(escalations)
    .leftJoin(decisions, eq(decisions.id, escalations.decisionId))
    .where(
      and(
        eq(escalations.intentId, intentId),
        inArray(escalations.status, ['answered', 'expired']),
      ),
    )
    .orderBy(escalations.createdAt);
  return rows.map((row) => {
    const option = row.options.find((item) => item.id === row.answerOption);
    // A custom answer is stored as the `custom` sentinel; the prompt must carry the text, not the
    // sentinel. After a down + re-apply `answer_custom` is NULL, so the decision's answer is the
    // surviving copy of the text (AC-FO-33).
    const answer =
      row.answerOption === 'custom'
        ? row.answerCustom ?? row.decisionAnswer ?? option?.label ?? '(no answer)'
        : option?.label ?? row.answerOption ?? row.decisionAnswer ?? '(no answer)';
    const note =
      row.status === 'expired'
        ? 'expired; the default was applied as an assumption'
        : row.answerNote ?? undefined;
    return {
      question: row.question,
      answer,
      ...(note === undefined || note === '' ? {} : { note }),
    };
  });
};

export const loadCard = async (
  deps: OrchestratorDeps,
  intentId: string,
): Promise<IntentCard | null> => {
  const meta = await readArtifactMeta(deps.db, intentId, INTENT_CARD_ARTIFACT);
  return readStoredCard(meta);
};

const discussionPayload = (
  prompt: string,
  replyToMessageId: string | null,
): JobPayload => ({
  kind: 'discuss',
  prompt,
  context: '',
  limits: { timeoutSeconds: 3600 },
  dependsOn: [],
  gateCriteria: [],
  ...(replyToMessageId === null ? {} : { replyToMessageId }),
});

interface ScopeProject {
  readonly key: string;
  readonly name: string;
}

const currentScopeOf = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  anchorId: string | null,
): Promise<readonly ScopeProject[]> => {
  const scope = await deps.db
    .select({ key: projects.key, name: projects.name })
    .from(intentProjects)
    .innerJoin(projects, eq(projects.id, intentProjects.projectId))
    .where(eq(intentProjects.intentId, intent.id))
    .orderBy(asc(intentProjects.position));
  if (scope.length > 0 || anchorId === null) return scope;
  const [anchor] = await deps.db
    .select({ key: projects.key, name: projects.name })
    .from(projects)
    .where(eq(projects.id, anchorId))
    .limit(1);
  return anchor === undefined ? [] : [anchor];
};

const promptFor = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  recent: RecentMessages,
  mode: DiscussionMode,
): Promise<string> => {
  const anchorId = await intentPromptAnchor(deps.db, intent);
  const [card, resolved, workspaceProjects] = await Promise.all([
    loadCard(deps, intent.id),
    escalationAnswers(deps, intent.id),
    intent.workspaceId === null
      ? Promise.resolve(undefined)
      : deps.db
          .select({ key: projects.key, name: projects.name })
          .from(projects)
          .where(and(eq(projects.workspaceId, intent.workspaceId), isNull(projects.archivedAt)))
          .orderBy(asc(projects.key)),
  ]);
  const currentScope = await currentScopeOf(deps, intent, anchorId);
  return assembleDiscussionPrompt(deps.memory, {
    projectId: anchorId ?? undefined,
    intentId: intent.id,
    title: intent.title,
    statement: intent.statement,
    mode,
    ...(workspaceProjects === undefined ? {} : { workspaceProjects }),
    currentScope,
    messages: recent.messages,
    resolvedQuestions: resolved,
    ...(card === null ? {} : { previousCard: card }),
  });
};

const newestUserId = async (executor: QueryExecutor, intentId: string): Promise<string | null> => {
  const [row] = await executor
    .select({ id: intentMessages.id })
    .from(intentMessages)
    .where(and(eq(intentMessages.intentId, intentId), eq(intentMessages.role, 'user')))
    .orderBy(desc(intentMessages.createdAt), desc(intentMessages.id))
    .limit(1);
  return row?.id ?? null;
};

const canDiscuss = (status: string): boolean => status === 'draft' || status === 'clarifying';

const discussJobFilter = () => sql`${jobs.payload}->>'kind' = 'discuss'`;

interface QueueResult {
  readonly intent: IntentRow;
  readonly changed: readonly JobRow[];
}

// Keep one active stage-less discuss job per intent. A queued job is refreshed in place when a new
// message or answer arrives, so the human never waits for the opening prompt they already replaced.
// An offered or running job is never rewritten: the next result drains the newer message instead.
async function queueDiscussion(
  deps: OrchestratorDeps,
  intent: IntentRow,
  mode: DiscussionMode,
  requireUserMessage: boolean,
): Promise<boolean> {
  if (!canDiscuss(intent.status)) return false;
  const [started] = await deps.db
    .select({ id: stages.id })
    .from(stages)
    .where(eq(stages.intentId, intent.id))
    .limit(1);
  if (started !== undefined) return false;
  const activeBefore = await deps.db
    .select({ status: jobs.status })
    .from(jobs)
    .where(
      and(
        eq(jobs.intentId, intent.id),
        isNull(jobs.stageId),
        discussJobFilter(),
        inArray(jobs.status, [...ACTIVE_DISCUSS_STATUSES]),
      ),
    );
  // An offered or running job is never rewritten: its result drains a newer message afterwards.
  if (activeBefore.some((job) => job.status !== 'queued')) return false;
  const recent = await recentMessages(deps.db, intent.id);
  const capturedUserId = recent.newestUserId;
  if (requireUserMessage && capturedUserId === null) return false;
  if (mode === 'opening' && capturedUserId !== null) return false;
  const prompt = await promptFor(deps, intent, recent, mode);
  const payload = discussionPayload(prompt, capturedUserId);
  const result = await deps.db.transaction(async (tx): Promise<QueueResult | null> => {
    const [current] = await tx.select().from(intents).where(eq(intents.id, intent.id)).for('update');
    if (!current || !canDiscuss(current.status)) return null;
    const [started] = await tx
      .select({ id: stages.id })
      .from(stages)
      .where(eq(stages.intentId, current.id))
      .limit(1);
    if (started !== undefined) return null;
    if ((await newestUserId(tx, current.id)) !== capturedUserId) return null;
    const active = await tx
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.intentId, current.id),
          isNull(jobs.stageId),
          discussJobFilter(),
          inArray(jobs.status, [...ACTIVE_DISCUSS_STATUSES]),
        ),
      )
      .orderBy(asc(jobs.createdAt), asc(jobs.id));
    if (active.some((job) => job.status !== 'queued')) return null;
    if (active.length > 0) {
      const [keep, ...extra] = active;
      if (keep === undefined) return null;
      const [updated] = await tx
        .update(jobs)
        .set({ payload: JobPayloadSchema.parse(payload) })
        .where(eq(jobs.id, keep.id))
        .returning();
      const changed: JobRow[] = updated === undefined ? [] : [updated];
      for (const job of extra) {
        const [cancelled] = await tx
          .update(jobs)
          .set({ status: 'cancelled', finishedAt: deps.now(), leaseUntil: null })
          .where(and(eq(jobs.id, job.id), eq(jobs.status, 'queued')))
          .returning();
        if (cancelled !== undefined) changed.push(cancelled);
      }
      return { intent: current, changed };
    }
    const inserted = await insertJob(tx, current, null, payload, deps.now());
    return { intent: current, changed: [inserted] };
  });
  if (result === null) return false;
  for (const job of result.changed) publishJob(deps, result.intent, job);
  return true;
}

// The opening round runs as soon as the intent exists, without a user message.
export async function enqueueOpeningDiscussion(
  deps: OrchestratorDeps,
  intent: IntentRow,
): Promise<boolean> {
  return queueDiscussion(deps, intent, 'opening', false);
}

// A user message becomes the input of the next answer round.
export async function enqueueDiscussion(
  deps: OrchestratorDeps,
  intent: IntentRow,
): Promise<boolean> {
  return queueDiscussion(deps, intent, 'answer', true);
}

// A resolved question batch starts an answer round only when no discuss job is active.
export async function enqueueAnswerDiscussion(
  deps: OrchestratorDeps,
  intent: IntentRow,
): Promise<boolean> {
  return queueDiscussion(deps, intent, 'answer', false);
}

const drainDiscussion = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  answeredMessageId: string | null,
): Promise<void> => {
  if (!canDiscuss(intent.status)) return;
  const recent = await recentMessages(deps.db, intent.id);
  const newest = recent.newestUserId;
  if (newest === null || newest === answeredMessageId) return;
  await queueDiscussion(deps, intent, 'answer', true);
};

export async function onDiscussResult(
  deps: OrchestratorDeps,
  job: JobRow,
  intent: IntentRow,
  status: JobResultStatus,
  result: Record<string, unknown> | undefined,
  error?: string,
): Promise<void> {
  if (status !== 'succeeded') {
    await retryOrBlock(deps, job, error ?? `job ${status}`);
    return;
  }
  const summary = typeof result?.summary === 'string' ? result.summary.trim() : '';
  if (summary === '') {
    await retryOrBlock(deps, job, 'the discussion reply is missing');
    return;
  }
  const finished = await finishJob(deps, job, 'succeeded', result);
  if (finished === null) return;
  await postMessage(deps, ORCHESTRATOR, intent, { body: summary, role: 'assistant' });
  const baseline = jobPayloadOf(finished).replyToMessageId ?? null;
  await drainDiscussion(deps, intent, baseline);
}
