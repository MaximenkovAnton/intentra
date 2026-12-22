import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { JobResult } from '../src/index.js';
import {
  AgentRefSchema,
  CenterToRunnerMessageSchema,
  JobOfferSchema,
  PROTOCOL_VERSION,
  RunnerToCenterMessageSchema,
  SkillCatalogueSchema,
} from '../src/index.js';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../../fixtures/runner/${name}`, import.meta.url)), 'utf8'));

describe('runner WS protocol', () => {
  it.each(['hello.json', 'heartbeat.json', 'job-accept.json', 'job-result.json', 'job-question.json'])(
    'parses the shared Rust runner fixture %s',
    (name) => {
      const parsed = RunnerToCenterMessageSchema.safeParse(fixture(name));
      expect(parsed.success).toBe(true);
    },
  );

  it.each(['job-offer.json', 'job-cancel.json', 'job-answer.json'])('parses the shared Rust center fixture %s', (name) => {
    const parsed = CenterToRunnerMessageSchema.safeParse(fixture(name));
    expect(parsed.success).toBe(true);
    if (name !== 'job-offer.json') return;
    const message = CenterToRunnerMessageSchema.parse(fixture(name));
    if (message.type !== 'job.offer') throw new Error('job-offer.json must be a job offer');
    const agent = AgentRefSchema.safeParse(message.payload.agent);
    expect(agent.success).toBe(true);
    if (agent.success) expect(agent.data).toEqual({ slug: 'rust-dev', title: 'Rust developer' });
    const skills = SkillCatalogueSchema.safeParse(message.payload.skills);
    expect(skills.success).toBe(true);
    if (skills.success)
      expect(skills.data).toEqual([
        {
          slug: 'rust-edition-2024',
          title: 'Rust edition 2024',
          description: 'Rust 2024 edition rules',
          body: 'BODY-SENTINEL',
        },
        {
          slug: 'testing',
          title: 'Testing',
          description: 'Unit and integration tests',
          body: 'TEST-SENTINEL',
        },
      ]);
  });

  it('stamps the hello fixture with the protocol version', () => {
    const message = RunnerToCenterMessageSchema.parse(fixture('hello.json'));
    expect(message.type).toBe('hello');
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it('parses a protocol-1 heartbeat without telemetry and a hello with it', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    const hello = RunnerToCenterMessageSchema.parse(fixture('hello.json'));
    if (hello.type !== 'hello') throw new Error('hello.json must parse as hello');
    expect(hello.maxConcurrentJobs).toBe(4);
    expect(hello.parallelJobs).toBe(true);
    expect(hello.cpuCores).toBe(8);
    const heartbeat = RunnerToCenterMessageSchema.parse(fixture('heartbeat.json'));
    if (heartbeat.type !== 'heartbeat') throw new Error('heartbeat.json must parse as heartbeat');
    expect(heartbeat.cpuLoadPercent).toBe(41);
    const old = RunnerToCenterMessageSchema.safeParse({
      type: 'heartbeat',
      activeJobs: 0,
      lastSeenAt: '2026-11-26T10:00:00.000Z',
    });
    expect(old.success).toBe(true);
    if (old.success && old.data.type === 'heartbeat') {
      expect(old.data.cpuLoadPercent).toBeUndefined();
    }
  });

  it('rejects an unknown message type', () => {
    expect(RunnerToCenterMessageSchema.safeParse({ type: 'shutdown' }).success).toBe(false);
  });

  const JOB_ID = '00000000-0000-4000-8000-000000000000';

  const JOB_MESSAGES: readonly (readonly [string, Record<string, unknown>])[] = [
    ['job.status', { type: 'job.status', seq: 1, jobId: JOB_ID, status: 'running' }],
    [
      'job.event',
      { type: 'job.event', seq: 2, jobId: JOB_ID, event: { type: 'usage', inputTokens: 10, outputTokens: 4 } },
    ],
    [
      'job.findings',
      {
        type: 'job.findings',
        seq: 3,
        jobId: JOB_ID,
        role: 'spec-critic',
        findings: [
          {
            acId: 'AC-1',
            class: 'ambiguous',
            severity: 'blocking',
            requirement: 'AC-1 is vague',
            evidence: 'the criterion says it works',
          },
        ],
      },
    ],
    ['job.verdict', { type: 'job.verdict', seq: 4, jobId: JOB_ID, role: 'review', decision: 'approve' }],
    ['job.spec', { type: 'job.spec', seq: 5, jobId: JOB_ID, bodyMd: '# Spec' }],
    [
      'job.diff_summary',
      {
        type: 'job.diff_summary',
        seq: 6,
        jobId: JOB_ID,
        files: [{ path: 'apps/api/src/app.ts', status: 'modified', additions: 1, deletions: 2 }],
      },
    ],
    ['job.link', { type: 'job.link', seq: 7, jobId: JOB_ID, branch: 'intentra/x', commit: 'abc1234' }],
    [
      'job.question',
      {
        type: 'job.question',
        seq: 8,
        jobId: JOB_ID,
        question: {
          stage: 'build',
          question: 'Which store?',
          context: 'Both fit the budget',
          trigger: 'E2',
          options: [
            { id: 'a', label: 'Postgres' },
            { id: 'b', label: 'SQLite' },
          ],
          defaultOption: 'a',
        },
      },
    ],
    ['job.result', { type: 'job.result', seq: 9, jobId: JOB_ID, status: 'succeeded', result: { plan: {} } }],
  ];

  it.each(JOB_MESSAGES)('parses the %s runner message', (_name, message) => {
    expect(RunnerToCenterMessageSchema.safeParse(message).success).toBe(true);
  });

  it.each(JOB_MESSAGES.filter(([name]) => name !== 'job.result'))(
    'rejects the %s runner message without seq',
    (_name, message) => {
      const withoutSeq = Object.fromEntries(Object.entries(message).filter(([key]) => key !== 'seq'));
      expect(RunnerToCenterMessageSchema.safeParse(withoutSeq).success).toBe(false);
    },
  );

  it('accepts a seq-less terminal job.result', () => {
    const result = JOB_MESSAGES.find(([name]) => name === 'job.result')?.[1];
    expect(result).toBeDefined();
    const withoutSeq = Object.fromEntries(Object.entries(result ?? {}).filter(([key]) => key !== 'seq'));
    expect(RunnerToCenterMessageSchema.safeParse(withoutSeq).success).toBe(true);
  });

  it('accepts a job result with and without commitMessage', () => {
    const withoutMessage = RunnerToCenterMessageSchema.parse(fixture('job-result.json'));
    if (withoutMessage.type !== 'job.result') throw new Error('job-result.json must be a job.result');
    expect(withoutMessage.commitMessage).toBeUndefined();
    const withMessage = RunnerToCenterMessageSchema.parse({
      type: 'job.result',
      jobId: JOB_ID,
      status: 'succeeded',
      result: { summary: 'ok' },
      commitMessage: 'Add structured commit message',
    } satisfies JobResult);
    if (withMessage.type !== 'job.result') throw new Error('payload must parse as a job.result');
    expect(withMessage.commitMessage).toBe('Add structured commit message');
  });

  it.each([
    ['absent', undefined, undefined],
    ['blank', '   ', '   '],
    ['non-empty', 'Ship the commit contract', 'Ship the commit contract'],
  ] as const)('keeps an %s commitMessage distinct in a job result', (_name, commitMessage, expected) => {
    const payload: Record<string, unknown> = {
      type: 'job.result',
      jobId: JOB_ID,
      status: 'succeeded',
    };
    if (commitMessage !== undefined) payload.commitMessage = commitMessage;
    const message = RunnerToCenterMessageSchema.parse(payload);
    if (message.type !== 'job.result') throw new Error('payload must parse as a job.result');
    expect(message.commitMessage).toBe(expected);
  });

  it('rejects a non-string commitMessage', () => {
    expect(
      RunnerToCenterMessageSchema.safeParse({
        type: 'job.result',
        jobId: JOB_ID,
        status: 'succeeded',
        commitMessage: 42,
      }).success,
    ).toBe(false);
  });

  it('accepts the center answer with the escalation option and rejects an empty one', () => {
    const answer = {
      type: 'job.answer',
      jobId: JOB_ID,
      answer: { escalationId: JOB_ID, optionId: 'o2', label: 'SQLite' },
    };
    expect(CenterToRunnerMessageSchema.safeParse(answer).success).toBe(true);
    expect(CenterToRunnerMessageSchema.safeParse({ ...answer, answer: { cancelled: true } }).success).toBe(true);
    expect(CenterToRunnerMessageSchema.safeParse({ ...answer, answer: {} }).success).toBe(false);
  });

  it('parses the batch question and batch answer fixtures', () => {
    const batchId = '00000000-0000-4000-8000-000000000000:1796947200000000000:1';
    const question = RunnerToCenterMessageSchema.parse(fixture('job-question.json'));
    if (question.type !== 'job.question') throw new Error('job-question.json must be a job.question');
    if (!('questions' in question.question)) throw new Error('job-question.json must carry a batch');
    expect(question.question.batchId).toBe(batchId);
    expect(question.question.questions).toHaveLength(2);
    expect(question.question.questions[0]?.kind).toBe('scope');
    expect(question.question.questions[1]?.kind).toBe('decision');
    const answer = CenterToRunnerMessageSchema.parse(fixture('job-answer-batch.json'));
    if (answer.type !== 'job.answer') throw new Error('job-answer-batch.json must be a job.answer');
    if (!('answers' in answer.answer)) throw new Error('job-answer-batch.json must carry answers');
    expect(answer.answer.batchId).toBe(batchId);
    expect(answer.answer.answers).toHaveLength(2);
    expect(answer.answer.answers[0]?.label).toBe('api, web');
    expect(answer.answer.answers[1]?.label).toBe('SQLite');
    const legacy = CenterToRunnerMessageSchema.parse(fixture('job-answer.json'));
    if (legacy.type !== 'job.answer') throw new Error('job-answer.json must be a job.answer');
    expect(legacy.answer).toMatchObject({
      escalationId: '00000000-0000-4000-8000-000000000002',
      optionId: 'o2',
      label: 'SQLite',
    });
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it('rejects a job offer without a lease', () => {
    const offer = {
      type: 'job.offer',
      jobId: '00000000-0000-4000-8000-000000000000',
      intentId: '00000000-0000-4000-8000-000000000001',
      stage: 'build',
      runtime: 'dsh',
      payload: {},
    };
    expect(JobOfferSchema.safeParse(offer).success).toBe(false);
    expect(CenterToRunnerMessageSchema.safeParse({ ...offer, leaseUntil: '2026-11-26T10:00:00.000Z' }).success).toBe(
      true,
    );
  });
});
