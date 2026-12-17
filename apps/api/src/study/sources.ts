import type { ProjectSources } from '@intentra/contracts';
import type { ProjectRow } from '../db/schema.js';

export const STUDY_SOURCES_ARTIFACT = 'study_sources';

export function resolveProjectSources(
  project: Pick<ProjectRow, 'repoUrl' | 'sourcePaths'>,
): ProjectSources {
  if (project.repoUrl === null) return { mode: 'empty', paths: [] };
  if (project.sourcePaths === null) return { mode: 'whole', paths: [] };
  const paths = [...project.sourcePaths].sort();
  if (paths.length === 0) return { mode: 'empty', paths: [] };
  return { mode: 'paths', paths };
}

export function sourceContains(sources: ProjectSources, path: string): boolean {
  switch (sources.mode) {
    case 'whole':
      return true;
    case 'empty':
      return false;
    case 'paths':
      return sources.paths.some((selected) => path === selected || path.startsWith(`${selected}/`));
  }
}

export function normalizeSourcePaths(input: ReadonlyArray<string> | null): string[] | null {
  if (input === null) return null;
  const normalized = input
    .map((path) => path.trim().replace(/\/+$/, ''))
    .filter((path) => path.length > 0);
  return [...new Set(normalized)].sort();
}
