import { z } from 'zod';
import { IdSchema, IsoDateSchema } from './common.js';
import { IntentSchema, IntentStatusSchema } from './intent.js';
import { StageKindSchema, StageStatusSchema } from './job.js';
import { MemoryCodeRefSchema, MemoryProbeSchema } from './memory.js';

export const ProjectSourceModeSchema = z.enum(['whole', 'paths', 'empty']);
export type ProjectSourceMode = z.infer<typeof ProjectSourceModeSchema>;

export const ProjectSourcesSchema = z.object({
  mode: ProjectSourceModeSchema,
  paths: z.array(z.string()),
});
export type ProjectSources = z.infer<typeof ProjectSourcesSchema>;

const isParentSegment = (path: string): boolean => path.split('/').includes('..');
const hasControlCharacter = (path: string): boolean => {
  for (const character of path) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
};

export const SourcePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((path) => !path.startsWith('/'), 'a source path is relative')
  .refine((path) => !path.includes('\\'), 'a source path uses forward slashes')
  .refine((path) => !isParentSegment(path), 'a source path has no parent-directory segment')
  .refine((path) => !hasControlCharacter(path), 'a source path has no control characters');
export type SourcePath = z.infer<typeof SourcePathSchema>;

export const UpdateProjectSourcesInputSchema = z.object({
  paths: z.array(SourcePathSchema).max(200).nullable(),
});
export type UpdateProjectSourcesInput = z.infer<typeof UpdateProjectSourcesInputSchema>;

export const StudyClaimDraftSchema = z.object({
  key: z.string().min(1).max(200),
  statement: z.string().min(1).max(8000),
  probe: MemoryProbeSchema,
  expected: z.string().min(1).max(2000),
  codeRef: MemoryCodeRefSchema,
});
export type StudyClaimDraft = z.infer<typeof StudyClaimDraftSchema>;

export const StudyResultSchema = z.object({
  summary: z.string().min(1).max(4096),
  claims: z.array(StudyClaimDraftSchema).max(200),
  missingPaths: z.array(SourcePathSchema).max(500),
  reason: z.string().min(1).max(2000).optional(),
});
export type StudyResult = z.infer<typeof StudyResultSchema>;

export const StudyRunStateSchema = z.enum([
  'none',
  'waiting_runner',
  'researching',
  'reviewing',
  'awaiting_acceptance',
  'accepted',
  'rejected',
  'failed',
]);
export type StudyRunState = z.infer<typeof StudyRunStateSchema>;

export const StudyRunStageSchema = z.object({
  kind: StageKindSchema,
  status: StageStatusSchema,
});
export type StudyRunStage = z.infer<typeof StudyRunStageSchema>;

export const StudyRunSchema = z.object({
  intentId: IdSchema.nullable(),
  intentStatus: IntentStatusSchema.nullable(),
  state: StudyRunStateSchema,
  stage: StudyRunStageSchema.nullable(),
  reason: z.string().max(2000).nullable(),
  updatedAt: IsoDateSchema.nullable(),
});
export type StudyRun = z.infer<typeof StudyRunSchema>;

export const StudyRefreshBlockerSchema = z.enum(['no_runner', 'no_source', 'study_running']);
export type StudyRefreshBlocker = z.infer<typeof StudyRefreshBlockerSchema>;

export const StudyOverviewSchema = z.object({
  run: StudyRunSchema,
  sources: ProjectSourcesSchema,
  runnerOnline: z.boolean(),
  canRefresh: z.boolean(),
  refreshBlockedBy: z.array(StudyRefreshBlockerSchema),
});
export type StudyOverview = z.infer<typeof StudyOverviewSchema>;

export const StudyRefreshResultSchema = z.object({
  intent: IntentSchema,
  overview: StudyOverviewSchema,
});
export type StudyRefreshResult = z.infer<typeof StudyRefreshResultSchema>;
