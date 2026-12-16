import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import {
  ContextRoleSchema,
  DodResultSchema,
  EvidenceSchema,
  IntentOverviewSchema,
  IntentSummaryListSchema,
  IntentSummarySchema,
  MeContextProjectSchema,
  MeContextSchema,
  MeSchema,
  RenameRunnerInputSchema,
  RunnerDetailSchema,
  RunnerSummaryListSchema,
  RunnerSummarySchema,
  SearchQuerySchema,
  SearchResponseSchema,
  SpecVersionListSchema,
  TodaySchema,
  UpdateMeInputSchema,
  VerifyReportSchema,
} from '../src/index.js';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const PROJECT_ID = '00000000-0000-4000-8000-000000000002';
const INTENT_ID = '00000000-0000-4000-8000-000000000003';
const RUNNER_ID = '00000000-0000-4000-8000-000000000004';
const JOB_ID = '00000000-0000-4000-8000-000000000005';
const STAGE_ID = '00000000-0000-4000-8000-000000000006';
const WORKSPACE_ID = '00000000-0000-4000-8000-000000000007';
const ESCALATION_ID = '00000000-0000-4000-8000-000000000007';
const SPEC_ID = '00000000-0000-4000-8000-000000000008';
const CREATED_AT = '2026-11-27T22:30:00.000Z';
const SHA256 = 'a'.repeat(64);

const me = {
  id: USER_ID,
  email: 'member@example.com',
  name: 'Member',
  avatarUrl: null,
  locale: 'en',
  isAdmin: false,
  theme: 'dark',
  density: 'comfortable',
  timezone: 'Europe/Berlin',
  activeProject: 'alpha',
  activeWorkspace: 'default',
};

const projectRef = { id: PROJECT_ID, key: 'alpha', name: 'Alpha' };

const meContext = {
  user: me,
  workspaces: [{ key: 'default', name: 'Пространство', role: 'owner', projectCount: 1 }],
  activeWorkspace: { key: 'default', name: 'Пространство', role: 'owner', projectCount: 1 },
  activeProject: { id: PROJECT_ID, key: 'alpha', name: 'Alpha', role: 'owner' },
  projects: [
    {
      id: PROJECT_ID,
      key: 'alpha',
      name: 'Alpha',
      role: 'owner',
      counts: { intents: 5, openIntents: 2, members: 2, runners: 3, openEscalations: 1 },
      lastActivityAt: '2026-11-27T22:29:00.000Z',
      health: {
        state: 'building',
        onlineRunners: 3,
        totalRunners: 3,
        activeJobs: 1,
        failedChecks: 0,
      },
    },
  ],
};

const activeJob = {
  id: JOB_ID,
  intentId: INTENT_ID,
  intentTitle: 'Alpha rollout',
  stage: 'build',
  status: 'running',
  startedAt: '2026-11-27T22:28:00.000Z',
};

const intentSummary = {
  id: INTENT_ID,
  workspaceId: WORKSPACE_ID,
  workspaceKey: 'default',
  project: projectRef,
  projects: [projectRef],
  title: 'Alpha rollout',
  status: 'awaiting_acceptance',
  priority: 'high',
  author: { userId: USER_ID, name: 'Member', avatarUrl: null },
  stage: { kind: 'build', status: 'running' },
  runner: { id: RUNNER_ID, name: 'runner-a' },
  activeSince: '2026-11-27T22:28:00.000Z',
  elapsedMs: 120000,
  findings: { open: 2, blocking: 1 },
  diff: { files: 1, additions: 12, deletions: 3 },
  branch: 'feat/runner',
  commit: 'abc1234',
  prUrl: 'https://github.com/acme/alpha/pull/7',
  createdAt: '2026-11-22T22:30:00.000Z',
  acceptedAt: null,
  pausedAt: null,
};

const runner = {
  id: RUNNER_ID,
  name: 'runner-a',
  ownerUserId: USER_ID,
  os: 'linux',
  arch: 'x86_64',
  version: '1.0.0',
  capabilities: ['docker'],
  adapters: [{ id: 'dsh', label: 'DSH' }],
  maxConcurrentJobs: 4,
  cpuCores: 8,
  cpuLoadPercent: 42,
  memoryUsedBytes: 8589934592,
  memoryTotalBytes: 17179869184,
  status: 'online',
  lastSeenAt: '2026-11-27T22:29:57.000Z',
  batchPausedAt: null,
  revokedAt: null,
  pinnedVersion: null,
  autoUpdate: true,
  latestVersion: '1.0.0',
  updateAvailable: false,
  lastUpdate: null,
};

const runnerSummary = {
  ...runner,
  ownerName: 'Anton',
  projectKeys: ['alpha'],
  staleProjectKeys: [],
  activeJob,
};

const escalation = {
  id: ESCALATION_ID,
  intentId: INTENT_ID,
  batchId: ESCALATION_ID,
  kind: 'decision',
  stage: 'intake',
  question: 'Which runtime?',
  context: 'No existing stack',
  options: [
    { id: 'option-0', label: 'Node' },
    { id: 'option-1', label: 'Rust' },
  ],
  recommendation: null,
  defaultOption: 'option-0',
  expiresAt: null,
  status: 'open',
  answerOption: null,
  answerNote: null,
  answeredBy: null,
  answeredAt: null,
  decisionId: null,
  intentTitle: 'Alpha rollout',
};

const weekDays = [
  { date: '2026-11-21', accepted: 0 },
  { date: '2026-11-22', accepted: 0 },
  { date: '2026-11-23', accepted: 0 },
  { date: '2026-11-24', accepted: 0 },
  { date: '2026-11-25', accepted: 0 },
  { date: '2026-11-26', accepted: 0 },
  { date: '2026-11-27', accepted: 2 },
];

const today = {
  project: { id: PROJECT_ID, key: 'alpha', name: 'Alpha', role: 'owner' },
  requiresYou: { escalations: [escalation], awaitingAcceptance: [intentSummary] },
  inMotion: [intentSummary],
  runners: [runnerSummary],
  week: { days: weekDays, total: 2 },
};

const intent = {
  id: INTENT_ID,
  workspaceId: WORKSPACE_ID,
  workspaceKey: 'default',
  projectId: PROJECT_ID,
  projects: [projectRef],
  title: 'Alpha rollout',
  statement: 'Roll out alpha',
  status: 'awaiting_acceptance',
  priority: 'high',
  workflowId: null,
  createdBy: USER_ID,
  createdAt: '2026-11-22T22:30:00.000Z',
  acceptedAt: null,
  pausedAt: null,
};

const stage = {
  id: STAGE_ID,
  intentId: INTENT_ID,
  kind: 'build',
  status: 'running',
  attempt: 1,
  startedAt: '2026-11-27T22:25:00.000Z',
  finishedAt: null,
  error: null,
};

const intentOverview = {
  intent,
  workspaceId: WORKSPACE_ID,
  workspaceKey: 'default',
  project: projectRef,
  projects: [projectRef],
  stages: [stage],
  activeJob,
  lastEvent: {
    type: 'job.updated',
    at: '2026-11-27T22:28:00.000Z',
    id: JOB_ID,
    stage: 'build',
    status: 'running',
  },
  next: { kind: 'accept' },
};

const runnerDetail = {
  runner,
  ownerName: 'Anton',
  projectKeys: ['alpha'],
  staleProjectKeys: [],
  activeJob,
  lastJob: null,
  heartbeat: { lastSeenAt: '2026-11-27T22:29:57.000Z', ageMs: 3000 },
  branch: 'feat/runner',
  commit: 'abc1234',
  prUrl: 'https://github.com/acme/alpha/pull/7',
  diff: { files: 1, additions: 12, deletions: 3 },
};

const specVersions = {
  items: [
    {
      id: SPEC_ID,
      intentId: INTENT_ID,
      version: 2,
      status: 'approved',
      sha256: SHA256,
      createdAt: CREATED_AT,
      requirements: 2,
      dodRows: 2,
    },
  ],
};

const searchHit = {
  id: PROJECT_ID,
  kind: 'project',
  workspaceId: WORKSPACE_ID,
  projectKeys: ['alpha'],
  title: 'Alpha',
  subtitle: null,
  projectKey: 'alpha',
  score: 0.9,
};

const searchResponse = {
  query: 'Alp',
  projects: [searchHit],
  intents: [],
  runners: [],
  memory: [],
  total: 1,
};

const verifyReport = {
  gates: [{ criterion: 'tests', status: 'pass', durationMs: 1200 }],
  claims: [],
  dodRows: [{ dodRowId: ESCALATION_ID, status: 'pass', outputSha256: SHA256 }],
};

const evidence = {
  decisions: [],
  findings: [],
  verdicts: [],
  stages: [],
  jobs: [],
  gates: [],
  metrics: {
    durationMs: null,
    humanWaitMs: 0,
    attempts: 0,
    inputTokens: 0,
    outputTokens: 0,
    findingsByClass: {
      ambiguous: 0,
      'missing-evidence': 0,
      contradiction: 0,
      unprovable: 0,
      'stale-doc': 0,
      scope: 0,
    },
    gates: { pass: 0, fail: 0, skipped: 0 },
  },
  acceptance: null,
  research: null,
};

describe('read-model contracts', () => {
  it('parses every read-model contract and rejects a missing field', () => {
    const accepts: ReadonlyArray<readonly [string, ZodType, unknown]> = [
      ['MeSchema', MeSchema, me],
      ['MeContextSchema', MeContextSchema, meContext],
      ['IntentSummarySchema', IntentSummarySchema, intentSummary],
      ['IntentSummaryListSchema', IntentSummaryListSchema, { items: [intentSummary], nextCursor: null }],
      ['TodaySchema', TodaySchema, today],
      ['IntentOverviewSchema', IntentOverviewSchema, intentOverview],
      ['RunnerSummarySchema', RunnerSummarySchema, runnerSummary],
      ['RunnerSummaryListSchema', RunnerSummaryListSchema, { items: [runnerSummary], nextCursor: null }],
      ['RunnerDetailSchema', RunnerDetailSchema, runnerDetail],
      ['RenameRunnerInputSchema', RenameRunnerInputSchema, { name: 'renamed-runner' }],
      ['UpdateMeInputSchema', UpdateMeInputSchema, { theme: 'system', density: 'compact' }],
      ['SpecVersionListSchema', SpecVersionListSchema, specVersions],
      ['SearchQuerySchema', SearchQuerySchema, { q: 'Alp' }],
      ['SearchResponseSchema', SearchResponseSchema, searchResponse],
      ['VerifyReportSchema', VerifyReportSchema, verifyReport],
      ['EvidenceSchema', EvidenceSchema, evidence],
    ];

    for (const [name, schema, fixture] of accepts) {
      expect(schema.safeParse(fixture).success, name).toBe(true);
    }

    const rejects: ReadonlyArray<readonly [string, ZodType, unknown]> = [
      ['UpdateMeInput', UpdateMeInputSchema, {}],
      ['DodResult', DodResultSchema, { status: 'pass' }],
      ['MeContextProject', MeContextProjectSchema, { id: PROJECT_ID, key: 'alpha', name: 'Alpha', role: 'owner' }],
      ['RunnerSummary', RunnerSummarySchema, { ...runner, activeJob: null }],
      ['SearchQuery', SearchQuerySchema, { q: 'A' }],
    ];

    for (const [name, schema, fixture] of rejects) {
      expect(schema.safeParse(fixture).success, name).toBe(false);
    }

    expect(MeSchema.safeParse({ ...me, density: 'wide' }).success).toBe(false);
    expect(UpdateMeInputSchema.safeParse({ density: 'wide' }).success).toBe(false);
    expect(UpdateMeInputSchema.parse({ density: 'compact' })).toEqual({ density: 'compact' });

    expect(SearchQuerySchema.parse({ q: '  Alp  ' })).toEqual({ q: 'Alp', limit: 50 });
    expect(IntentSummarySchema.parse(intentSummary).elapsedMs).toBe(120000);
    expect(TodaySchema.parse(today).week.days).toHaveLength(7);
    expect(VerifyReportSchema.parse({ gates: [] }).dodRows).toEqual([]);

    const dodResult = DodResultSchema.parse({ dodRowId: ESCALATION_ID, status: 'pass', testRef: 'x' });
    expect(dodResult).toEqual({ dodRowId: ESCALATION_ID, status: 'pass' });
    expect('testRef' in dodResult).toBe(false);

    expect(EvidenceSchema.parse(evidence).acceptance).toBeNull();
  });

  it('ContextRoleSchema excludes the admin project role', () => {
    expect(ContextRoleSchema.options).toEqual(['owner', 'editor', 'viewer']);
    expect(ContextRoleSchema.safeParse('admin').success).toBe(false);
  });
});
