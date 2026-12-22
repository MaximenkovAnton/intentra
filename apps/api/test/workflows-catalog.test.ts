import { describe, expect, it } from 'vitest';
import { WorkflowListSchema } from '@intentra/contracts';
import {
  INTENT_WORKFLOWS,
  TASK_WORKFLOWS,
  WORKFLOWS,
  WorkflowNotFoundError,
  taskReviewVariant,
  taskWorkflowStages,
  workflowById,
  workflowForIntentKind,
  workflowForTaskId,
} from '../src/workflows/catalog.js';

const kinds = (workflowId: string, scope: 'intent' | 'task'): readonly string[] =>
  workflowById(workflowId, scope).stages.map((stage) => stage.kind);

const codeOf = (run: () => unknown): string => {
  try {
    run();
    return 'no error';
  } catch (error) {
    return error instanceof WorkflowNotFoundError ? error.code : 'wrong error';
  }
};

describe('workflow catalog', () => {
  it('lists the six intent workflows and their stages', () => {
    expect(INTENT_WORKFLOWS.map((item) => item.id)).toEqual([
      'delivery',
      'quick-fix',
      'bugfix',
      'project-setup',
      'research',
      'study',
    ]);
    expect(kinds('delivery', 'intent')).toEqual([
      'intake',
      'spec',
      'spec_critic',
      'plan',
      'build',
      'review',
      'verify',
      'accept',
    ]);
    expect(kinds('quick-fix', 'intent')).toEqual([
      'intake',
      'spec',
      'plan',
      'build',
      'review',
      'verify',
      'accept',
    ]);
    expect(kinds('bugfix', 'intent')).toEqual([
      'intake',
      'reproduce',
      'spec',
      'plan',
      'build',
      'review',
      'verify',
      'accept',
    ]);
    expect(kinds('project-setup', 'intent')).toEqual([
      'intake',
      'research',
      'spec',
      'plan',
      'build',
      'review',
      'verify',
      'accept',
    ]);
    expect(kinds('research', 'intent')).toEqual(['intake', 'research', 'review', 'accept']);
    expect(kinds('study', 'intent')).toEqual(['research', 'review', 'accept']);
  });

  it('lists the six task workflows and their stages', () => {
    expect(TASK_WORKFLOWS.map((item) => item.id)).toEqual([
      'feature-delivery',
      'quick-fix',
      'bugfix',
      'test-authoring',
      'research',
      'docs',
    ]);
    expect(kinds('feature-delivery', 'task')).toEqual(['build', 'verify']);
    expect(kinds('quick-fix', 'task')).toEqual(['build', 'verify']);
    expect(kinds('bugfix', 'task')).toEqual(['reproduce', 'build', 'verify']);
    expect(kinds('test-authoring', 'task')).toEqual(['tests', 'verify']);
    expect(kinds('research', 'task')).toEqual(['research']);
    expect(kinds('docs', 'task')).toEqual(['docs']);
  });

  it('returns a workflow by id and scope and rejects the other scope', () => {
    expect(workflowById('delivery', 'intent').id).toBe('delivery');
    expect(workflowById('study', 'intent').id).toBe('study');
    expect(workflowById('feature-delivery', 'task').id).toBe('feature-delivery');
    expect(workflowById('quick-fix', 'intent').stages.map((stage) => stage.kind)).not.toEqual(
      workflowById('quick-fix', 'task').stages.map((stage) => stage.kind),
    );
    expect(() => workflowById('feature-delivery', 'intent')).toThrow(WorkflowNotFoundError);
    expect(() => workflowById('feature-delivery', 'intent')).toThrow(/feature-delivery.*intent/);
    expect(codeOf(() => workflowById('feature-delivery', 'intent'))).toBe('WORKFLOW_NOT_FOUND');
    expect(codeOf(() => workflowById('deploy', 'task'))).toBe('WORKFLOW_NOT_FOUND');
  });

  it('maps the card kind to the intent workflow', () => {
    expect(workflowForIntentKind('feature').id).toBe('delivery');
    expect(workflowForIntentKind('bugfix').id).toBe('bugfix');
    expect(workflowForIntentKind('quick-fix').id).toBe('quick-fix');
    expect(workflowForIntentKind('research').id).toBe('research');
    expect(workflowForIntentKind('research').stages.map((stage) => stage.kind)).toEqual([
      'intake',
      'research',
      'review',
      'accept',
    ]);
    expect(workflowForIntentKind('project-setup').id).toBe('project-setup');
    expect(codeOf(() => workflowForIntentKind('epic'))).toBe('WORKFLOW_NOT_FOUND');
  });

  it('maps a plan task workflow and defaults an absent one', () => {
    for (const id of ['feature-delivery', 'quick-fix', 'bugfix', 'test-authoring', 'research', 'docs']) {
      expect(workflowForTaskId(id).id).toBe(id);
    }
    expect(workflowForTaskId(undefined).id).toBe('feature-delivery');
    expect(codeOf(() => workflowForTaskId('delivery'))).toBe('WORKFLOW_NOT_FOUND');
  });

  it('returns the stage kinds of a task workflow', () => {
    expect(taskWorkflowStages('bugfix')).toEqual(['reproduce', 'build', 'verify']);
    expect(taskWorkflowStages('test-authoring')).toEqual(['tests', 'verify']);
    expect(taskWorkflowStages(undefined)).toEqual(['build', 'verify']);
  });

  it('maps each task workflow to its review variant', () => {
    expect(taskReviewVariant('research')).toBe('document');
    expect(taskReviewVariant('docs')).toBe('document');
    expect(taskReviewVariant('test-authoring')).toBe('test');
    for (const id of ['feature-delivery', 'quick-fix', 'bugfix', undefined]) {
      expect(taskReviewVariant(id)).toBe('code');
    }
  });

  it('takes stage round limits from STAGE_LIMITS', () => {
    const delivery = new Map(workflowById('delivery', 'intent').stages.map((stage) => [stage.kind, stage]));
    expect(delivery.get('spec')?.maxRounds).toBe(3);
    expect(delivery.get('spec_critic')?.maxRounds).toBe(2);
    expect(delivery.get('plan')?.maxRounds).toBe(3);
    expect(delivery.get('build')?.maxRounds).toBe(3);
    expect(delivery.get('review')?.maxRounds).toBe(2);
    expect(delivery.get('intake')?.maxRounds).toBeUndefined();
    expect(workflowById('feature-delivery', 'task').stages[0]?.maxRounds).toBe(3);
  });

  it('parses every catalog workflow through the wire schema', () => {
    const parsed = WorkflowListSchema.parse({ items: WORKFLOWS });
    expect(parsed.items).toHaveLength(12);
    expect(
      parsed.items
        .find((item) => item.id === 'delivery' && item.scope === 'intent')
        ?.stages.map((stage) => stage.id),
    ).toEqual(['intake', 'spec', 'spec_critic', 'plan', 'build', 'review', 'verify', 'accept']);
    for (const item of parsed.items) {
      for (const stage of item.stages) expect(stage.id).toBe(stage.kind);
    }
  });
});
