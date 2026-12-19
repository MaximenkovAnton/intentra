import { describe, expect, it } from 'vitest';
import {
  normalizeSourcePaths,
  resolveProjectSources,
  sourceContains,
} from '../src/study/sources.js';
import type { ProjectSources } from '@intentra/contracts';

describe('project source resolution', () => {
  it.each([
    {
      name: 'a project without a repository is empty',
      project: { repoUrl: null, sourcePaths: null },
      expected: { mode: 'empty', paths: [] },
    },
    {
      name: 'a project without a stored set is the whole repository',
      project: { repoUrl: 'https://example.com/intentra.git', sourcePaths: null },
      expected: { mode: 'whole', paths: [] },
    },
    {
      name: 'an empty stored array is empty',
      project: { repoUrl: 'https://example.com/intentra.git', sourcePaths: [] },
      expected: { mode: 'empty', paths: [] },
    },
    {
      name: 'a stored set is sorted and selected',
      project: { repoUrl: 'https://example.com/intentra.git', sourcePaths: ['src', 'docs'] },
      expected: { mode: 'paths', paths: ['docs', 'src'] },
    },
    {
      name: 'a stored set without a repository is empty',
      project: { repoUrl: null, sourcePaths: ['docs'] },
      expected: { mode: 'empty', paths: [] },
    },
  ])('$name', ({ project, expected }) => {
    expect(resolveProjectSources(project)).toEqual(expected);
  });
});

describe('source membership', () => {
  const sources = (mode: ProjectSources['mode'], paths: string[]): ProjectSources => ({ mode, paths });

  it.each([
    { sources: sources('whole', []), path: 'docs/overview.md', expected: true },
    { sources: sources('empty', []), path: 'docs/overview.md', expected: false },
    { sources: sources('paths', ['docs']), path: 'docs', expected: true },
    { sources: sources('paths', ['docs']), path: 'docs/overview.md', expected: true },
    { sources: sources('paths', ['docs']), path: 'docsx/overview.md', expected: false },
    { sources: sources('paths', ['src/index.ts']), path: 'src/index.ts', expected: true },
    { sources: sources('paths', ['src/index.ts']), path: 'src/index.tsx', expected: false },
    { sources: sources('paths', ['README.md']), path: 'docs/overview.md', expected: false },
  ])('$sources.mode with $path is $expected', ({ sources: set, path, expected }) => {
    expect(sourceContains(set, path)).toBe(expected);
  });
});

describe('source normalization', () => {
  it.each([
    { input: null, expected: null },
    { input: [], expected: [] },
    { input: ['docs', 'src'], expected: ['docs', 'src'] },
    { input: [' docs/ ', 'src//', 'docs', 'src'], expected: ['docs', 'src'] },
    { input: ['  ', '/'], expected: [] },
  ])('normalizes $input to $expected', ({ input, expected }) => {
    expect(normalizeSourcePaths(input)).toEqual(expected);
  });
});
