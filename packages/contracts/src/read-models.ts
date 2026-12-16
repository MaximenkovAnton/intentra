import { z } from 'zod';
import { MeSchema } from './auth.js';
import { IdSchema, IsoDateSchema, ProjectKeySchema } from './common.js';
import { EscalationSchema } from './escalation.js';
import {
  IntentAuthorSchema,
  IntentPrioritySchema,
  IntentSchema,
  IntentStatusSchema,
} from './intent.js';
import { JobStatusSchema, StageKindSchema, StageSchema, StageStatusSchema } from './job.js';
import { ProjectRoleSchema } from './member.js';
import { ProjectHealthSchema, ProjectRefSchema } from './project.js';
import { RunnerSchema } from './runner.js';
import { WorkspaceKeySchema, WorkspaceRefSchema } from './workspace.js';

export { ProjectRefSchema, type ProjectRef } from './project.js';

export const ContextRoleSchema = ProjectRoleSchema;
export type ContextRole = z.infer<typeof ContextRoleSchema>;

const ContextProjectRefSchema = ProjectRefSchema.extend({
  role: ContextRoleSchema,
});

export const MeContextProjectSchema = z.object({
  id: IdSchema,
  key: ProjectKeySchema,
  name: z.string(),
  role: ContextRoleSchema,
  counts: z.object({
    intents: z.number().int().min(0),
    openIntents: z.number().int().min(0),
    members: z.number().int().min(0),
    runners: z.number().int().min(0),
    openEscalations: z.number().int().min(0),
  }),
  lastActivityAt: IsoDateSchema,
  health: ProjectHealthSchema,
});
export type MeContextProject = z.infer<typeof MeContextProjectSchema>;

export const MeContextSchema = z.object({
  user: MeSchema,
  workspaces: z.array(WorkspaceRefSchema),
  activeWorkspace: WorkspaceRefSchema.nullable(),
  activeProject: ContextProjectRefSchema.nullable(),
  projects: z.array(MeContextProjectSchema),
});
export type MeContext = z.infer<typeof MeContextSchema>;

export const DiffSummarySchema = z.object({
  files: z.number().int().min(0),
  additions: z.number().int().min(0),
  deletions: z.number().int().min(0),
});
export type DiffSummary = z.infer<typeof DiffSummarySchema>;

export const ActiveJobRefSchema = z.object({
  id: IdSchema,
  intentId: IdSchema,
  intentTitle: z.string(),
  stage: StageKindSchema.nullable(),
  status: JobStatusSchema,
  startedAt: IsoDateSchema.nullable(),
});
export type ActiveJobRef = z.infer<typeof ActiveJobRefSchema>;

const IntentStageSummarySchema = z.object({
  kind: StageKindSchema,
  status: StageStatusSchema,
});

const IntentRunnerRefSchema = z.object({
  id: IdSchema,
  name: z.string(),
});

const FindingsSummarySchema = z.object({
  open: z.number().int().min(0),
  blocking: z.number().int().min(0),
});

export const IntentSummarySchema = z.object({
  id: IdSchema,
  workspaceId: IdSchema,
  workspaceKey: WorkspaceKeySchema,
  project: ProjectRefSchema.nullable(),
  projects: z.array(ProjectRefSchema),
  title: z.string(),
  status: IntentStatusSchema,
  priority: IntentPrioritySchema,
  author: IntentAuthorSchema,
  stage: IntentStageSummarySchema.nullable(),
  runner: IntentRunnerRefSchema.nullable(),
  activeSince: IsoDateSchema,
  elapsedMs: z.number().int().min(0),
  findings: FindingsSummarySchema,
  diff: DiffSummarySchema,
  branch: z.string().nullable(),
  commit: z.string().nullable(),
  prUrl: z.string().nullable(),
  createdAt: IsoDateSchema,
  acceptedAt: IsoDateSchema.nullable(),
  pausedAt: IsoDateSchema.nullable(),
});
export type IntentSummary = z.infer<typeof IntentSummarySchema>;

export const IntentSummaryListSchema = z.object({
  items: z.array(IntentSummarySchema),
  nextCursor: z.string().nullable(),
});
export type IntentSummaryList = z.infer<typeof IntentSummaryListSchema>;

export const RunnerSummarySchema = RunnerSchema.extend({
  ownerName: z.string(),
  projectKeys: z.array(ProjectKeySchema),
  staleProjectKeys: z.array(ProjectKeySchema),
  activeJob: ActiveJobRefSchema.nullable(),
});
export type RunnerSummary = z.infer<typeof RunnerSummarySchema>;

export const RunnerSummaryListSchema = z.object({
  items: z.array(RunnerSummarySchema),
  nextCursor: z.string().nullable(),
});
export type RunnerSummaryList = z.infer<typeof RunnerSummaryListSchema>;

export const RunnerDetailSchema = z.object({
  runner: RunnerSchema,
  ownerName: z.string(),
  projectKeys: z.array(ProjectKeySchema),
  staleProjectKeys: z.array(ProjectKeySchema),
  activeJob: ActiveJobRefSchema.nullable(),
  lastJob: ActiveJobRefSchema.nullable(),
  heartbeat: z.object({
    lastSeenAt: IsoDateSchema.nullable(),
    ageMs: z.number().int().nullable(),
  }),
  branch: z.string().nullable(),
  commit: z.string().nullable(),
  prUrl: z.string().nullable(),
  diff: DiffSummarySchema,
});
export type RunnerDetail = z.infer<typeof RunnerDetailSchema>;

export const TodayEscalationSchema = EscalationSchema.extend({
  intentTitle: z.string(),
});
export type TodayEscalation = z.infer<typeof TodayEscalationSchema>;

export const WeekPointSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accepted: z.number().int().min(0),
});
export type WeekPoint = z.infer<typeof WeekPointSchema>;

export const TodaySchema = z.object({
  project: ContextProjectRefSchema.nullable(),
  requiresYou: z.object({
    escalations: z.array(TodayEscalationSchema).max(50),
    awaitingAcceptance: z.array(IntentSummarySchema).max(20),
  }),
  inMotion: z.array(IntentSummarySchema).max(20),
  runners: z.array(RunnerSummarySchema).max(20),
  week: z.object({
    days: z.array(WeekPointSchema).length(7),
    total: z.number().int().min(0),
  }),
});
export type Today = z.infer<typeof TodaySchema>;

export const LastEventSchema = z.object({
  type: z.enum(['job.updated', 'stage.updated', 'escalation.created', 'escalation.answered']),
  at: IsoDateSchema,
  id: IdSchema,
  stage: StageKindSchema.nullable(),
  status: z.string().nullable(),
});
export type LastEvent = z.infer<typeof LastEventSchema>;

export const IntentOverviewSchema = z.object({
  intent: IntentSchema,
  workspaceId: IdSchema,
  workspaceKey: WorkspaceKeySchema,
  project: ProjectRefSchema.nullable(),
  projects: z.array(ProjectRefSchema),
  stages: z.array(StageSchema),
  activeJob: ActiveJobRefSchema.nullable(),
  lastEvent: LastEventSchema.nullable(),
  next: z
    .object({
      kind: StageKindSchema,
    })
    .nullable(),
});
export type IntentOverview = z.infer<typeof IntentOverviewSchema>;

export const SearchHitSchema = z.object({
  id: IdSchema,
  kind: z.enum(['project', 'intent', 'runner', 'memory']),
  workspaceId: IdSchema.nullable(),
  projectKeys: z.array(ProjectKeySchema),
  title: z.string(),
  subtitle: z.string().nullable(),
  projectKey: ProjectKeySchema.nullable(),
  score: z.number().min(0).max(1),
});
export type SearchHit = z.infer<typeof SearchHitSchema>;

export const SearchResponseSchema = z.object({
  query: z.string(),
  projects: z.array(SearchHitSchema),
  intents: z.array(SearchHitSchema),
  runners: z.array(SearchHitSchema),
  memory: z.array(SearchHitSchema),
  total: z.number().int().min(0),
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

export const SearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(200),
  limit: z.coerce.number().int().min(1).max(50).default(50),
  workspace: WorkspaceKeySchema.optional(),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;
