import { expect, it } from 'vitest';
import { PlanTaskSchema } from '../src/plan.js';

const base = {
  id: 'web-ui',
  title: 'Web UI',
  spec: 'Все экраны §10.',
  acceptance: ['AC-1'],
  reviewLens: 'test-reviewer',
};

it('accepts an optional workflow slug and rejects a label', () => {
  expect(PlanTaskSchema.parse({ ...base, workflow: 'frontend' }).workflow).toBe('frontend');
  expect(PlanTaskSchema.parse(base).workflow).toBeUndefined();
  expect(() => PlanTaskSchema.parse({ ...base, workflow: 'Frontend UI' })).toThrow();
});
