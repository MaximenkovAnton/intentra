import { Buffer } from 'node:buffer';
import type { FindingInput, Plan, PlanTask } from '@intentra/contracts';
import { WorkflowNotFoundError, workflowForTaskId } from '../workflows/catalog.js';

export const PLAN_MAX_TASKS = 10;
export const PLAN_TASK_SPEC_MAX_BYTES = 8 * 1024;
export const PLAN_MAX_DIRECT_DEPENDENTS = 4;

const finding = (
  findingClass: FindingInput['class'],
  requirement: string,
  extra: Partial<FindingInput> = {},
): FindingInput => ({ class: findingClass, severity: 'blocking', requirement, ...extra });

export function findPlanCycle(tasks: readonly PlanTask[]): readonly string[] | null {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  const visit = (id: string): readonly string[] | null => {
    const current = state.get(id);
    if (current === 'done') return null;
    if (current === 'visiting') {
      const start = stack.indexOf(id);
      return [...stack.slice(start === -1 ? 0 : start), id];
    }
    const task = byId.get(id);
    if (!task) return null;
    state.set(id, 'visiting');
    stack.push(id);
    for (const dependency of task.dependsOn) {
      const cycle = visit(dependency);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(id, 'done');
    return null;
  };

  for (const task of tasks) {
    const cycle = visit(task.id);
    if (cycle) return cycle;
  }
  return null;
}

export interface PlanScopeProject {
  readonly id: string;
  readonly key: string;
}

export interface PlanDodRow {
  readonly acId: string;
  readonly testRef: string | null;
}

export interface PlanValidationContext {
  readonly dodRows?: readonly PlanDodRow[];
}

type SpecialTaskKind = 'docs' | 'research' | 'tests';

const SPECIAL_WORKFLOWS: Readonly<Record<string, SpecialTaskKind>> = {
  docs: 'docs',
  research: 'research',
  'test-authoring': 'tests',
};

const normalizePath = (value: string): string =>
  value.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').replace(/\/+$/, '');

const normalizeAc = (value: string): string => value.trim().toUpperCase();

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const pathCoveredBy = (file: string, scope: string): boolean => {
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

const extractTaskDodFiles = (task: PlanTask): readonly string[] => {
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

const resolveFilePath = (raw: string, known: readonly string[]): string => {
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

const specialTaskKind = (task: PlanTask): SpecialTaskKind | null => {
  if (task.workflow !== undefined) return SPECIAL_WORKFLOWS[task.workflow] ?? null;
  const label = `${task.id} ${task.title}`.toLowerCase();
  if (/\b(?:docs?|documentation|readme|adr|guide|guides|changelog)\b/.test(label)) return 'docs';
  if (/\b(?:research|investigation)\b/.test(label)) return 'research';
  if (/\b(?:tests?|testing|qa|test-authoring)\b/.test(label)) return 'tests';
  const paths = task.paths.map(normalizePath).filter((path) => path !== '');
  if (paths.length > 0 && paths.every((path) => path === 'docs' || path.startsWith('docs/'))) {
    return paths.some((path) => path.includes('research')) ? 'research' : 'docs';
  }
  if (
    paths.length > 0 &&
    paths.every(
      (path) =>
        /(?:^|\/)(?:tests?|__tests__|e2e)(?:\/|$)/.test(path) || /\.(?:test|spec)\.[A-Za-z0-9]+$/.test(path),
    )
  ) {
    return 'tests';
  }
  return null;
};

const dependencyIdsOf = (task: PlanTask, byId: ReadonlyMap<string, PlanTask>): ReadonlySet<string> => {
  const result = new Set<string>();
  const pending = [...task.dependsOn];
  while (pending.length > 0) {
    const id = pending.pop();
    if (id === undefined || id === task.id || result.has(id)) continue;
    result.add(id);
    const dependency = byId.get(id);
    if (dependency !== undefined) pending.push(...dependency.dependsOn);
  }
  return result;
};

const coversDependencyChange = (
  task: PlanTask,
  dependency: PlanTask,
  dodFiles: ReadonlyMap<string, ReadonlySet<string>>,
): boolean => {
  const dependencyAc = new Set(dependency.acceptance.map(normalizeAc));
  if (task.acceptance.some((acId) => dependencyAc.has(normalizeAc(acId)))) return true;
  const taskFiles = dodFiles.get(task.id) ?? new Set<string>();
  const dependencyFiles = dodFiles.get(dependency.id) ?? new Set<string>();
  const dependencyPaths = dependency.paths.map(normalizePath).filter((path) => path !== '' && path !== '.');
  for (const file of taskFiles) {
    if (dependencyFiles.has(file)) return true;
    if (dependencyPaths.some((path) => pathCoveredBy(file, path))) return true;
  }
  return false;
};

export function validatePlan(
  plan: Plan,
  acIds: ReadonlySet<string>,
  scope: readonly PlanScopeProject[] = [],
  intentWorkflow?: string,
  context: PlanValidationContext = {},
): readonly FindingInput[] {
  const findings: FindingInput[] = [];
  const byId = new Map<string, PlanTask>();
  const scopeIds = new Set(scope.map((project) => project.id));

  // A quick-fix is one small change: splitting it into several task pipelines multiplies the
  // sessions and the review and verify rounds. The planner keeps the tests and documents in the
  // task that changes the behaviour.
  if (intentWorkflow === 'quick-fix' && plan.tasks.length > 1) {
    findings.push(
      finding('scope', `Quick-fix plan has ${plan.tasks.length} tasks; a quick-fix stays one task`, {
        requiredChange: 'Merge the tasks into one task, or make the intent a delivery',
      }),
    );
  }

  if (plan.tasks.length > PLAN_MAX_TASKS) {
    findings.push(
      finding('scope', `Plan has ${plan.tasks.length} build tasks; v1 allows at most ${PLAN_MAX_TASKS}`, {
        requiredChange: 'Split the plan into at most 10 tasks or narrow the intent',
      }),
    );
  }

  for (const task of plan.tasks) {
    if (byId.has(task.id)) {
      findings.push(
        finding('contradiction', `Plan task id "${task.id}" is declared more than once`, {
          requiredChange: 'Give every build task a unique id',
        }),
      );
      continue;
    }
    byId.set(task.id, task);
    const bytes = Buffer.byteLength(task.spec, 'utf8');
    if (bytes > PLAN_TASK_SPEC_MAX_BYTES) {
      findings.push(
        finding('scope', `Plan task "${task.id}" spec is ${bytes} bytes, over the ${PLAN_TASK_SPEC_MAX_BYTES} byte budget`, {
          requiredChange: `Shorten the spec of "${task.id}"`,
        }),
      );
    }
    if (task.paths.length === 0) {
      findings.push(
        finding('ambiguous', `Plan task "${task.id}" names no paths`, {
          requiredChange: 'List the files or directories the task may touch',
        }),
      );
    }
    if (task.projectId !== undefined && !scopeIds.has(task.projectId)) {
      findings.push(
        finding('contradiction', `Plan task "${task.id}" names project "${task.projectId}" outside the intent scope`, {
          requiredChange: 'Name a project from the intent scope',
        }),
      );
    }
    const reviewers = task.reviewers ?? [];
    if (new Set(reviewers).size !== reviewers.length) {
      findings.push(
        finding('contradiction', `Plan task "${task.id}" names the same reviewer lens twice`, {
          requiredChange: 'Name every reviewer lens once',
        }),
      );
    }
    if (reviewers.some((lens) => lens.trim() === '')) {
      findings.push(
        finding('ambiguous', `Plan task "${task.id}" names an empty reviewer lens`, {
          requiredChange: 'Name a review lens from the catalogue or drop the entry',
        }),
      );
    }
    if (task.workflow !== undefined) {
      try {
        workflowForTaskId(task.workflow);
      } catch (error) {
        if (!(error instanceof WorkflowNotFoundError)) throw error;
        findings.push(
          finding('contradiction', `Plan task "${task.id}" names unknown workflow "${task.workflow}"`, {
            requiredChange: 'Use a task workflow id from the catalog',
          }),
        );
      }
    }
    for (const dependency of task.dependsOn) {
      if (dependency === task.id) {
        findings.push(
          finding('contradiction', `Plan task "${task.id}" depends on itself`, {
            requiredChange: 'Remove the self dependency',
          }),
        );
      } else if (!plan.tasks.some((candidate) => candidate.id === dependency)) {
        findings.push(
          finding('contradiction', `Plan task "${task.id}" depends on unknown task "${dependency}"`, {
            requiredChange: 'Declare the dependency or drop it',
          }),
        );
      }
    }
    for (const acId of task.acceptance) {
      const normalized = acId.toUpperCase();
      if (!acIds.has(normalized)) {
        findings.push(
          finding('contradiction', `Plan task "${task.id}" accepts unknown criterion "${acId}"`, {
            acId: normalized,
            requiredChange: 'Reference an AC id from the current spec',
          }),
        );
      }
    }
  }

  const dependents = new Map<string, number>();
  for (const task of plan.tasks) {
    for (const dependency of task.dependsOn) {
      dependents.set(dependency, (dependents.get(dependency) ?? 0) + 1);
    }
  }
  for (const [id, count] of dependents) {
    if (count > PLAN_MAX_DIRECT_DEPENDENTS) {
      findings.push(
        finding('scope', `Plan task "${id}" has ${count} direct dependents; the limit is ${PLAN_MAX_DIRECT_DEPENDENTS}`, {
          requiredChange: 'Freeze the shared contract in its own task and depend on that',
        }),
      );
    }
  }

  const covered = new Set<string>();
  for (const task of plan.tasks) {
    for (const acId of task.acceptance) covered.add(acId.toUpperCase());
  }
  for (const acId of acIds) {
    if (!covered.has(acId)) {
      findings.push(
        finding('missing-evidence', `Acceptance criterion "${acId}" is not covered by any plan task`, {
          acId,
          requiredChange: 'Add the criterion to a plan task acceptance list',
        }),
      );
    }
  }

  // A plan whose tasks name no project is the pre-0018 plan shape: it stays acceptable and
  // dispatches by the anchor fallback, so coverage applies once any task names a project.
  const coveredProjects = new Set(
    plan.tasks.flatMap((task) => (task.projectId === undefined ? [] : [task.projectId])),
  );
  if (coveredProjects.size > 0) {
    for (const project of scope) {
      if (!coveredProjects.has(project.id)) {
        findings.push(
          finding('missing-evidence', `Project "${project.key}" is not covered by any plan task`, {
            requiredChange: 'Add a plan task that serves this project',
          }),
        );
      }
    }
  }

  const cycle = findPlanCycle(plan.tasks);
  if (cycle) {
    findings.push(
      finding('contradiction', `Plan dependencies form a cycle: ${cycle.join(' -> ')}`, {
        evidence: cycle.join(' -> '),
        requiredChange: 'Break the cycle',
      }),
    );
  }

  const uniqueTasks = [...byId.values()];
  const specDodFiles = new Map<string, Set<string>>();
  for (const row of context.dodRows ?? []) {
    if (row.testRef === null) continue;
    const file = normalizePath(row.testRef.split('::')[0] ?? '');
    if (file === '') continue;
    const acId = normalizeAc(row.acId);
    const files = specDodFiles.get(acId) ?? new Set<string>();
    files.add(file);
    specDodFiles.set(acId, files);
  }
  const rawTaskFiles = new Map<string, readonly string[]>();
  for (const task of uniqueTasks) rawTaskFiles.set(task.id, extractTaskDodFiles(task));
  const knownPaths = new Set<string>();
  for (const files of specDodFiles.values()) {
    for (const file of files) knownPaths.add(file);
  }
  for (const task of uniqueTasks) {
    for (const path of task.paths) {
      const normalized = normalizePath(path);
      if (normalized !== '' && !normalized.includes('*')) knownPaths.add(normalized);
    }
  }
  const known = [...knownPaths];
  const dodFilesByTask = new Map<string, ReadonlySet<string>>();
  for (const task of uniqueTasks) {
    const files = new Set<string>();
    for (const acId of task.acceptance) {
      for (const file of specDodFiles.get(normalizeAc(acId)) ?? []) {
        files.add(resolveFilePath(file, known));
      }
    }
    for (const file of rawTaskFiles.get(task.id) ?? []) files.add(resolveFilePath(file, known));
    dodFilesByTask.set(task.id, files);
  }
  const dependencyIdsByTask = new Map<string, ReadonlySet<string>>();
  for (const task of uniqueTasks) {
    dependencyIdsByTask.set(task.id, dependencyIdsOf(task, byId));
  }

  for (const task of uniqueTasks) {
    const taskPaths = task.paths.map(normalizePath).filter((path) => path !== '');
    const dependencyIds = dependencyIdsByTask.get(task.id) ?? new Set<string>();
    for (const file of dodFilesByTask.get(task.id) ?? []) {
      const dependencyOwner = [...dependencyIds].find((dependencyId) => {
        const dependency = byId.get(dependencyId);
        if (dependency === undefined) return false;
        if ((dodFilesByTask.get(dependency.id) ?? new Set<string>()).has(file)) return true;
        return dependency.paths.some((path) => pathCoveredBy(file, path));
      });
      if (dependencyOwner !== undefined) {
        findings.push(
          finding(
            'contradiction',
            `Plan task "${task.id}" verify requires DoD file "${file}" owned by dependency task "${dependencyOwner}"`,
            {
              evidence: file,
              requiredChange: `Move "${file}" to the task that owns it or remove the overlapping DoD check from "${task.id}"`,
            },
          ),
        );
        continue;
      }
      if (!taskPaths.some((path) => pathCoveredBy(file, path))) {
        findings.push(
          finding(
            'contradiction',
            `Plan task "${task.id}" verify requires DoD file "${file}" outside its paths`,
            {
              evidence: file,
              requiredChange: `Add "${file}" to "${task.id}" paths or move the DoD check to the task that owns it`,
            },
          ),
        );
      }
    }
  }

  for (const task of uniqueTasks) {
    if (specialTaskKind(task) === null || task.dependsOn.length === 0) continue;
    const dependencyIds = dependencyIdsByTask.get(task.id) ?? new Set<string>();
    const offendingDependency = [...dependencyIds].find((dependencyId) => {
      const dependency = byId.get(dependencyId);
      return dependency !== undefined && coversDependencyChange(task, dependency, dodFilesByTask);
    });
    if (offendingDependency === undefined) continue;
    findings.push(
      finding(
        'scope',
        `Plan task "${task.id}" depends on "${offendingDependency}" and covers its changed behaviour`,
        {
          evidence: `dependency ${offendingDependency}`,
          requiredChange: `Merge "${task.id}" into "${offendingDependency}" or make "${task.id}" independent of its changed behaviour`,
        },
      ),
    );
  }

  return findings;
}
