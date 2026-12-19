import { describe, expect, it } from 'vitest';
import { IntentCardSchema, IntentDetailSchema, IntentSchema } from '../src/index.js';

const card = {
  objective: 'Ship the fix',
  users: ['operators'],
  jobs: ['report a failure'],
  inScope: ['the failing endpoint'],
  outOfScope: ['the redesign'],
  constraints: [],
  successSignals: ['no 500'],
  assumptions: [],
  risks: [],
  openQuestions: [],
};

describe('intent card contracts', () => {
  it('requires purpose, expected outcome and one alternative', () => {
    expect(IntentCardSchema.safeParse({ ...card, kind: 'feature', purpose: '', expectedOutcome: 'No 500', alternatives: ['patch'] }).success).toBe(false);
    expect(IntentCardSchema.safeParse({ ...card, kind: 'feature', purpose: 'Fix it', expectedOutcome: '', alternatives: ['patch'] }).success).toBe(false);
    expect(IntentCardSchema.safeParse({ ...card, kind: 'feature', purpose: 'Fix it', expectedOutcome: 'No 500', alternatives: [] }).success).toBe(false);
    expect(
      IntentCardSchema.parse({
        ...card,
        kind: 'bugfix',
        purpose: 'Fix it',
        expectedOutcome: 'No 500',
        alternatives: ['patch', 'rewrite'],
      }),
    ).toMatchObject({ kind: 'bugfix', purpose: 'Fix it', expectedOutcome: 'No 500', alternatives: ['patch', 'rewrite'] });
  });

  it('defaults the kind to feature and rejects an unknown kind', () => {
    expect(IntentCardSchema.parse({ ...card, purpose: 'Fix it', expectedOutcome: 'No 500', alternatives: ['patch'] }).kind).toBe('feature');
    expect(IntentCardSchema.safeParse({ ...card, purpose: 'Fix it', expectedOutcome: 'No 500', alternatives: ['patch'], kind: 'epic' }).success).toBe(false);
    expect(
      IntentCardSchema.parse({ ...card, purpose: 'Fix it', expectedOutcome: 'No 500', alternatives: ['patch'], kind: 'bugfix' }).kind,
    ).toBe('bugfix');
  });

  it('carries a nullable workflow id on the intent', () => {
    const intent = {
      id: '6f1b3a52-9b52-4a9d-8f2e-1a2b3c4d5e6f',
      workspaceId: '9f1b3a52-9b52-4a9d-8f2e-1a2b3c4d5e6f',
      workspaceKey: 'demo-ws',
      projectId: '7f1b3a52-9b52-4a9d-8f2e-1a2b3c4d5e6f',
      projects: [],
      title: 'Fix it',
      statement: 'The endpoint returns 500',
      status: 'draft',
      priority: 'normal',
      createdBy: '8f1b3a52-9b52-4a9d-8f2e-1a2b3c4d5e6f',
      createdAt: '2026-12-04T00:00:00.000Z',
      acceptedAt: null,
      pausedAt: null,
    };
    expect(IntentSchema.parse({ ...intent, workflowId: null }).workflowId).toBeNull();
    expect(IntentSchema.parse({ ...intent, workflowId: 'delivery' }).workflowId).toBe('delivery');
    expect(IntentSchema.safeParse({ ...intent, workflowId: 'Delivery' }).success).toBe(false);
    expect(
      IntentDetailSchema.parse({ intent: { ...intent, workflowId: 'delivery' }, card: null, participants: [], openEscalations: [] })
        .intent.workflowId,
    ).toBe('delivery');
  });
});
