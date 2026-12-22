import type { FindingClass, IntentCard, Plan, PlanTask, ProjectSources } from '@intentra/contracts';
import { withAgentSection } from '../agents/prompt.js';
import {
  DELIVERY_DOCUMENTS_POLICY,
  LONG_OUTPUT_POLICY,
  ONE_PROOF_POLICY,
  TEST_ISOLATION_POLICY,
  WORKTREE_CACHE_POLICY,
} from '../prompts/policies.js';
import { cardLines } from '../prompts/templates.js';
import { TASK_WORKFLOWS } from '../workflows/catalog.js';

const NO_COMMIT_POLICY =
  'Leave commits to the runner: this stage requires no git commit and no other git write command; the runner commits the worktree.';

export const BUILD_VERIFICATION_POLICY = [
  'Run the linters and only the unit/integration tests affected by your change; do not run the full suite, e2e or architecture tests: the intent verify runs them once on the merged branch after review. Exceptions: the task itself is to write or change such a test, or a test that used to pass now fails (run it). Report the commands and exit codes.',
  LONG_OUTPUT_POLICY,
  ONE_PROOF_POLICY,
  TEST_ISOLATION_POLICY,
  WORKTREE_CACHE_POLICY,
  DELIVERY_DOCUMENTS_POLICY,
].join(' ');

export interface ChangedFileView {
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
}

export interface FindingView {
  readonly acId?: string | null;
  readonly class: FindingClass;
  readonly severity: 'blocking' | 'nit';
  readonly requirement: string;
  readonly evidence?: string | null;
  readonly requiredChange?: string | null;
  readonly status?: string;
}

export interface VerifyGateView {
  readonly criterion: string;
  readonly status: string;
}

export interface VerifyClaimView {
  readonly statement: string;
  readonly status: string;
}

export interface VerifyDodView {
  readonly dodRowId: string;
  readonly status: string;
  readonly acId?: string;
}

export interface VerifyContextView {
  readonly gates: readonly VerifyGateView[];
  readonly claims: readonly VerifyClaimView[];
  readonly dodRows: readonly VerifyDodView[];
  readonly passed: boolean;
  readonly note?: string;
}

export interface ReviewVerdictView {
  readonly taskId: string;
  readonly decision: string;
  readonly round: number;
}

export interface BuildLinkView {
  readonly taskId: string;
  readonly branch?: string;
  readonly commit?: string;
  readonly prUrl?: string;
}

export interface BuildWorkView {
  readonly files: readonly ChangedFileView[];
  readonly link?: BuildLinkView;
}

export interface PlanScopeView {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

export interface PlanPromptOptions {
  readonly stacks?: readonly string[];
  readonly lenses?: readonly string[];
  readonly scope?: readonly PlanScopeView[];
  readonly agentSection?: string;
  readonly previousPlan?: Plan | null;
  readonly findings?: readonly FindingView[];
  readonly reworkReason?: string;
  readonly quickFix?: boolean;
}

export type BuildPromptVariant = 'full' | 'quick-fix';

export interface BuildPromptOptions {
  readonly agentSection?: string;
  readonly findings?: readonly FindingView[];
  readonly verify?: VerifyContextView | null;
  readonly previousWork?: BuildWorkView | null;
  readonly reworkReason?: string;
  readonly variant?: BuildPromptVariant;
}

export type ReviewVariant = 'code' | 'document' | 'test';

export interface ReviewPromptOptions {
  readonly agentSection?: string;
  readonly lens?: string;
  readonly findings?: readonly FindingView[];
  readonly verify?: VerifyContextView | null;
  readonly links?: readonly BuildLinkView[];
  readonly variant?: ReviewVariant;
}

export interface VerifyTaskView {
  readonly id: string;
  readonly title: string;
  readonly acceptance: readonly string[];
}

export interface VerifyPromptOptions {
  readonly agentSection?: string;
  readonly task?: { readonly id: string; readonly title: string };
  readonly tasks?: readonly VerifyTaskView[];
  readonly changedFiles?: readonly ChangedFileView[];
  readonly links?: readonly BuildLinkView[];
  readonly verdicts?: readonly ReviewVerdictView[];
  readonly findings?: readonly FindingView[];
  readonly previous?: VerifyContextView | null;
}

export interface ResearchReportView {
  readonly reportPath: string;
  readonly summary: string;
}

export interface ResearchPromptOptions {
  readonly followUp: 'spec' | 'review';
  readonly findings?: readonly FindingView[];
  readonly reworkReason?: string;
  readonly agentSection?: string;
}

export interface ReproducePromptOptions {
  readonly findings?: readonly FindingView[];
  readonly verify?: VerifyContextView | null;
  readonly reworkReason?: string;
  readonly agentSection?: string;
}

export interface StudyClaimRef {
  readonly key: string;
  readonly path: string;
}

export interface StudyPromptOptions {
  readonly project: { readonly key: string; readonly name: string };
  readonly repository: string;
  readonly sources: ProjectSources;
  readonly existingClaims: readonly StudyClaimRef[];
  readonly agentSection?: string;
}

export interface DocumentReviewPromptOptions {
  readonly findings?: readonly FindingView[];
  readonly agentSection?: string;
}

const choiceList = (values: readonly string[], fallback: string): string =>
  values.length === 0 ? fallback : values.join(', ');

// A task may name several review lenses; each reviews the task in its own job. The single-lens
// form is what plans written before reviewers used, and an empty list falls back to it.
export const taskReviewers = (task: PlanTask): readonly string[] => {
  const lenses = [...new Set((task.reviewers ?? []).filter((lens) => lens !== ''))];
  return lenses.length === 0 ? [task.reviewLens] : lenses;
};

const findingLine = (finding: FindingView): string => {
  const ac = finding.acId === undefined || finding.acId === null ? '' : `${finding.acId}: `;
  const state = finding.status === undefined ? '' : ` (${finding.status})`;
  const evidence = finding.evidence === undefined || finding.evidence === null ? '' : ` (evidence: ${finding.evidence})`;
  const fix =
    finding.requiredChange === undefined || finding.requiredChange === null
      ? ''
      : ` -> fix: ${finding.requiredChange}`;
  return `- [${finding.severity} ${finding.class}] ${ac}${finding.requirement}${state}${evidence}${fix}`;
};

const findingLines = (findings: readonly FindingView[]): string =>
  findings.length === 0 ? '(none)' : findings.map(findingLine).join('\n');

const changedFileLines = (files: readonly ChangedFileView[]): string =>
  files.length === 0
    ? '(no changed files)'
    : files.map((file) => `- ${file.path} +${file.additions} -${file.deletions}`).join('\n');

const linkLine = (link: BuildLinkView): string => {
  const parts = [
    link.commit === undefined ? null : `commit ${link.commit}`,
    link.branch === undefined ? null : `branch ${link.branch}`,
    link.prUrl === undefined ? null : `PR ${link.prUrl}`,
  ].filter((part): part is string => part !== null);
  return `- ${link.taskId}: ${parts.length === 0 ? '(no commit)' : parts.join(', ')}`;
};

const linkLines = (links: readonly BuildLinkView[]): string =>
  links.length === 0 ? '(no build links)' : links.map(linkLine).join('\n');

const verifyContextLines = (view: VerifyContextView): string => {
  const lines = [
    ...(view.note === undefined ? [] : [`- ${view.note}`]),
    ...view.gates.map((gate) => `- gate ${gate.criterion}: ${gate.status}`),
    ...view.claims.map((claim) => `- claim ${claim.status}: ${claim.statement}`),
    ...view.dodRows.map(
      (row) => `- DoD ${row.dodRowId}${row.acId === undefined ? '' : ` (${row.acId})`}: ${row.status}`,
    ),
  ];
  return lines.length === 0 ? '(none)' : lines.join('\n');
};

const verdictLines = (verdicts: readonly ReviewVerdictView[]): string =>
  verdicts.length === 0
    ? '(none)'
    : verdicts.map((verdict) => `- ${verdict.taskId}: ${verdict.decision} (round ${verdict.round})`).join('\n');

export function planPrompt(
  specMd: string,
  acIds: readonly string[],
  options: PlanPromptOptions = {},
): string {
  const lines = [
    'You are planner for Intentra. Turn the spec into at most 10 build tasks a runner can execute.',
    'Every task: id (slug), title, spec under 8 KB, dependsOn, paths, acceptance (AC ids from the spec), reviewLens, workflow, and a spec that states the observable result, the files it may touch, the command that proves it and the gate it must leave green.',
    'A task whose change spans concerns one lens would miss names `reviewers` with several lenses; every reviewer runs as its own job and the task passes only when all of them approve. `reviewLens` still holds the first lens.',
    'Each task owns its DoD tests: the DoD files its task verify checks must lie inside the task paths and not in a dependency task\'s paths; a task verify never checks a file owned by another task.',
    'Do not split small dependent docs or tests work into a separate task: keep docs and DoD tests for a behaviour change in the task that changes the behaviour. A separate docs, research or tests task is allowed only when it is independent or depends on another task only for setup and does not cover that task\'s changed behaviour.',
    'Recommend one reviewer for small docs, research and test-authoring tasks; the planner chooses reviewers and the validator sets no hard reviewer cap.',
    NO_COMMIT_POLICY,
    `Choose workflow only from this list: ${TASK_WORKFLOWS.map((item) => item.id).join(', ')}. When it is absent, the task runs feature-delivery.`,
    'Every AC id must be covered by at least one task; no task may have more than 4 direct dependents; no cycles.',
    `Choose stack only from this list: ${choiceList(options.stacks ?? [], '(none — omit stack)')}.`,
    `Choose reviewLens and reviewers only from this list: ${choiceList(options.lenses ?? [], '(none — use general-purpose)')}.`,
    '',
    '## Project expectations',
    'The plan carries the project expectations, not only the tasks: the gates that must be green at accept (build, tests, lint, format and the architecture tests), the documents the delivery owes (a date-named ADR, docs/architecture/, docs/capabilities/, AGENTS.md), the architecture test that holds each boundary the change touches, and the isolated environment the tests need.',
    'Every task spec names the part it owns: the observable result, the files it may touch, the command that proves it, the gate it must leave green, the documents it updates, and how its tests isolate themselves. A task without that is not executable.',
    'Route a document the delivering task can ship inside that task; plan a separate docs task only when it is independent or depends on another task only for setup and does not cover that task\'s changed behaviour.',
    'Plan one proof per result: the task verify runs only the linters, the typecheck and the unit tests that cover the changed lines, while the intent verify runs the full suite, e2e and architecture tests once on the merged intent branch. A build task runs only the linter and the tests its change touches. Two tasks that run the same proof on the same worktree are one task.',
    ...(options.quickFix === true
      ? [
          'This is a quick-fix. Prefer one task unless the change has truly independent deliverables. Keep the tests and the documents in the task that changes the behaviour; do not create a separate test-authoring task for tests that cover the same change. Plan only the files the behaviour change needs and do not add an ADR or a new architecture test unless the change moves a boundary or records a lasting decision.',
        ]
      : []),
    '',
    `## Acceptance criteria\n${acIds.map((acId) => `- ${acId}`).join('\n')}`,
    ...((options.scope ?? []).length === 0
      ? []
      : [
          '',
          `## Intent scope projects\n${(options.scope ?? []).map((project) => `- ${project.id} — ${project.key} (${project.name})`).join('\n')}`,
          'Every task names `projectId` from this list; a task that touches only shared files still names the project it serves.',
          'Every project in this list must be served by at least one task.',
        ]),
  ];
  if (options.previousPlan !== undefined && options.previousPlan !== null) {
    lines.push(
      '',
      `## Previous plan\n${JSON.stringify(options.previousPlan, null, 2)}`,
      '',
      'Revise the previous plan minimally: keep the task ids, paths, acceptance lists and dependencies that the findings or the request do not name, and change only the tasks they require.',
    );
  }
  if ((options.findings ?? []).length > 0) {
    lines.push(
      '',
      `## Plan findings\n${findingLines(options.findings ?? [])}`,
      '',
      'Every blocking finding is the reason the previous plan was rejected; fix each one before returning the plan.',
    );
  }
  if (options.reworkReason !== undefined && options.reworkReason !== '') {
    lines.push('', `## Human rework request\n${options.reworkReason}`);
  }
  lines.push(
    '',
    `## Spec\n${specMd}`,
    '',
    'Call submit_plan with the plan; do not return it any other way.',
    '',
    '## submit_plan input schema\n{"plan":{"tasks":[{"id":"api","title":"...","spec":"...","dependsOn":[],"paths":["apps/api/src"],"acceptance":["AC-1"],"projectId":"<uuid>","stack":"react","reviewLens":"code-reviewer","reviewers":["code-reviewer","test-reviewer"],"workflow":"feature-delivery"}]}}',
  );
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function buildPrompt(
  task: PlanTask,
  specMd: string,
  options: BuildPromptOptions = {},
): string {
  const lines = [
    options.variant === 'quick-fix'
      ? 'You are the build agent for Intentra. Make the smallest change that satisfies the task; do not refactor or extend beyond it.'
      : 'You are the build agent for Intentra. Implement the task in the repository worktree.',
    'Return a diff summary and a link through job.diff_summary and job.link.',
    NO_COMMIT_POLICY,
    'Do not return file contents or logs: the centre stores statuses, metadata and summaries only.',
    '',
    '## Verification',
    BUILD_VERIFICATION_POLICY,
    '',
    `## Task ${task.id}: ${task.title}`,
    task.spec,
    '',
    `## Acceptance criteria\n${task.acceptance.map((acId) => `- ${acId}`).join('\n')}`,
    '',
    `## Review lenses\n${taskReviewers(task).map((lens) => `- ${lens}`).join('\n')}`,
  ];
  if ((options.findings ?? []).length > 0) {
    lines.push(
      '',
      `## Review findings\n${findingLines(options.findings ?? [])}`,
      '',
      'The previous review rejected the build for these findings. Fix every blocking one in this task and do not reintroduce the rejected shape.',
    );
  }
  if (options.verify !== undefined && options.verify !== null) {
    lines.push(
      '',
      `## Previous verify\n${verifyContextLines(options.verify)}`,
      '',
      options.verify.passed
        ? 'The previous verify passed on this worktree; keep the entries above green while changing it.'
        : 'The previous verify failed for the entries above. Fix the cause; re-running the same worktree without a change cannot pass.',
    );
  }
  if (options.previousWork !== undefined && options.previousWork !== null) {
    lines.push(
      '',
      `## Previous attempt\n${changedFileLines(options.previousWork.files)}`,
      '',
      'The list is the worktree change from the previous build round; the worktree holds the diff and the build link is this task\'s commit.',
    );
    if (options.previousWork.link !== undefined) {
      lines.push('', `Build link: ${linkLine(options.previousWork.link)}`);
    }
    lines.push('', 'Continue from the previous attempt: inspect its commit and diff before changing anything.');
  }
  if (options.reworkReason !== undefined && options.reworkReason !== '') {
    lines.push('', `## Human rework request\n${options.reworkReason}`);
  }
  lines.push('', `## Spec (context)\n${specMd}`);
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function reviewPrompt(
  task: PlanTask,
  specMd: string,
  changedFiles: readonly ChangedFileView[],
  options: ReviewPromptOptions = {},
): string {
  const opening =
    options.variant === 'document'
      ? 'Review the committed document against the task and its AC.'
      : options.variant === 'test'
        ? 'Review the committed tests against the task and its AC.'
        : 'Review the change against the task and its AC.';
  const lens = options.lens ?? task.reviewLens;
  const lines = [
    `You are the review lens "${lens}" for Intentra. ${opening}`,
    NO_COMMIT_POLICY,
    'Review only the changed files listed below. Another task reviews its own changes; report a finding outside this list only when it is caused by this task.',
    'The build stage runs only the linter and the tests its change touches: do not re-run the full suite here, it runs once at the intent verify stage.',
    LONG_OUTPUT_POLICY,
    'Judge the project expectations: a change that adds a module, a port, an adapter or a dependency direction without the architecture test that fails on the wrong import is a blocking finding, and so is an ADR, architecture document or capability row the task spec named that the diff does not carry.',
    'Blocking findings need evidence; report them through job.findings, then a verdict through job.verdict.',
    'A changed verdict sends the intent back to build. Approve only when every previous blocking finding is answered.',
    '',
    `## Task ${task.id}: ${task.title}`,
    task.spec,
    '',
    `## Acceptance criteria\n${task.acceptance.map((acId) => `- ${acId}`).join('\n')}`,
    '',
    `## Changed files (path and line counts)\n${changedFileLines(changedFiles)}`,
    '',
    'The worktree holds the diff; the list above is metadata.',
  ];
  if ((options.links ?? []).length > 0) {
    lines.push('', `## Build links\n${linkLines(options.links ?? [])}`);
  }
  if ((options.findings ?? []).length > 0) {
    lines.push(
      '',
      `## Previous review findings\n${findingLines(options.findings ?? [])}`,
      '',
      'Re-check each previous finding against the changed bytes. Do not report a finding that is fixed; report the ones that remain and any new blocking defect in the changed bytes.',
    );
  }
  if (options.verify !== undefined && options.verify !== null) {
    lines.push('', `## Previous verify\n${verifyContextLines(options.verify)}`);
  }
  lines.push('', `## Spec\n${specMd}`);
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

const taskPromptBody = (
  task: PlanTask,
  specMd: string,
  options: ReproducePromptOptions,
): string[] => {
  const lines = [
    `## Task ${task.id}: ${task.title}`,
    task.spec,
    '',
    `## Acceptance criteria\n${task.acceptance.map((acId) => `- ${acId}`).join('\n')}`,
    '',
    `## Paths\n${task.paths.map((path) => `- ${path}`).join('\n')}`,
  ];
  if ((options.findings ?? []).length > 0) {
    lines.push(
      '',
      `## Review findings\n${findingLines(options.findings ?? [])}`,
      '',
      'The previous review rejected this task for these findings. Fix every blocking one.',
    );
  }
  if (options.verify !== undefined && options.verify !== null) {
    lines.push('', `## Previous verify\n${verifyContextLines(options.verify)}`);
  }
  if (options.reworkReason !== undefined && options.reworkReason !== '') {
    lines.push('', `## Human rework request\n${options.reworkReason}`);
  }
  lines.push('', `## Spec (context)\n${specMd}`);
  return lines;
};

export function taskReproducePrompt(
  task: PlanTask,
  specMd: string,
  options: ReproducePromptOptions = {},
): string {
  const lines = [
    'You are the reproduce agent for Intentra. Reproduce the reported behaviour before anyone writes a fix.',
    'Change at least one file: a repro note or a failing test.',
    NO_COMMIT_POLICY,
    TEST_ISOLATION_POLICY,
    LONG_OUTPUT_POLICY,
    'Do not implement the fix.',
    'Return a summary of what you reproduced and where through job.result.',
    ...taskPromptBody(task, specMd, options),
  ];
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function testAuthoringPrompt(
  task: PlanTask,
  specMd: string,
  options: ReproducePromptOptions = {},
): string {
  const lines = [
    'You are the test author for Intentra. Write the tests this task names; do not change production code.',
    'Every test must be able to fail: prove it against the current code or a stub before returning.',
    TEST_ISOLATION_POLICY,
    LONG_OUTPUT_POLICY,
    'Return a diff summary and a link through job.diff_summary and job.link.',
    NO_COMMIT_POLICY,
    ...taskPromptBody(task, specMd, options),
  ];
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function taskResearchPrompt(
  task: PlanTask,
  specMd: string,
  options: ReproducePromptOptions = {},
): string {
  const lines = [
    "You are the research agent for Intentra. Answer this task's question from the code and the repository, then write the report.",
    LONG_OUTPUT_POLICY,
    "Write exactly one report at docs/research/YYYY-MM-DD-<slug>.md: today's date, a lowercase slug, the report states the question, the evidence with file:line, the options and the recommendation.",
    NO_COMMIT_POLICY,
    'End the result with a summary under 2 KB; that summary is stored with the task.',
    'Change no other file.',
    ...taskPromptBody(task, specMd, options),
  ];
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function docsPrompt(
  task: PlanTask,
  specMd: string,
  options: ReproducePromptOptions = {},
): string {
  const lines = [
    'You are the documentation agent for Intentra. Write the documentation this task names.',
    NO_COMMIT_POLICY,
    'Change only the files the task paths name; do not change product code.',
    'An ADR is docs/adr/YYYY-MM-DD-topic.md with the heading # YYYY-MM-DD: Topic: the date is the decision date, there are no sequential numbers, two decisions made on one day get distinct topic slugs, and a reference uses the file name.',
    'Return a summary of what you documented through job.result.',
    ...taskPromptBody(task, specMd, options),
  ];
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export interface VerifyDodRow {
  readonly dodRowId: string;
  readonly acId: string;
  readonly testRef: string | null;
  readonly probe: string | null;
}

export function verifyPrompt(
  criteria: readonly string[],
  dodRows: readonly VerifyDodRow[],
  options: VerifyPromptOptions = {},
): string {
  const task = options.task;
  const reportShape =
    '{"gates":[{"criterion":"build","status":"pass","durationMs":0,"exitCode":0}],"claims":[{"statement":"...","status":"fresh"}],"dodRows":[{"dodRowId":"...","status":"pass"}]}';
  const lines =
    task === undefined
      ? [
          'Verify the whole intent on the merged intent branch. The runner has already synced the branch with the workspace base; do not rebase or merge branches yourself.',
          NO_COMMIT_POLICY,
          'Rebuild the project and run the full unit and integration suite, e2e and architecture tests in the worktree, then call submit_report with:',
          reportShape,
          'Report only statuses, durations, exit codes and hashes; never return command output, file contents or diffs.',
          ONE_PROOF_POLICY,
          LONG_OUTPUT_POLICY,
          TEST_ISOLATION_POLICY,
          WORKTREE_CACHE_POLICY,
          'Check the project expectations the change owes: the architecture test for every boundary it touches, the capability row when observable behaviour changes, and the ADR when a decision outlives the change. A missing one is a contradicted claim, not a pass.',
          'Decide the outcome from the results. A mechanical or cross-task integration failure that does not change a task acceptance may be fixed here: edit the worktree, re-run the affected gates and report the final statuses; the runner commits and merges a passing report. A failure that belongs to a task (its DoD row, its accepted behaviour, a security blocker in its change) must go back to that task: fail the DoD row or contradict the claim that task owns, and name the task in your summary. A failed gate or claim with no failed DoD row sends the whole plan back, so name the owning task in a failed DoD row when the failure is task-specific.',
        ]
      : [
          `Verify task ${task.id} ("${task.title}") on its own branch. The branch holds only this task's work; the intent branch does not have it until this verify passes.`,
          NO_COMMIT_POLICY,
          'Run only the light checks on this task change: the linters and typecheck, and the unit tests that cover the changed lines. Do not run the full unit and integration suite, e2e, architecture or database tests; the intent verify runs them once on the merged branch. Use the changed files to pick the tests; a test that used to pass and now fails is a reason to fail this verify.',
          'Check the task against its spec and acceptance: every DoD row of this task, its files and scope, the documents it owes, and no security blocker in the changed lines (secrets, auth bypass, missing validation at a trust boundary, injection, unsafe HTML or SQL, a vulnerable dependency). Report the security check as a claim and a blocker as a contradicted claim or a failed DoD row.',
          'Do not modify files in this verify: it judges the branch, and the orchestrator sends a failed task back to the stage that produced its work.',
          'Run these light checks directly in this session; do not spawn subagents for them.',
          WORKTREE_CACHE_POLICY,
          'Call submit_report with:',
          reportShape,
          'Report only statuses, durations, exit codes and hashes; never return command output, file contents or diffs.',
          ONE_PROOF_POLICY,
          TEST_ISOLATION_POLICY,
          'Check the project expectations the task owes: the architecture test for every boundary it touches, the capability row when observable behaviour changes, and the ADR when a decision outlives the change. A missing one is a contradicted claim, not a pass.',
        ];
  lines.push(
    '',
    `## Gates\n${criteria.map((criterion) => `- ${criterion}`).join('\n')}`,
    '',
    `## DoD rows\n${
      dodRows.length === 0
        ? '(no DoD rows)'
        : dodRows
            .map(
              (row) =>
                `- dodRowId=${row.dodRowId} acId=${row.acId} testRef=${row.testRef ?? '-'} probe=${row.probe ?? '-'}`,
            )
            .join('\n')
    }`,
  );
  if ((options.tasks ?? []).length > 0) {
    lines.push(
      '',
      `## Plan tasks\n${(options.tasks ?? [])
        .map(
          (item) =>
            `- ${item.id}: ${item.title} (acceptance: ${item.acceptance.length === 0 ? '(none)' : item.acceptance.join(', ')})`,
        )
        .join('\n')}`,
    );
  }
  if ((options.changedFiles ?? []).length > 0) {
    lines.push(
      '',
      `## Changed files (path and line counts)\n${changedFileLines(options.changedFiles ?? [])}`,
      '',
      'The worktree holds the diff; the list above is metadata.',
    );
  }
  if ((options.links ?? []).length > 0) {
    lines.push('', `## Build links\n${linkLines(options.links ?? [])}`);
  }
  if ((options.verdicts ?? []).length > 0) {
    lines.push('', `## Review results\n${verdictLines(options.verdicts ?? [])}`);
  }
  if ((options.findings ?? []).length > 0) {
    lines.push('', `## Review findings\n${findingLines(options.findings ?? [])}`);
  }
  if (options.previous !== undefined && options.previous !== null) {
    lines.push('', `## Previous verify\n${verifyContextLines(options.previous)}`);
  }
  lines.push(
    '',
    'Return one entry per DoD row keyed by dodRowId; status is pass, fail or skipped.',
    'A skipped row leaves the stored status unchanged; do not echo testRef, output or file contents.',
  );
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

const studySourceLines = (sources: ProjectSources): string => {
  switch (sources.mode) {
    case 'whole':
      return 'the whole repository';
    case 'paths':
      return sources.paths.map((path) => `- ${path}`).join('\n');
    case 'empty':
      return '(empty: no file is in the source set)';
  }
};

export function studyPrompt(options: StudyPromptOptions): string {
  const claims =
    options.existingClaims.length === 0
      ? '(none)'
      : options.existingClaims.map((claim) => `- ${claim.key}: ${claim.path}`).join('\n');
  const lines = [
    `You are the study agent for Intentra. Read the repository of ${options.project.name} (${options.project.key}) and record what it is and how it works as source-linked claims in project memory.`,
    '',
    `## Project\n${options.project.name} (${options.project.key})`,
    `## Repository\n${options.repository}`,
    `## Source set\n${studySourceLines(options.sources)}`,
    `## Existing claims (key: codeRef path)\n${claims}`,
    '',
    '## What to read',
    'Read the repository structure, the README, AGENTS.md, the documentation directory and the key source files.',
    '',
    '## What to write',
    'Write claims with a stable key, a statement, a probe, an expected value and a codeRef path inside the source set. Verify each claim with `claim_verify` before you return it. Change no file.',
    '',
    'Return {summary, claims, missingPaths, reason?} through `submit_study` or a `study` field in the final result file.',
  ];
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function researchPrompt(card: IntentCard, options: ResearchPromptOptions): string {
  const lines = [
    'You are the research agent for Intentra. Answer the question of this intent from the code and the repository, then write the report.',
    LONG_OUTPUT_POLICY,
    'Write exactly one report at docs/research/YYYY-MM-DD-<slug>.md: today\'s date, a lowercase slug, the report states the question, the evidence with file:line, the options and the recommendation.',
    NO_COMMIT_POLICY,
    'End the result with a summary under 2 KB; that summary is stored with the intent.',
    'Change no other file.',
    '',
    `## Intent card\n${cardLines(card)}`,
  ];
  lines.push(
    '',
    options.followUp === 'review'
      ? 'The review stage reads the report.'
      : 'The spec stage follows this audit.',
  );
  if ((options.findings ?? []).length > 0) {
    lines.push(
      '',
      `## Review findings\n${findingLines(options.findings ?? [])}`,
      '',
      'The previous review rejected the report for these findings. Fix every blocking one in the report.',
    );
  }
  if (options.reworkReason !== undefined && options.reworkReason !== '') {
    lines.push('', `## Human rework request\n${options.reworkReason}`);
  }
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function reproducePrompt(card: IntentCard, options: ReproducePromptOptions = {}): string {
  const lines = [
    'You are the reproduce agent for Intentra. Reproduce the reported behaviour before anyone writes a fix.',
    'Change at least one file: a repro note or a failing test.',
    NO_COMMIT_POLICY,
    TEST_ISOLATION_POLICY,
    LONG_OUTPUT_POLICY,
    'Do not implement the fix.',
    'Return a summary of what you reproduced and where through job.result.',
    '',
    `## Intent card\n${cardLines(card)}`,
  ];
  if ((options.findings ?? []).length > 0) {
    lines.push(
      '',
      `## Review findings\n${findingLines(options.findings ?? [])}`,
      '',
      'The previous review rejected the reproduction for these findings. Fix every blocking one.',
    );
  }
  if (options.reworkReason !== undefined && options.reworkReason !== '') {
    lines.push('', `## Human rework request\n${options.reworkReason}`);
  }
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}

export function documentReviewPrompt(
  card: IntentCard,
  research: ResearchReportView,
  changedFiles: readonly ChangedFileView[],
  options: DocumentReviewPromptOptions = {},
): string {
  const lines = [
    'You are the document reviewer for Intentra. Review the committed research report against the intent card.',
    NO_COMMIT_POLICY,
    'Blocking findings need evidence; report them through job.findings, then a verdict through job.verdict.',
    'A changed verdict sends the intent back to the research stage. Approve only when the report answers the intent and every previous blocking finding.',
    '',
    `## Report\nPath: ${research.reportPath}\nSummary: ${research.summary}`,
    '',
    `## Changed files (path and line counts)\n${changedFileLines(changedFiles)}`,
    '',
    'The worktree holds the report; the list above is metadata.',
  ];
  if ((options.findings ?? []).length > 0) {
    lines.push(
      '',
      `## Previous review findings\n${findingLines(options.findings ?? [])}`,
      '',
      'Re-check each previous finding against the report. Do not report a finding that is fixed; report the ones that remain and any new blocking defect in the report.',
    );
  }
  lines.push(
    '',
    `## Intent card\n${cardLines(card)}`,
    '',
    'The verdict is bound to the research report artifact.',
  );
  return withAgentSection(lines.join('\n'), options.agentSection ?? '');
}
