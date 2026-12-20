import { z } from 'zod';
import { CatalogSlugSchema, IdSchema, IsoDateSchema } from './common.js';

export const JobStatusSchema = z.enum([
  'queued',
  'offered',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'expired',
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const StageKindSchema = z.enum([
  'intake',
  'spec',
  'spec_critic',
  'plan',
  'build',
  'review',
  'verify',
  'accept',
  'discuss',
  'research',
  'reproduce',
  'tests',
  'docs',
]);
export type StageKind = z.infer<typeof StageKindSchema>;

export const StageStatusSchema = z.enum([
  'pending',
  'running',
  'succeeded',
  'failed',
  'blocked',
  'cancelled',
]);
export type StageStatus = z.infer<typeof StageStatusSchema>;

export const JobLimitsSchema = z.object({
  timeoutSeconds: z.number().int().min(1).max(86_400).default(3600),
});
export type JobLimits = z.infer<typeof JobLimitsSchema>;

export const AgentRefSchema = z.object({
  slug: CatalogSlugSchema,
  title: z.string().min(1).max(120),
});
export type AgentRef = z.infer<typeof AgentRefSchema>;

export const SkillMaterialSchema = z.object({
  slug: CatalogSlugSchema,
  title: z.string().min(1).max(200),
  description: z.string().max(200),
  body: z.string().max(8192),
});
export type SkillMaterial = z.infer<typeof SkillMaterialSchema>;

export const SkillCatalogueSchema = z
  .array(SkillMaterialSchema)
  .max(20)
  .refine(
    (skills) => new Set(skills.map((skill) => skill.slug)).size === skills.length,
    'skill slugs must be unique',
  )
  .refine(
    (skills) => skills.reduce((sum, skill) => sum + skill.body.length, 0) <= 48 * 1024,
    'skill bodies must stay under 48 KB',
  );
export type SkillCatalogue = z.infer<typeof SkillCatalogueSchema>;

// A job with `shared` isolation works directly on the intent branch, as every job did before
// parallel build tasks existed. `task` isolation gives the job its own branch and worktree off
// the intent branch and merges it back when the job succeeds; the centre marks it on every stage
// job it creates, and the runner falls back to `shared` when the field is absent so an old centre
// keeps working with a new runner.
export const JobIsolationSchema = z.enum(['shared', 'task']);
export type JobIsolation = z.infer<typeof JobIsolationSchema>;

// How an isolated job builds its worktree. `fresh` resets the task branch to the intent branch
// tip, which is what the first stage of a task pipeline wants. `resume` keeps the branch the
// previous stage committed to and attaches the worktree to it, so a build continues into its
// verify without losing the unmerged work.
export const JobWorktreeModeSchema = z.enum(['fresh', 'resume']);
export type JobWorktreeMode = z.infer<typeof JobWorktreeModeSchema>;

export const JobPayloadSchema = z.object({
  kind: StageKindSchema,
  prompt: z.string().min(1),
  context: z.string().default(''),
  limits: JobLimitsSchema.default({ timeoutSeconds: 3600 }),
  taskId: z.string().min(1).max(64).optional(),
  taskLabel: z.string().min(1).max(64).optional(),
  isolation: JobIsolationSchema.optional(),
  // `false` keeps the job's branch unmerged for the next stage of its task pipeline; the default
  // is `true`, so an old centre keeps the merge-on-success behaviour.
  mergeOnSuccess: z.boolean().optional(),
  worktreeMode: JobWorktreeModeSchema.optional(),
  // The intent verify job brings the integration branch up to the workspace base before it runs,
  // so the full suite proves the merged work against the base it will land on.
  syncBase: z.boolean().optional(),
  // Plan task id-to-paths ownership, carried on the intent verify job so the runner can name the
  // owning task when it rejects a non-mechanical edit.
  planTasks: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        paths: z.array(z.string().min(1)).default([]),
      }),
    )
    .optional(),
  dependsOn: z.array(z.string().min(1).max(64)).default([]),
  gateCriteria: z.array(z.string().min(1).max(100)).default([]),
  agent: AgentRefSchema.optional(),
  skills: SkillCatalogueSchema.optional(),
  replyToMessageId: IdSchema.optional(),
  projectId: IdSchema.optional(),
});
export type JobPayload = z.infer<typeof JobPayloadSchema>;

export const StageSchema = z.object({
  id: IdSchema,
  intentId: IdSchema,
  kind: StageKindSchema,
  status: StageStatusSchema,
  attempt: z.number().int().min(0),
  startedAt: IsoDateSchema.nullable(),
  finishedAt: IsoDateSchema.nullable(),
  error: z.string().nullable(),
});
export type Stage = z.infer<typeof StageSchema>;

export const JobSchema = z.object({
  id: IdSchema,
  intentId: IdSchema,
  stageId: IdSchema.nullable(),
  runnerId: IdSchema.nullable(),
  runtime: z.string(),
  status: JobStatusSchema,
  payload: z.record(z.string(), z.unknown()),
  result: z.record(z.string(), z.unknown()).nullable(),
  leaseUntil: IsoDateSchema.nullable(),
  attempt: z.number().int().min(0),
  createdAt: IsoDateSchema,
  startedAt: IsoDateSchema.nullable(),
  finishedAt: IsoDateSchema.nullable(),
});
export type Job = z.infer<typeof JobSchema>;

export const JobListSchema = z.object({
  items: z.array(JobSchema),
  nextCursor: z.string().nullable(),
});
export type JobList = z.infer<typeof JobListSchema>;
