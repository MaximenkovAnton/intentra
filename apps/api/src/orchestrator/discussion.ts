import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { IntentCard, JobPayload, JobResultStatus } from '@intentra/contracts';
import type { QueryExecutor } from '../db/client.js';
import {
  decisions,
  escalations,
  intentMessages,
  intents,
  jobs,
  projects,
  stages,
  type IntentRow,
  type JobRow,
} from '../db/schema.js';
import { HttpError } from '../errors.js';
import { intentPromptAnchor } from '../intents/scope.js';
import { readArtifactMeta } from '../intents/artifacts.js';
import { readStoredCard } from '../intents/card.js';
import { INTENT_CARD_ARTIFACT, postMessage, type Actor } from '../intents/service.js';
import { assembleDiscussionPrompt, type ResolvedQuestion } from '../prompts/templates.js';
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
        : option?.label ?? row.answerOption ?? '(no answer)';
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
  replyToMessageId: string,
): JobPayload => ({
  kind: 'discuss',
  prompt,
  context: '',
  limits: { timeoutSeconds: 3600 },
  dependsOn: [],
  gateCriteria: [],
  replyToMessageId,
});

const promptFor = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  recent: RecentMessages,
): Promise<string> => {
  const [card, resolved, anchorId] = await Promise.all([
    loadCard(deps, intent.id),
    escalationAnswers(deps, intent.id),
    intentPromptAnchor(deps.db, intent),
  ]);
  const workspaceProjects =
    intent.workspaceId === null
      ? undefined
      : await deps.db
          .select({ key: projects.key, name: projects.name })
          .from(projects)
          .where(and(eq(projects.workspaceId, intent.workspaceId), isNull(projects.archivedAt)))
          .orderBy(asc(projects.key));
  return assembleDiscussionPrompt(deps.memory, {
    projectId: anchorId ?? undefined,
    intentId: intent.id,
    title: intent.title,
    statement: intent.statement,
    ...(workspaceProjects === undefined ? {} : { workspaceProjects }),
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

async function insertDiscussionJob(
  deps: OrchestratorDeps,
  intent: IntentRow,
  payload: JobPayload,
  acceptNewest: (newest: string | null) => boolean,
): Promise<void> {
  const inserted = await deps.db.transaction(async (tx) => {
    const [current] = await tx.select().from(intents).where(eq(intents.id, intent.id)).for('update');
    if (!current) throw new HttpError('NOT_FOUND', 'Intent not found');
    if (!canDiscuss(current.status)) return null;
    const [started] = await tx
      .select({ id: stages.id })
      .from(stages)
      .where(eq(stages.intentId, current.id))
      .limit(1);
    if (started !== undefined) return null;
    const [active] = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.intentId, current.id),
          isNull(jobs.stageId),
          inArray(jobs.status, [...ACTIVE_DISCUSS_STATUSES]),
        ),
      )
      .limit(1);
    if (active !== undefined) return null;
    if (!acceptNewest(await newestUserId(tx, current.id))) return null;
    return insertJob(tx, current, null, payload, deps.now());
  });
  if (inserted === null) return;
  publishJob(deps, intent, inserted);
}

export async function enqueueDiscussion(
  deps: OrchestratorDeps,
  intent: IntentRow,
): Promise<void> {
  if (!canDiscuss(intent.status)) return;
  const recent = await recentMessages(deps.db, intent.id);
  const capturedUserId = recent.newestUserId;
  if (capturedUserId === null) return;
  const prompt = await promptFor(deps, intent, recent);
  await insertDiscussionJob(
    deps,
    intent,
    discussionPayload(prompt, capturedUserId),
    (newest) => newest === capturedUserId,
  );
}

const drainDiscussion = async (
  deps: OrchestratorDeps,
  intent: IntentRow,
  answeredMessageId: string,
): Promise<void> => {
  if (!canDiscuss(intent.status)) return;
  const recent = await recentMessages(deps.db, intent.id);
  const newest = recent.newestUserId;
  if (newest === null || newest === answeredMessageId) return;
  const prompt = await promptFor(deps, intent, recent);
  await insertDiscussionJob(
    deps,
    intent,
    discussionPayload(prompt, newest),
    (latest) => latest !== null && latest !== answeredMessageId,
  );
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
  const answered = jobPayloadOf(finished).replyToMessageId;
  if (answered !== undefined) await drainDiscussion(deps, intent, answered);
}
