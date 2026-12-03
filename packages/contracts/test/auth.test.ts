import { describe, expect, it } from 'vitest';
import { SessionSchema } from '../src/index.js';

const base = {
  id: '00000000-0000-4000-8000-000000000001',
  userId: '00000000-0000-4000-8000-000000000002',
  expiresAt: '2026-12-17T00:00:00.000Z',
};

describe('SessionSchema', () => {
  it('accepts the device auth method', () => {
    expect(SessionSchema.parse({ ...base, authMethod: 'device' }).authMethod).toBe('device');
    expect(() => SessionSchema.parse({ ...base, authMethod: 'password' })).toThrow();
  });
});
