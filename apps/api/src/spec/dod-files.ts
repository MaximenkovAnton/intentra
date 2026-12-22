import type { PlanTask } from '@intentra/contracts';

export interface DodFileRow {
  readonly acId: string;
  readonly testRef: string | null;
}

export const normalizePath = (value: string): string =>
  value.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').replace(/\/+$/, '');

export const normalizeAc = (value: string): string => value.trim().toUpperCase();

export const normalizeAcId = normalizeAc;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const pathCoveredBy = (file: string, scope: string): boolean => {
  const target = normalizePath(file);
  const owner = normalizePath(scope);
  if (target === '' || owner === '') return false;
  if (target === owner || owner.endsWith(`/${target}`)) return true;
  if (!owner.includes('*') && !owner.includes('?')) return target.startsWith(`${owner}/`);
  const pattern = owner
    .split('**')
    .map((part) =>
      part
        .split('*')
        .map((segment) =>
          segment
            .split('?')
            .map(escapeRegExp)
            .join('[^/]'),
        )
        .join('[^/]*'),
    )
    .join('.*');
  return new RegExp(`^${pattern}(?:/.*)?$`).test(target);
};

const extractMatches = (pattern: RegExp, text: string, into: Set<string>): void => {
  const global = new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
  );
  for (const match of text.matchAll(global)) {
    const value = match[1];
    if (value === undefined) continue;
    const normalized = normalizePath(value);
    if (normalized !== '') into.add(normalized);
  }
};

const TEST_REF_PATTERN = /(?:^|[^A-Za-z0-9_./-])([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)::/g;
const TEST_FILE_PATTERN =
  /(?:^|[^A-Za-z0-9_./-])((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:test|spec)\.[A-Za-z0-9]+)/g;
const FILE_PATTERN =
  /(?:^|[^A-Za-z0-9_./-])((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.[A-Za-z0-9]+)/g;
const DOD_LINE = /\b(?:definition of done|\bdod\b|proof(?:\s+command)?|test\s*refs?)\b/i;

export const extractTaskDodFiles = (task: PlanTask): readonly string[] => {
  const files = new Set<string>();
  extractMatches(TEST_REF_PATTERN, task.spec, files);
  extractMatches(TEST_FILE_PATTERN, task.spec, files);
  let inDod = false;
  for (const line of task.spec.split('\n')) {
    const heading = /^\s*#{1,6}\s+(.+)$/.exec(line);
    if (heading) {
      const title = (heading[1] ?? '').toLowerCase();
      inDod = title.includes('definition of done') || /\bdod\b/.test(title);
      if (inDod) extractMatches(FILE_PATTERN, line, files);
      continue;
    }
    if (inDod || DOD_LINE.test(line)) {
      extractMatches(FILE_PATTERN, line, files);
      extractMatches(TEST_FILE_PATTERN, line, files);
    }
  }
  return [...files];
};

export const resolveFilePath = (raw: string, known: readonly string[]): string => {
  const file = normalizePath(raw);
  if (file === '') return '';
  if (known.includes(file)) return file;
  const suffix = known.filter((candidate) => candidate.endsWith(`/${file}`));
  if (suffix.length > 0) {
    return [...suffix].sort((left, right) => left.length - right.length || left.localeCompare(right))[0] ?? file;
  }
  const segments = file.split('/');
  const first = segments[0];
  if (first !== undefined) {
    for (const candidate of known) {
      const candidateSegments = candidate.split('/');
      if (candidateSegments.at(-1) !== first) continue;
      const mapped = [...candidateSegments.slice(0, -1), ...segments].join('/');
      if (known.some((item) => pathCoveredBy(mapped, item))) return mapped;
    }
  }
  return file;
};

const dodFileOfTestRef = (testRef: string | null): string | null => {
  if (testRef === null) return null;
  const file = normalizePath(testRef.split('::')[0] ?? '');
  return file === '' ? null : file;
};

export const taskDodFilesByTask = (
  tasks: readonly PlanTask[],
  rows: readonly DodFileRow[],
): ReadonlyMap<string, ReadonlySet<string>> => {
  const specDodFiles = new Map<string, Set<string>>();
  for (const row of rows) {
    const file = dodFileOfTestRef(row.testRef);
    if (file === null) continue;
    const acId = normalizeAcId(row.acId);
    const files = specDodFiles.get(acId) ?? new Set<string>();
    files.add(file);
    specDodFiles.set(acId, files);
  }
  const rawTaskFiles = new Map<string, readonly string[]>();
  for (const task of tasks) rawTaskFiles.set(task.id, extractTaskDodFiles(task));
  const knownPaths = new Set<string>();
  for (const files of specDodFiles.values()) {
    for (const file of files) knownPaths.add(file);
  }
  for (const task of tasks) {
    for (const path of task.paths) {
      const normalized = normalizePath(path);
      if (normalized !== '' && !normalized.includes('*')) knownPaths.add(normalized);
    }
  }
  const known = [...knownPaths];
  const dodFilesByTask = new Map<string, ReadonlySet<string>>();
  for (const task of tasks) {
    const files = new Set<string>();
    for (const acId of task.acceptance) {
      for (const file of specDodFiles.get(normalizeAcId(acId)) ?? []) {
        files.add(resolveFilePath(file, known));
      }
    }
    for (const file of rawTaskFiles.get(task.id) ?? []) files.add(resolveFilePath(file, known));
    dodFilesByTask.set(task.id, files);
  }
  return dodFilesByTask;
};
