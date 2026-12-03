import * as client from 'openid-client';
import type { OidcConfig } from '../config.js';
import { HttpError } from '../errors.js';
import type { PendingOidcState } from './state.js';

export interface OidcIdentity {
  readonly subject: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly groups: string[];
}

export interface DeviceAuthorizationStart {
  readonly deviceCode: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly verificationUriComplete: string | null;
  readonly expiresInSeconds: number;
  readonly intervalSeconds: number;
}

export type DeviceAuthorizationState =
  | { readonly kind: 'pending' }
  | { readonly kind: 'slow_down' }
  | { readonly kind: 'denied' }
  | { readonly kind: 'expired' }
  | { readonly kind: 'authorized'; readonly identity: OidcIdentity };

export interface OidcService {
  createAuthorizationRequest(redirectPath: string): Promise<{ url: URL; pending: PendingOidcState }>;
  completeLogin(callbackUrl: URL, pending: PendingOidcState): Promise<OidcIdentity>;
  endSessionUrl(): URL | null;
  startDeviceAuthorization(): Promise<DeviceAuthorizationStart>;
  pollDeviceAuthorization(deviceCode: string): Promise<DeviceAuthorizationState>;
}

const OIDC_SCOPES = 'openid profile email groups';
const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';
const DEVICE_DEFAULT_INTERVAL_SECONDS = 5;

const readString = (claims: Record<string, unknown>, key: string): string | null => {
  const value = claims[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
};

const identityFromClaims = (
  claims: Record<string, unknown> | undefined,
  issuer: string,
): OidcIdentity | null => {
  if (!claims) return null;
  if (claims.iss !== issuer) return null;
  const subject = typeof claims.sub === 'string' ? claims.sub : '';
  const email = readString(claims, 'email');
  if (!subject || !email) return null;
  const name = readString(claims, 'name') ?? readString(claims, 'preferred_username') ?? email;
  return {
    subject,
    email,
    emailVerified: claims.email_verified === true,
    name,
    avatarUrl: readString(claims, 'picture'),
    groups: normalizeGroups(claims.groups),
  };
};

export const normalizeGroups = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))];
};

export async function createOidcService(config: OidcConfig, publicUrl: string): Promise<OidcService> {
  const issuerUrl = new URL(config.issuer);
  // shortcut: plain HTTP issuers are accepted for local/dev Pocket ID; production config uses HTTPS.
  const discoveryOptions = issuerUrl.protocol === 'http:' ? { execute: [client.allowInsecureRequests] } : undefined;
  const configuration = await client.discovery(
    issuerUrl,
    config.clientId,
    {},
    client.ClientSecretPost(config.clientSecret),
    discoveryOptions,
  );

  return {
    async createAuthorizationRequest(redirectPath: string) {
      const state = client.randomState();
      const nonce = client.randomNonce();
      const codeVerifier = client.randomPKCECodeVerifier();
      const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
      const url = client.buildAuthorizationUrl(configuration, {
        redirect_uri: config.redirectUri,
        scope: OIDC_SCOPES,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        state,
        nonce,
      });
      return { url, pending: { state, nonce, codeVerifier, redirectPath } };
    },

    async completeLogin(callbackUrl: URL, pending: PendingOidcState): Promise<OidcIdentity> {
      const tokens = await client.authorizationCodeGrant(configuration, callbackUrl, {
        pkceCodeVerifier: pending.codeVerifier,
        expectedState: pending.state,
        expectedNonce: pending.nonce,
        idTokenExpected: true,
      });
      const identity = identityFromClaims(tokens.claims(), config.issuer);
      if (!identity) throw new HttpError('AUTH_REQUIRED', 'OIDC response has no usable identity');
      return identity;
    },

    async startDeviceAuthorization(): Promise<DeviceAuthorizationStart> {
      let response: Awaited<ReturnType<typeof client.initiateDeviceAuthorization>>;
      try {
        response = await client.initiateDeviceAuthorization(configuration, { scope: OIDC_SCOPES });
      } catch {
        throw new HttpError('UPSTREAM_FAILED', 'OIDC device authorization failed');
      }
      return {
        deviceCode: response.device_code,
        userCode: response.user_code,
        verificationUri: response.verification_uri,
        verificationUriComplete: response.verification_uri_complete ?? null,
        expiresInSeconds: response.expires_in,
        intervalSeconds: response.interval ?? DEVICE_DEFAULT_INTERVAL_SECONDS,
      };
    },

    async pollDeviceAuthorization(deviceCode: string): Promise<DeviceAuthorizationState> {
      let tokens: Awaited<ReturnType<typeof client.genericGrantRequest>>;
      try {
        tokens = await client.genericGrantRequest(configuration, DEVICE_GRANT_TYPE, {
          device_code: deviceCode,
        });
      } catch (error) {
        if (error instanceof HttpError) throw error;
        const code = error instanceof client.ResponseBodyError ? error.error : undefined;
        switch (code) {
          case 'authorization_pending':
            return { kind: 'pending' };
          case 'slow_down':
            return { kind: 'slow_down' };
          case 'access_denied':
            return { kind: 'denied' };
          case 'expired_token':
            return { kind: 'expired' };
          default:
            throw new HttpError('UPSTREAM_FAILED', 'OIDC device authorization failed');
        }
      }
      const identity = identityFromClaims(tokens.claims(), config.issuer);
      if (!identity) throw new HttpError('UPSTREAM_FAILED', 'OIDC device authorization returned no usable identity');
      return { kind: 'authorized', identity };
    },

    endSessionUrl(): URL | null {
      const metadata = configuration.serverMetadata();
      if (!metadata.end_session_endpoint) return null;
      try {
        return client.buildEndSessionUrl(configuration, {
          post_logout_redirect_uri: `${publicUrl.replace(/\/$/, '')}/login`,
        });
      } catch {
        return null;
      }
    },
  };
}
