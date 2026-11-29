import type { PlanTask } from '@intentra/contracts';
import { withAgentSection } from '../agents/prompt.js';

export const BUILD_VERIFICATION_POLICY =
  'Run the linters and only the unit/integration tests affected by your change; do not run the full suite, e2e or architecture tests: they run once at the verify stage. Exceptions: the task itself is to write or change such a test, or a test that used to pass now fails (run it). Report the commands and exit codes.';

export interface PlanPromptOptions {
  readonly stacks?: readonly string[];
  readonly lenses?: readonly string[];
  readonly agentSection?: string;
}

const choiceList = (values: readonly string[], fallback: string): string =>
  values.length === 0 ? fallback : values.join(', ');

export function planPrompt(
  specMd: string,
  acIds: readonly string[],
  options: PlanPromptOptions = {},
): string {
  return withAgentSection(
    [
      'You are planner for Intentra. Turn the spec into at most 10 build tasks a runner can execute.',
      'Every task: id (slug), title, spec under 8 KB, dependsOn, paths, acceptance (AC ids from the spec), reviewLens.',
      'Every AC id must be covered by at least one task; no task may have more than 4 direct dependents; no cycles.',
      `Choose stack only from this list: ${choiceList(options.stacks ?? [], '(none — omit stack)')}.`,
      `Choose reviewLens only from this list: ${choiceList(options.lenses ?? [], '(none — use general-purpose)')}.`,
      '',
      `## Acceptance criteria\n${acIds.map((acId) => `- ${acId}`).join('\n')}`,
      '',
      `## Spec\n${specMd}`,
      '',
      'Call submit_plan with the plan; do not return it any other way.',
      '',
      '## submit_plan input schema\n{"plan":{"tasks":[{"id":"api","title":"...","spec":"...","dependsOn":[],"paths":["apps/api/src"],"acceptance":["AC-1"],"stack":"react","reviewLens":"code-reviewer"}]}}',
    ].join('\n'),
    options.agentSection ?? '',
  );
}

export function buildPrompt(task: PlanTask, specMd: string, agentSection = ''): string {
  return withAgentSection(
    [
      'You are the build agent for Intentra. Implement the task in the repository worktree.',
      'Return a commit, a diff summary and a link through job.diff_summary and job.link.',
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
      `## Review lens\n${task.reviewLens}`,
      '',
      `## Spec (context)\n${specMd}`,
    ].join('\n'),
    agentSection,
  );
}

export function reviewPrompt(
  task: PlanTask,
  specMd: string,
  diffSummaries: readonly string[],
  agentSection = '',
): string {
  return withAgentSection(
    [
      `You are the review lens "${task.reviewLens}" for Intentra. Review the diff summary against the task and its AC.`,
      'Blocking findings need evidence; report them through job.findings, then a verdict through job.verdict.',
      'At most two rounds. A changed verdict sends the intent back to build.',
      '',
      `## Task ${task.id}: ${task.title}`,
      task.spec,
      '',
      `## Acceptance criteria\n${task.acceptance.map((acId) => `- ${acId}`).join('\n')}`,
      '',
      `## Diff summary\n${diffSummaries.length === 0 ? '(no diff summary)' : diffSummaries.join('\n')}`,
      '',
      `## Spec\n${specMd}`,
    ].join('\n'),
    agentSection,
  );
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
  agentSection = '',
): string {
  return withAgentSection(
    [
      'Run the project gates, the full unit and integration suite, e2e and architecture tests in the worktree, then call submit_report with:',
      '{"gates":[{"criterion":"build","status":"pass","durationMs":0,"exitCode":0}],"claims":[{"statement":"...","status":"fresh"}],"dodRows":[{"dodRowId":"...","status":"pass"}]}',
      'Report only statuses, durations, exit codes and hashes; never return command output, file contents or diffs.',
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
      '',
      'Return one entry per DoD row keyed by dodRowId; status is pass, fail or skipped.',
      'A skipped row leaves the stored status unchanged; do not echo testRef, output or file contents.',
    ].join('\n'),
    agentSection,
  );
}
