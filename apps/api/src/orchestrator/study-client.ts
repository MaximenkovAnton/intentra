import type { FastifyInstance } from 'fastify';
import type { Claim, CreateClaimInput, ValidateClaimInput } from '@intentra/contracts';
import type { StudyClaimsClient } from '../study/result.js';

interface ErrorBody {
  readonly message?: unknown;
}

export function createInternalStudyClaims(
  app: FastifyInstance,
  token: string | null,
): StudyClaimsClient {
  const call = async <T>(
    method: 'GET' | 'POST',
    url: string,
    payload?: unknown,
  ): Promise<T> => {
    if (token === null) throw new Error('MEMORY_INTERNAL_TOKEN is not configured');
    let response;
    try {
      response = await app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${token}` },
        ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
      });
    } catch (error: unknown) {
      throw new Error(
        `the internal memory claims API is unreachable: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      let detail = '';
      try {
        const body = response.json<ErrorBody>();
        if (typeof body.message === 'string') detail = `: ${body.message}`;
      } catch {
        detail = '';
      }
      throw new Error(`the internal memory claims API answered ${response.statusCode}${detail}`);
    }
    try {
      return response.json<T>();
    } catch (error: unknown) {
      throw new Error(
        `the internal memory claims API returned invalid JSON: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  };

  return {
    list: async (projectId) => {
      const response = await call<{ items: Claim[] }>(
        'GET',
        `/api/internal/memory/claims?projectId=${encodeURIComponent(projectId)}&limit=50`,
      );
      return response.items;
    },
    create: (input: CreateClaimInput) =>
      call<Claim>('POST', '/api/internal/memory/claims', input),
    validate: (claimId: string, input: ValidateClaimInput) =>
      call<Claim>(
        'POST',
        `/api/internal/memory/claims/${encodeURIComponent(claimId)}/validate`,
        input,
      ),
  };
}
