import { describe, expect, it } from 'vitest';
import { openDeviceCode, sealDeviceCode } from '../src/auth/device-codes.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const OTHER_SECRET = 'another-session-secret-0123456789ab';
const PLAINTEXT = 'dev-code-secret';

const parts = (sealed: string): string[] => {
  const split = sealed.split('.');
  if (split.length !== 4) throw new Error(`sealed device code has ${split.length} parts`);
  return split;
};

const flip = (value: string): string => `${value[0] === 'A' ? 'B' : 'A'}${value.slice(1)}`;

describe('device code sealing', () => {
  it('round-trips a device code and rejects tampering', () => {
    const first = sealDeviceCode(SECRET, PLAINTEXT);
    const second = sealDeviceCode(SECRET, PLAINTEXT);
    const [firstVersion, firstIv, firstCiphertext, firstTag] = parts(first);
    const [, secondIv] = parts(second);
    expect(firstVersion).toBe('v1');
    expect(firstIv).not.toBe(secondIv);
    expect(Buffer.from(String(firstIv), 'base64url')).toHaveLength(12);
    expect(Buffer.from(String(secondIv), 'base64url')).toHaveLength(12);
    expect(openDeviceCode(SECRET, first)).toBe(PLAINTEXT);
    expect(openDeviceCode(SECRET, second)).toBe(PLAINTEXT);
    expect(openDeviceCode(SECRET, `v1.${firstIv}.${flip(String(firstCiphertext))}.${firstTag}`)).toBeNull();
    expect(openDeviceCode(SECRET, `v1.${firstIv}.${firstCiphertext}.${flip(String(firstTag))}`)).toBeNull();
    expect(openDeviceCode(SECRET, `v2.${firstIv}.${firstCiphertext}.${firstTag}`)).toBeNull();
    expect(openDeviceCode(OTHER_SECRET, first)).toBeNull();
  });
});
