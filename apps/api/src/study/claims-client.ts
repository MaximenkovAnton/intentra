import {
  ClaimSchema,
  type Claim,
  type CreateClaimInput,
} from '@intentra/contracts';

export interface StudyClaimsClient {
  create(input: CreateClaimInput): Promise<Claim>;
  markStale(input: {
    readonly projectId: string;
    readonly claimId: string;
    readonly runRef: string;
  }): Promise<Claim>;
}

export class StudyClaimsError extends Error {
  override readonly name = 'StudyClaimsError';
}

export type StudyClaimsFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface HttpStudyClaimsClientOptions {
  readonly baseUrl?: string;
  readonly internalApiUrl?: string;
  readonly token?: string | null;
  readonly memory?: { readonly internalToken: string | null };
  readonly timeoutMs?: number;
  readonly fetchImpl?: StudyClaimsFetch;
}

const DEFAULT_TIMEOUT_MS = 10_000;

export class HttpStudyClaimsClient implements StudyClaimsClient {
  private readonly baseUrl: string;
  private readonly token: string | null;
  private readonly timeoutMs: number;
  private readonly fetchImpl: StudyClaimsFetch;

  constructor(options: HttpStudyClaimsClientOptions) {
    this.baseUrl = (options.baseUrl ?? options.internalApiUrl ?? '').replace(/\/+$/, '');
    this.token =
      options.token !== undefined
        ? options.token
        : options.memory !== undefined
          ? options.memory.internalToken
          : null;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl =
      options.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  async create(input: CreateClaimInput): Promise<Claim> {
    return this.post('/api/internal/memory/claims', input);
  }

  async markStale(input: {
    readonly projectId: string;
    readonly claimId: string;
    readonly runRef: string;
  }): Promise<Claim> {
    return this.post(
      `/api/internal/memory/claims/${encodeURIComponent(input.claimId)}/validate`,
      {
        projectId: input.projectId,
        outcome: 'stale',
        verifiedBy: 'study',
        commit: input.runRef,
      },
    );
  }

  private async post(path: string, body: unknown): Promise<Claim> {
    if (this.token === null || this.token === '') {
      throw new StudyClaimsError('MEMORY_INTERNAL_TOKEN is not configured');
    }
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.token}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new StudyClaimsError('the internal memory claims API is unreachable');
    }
    if (response.status === 401) {
      throw new StudyClaimsError('the internal memory claims API rejected the memory token (401)');
    }
    if (!response.ok) {
      throw new StudyClaimsError(`the internal memory claims API answered ${response.status}`);
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new StudyClaimsError('the internal memory claims API returned an invalid response');
    }
    const parsed = ClaimSchema.safeParse(payload);
    if (!parsed.success) {
      throw new StudyClaimsError('the internal memory claims API returned an invalid claim');
    }
    return parsed.data;
  }
}
