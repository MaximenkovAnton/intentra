import type { IntentStatus, StageKind, Workflow, WorkflowStage } from '@intentra/contracts';
import type { IntentRow } from '../db/schema.js';
import { workflowById } from './catalog.js';

export interface ReworkTarget {
  readonly kind: StageKind;
  readonly status: IntentStatus;
}

export const intentWorkflowFor = (intent: Pick<IntentRow, 'workflowId'>): Workflow =>
  intent.workflowId === null
    ? workflowById('delivery', 'intent')
    : workflowById(intent.workflowId, 'intent');

export function nextStageOf(workflow: Workflow, after: StageKind | null): WorkflowStage | null {
  if (after === null) return workflow.stages[0] ?? null;
  const index = workflow.stages.findIndex((stage) => stage.kind === after);
  if (index < 0) throw new Error(`Stage ${after} is not in workflow ${workflow.id}`);
  return workflow.stages[index + 1] ?? null;
}

export function stageBefore(workflow: Workflow, kind: StageKind): WorkflowStage | null {
  const index = workflow.stages.findIndex((stage) => stage.kind === kind);
  return index <= 0 ? null : (workflow.stages[index - 1] ?? null);
}

export const hasStage = (workflow: Workflow, kind: StageKind): boolean =>
  workflow.stages.some((stage) => stage.kind === kind);

export function reworkTarget(workflow: Workflow, target: 'build' | 'plan'): ReworkTarget | null {
  if (target === 'plan') return hasStage(workflow, 'plan') ? { kind: 'plan', status: 'planned' } : null;
  if (hasStage(workflow, 'build')) return { kind: 'build', status: 'building' };
  const before = stageBefore(workflow, 'review');
  return before === null ? null : { kind: before.kind, status: 'clarifying' };
}
