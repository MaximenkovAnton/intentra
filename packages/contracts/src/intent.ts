import { z } from 'zod';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { DecisionSchema } from './decision.js';
import {
  AnswerChoiceSchema,
  BatchIdSchema,
  EscalationSchema,
  exactlyOneAnswer,
} from './escalation.js';
import { ProjectRefSchema } from './project.js';
import { WorkspaceKeySchema } from './workspace.js';
import { WorkflowIdSchema } from './workflow.js';

export const IntentStatusSchema = z.enum([
  'draft',
  'clarifying',
  'specified',
  'critiqued',
  'planned',
  'building',
  'verifying',
  'awaiting_acceptance',
  'accepted',
  'rejected',
  'cancelled',
  'dropped',
]);
export type IntentStatus = z.infer<typeof IntentStatusSchema>;

export const IntentPrioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);
export type IntentPriority = z.infer<typeof IntentPrioritySchema>;

export const INTENT_PRIORITY_RANK = {
  low: 0,
  normal: 1,
  high: 2,
  urgent: 3,
} as const satisfies Record<IntentPriority, number>;

export const IntentSchema = z.object({
  id: IdSchema,
  workspaceId: IdSchema,
  workspaceKey: WorkspaceKeySchema,
  projectId: IdSchema.nullable(),
  projects: z.array(ProjectRefSchema),
  title: z.string(),
  statement: z.string(),
  status: IntentStatusSchema,
  priority: IntentPrioritySchema,
  workflowId: WorkflowIdSchema.nullable(),
  createdBy: IdSchema,
  createdAt: IsoDateSchema,
  acceptedAt: IsoDateSchema.nullable(),
  // A soft pause: the running job finishes, the dispatcher offers nothing new, and `null` means
  // the intent is not paused.
  pausedAt: IsoDateSchema.nullable(),
});
export type Intent = z.infer<typeof IntentSchema>;

export const IntentListSchema = z.object({
  items: z.array(IntentSchema),
  nextCursor: z.string().nullable(),
});
export type IntentList = z.infer<typeof IntentListSchema>;

export const CreateIntentInputSchema = z.object({
  title: z.string().min(1).max(200),
  statement: z.string().min(1).max(20_000),
  priority: IntentPrioritySchema.default('normal'),
  projectKeys: z.array(ProjectKeySchema).optional(),
});
export type CreateIntentInput = z.infer<typeof CreateIntentInputSchema>;

export const UpdateIntentInputSchema = z.object({
  priority: IntentPrioritySchema,
});
export type UpdateIntentInput = z.infer<typeof UpdateIntentInputSchema>;

export const IntentAuthorSchema = z.object({
  userId: IdSchema,
  name: z.string().min(1),
  avatarUrl: z.string().nullable(),
});
export type IntentAuthor = z.infer<typeof IntentAuthorSchema>;

export const IntentMessageSchema = z.object({
  id: IdSchema,
  intentId: IdSchema,
  role: z.enum(['user', 'assistant']),
  body: z.string(),
  author: IntentAuthorSchema.nullable(),
  createdAt: IsoDateSchema,
});
export type IntentMessage = z.infer<typeof IntentMessageSchema>;

export const IntentMessageListSchema = z.object({
  items: z.array(IntentMessageSchema),
  nextCursor: z.string().nullable(),
});
export type IntentMessageList = z.infer<typeof IntentMessageListSchema>;

export const PostIntentMessageInputSchema = z.object({
  body: z.string().min(1).max(20_000),
});
export type PostIntentMessageInput = z.infer<typeof PostIntentMessageInputSchema>;

export const AnswerIntentInputSchema = z
  .object({
    escalationId: IdSchema,
    ...AnswerChoiceSchema.shape,
  })
  .refine(exactlyOneAnswer, {
    message: 'Exactly one of optionId or customAnswer is required',
    path: ['optionId'],
  });
export type AnswerIntentInput = z.infer<typeof AnswerIntentInputSchema>;

export const BatchAnswerChoiceSchema = z
  .object({
    escalationId: IdSchema,
    optionId: z.string().min(1).max(200).optional(),
    customAnswer: z.string().trim().min(1).max(2000).optional(),
    note: z.string().max(2000).optional(),
    unsure: z.literal(true).optional(),
    projectKeys: z.array(ProjectKeySchema).max(100).optional(),
  })
  .refine(
    (value) =>
      [value.optionId, value.customAnswer, value.unsure, value.projectKeys].filter(
        (item) => item !== undefined,
      ).length === 1,
    {
      message: 'Exactly one of optionId, customAnswer, unsure or projectKeys is required',
      path: ['optionId'],
    },
  );
export type BatchAnswerChoice = z.infer<typeof BatchAnswerChoiceSchema>;

export const AnswerBatchInputSchema = z.object({
  batchId: BatchIdSchema,
  answers: z.array(BatchAnswerChoiceSchema).min(1),
});
export type AnswerBatchInput = z.infer<typeof AnswerBatchInputSchema>;

export const IntentBatchAnswerResultSchema = z.object({
  batchId: BatchIdSchema,
  answers: z.array(
    z.object({
      escalation: EscalationSchema,
      decision: DecisionSchema,
    }),
  ),
});
export type IntentBatchAnswerResult = z.infer<typeof IntentBatchAnswerResultSchema>;

export const ReworkIntentInputSchema = z.object({
  reason: z.string().min(1).max(2000),
  target: z.enum(['build', 'plan']).default('build'),
});
export type ReworkIntentInput = z.infer<typeof ReworkIntentInputSchema>;

export const DropIntentInputSchema = z.object({
  reason: z.string().min(1).max(2000),
});
export type DropIntentInput = z.infer<typeof DropIntentInputSchema>;

export const IntentCardSchema = z.object({
  kind: z.enum(['feature', 'bugfix', 'quick-fix', 'research', 'project-setup']).default('feature'),
  purpose: z.string().min(1).max(4000),
  expectedOutcome: z.string().min(1).max(4000),
  alternatives: z.array(z.string().min(1).max(1000)).min(1),
  objective: z.string().min(1).max(4000),
  users: z.array(z.string().min(1).max(1000)).min(1),
  jobs: z.array(z.string().min(1).max(1000)).min(1),
  inScope: z.array(z.string().min(1).max(1000)).min(1),
  outOfScope: z.array(z.string().min(1).max(1000)).min(1),
  constraints: z.array(z.string().min(1).max(1000)),
  successSignals: z.array(z.string().min(1).max(1000)).min(1),
  assumptions: z.array(z.string().min(1).max(1000)),
  risks: z.array(z.string().min(1).max(1000)),
  openQuestions: z.array(z.string().min(1).max(1000)),
});
export type IntentCard = z.infer<typeof IntentCardSchema>;

export const SubmitIntentCardInputSchema = IntentCardSchema;
export type SubmitIntentCardInput = z.infer<typeof SubmitIntentCardInputSchema>;

export const IntentParticipantSchema = IntentAuthorSchema.extend({
  role: z.enum(['owner', 'participant']),
});
export type IntentParticipant = z.infer<typeof IntentParticipantSchema>;

export const IntentDetailSchema = z.object({
  intent: IntentSchema,
  card: IntentCardSchema.nullable(),
  participants: z.array(IntentParticipantSchema),
  openEscalations: z.array(EscalationSchema),
});
export type IntentDetail = z.infer<typeof IntentDetailSchema>;

export const IntentAnswerResultSchema = z.object({
  escalation: EscalationSchema,
  decision: DecisionSchema,
});
export type IntentAnswerResult = z.infer<typeof IntentAnswerResultSchema>;
