import { describe, expect, it } from 'vitest';
import type { Claim, CreateClaimInput } from '@intentra/contracts';
import {
  HttpStudyClaimsClient,
  StudyClaimsError,
  type StudyClaimsFetch,
} from '../src/study/claims-client.js';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const INTENT_ID = '22222222-2222-4222-8222-222222222222';
const CLAIM_ID = '33333333-3333-4333-8333-333333333333';
const TOKEN = 'study-secret-token-0123456789';

const claim = (overrides: Partial<Claim> = {}): Claim => ({
  id: CLAIM_ID,
  projectId: PROJECT_ID,
  intentId: INTENT_ID,
  key: 'readme-exists',
  statement: 'The repository has a README.',
  probe: { type: 'file-exists', spec: 'README.md' },
  expected: 'README.md exists',
  status: 'unverified',
  codeRef: { path: 'README.md', blobSha: 'sha-readme' },
  verifiedBy: null,
  verifiedAt: null,
  commit: null,
  blobSha: 'sha-readme',
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
  ...overrides,
});

const createInput: CreateClaimInput = {
  projectId: PROJECT_ID,
  intentId: INTENT_ID,
  key: 'readme-exists',
  statement: 'The repository has a README.',
  probe: { type: 'file-exists', spec: 'README.md' },
  expected: 'README.md exists',
  codeRef: { path: 'README.md', blobSha: 'sha-readme' },
};

const clientWith = (
  fetchImpl: StudyClaimsFetch,
  token: string | null = TOKEN,
): HttpStudyClaimsClient =>
  new HttpStudyClaimsClient({
    baseUrl: 'http://internal.test/',
    token,
    fetchImpl,
  });

describe('HttpStudyClaimsClient', () => {
  it('sends the bearer token and posts claim create and stale validation', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const stale = claim({
      status: 'stale',
      verifiedBy: 'study',
      verifiedAt: '2026-12-08T00:00:01.000Z',
      commit: 'study:intent',
    });
    const fetchImpl: StudyClaimsFetch = async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/validate')) {
        return new Response(JSON.stringify(stale), { status: 200 });
      }
      return new Response(JSON.stringify(claim()), { status: 201 });
    };
    const client = clientWith(fetchImpl);

    const created = await client.create(createInput);
    expect(created).toEqual(claim());
    const marked = await client.markStale({
      projectId: PROJECT_ID,
      claimId: CLAIM_ID,
      runRef: 'study:intent',
    });
    expect(marked).toEqual(stale);

    expect(calls).toHaveLength(2);
    const first = calls[0];
    const second = calls[1];
    if (first === undefined || second === undefined) throw new Error('fetch calls are missing');
    expect(first.url).toBe('http://internal.test/api/internal/memory/claims');
    expect(first.init.method).toBe('POST');
    const firstHeaders = new Headers(first.init.headers);
    expect(firstHeaders.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(firstHeaders.get('content-type')).toBe('application/json');
    expect(JSON.parse(String(first.init.body))).toEqual(createInput);
    expect(first.init.signal).toBeInstanceOf(AbortSignal);

    expect(second.url).toBe(
      `http://internal.test/api/internal/memory/claims/${CLAIM_ID}/validate`,
    );
    expect(second.init.method).toBe('POST');
    expect(JSON.parse(String(second.init.body))).toEqual({
      projectId: PROJECT_ID,
      outcome: 'stale',
      verifiedBy: 'study',
      commit: 'study:intent',
    });
  });

  it('fails safely without a token and calls no fetch', async () => {
    let called = false;
    const client = clientWith(async () => {
      called = true;
      return new Response(JSON.stringify(claim()), { status: 201 });
    }, null);

    const error = await client.create(createInput).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(StudyClaimsError);
    expect(error instanceof Error ? error.message : '').toContain('MEMORY_INTERNAL_TOKEN');
    expect(called).toBe(false);
  });

  it('maps a protected-claim conflict to null', async () => {
    const client = clientWith(async () =>
      new Response(JSON.stringify({ code: 'CONFLICT', message: 'Claim is protected' }), {
        status: 409,
      }),
    );
    expect(await client.create(createInput)).toBeNull();
    expect(
      await client.markStale({ projectId: PROJECT_ID, claimId: CLAIM_ID, runRef: 'study:intent' }),
    ).toBeNull();
  });

  it.each([
    {
      name: '401',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ message: `bad token ${TOKEN}` }), {
          status: 401,
        })) satisfies StudyClaimsFetch,
      part: '401',
    },
    {
      name: 'another non-2xx response',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ message: `denied ${TOKEN}` }), {
          status: 503,
        })) satisfies StudyClaimsFetch,
      part: '503',
    },
    {
      name: 'unreachable network',
      fetchImpl: (async () => {
        throw new Error(`connect failed with ${TOKEN}`);
      }) satisfies StudyClaimsFetch,
      part: 'unreachable',
    },
  ])('maps $name to a safe StudyClaimsError without the token', async ({ fetchImpl, part }) => {
    const client = clientWith(fetchImpl);
    const error = await client.create(createInput).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(StudyClaimsError);
    const message = error instanceof Error ? error.message : '';
    expect(message).toContain(part);
    expect(message).not.toContain(TOKEN);
  });

  it.each([
    {
      name: 'an invalid claim shape',
      response: new Response(JSON.stringify({ ...claim(), id: 'not-an-id' }), { status: 201 }),
      part: 'invalid claim',
    },
    {
      name: 'a non-JSON body',
      response: new Response('not json', { status: 201 }),
      part: 'invalid response',
    },
  ])('rejects $name with StudyClaimsError', async ({ response, part }) => {
    const client = clientWith(async () => response);
    const error = await client.markStale({
      projectId: PROJECT_ID,
      claimId: CLAIM_ID,
      runRef: 'study:intent',
    }).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(StudyClaimsError);
    expect(error instanceof Error ? error.message : '').toContain(part);
  });
});
