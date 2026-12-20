import { describe, expect, it } from 'vitest';
import {
  AddMemberInputSchema,
  AnswerEscalationInputSchema,
  AnswerIntentInputSchema,
  CreateIntentInputSchema,
  CreateProjectInputSchema,
  DodRowSchema,
  ErrorCodeSchema,
  EscalationSchema,
  GateStatusSchema,
  INTENT_PRIORITY_RANK,
  IntentDetailSchema,
  IntentMessageSchema,
  IntentPrioritySchema,
  IntentSchema,
  IntentStatusSchema,
  JobPayloadSchema,
  RegisterRunnerInputSchema,
  RequirementSchema,
  ResearchAcceptanceSchema,
  UpdateProjectInputSchema,
} from '../src/index.js';

describe('project contracts', () => {
  const cases = [
    { key: 'intentra', valid: true },
    { key: 'a', valid: false },
    { key: 'Intentra', valid: false },
    { key: 'intentra_1', valid: false },
    { key: 'intentra-v1', valid: true },
  ];
  it.each(cases)('validates project key $key', ({ key, valid }) => {
    const input = { key, name: 'Intentra' };
    expect(CreateProjectInputSchema.safeParse(input).success).toBe(valid);
  });

  it('defaults the branch and rejects an empty patch', () => {
    const created = CreateProjectInputSchema.parse({ key: 'intentra', name: 'Intentra' });
    expect(created.defaultBranch).toBe('main');
    expect(UpdateProjectInputSchema.safeParse({}).success).toBe(false);
  });

  it('treats description and repoUrl as nullable when provided', () => {
    const parsed = CreateProjectInputSchema.parse({
      key: 'intentra',
      name: 'Intentra',
      description: null,
      repoUrl: null,
    });
    expect(parsed.description).toBeNull();
    expect(parsed.repoUrl).toBeNull();
  });
});

describe('error contracts', () => {
  it.each(ErrorCodeSchema.options)('accepts the documented code %s', (code) => {
    expect(ErrorCodeSchema.parse(code)).toBe(code);
  });

  it('rejects an undocumented code', () => {
    expect(ErrorCodeSchema.safeParse('TEAPOT').success).toBe(false);
  });
});

describe('member contracts', () => {
  it.each(['owner', 'editor', 'viewer'])('accepts role %s', (role) => {
    expect(AddMemberInputSchema.safeParse({ email: 'dev@example.com', role }).success).toBe(true);
  });

  it('rejects an unknown role and a malformed email', () => {
    expect(AddMemberInputSchema.safeParse({ email: 'dev@example.com', role: 'root' }).success).toBe(false);
    expect(AddMemberInputSchema.safeParse({ email: 'nope', role: 'viewer' }).success).toBe(false);
  });
});

describe('runner registration contract', () => {
  it('defaults capabilities and requires a token', () => {
    const parsed = RegisterRunnerInputSchema.parse({
      registrationToken: 'token',
      name: 'laptop',
      os: 'linux',
      arch: 'x86_64',
      version: '0.1.0',
    });
    expect(parsed.capabilities).toEqual([]);
    expect(RegisterRunnerInputSchema.safeParse({ registrationToken: '' }).success).toBe(false);
  });
});

describe('escalation contract', () => {
  const escalation = (count: number) => ({
    id: '00000000-0000-4000-8000-000000000001',
    intentId: '00000000-0000-4000-8000-000000000002',
    batchId: '00000000-0000-4000-8000-000000000001',
    kind: 'decision',
    stage: 'intake',
    question: 'Which runtime?',
    context: 'No existing stack',
    options: Array.from({ length: count }, (_, index) => ({
      id: `option-${index}`,
      label: `Option ${index}`,
    })),
    recommendation: null,
    defaultOption: 'option-0',
    expiresAt: null,
    status: 'open',
    answerOption: null,
    answerNote: null,
    answeredBy: null,
    answeredAt: null,
    decisionId: null,
  });

  it.each([
    { count: 1, valid: false },
    { count: 2, valid: true },
    { count: 4, valid: true },
    { count: 5, valid: false },
  ])('requires 2-4 options, got $count', ({ count, valid }) => {
    expect(EscalationSchema.safeParse(escalation(count)).success).toBe(valid);
  });
});

describe('job payload contract', () => {
  it('still parses a legacy payload without an agent or skills', () => {
    const parsed = JobPayloadSchema.parse({ kind: 'build', prompt: 'do the task' });
    expect(parsed.agent).toBeUndefined();
    expect(parsed.skills).toBeUndefined();
  });

  it('carries plan task paths for intent verify and keeps older payloads valid', () => {
    const parsed = JobPayloadSchema.parse({
      kind: 'verify',
      prompt: 'verify the merged branch',
      planTasks: [
        { id: 'api', paths: ['apps/api'] },
        { id: 'web', paths: ['apps/web'] },
      ],
    });
    expect(parsed.planTasks).toEqual([
      { id: 'api', paths: ['apps/api'] },
      { id: 'web', paths: ['apps/web'] },
    ]);
    const legacy = JobPayloadSchema.parse({ kind: 'verify', prompt: 'verify the merged branch' });
    expect(legacy.planTasks).toBeUndefined();
  });
});

describe('intent priority contract', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const intent = {
    id,
    workspaceId: id,
    workspaceKey: 'demo-ws',
    projectId: id,
    projects: [],
    title: 'Хранить интенты',
    statement: 'Нужно хранить интенты.',
    status: 'clarifying',
    priority: 'high',
    workflowId: null,
    createdBy: id,
    createdAt: '2026-01-01T00:00:00.000Z',
    acceptedAt: null,
    pausedAt: null,
  };

  it('accepts the four priority levels and rejects an unknown priority', () => {
    for (const level of ['low', 'normal', 'high', 'urgent'] as const) {
      expect(IntentPrioritySchema.parse(level)).toBe(level);
    }
    expect(IntentPrioritySchema.safeParse('critical').success).toBe(false);
  });

  it('maps every level to its documented rank', () => {
    expect(INTENT_PRIORITY_RANK).toEqual({ low: 0, normal: 1, high: 2, urgent: 3 });
  });

  it('defaults create input priority to normal and keeps an explicit level', () => {
    const base = { title: 'Хранить интенты', statement: 'Нужно хранить интенты.' };
    expect(CreateIntentInputSchema.parse(base).priority).toBe('normal');
    expect(CreateIntentInputSchema.parse({ ...base, priority: 'urgent' }).priority).toBe('urgent');
  });

  it('requires a priority on every intent', () => {
    expect(IntentSchema.parse(intent).priority).toBe('high');
    expect(IntentSchema.safeParse({ ...intent, priority: undefined }).success).toBe(false);
    expect(IntentSchema.safeParse({ ...intent, priority: 'critical' }).success).toBe(false);
  });
});

describe('intent pause contract', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const intent = {
    id,
    workspaceId: id,
    workspaceKey: 'demo-ws',
    projectId: id,
    projects: [],
    title: 'Хранить интенты',
    statement: 'Нужно хранить интенты.',
    status: 'building',
    priority: 'normal',
    workflowId: 'delivery',
    createdBy: id,
    createdAt: '2026-01-01T00:00:00.000Z',
    acceptedAt: null,
    pausedAt: null,
  };

  it('carries a nullable pause timestamp on every intent', () => {
    expect(IntentSchema.parse(intent).pausedAt).toBeNull();
    expect(IntentSchema.parse({ ...intent, pausedAt: '2026-12-08T10:00:00.000Z' }).pausedAt).toBe(
      '2026-12-08T10:00:00.000Z',
    );
    // The pause is a field of the intent, not an optional extra: a payload without it is invalid.
    expect(IntentSchema.safeParse({ ...intent, pausedAt: undefined }).success).toBe(false);
    expect(IntentSchema.safeParse({ ...intent, pausedAt: 'yesterday' }).success).toBe(false);
  });
});

describe('intent status contract', () => {
  it('keeps the documented states and rejects unknown ones', () => {
    expect(IntentStatusSchema.options).toContain('awaiting_acceptance');
    expect(IntentStatusSchema.safeParse('awaiting_acceptance').success).toBe(true);
    expect(IntentStatusSchema.safeParse('done').success).toBe(false);
  });
});

describe('front office contracts', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const intent = {
    id,
    workspaceId: id,
    workspaceKey: 'demo-ws',
    projectId: id,
    projects: [],
    title: 'Хранить интенты',
    statement: 'Нужно хранить интенты.',
    status: 'clarifying' as const,
    priority: 'high' as const,
    workflowId: null,
    createdBy: id,
    createdAt: '2026-01-01T00:00:00.000Z',
    acceptedAt: null,
    pausedAt: null,
  };

  it('carries the message author, the intent participants and the custom answer', () => {
    expect(Object.keys(IntentMessageSchema.shape)).toContain('author');
    expect(Object.keys(IntentDetailSchema.shape)).toContain('participants');

    const message = IntentMessageSchema.parse({
      id,
      intentId: id,
      role: 'user',
      body: 'привет',
      author: { userId: id, name: 'Ada Lovelace', avatarUrl: null },
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(message.author).toEqual({ userId: id, name: 'Ada Lovelace', avatarUrl: null });
    expect(
      IntentMessageSchema.parse({
        id,
        intentId: id,
        role: 'assistant',
        body: 'привет',
        author: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      }).author,
    ).toBeNull();

    const detail = IntentDetailSchema.parse({
      intent,
      card: null,
      participants: [
        { userId: id, name: 'Ada Lovelace', avatarUrl: null, role: 'owner' },
        { userId: '00000000-0000-4000-8000-000000000002', name: 'Grace Hopper', avatarUrl: null, role: 'participant' },
      ],
      openEscalations: [],
    });
    expect(detail.participants.map((participant) => participant.role)).toEqual([
      'owner',
      'participant',
    ]);
    expect(() =>
      IntentDetailSchema.parse({
        intent,
        card: null,
        participants: [{ userId: id, name: 'Ada', avatarUrl: null, role: 'observer' }],
        openEscalations: [],
      }),
    ).toThrow();

    for (const schema of [AnswerIntentInputSchema, AnswerEscalationInputSchema]) {
      expect(schema.safeParse({ escalationId: id, optionId: 'a' }).success).toBe(true);
      expect(schema.safeParse({ escalationId: id, customAnswer: 'SQLite с WAL' }).success).toBe(
        true,
      );
      expect(schema.safeParse({ escalationId: id }).success).toBe(false);
      expect(
        schema.safeParse({ escalationId: id, optionId: 'a', customAnswer: 'SQLite' }).success,
      ).toBe(false);
    }
    expect(AnswerIntentInputSchema.parse({ escalationId: id, customAnswer: '  SQLite  ' })).toEqual(
      { escalationId: id, customAnswer: 'SQLite' },
    );
    expect(
      AnswerIntentInputSchema.safeParse({ escalationId: id, customAnswer: '   ' }).success,
    ).toBe(false);
  });
});

describe('evidence contract', () => {
  const research = {
    summary: 'The catalog routes intents by card kind.',
    reportPath: 'docs/research/2026-12-04-intent-pipelines.md',
    files: ['docs/research/2026-12-04-intent-pipelines.md'],
    branch: 'intentra/orchestrator-pipelines',
    commit: 'abc1234',
    prUrl: 'https://github.com/ship/intentra/pull/7',
  };

  it('parses a research acceptance and rejects a report path outside docs/research', () => {
    const parsed = ResearchAcceptanceSchema.parse(research);
    expect(parsed.reportPath).toBe('docs/research/2026-12-04-intent-pipelines.md');
    expect(parsed.files).toEqual(['docs/research/2026-12-04-intent-pipelines.md']);
    expect(ResearchAcceptanceSchema.safeParse({ ...research, reportPath: 'notes/report.md' }).success).toBe(
      false,
    );
  });
});

describe('project fields on criteria and gates', () => {
  const id = '00000000-0000-4000-8000-000000000001';

  it('defaults criterion project arrays and keeps a shared criterion in every project', () => {
    const requirement = RequirementSchema.parse({
      id,
      specId: id,
      acId: 'AC-1',
      text: 'The intent is stored.',
      kind: 'functional',
      status: 'open',
    });
    expect(requirement.projectIds).toEqual([]);
    expect(requirement.projectKeys).toEqual([]);

    const shared = RequirementSchema.parse({
      ...requirement,
      projectIds: [id, '00000000-0000-4000-8000-000000000002'],
      projectKeys: ['alpha', 'beta'],
    });
    expect(shared.projectIds).toHaveLength(2);
    expect(shared.projectKeys).toEqual(['alpha', 'beta']);

    const dodRow = DodRowSchema.parse({
      id,
      requirementId: id,
      testRef: 'src/intents.test.ts',
      probe: 'pnpm test',
      status: 'pending',
    });
    expect(dodRow.projectIds).toEqual([]);
    expect(dodRow.projectKeys).toEqual([]);
  });

  it('keeps gate project fields optional for runner reports and accepts API enrichment', () => {
    const bare = GateStatusSchema.parse({ criterion: 'tests', status: 'pass', durationMs: 5 });
    expect(bare.projectId).toBeUndefined();
    expect(bare.projectKey).toBeUndefined();

    const enriched = GateStatusSchema.parse({
      criterion: 'tests',
      status: 'pass',
      durationMs: 5,
      projectId: id,
      projectKey: 'alpha',
    });
    expect(enriched.projectId).toBe(id);
    expect(enriched.projectKey).toBe('alpha');
  });
});
