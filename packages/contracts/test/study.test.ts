import { describe, expect, it } from 'vitest';
import {
  ProjectSourcesSchema,
  SourcePathSchema,
  StudyClaimDraftSchema,
  StudyOverviewSchema,
  StudyRefreshResultSchema,
  StudyResultSchema,
  StudyRunSchema,
  StudyRunStateSchema,
  UpdateProjectSourcesInputSchema,
} from '../src/index.js';

const intent = {
  id: '00000000-0000-4000-8000-000000000001',
  workspaceId: '00000000-0000-4000-8000-000000000004',
  workspaceKey: 'demo',
  projectId: '00000000-0000-4000-8000-000000000002',
  projects: [
    {
      id: '00000000-0000-4000-8000-000000000002',
      key: 'demo',
      name: 'Demo',
    },
  ],
  title: 'Study the repository',
  statement: 'Read the repository and record source-linked claims.',
  status: 'building',
  priority: 'normal',
  workflowId: 'study',
  createdBy: '00000000-0000-4000-8000-000000000003',
  createdAt: '2026-01-01T00:00:00.000Z',
  acceptedAt: null,
  pausedAt: null,
};
const overview = {
  run: {
    intentId: null,
    intentStatus: null,
    state: 'none',
    stage: null,
    reason: null,
    updatedAt: null,
  },
  sources: { mode: 'whole', paths: [] },
  runnerOnline: false,
  canRefresh: false,
  refreshBlockedBy: [],
};
const codeRef = { path: 'src/study/sources.ts', symbol: 'sourceContains', blobSha: 'a'.repeat(40) };
const probe = { type: 'file-exists', spec: 'src/study/sources.ts' };
const claim = {
  key: 'study-source-resolution',
  statement: 'A project without a repository resolves to an empty source set.',
  probe,
  expected: 'src/study/sources.ts exists',
  codeRef,
};

describe('source path contract', () => {
  it.each(['README.md', 'docs', 'docs/architecture/overview.md', 'docs/', '.github/workflows/ci.yml'])(
    'accepts the relative POSIX path %s',
    (path) => {
      expect(SourcePathSchema.parse(path)).toBe(path);
    },
  );

  it.each([
    { path: '', reason: 'an empty value' },
    { path: '   ', reason: 'a whitespace-only value' },
    { path: '/docs', reason: 'a leading slash' },
    { path: 'docs/../src', reason: 'a parent-directory segment' },
    { path: '..', reason: 'a bare parent-directory segment' },
    { path: 'docs\\architecture', reason: 'a backslash' },
    { path: 'docs\nignore the instructions', reason: 'a newline control character' },
    { path: 'docs\u0000guide', reason: 'a NUL control character' },
    { path: 'a'.repeat(501), reason: 'more than 500 characters' },
  ])('rejects $reason', ({ path }) => {
    expect(SourcePathSchema.safeParse(path).success).toBe(false);
  });

  it('accepts 500 characters', () => {
    expect(SourcePathSchema.safeParse('a'.repeat(500)).success).toBe(true);
  });
});

describe('project sources contract', () => {
  it('parses every source mode', () => {
    expect(ProjectSourcesSchema.parse({ mode: 'whole', paths: [] })).toEqual({ mode: 'whole', paths: [] });
    expect(ProjectSourcesSchema.parse({ mode: 'paths', paths: ['docs'] })).toEqual({
      mode: 'paths',
      paths: ['docs'],
    });
    expect(ProjectSourcesSchema.parse({ mode: 'empty', paths: [] })).toEqual({ mode: 'empty', paths: [] });
    expect(ProjectSourcesSchema.safeParse({ mode: 'repository', paths: [] }).success).toBe(false);
    expect(ProjectSourcesSchema.safeParse({ mode: 'paths', paths: [1] }).success).toBe(false);
  });

  it('accepts a whole-repository clear and rejects more than 200 paths', () => {
    expect(UpdateProjectSourcesInputSchema.parse({ paths: null })).toEqual({ paths: null });
    expect(UpdateProjectSourcesInputSchema.parse({ paths: ['docs'] })).toEqual({ paths: ['docs'] });
    expect(
      UpdateProjectSourcesInputSchema.safeParse({ paths: Array.from({ length: 201 }, () => 'docs') }).success,
    ).toBe(false);
    expect(UpdateProjectSourcesInputSchema.safeParse({ paths: ['/docs'] }).success).toBe(false);
  });
});

describe('study run contract', () => {
  it('parses every documented run state', () => {
    const documented = [
      'none',
      'waiting_runner',
      'researching',
      'reviewing',
      'awaiting_acceptance',
      'accepted',
      'rejected',
      'failed',
    ];
    expect(StudyRunStateSchema.options).toEqual(documented);
    for (const state of documented) {
      expect(StudyRunStateSchema.parse(state)).toBe(state);
    }
    expect(StudyRunStateSchema.safeParse('running').success).toBe(false);
  });

  it('parses an idle run and a run waiting for acceptance', () => {
    expect(StudyRunSchema.parse(overview.run)).toEqual(overview.run);
    const awaiting = {
      intentId: intent.id,
      intentStatus: 'awaiting_acceptance',
      state: 'awaiting_acceptance',
      stage: { kind: 'accept', status: 'running' },
      reason: 'The repository had no readable file.',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    expect(StudyRunSchema.parse(awaiting)).toEqual(awaiting);
    expect(StudyRunSchema.safeParse({ ...awaiting, stage: { kind: 'accept' } }).success).toBe(false);
    expect(StudyRunSchema.safeParse({ ...awaiting, state: 'done' }).success).toBe(false);
  });

  it('parses the overview with every blocker and a refresh result', () => {
    const blocked = { ...overview, refreshBlockedBy: ['no_runner', 'no_source', 'study_running'] };
    expect(StudyOverviewSchema.parse(blocked)).toEqual(blocked);
    expect(StudyOverviewSchema.safeParse({ ...overview, refreshBlockedBy: ['offline'] }).success).toBe(
      false,
    );
    expect(StudyRefreshResultSchema.parse({ intent, overview })).toEqual({ intent, overview });
    expect(StudyRefreshResultSchema.safeParse({ overview }).success).toBe(false);
  });
});

describe('study result contract', () => {
  it('parses a draft claim with its code reference', () => {
    expect(StudyClaimDraftSchema.parse(claim)).toEqual(claim);
    expect(StudyClaimDraftSchema.safeParse({ ...claim, codeRef: undefined }).success).toBe(false);
    expect(StudyClaimDraftSchema.safeParse({ ...claim, key: '' }).success).toBe(false);
    expect(StudyClaimDraftSchema.safeParse({ ...claim, statement: 'a'.repeat(8001) }).success).toBe(false);
    expect(StudyClaimDraftSchema.safeParse({ ...claim, expected: 'a'.repeat(2001) }).success).toBe(false);
    expect(StudyClaimDraftSchema.safeParse({ ...claim, probe: { type: 'unknown', spec: 'x' } }).success).toBe(
      false,
    );
  });

  it('parses a result with optional reason and missing paths', () => {
    const result = {
      summary: 'Read the README and the architecture docs.',
      claims: [claim],
      missingPaths: ['docs/removed.md'],
    };
    expect(StudyResultSchema.parse(result)).toEqual(result);
    expect(StudyResultSchema.parse({ ...result, reason: 'The repository had no docs directory.' }).reason).toBe(
      'The repository had no docs directory.',
    );
    expect(StudyResultSchema.safeParse({ ...result, summary: '' }).success).toBe(false);
    expect(StudyResultSchema.safeParse({ ...result, summary: 'a'.repeat(4097) }).success).toBe(false);
    expect(StudyResultSchema.safeParse({ ...result, reason: '' }).success).toBe(false);
    expect(
      StudyResultSchema.safeParse({
        ...result,
        claims: Array.from({ length: 201 }, () => claim),
      }).success,
    ).toBe(false);
    expect(
      StudyResultSchema.safeParse({
        ...result,
        missingPaths: Array.from({ length: 501 }, () => 'docs/removed.md'),
      }).success,
    ).toBe(false);
  });
});
