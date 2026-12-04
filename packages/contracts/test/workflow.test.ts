import { describe, expect, it } from 'vitest';
import {
  MemoryStageSchema,
  StageIdSchema,
  StageKindSchema,
  WorkflowIdSchema,
  WorkflowListSchema,
  WorkflowSchema,
  WorkflowScopeSchema,
  WorkflowStageSchema,
} from '../src/index.js';

describe('workflow contracts', () => {
  it('exports the workflow types and parses a workflow', () => {
    const stage = WorkflowStageSchema.parse({ id: 'spec_critic', kind: 'spec_critic', title: 'Spec review' });
    expect(stage.id).toBe('spec_critic');
    expect(WorkflowListSchema.parse({ items: [] }).items).toEqual([]);
    expect(WorkflowScopeSchema.parse('intent')).toBe('intent');
    expect(WorkflowIdSchema.parse('feature-delivery')).toBe('feature-delivery');
    expect(StageIdSchema.parse('spec_critic')).toBe('spec_critic');
    expect(
      WorkflowSchema.parse({
        id: 'delivery',
        title: 'Delivery',
        scope: 'intent',
        stages: [{ id: 'intake', kind: 'intake', title: 'Intake' }],
      }).id,
    ).toBe('delivery');
  });

  it('rejects an unknown scope, an unknown stage kind and an empty stage list', () => {
    const workflow = { id: 'delivery', title: 'Delivery', scope: 'intent' };
    expect(
      WorkflowSchema.safeParse({
        ...workflow,
        scope: 'epic',
        stages: [{ id: 'intake', kind: 'intake', title: 'Intake' }],
      }).success,
    ).toBe(false);
    expect(
      WorkflowSchema.safeParse({
        ...workflow,
        stages: [{ id: 'intake', kind: 'epic', title: 'Intake' }],
      }).success,
    ).toBe(false);
    expect(WorkflowSchema.safeParse({ ...workflow, stages: [] }).success).toBe(false);
    expect(
      WorkflowSchema.safeParse({
        ...workflow,
        id: 'Delivery',
        stages: [{ id: 'intake', kind: 'intake', title: 'Intake' }],
      }).success,
    ).toBe(false);
    expect(
      WorkflowStageSchema.safeParse({ id: 'Spec Critic', kind: 'spec_critic', title: 'Spec review' }).success,
    ).toBe(false);
  });

  it('knows the thirteen stage kinds', () => {
    expect(StageKindSchema.options).toEqual([
      'intake',
      'spec',
      'spec_critic',
      'plan',
      'build',
      'review',
      'verify',
      'accept',
      'discuss',
      'research',
      'reproduce',
      'tests',
      'docs',
    ]);
    for (const kind of StageKindSchema.options) {
      expect(MemoryStageSchema.parse(kind)).toBe(kind);
    }
    expect(MemoryStageSchema.safeParse('epic').success).toBe(false);
  });
});
