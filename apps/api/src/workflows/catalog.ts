import type { IntentCard, StageKind, Workflow, WorkflowId, WorkflowScope, WorkflowStage } from '@intentra/contracts';
import { STAGE_LIMITS } from '../orchestrator/stages.js';

export class WorkflowNotFoundError extends Error {
  readonly code = 'WORKFLOW_NOT_FOUND' as const;

  constructor(id: string, scope: WorkflowScope) {
    super(`Workflow "${id}" not found in scope "${scope}"`);
    this.name = 'WorkflowNotFoundError';
  }
}

const STAGE_ROUNDS: Partial<Record<StageKind, number>> = STAGE_LIMITS;

const STAGE_TITLES: Record<StageKind, string> = {
  intake: 'Intake',
  spec: 'Spec',
  spec_critic: 'Spec review',
  plan: 'Plan',
  build: 'Build',
  review: 'Review',
  verify: 'Verify',
  accept: 'Acceptance',
  discuss: 'Discussion',
  research: 'Research',
  reproduce: 'Reproduce',
  tests: 'Tests',
  docs: 'Docs',
};

const stage = (kind: StageKind): WorkflowStage => {
  const maxRounds = STAGE_ROUNDS[kind];
  return {
    id: kind,
    kind,
    title: STAGE_TITLES[kind],
    ...(maxRounds === undefined ? {} : { maxRounds }),
  };
};

const workflow = (
  id: WorkflowId,
  title: string,
  scope: WorkflowScope,
  kinds: readonly StageKind[],
): Workflow => ({ id, title, scope, stages: kinds.map(stage) });

export const INTENT_WORKFLOWS: readonly Workflow[] = [
  workflow('delivery', 'Delivery', 'intent', [
    'intake',
    'spec',
    'spec_critic',
    'plan',
    'build',
    'review',
    'verify',
    'accept',
  ]),
  workflow('quick-fix', 'Quick fix', 'intent', [
    'intake',
    'spec',
    'plan',
    'build',
    'review',
    'verify',
    'accept',
  ]),
  workflow('bugfix', 'Bugfix', 'intent', [
    'intake',
    'reproduce',
    'spec',
    'plan',
    'build',
    'review',
    'verify',
    'accept',
  ]),
  workflow('project-setup', 'Project setup', 'intent', [
    'intake',
    'research',
    'spec',
    'plan',
    'build',
    'review',
    'verify',
    'accept',
  ]),
  workflow('research', 'Research', 'intent', ['intake', 'research', 'review', 'accept']),
  workflow('study', 'Study', 'intent', ['research', 'review', 'accept']),
];

export const TASK_WORKFLOWS: readonly Workflow[] = [
  workflow('feature-delivery', 'Feature delivery', 'task', ['build', 'verify']),
  workflow('quick-fix', 'Quick fix', 'task', ['build', 'verify']),
  workflow('bugfix', 'Bugfix', 'task', ['reproduce', 'build', 'verify']),
  workflow('test-authoring', 'Test authoring', 'task', ['tests', 'verify']),
  workflow('research', 'Research', 'task', ['research']),
  workflow('docs', 'Docs', 'task', ['docs']),
];

export const WORKFLOWS: readonly Workflow[] = [...INTENT_WORKFLOWS, ...TASK_WORKFLOWS];

const INTENT_KIND_WORKFLOW: Record<IntentCard['kind'], WorkflowId> = {
  feature: 'delivery',
  bugfix: 'bugfix',
  'quick-fix': 'quick-fix',
  research: 'research',
  'project-setup': 'project-setup',
};

const isIntentCardKind = (kind: string): kind is IntentCard['kind'] => kind in INTENT_KIND_WORKFLOW;

export function workflowById(id: string, scope: WorkflowScope): Workflow {
  const found = WORKFLOWS.find((item) => item.id === id && item.scope === scope);
  if (found === undefined) throw new WorkflowNotFoundError(id, scope);
  return found;
}

export function workflowForIntentKind(kind: string): Workflow {
  if (!isIntentCardKind(kind)) throw new WorkflowNotFoundError(kind, 'intent');
  return workflowById(INTENT_KIND_WORKFLOW[kind], 'intent');
}

export function workflowForTaskId(workflowId: string | undefined): Workflow {
  return workflowById(workflowId ?? 'feature-delivery', 'task');
}

export function taskWorkflowStages(workflowId: string | undefined): readonly StageKind[] {
  return workflowForTaskId(workflowId).stages.map((item) => item.kind);
}

export type TaskReviewVariant = 'code' | 'document' | 'test';

export function taskReviewVariant(workflowId: string | undefined): TaskReviewVariant {
  const id = workflowForTaskId(workflowId).id;
  if (id === 'research' || id === 'docs') return 'document';
  if (id === 'test-authoring') return 'test';
  return 'code';
}
