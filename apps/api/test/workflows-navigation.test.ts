import { describe, expect, it } from 'vitest';
import { workflowById } from '../src/workflows/catalog.js';
import {
  hasStage,
  intentWorkflowFor,
  nextStageOf,
  reworkTarget,
  stageBefore,
} from '../src/workflows/navigation.js';

describe('workflow navigation', () => {
  it('follows the delivery order from the catalog and stops after accept', () => {
    const delivery = workflowById('delivery', 'intent');
    expect(nextStageOf(delivery, null)?.kind).toBe('intake');
    expect(nextStageOf(delivery, 'intake')?.kind).toBe('spec');
    // The task verify is light; the full verify of the merged branch runs after review.
    expect(nextStageOf(delivery, 'review')?.kind).toBe('verify');
    expect(hasStage(delivery, 'verify')).toBe(true);
    expect(nextStageOf(delivery, 'verify')?.kind).toBe('accept');
    expect(nextStageOf(delivery, 'accept')).toBeNull();
  });

  it('reads the workflow named on the intent and rejects an unknown one', () => {
    expect(intentWorkflowFor({ workflowId: null }).id).toBe('delivery');
    expect(intentWorkflowFor({ workflowId: 'research' }).stages.map((stage) => stage.kind)).toEqual([
      'intake',
      'research',
      'review',
      'accept',
    ]);
    expect(() => intentWorkflowFor({ workflowId: 'feature-delivery' })).toThrow(
      'Workflow "feature-delivery" not found',
    );
  });

  it('maps a rework target to the stage the workflow starts', () => {
    const research = workflowById('research', 'intent');
    expect(reworkTarget(research, 'plan')).toBeNull();
    expect(reworkTarget(research, 'build')).toEqual({ kind: 'research', status: 'clarifying' });
    const quickFix = workflowById('quick-fix', 'intent');
    expect(reworkTarget(quickFix, 'plan')).toEqual({ kind: 'plan', status: 'planned' });
    expect(reworkTarget(quickFix, 'build')).toEqual({ kind: 'build', status: 'building' });
  });

  it('reports the stage before a kind and whether the workflow has it', () => {
    const bugfix = workflowById('bugfix', 'intent');
    expect(stageBefore(bugfix, 'spec')?.kind).toBe('reproduce');
    expect(stageBefore(bugfix, 'intake')).toBeNull();
    expect(hasStage(bugfix, 'spec_critic')).toBe(false);
    expect(() => nextStageOf(bugfix, 'spec_critic')).toThrow(
      'Stage spec_critic is not in workflow bugfix',
    );
  });
});
