import { z } from 'zod';
import { IdSchema } from './common.js';
import { DecisionSchema } from './decision.js';
import { FindingClassSchema, FindingSchema, VerdictSchema } from './finding.js';
import { JobSchema, StageSchema } from './job.js';
import { RequirementSchema } from './spec.js';
import { GateStatusSchema } from './verify.js';

export const IntentMetricsSchema = z.object({
  durationMs: z.number().int().min(0).nullable(),
  humanWaitMs: z.number().int().min(0),
  attempts: z.number().int().min(0),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  findingsByClass: z.record(FindingClassSchema, z.number().int().min(0)),
  gates: z.object({
    pass: z.number().int().min(0),
    fail: z.number().int().min(0),
    skipped: z.number().int().min(0),
  }),
});
export type IntentMetrics = z.infer<typeof IntentMetricsSchema>;

export const AcceptanceDodRowSchema = z.object({
  id: IdSchema,
  requirementId: IdSchema,
  acId: z.string(),
  testRef: z.string().nullable(),
  probe: z.string().nullable(),
  status: z.enum(['pending', 'pass', 'fail']),
  projectIds: z.array(IdSchema).default([]),
  projectKeys: z.array(z.string().min(1)).default([]),
});
export type AcceptanceDodRow = z.infer<typeof AcceptanceDodRowSchema>;

export const AcceptanceProjectTaskSchema = z.object({
  taskId: z.string(),
  title: z.string(),
  verify: z.enum(['passed', 'failed', 'waiting', 'not_required']),
});
export type AcceptanceProjectTask = z.infer<typeof AcceptanceProjectTaskSchema>;

export const AcceptanceProjectCheckSchema = z.object({
  projectId: IdSchema,
  projectKey: z.string(),
  projectName: z.string(),
  state: z.enum(['passed', 'waiting', 'failed']),
  reason: z.enum(['no_runner', 'verify_pending', 'verify_failed']).nullable(),
  tasks: z.array(AcceptanceProjectTaskSchema),
});
export type AcceptanceProjectCheck = z.infer<typeof AcceptanceProjectCheckSchema>;

export const AcceptanceSchema = z.object({
  spec: z.object({
    id: IdSchema,
    version: z.number().int().min(1),
  }),
  requirements: z.array(RequirementSchema),
  dodRows: z.array(AcceptanceDodRowSchema),
  met: z.number().int().min(0),
  total: z.number().int().min(0),
  projects: z.array(AcceptanceProjectCheckSchema),
});
export type Acceptance = z.infer<typeof AcceptanceSchema>;

export const ResearchReportPathSchema = z
  .string()
  .regex(/^docs\/research\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/);
export type ResearchReportPath = z.infer<typeof ResearchReportPathSchema>;

export const ResearchAcceptanceSchema = z.object({
  summary: z.string().min(1).max(4096),
  reportPath: ResearchReportPathSchema,
  files: z.array(z.string()),
  branch: z.string().nullable(),
  commit: z.string().nullable(),
  prUrl: z.string().nullable(),
});
export type ResearchAcceptance = z.infer<typeof ResearchAcceptanceSchema>;

export const EvidenceSchema = z.object({
  decisions: z.array(DecisionSchema),
  findings: z.array(FindingSchema),
  verdicts: z.array(VerdictSchema),
  stages: z.array(StageSchema),
  jobs: z.array(JobSchema),
  gates: z.array(GateStatusSchema),
  metrics: IntentMetricsSchema,
  acceptance: AcceptanceSchema.nullable(),
  research: ResearchAcceptanceSchema.nullable(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;
