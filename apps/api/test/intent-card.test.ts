import { describe, expect, it } from 'vitest';
import { readStoredCard } from '../src/intents/card.js';

const legacy = {
  objective: 'Ship the fix',
  users: ['operators'],
  jobs: ['report a failure'],
  inScope: ['the failing endpoint'],
  outOfScope: ['the redesign'],
  constraints: ['control plane only'],
  successSignals: ['no 500'],
  assumptions: ['Postgres is up'],
  risks: ['the fix regresses'],
  openQuestions: ['which endpoint'],
};

describe('stored intent card', () => {
  it('reads a card stored before the required fields with legacy defaults', () => {
    const card = readStoredCard(legacy);
    expect(card).toMatchObject({
      kind: 'feature',
      purpose: '',
      expectedOutcome: '',
      alternatives: [],
      objective: 'Ship the fix',
      users: ['operators'],
    });
    expect(readStoredCard(null)).toBeNull();
    expect(readStoredCard([])).toBeNull();
    expect(readStoredCard('card')).toBeNull();
    expect(readStoredCard({ objective: 'x' })).toBeNull();
  });
});
