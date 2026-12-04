import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export interface MockIdentity {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  groups: string[];
  emailVerified?: boolean;
}

export type MockDeviceState =
  | 'pending'
  | 'approved'
  | 'slow_down'
  | 'denied'
  | 'expired'
  | 'server_error'
  | 'invalid_audience';

export interface MockOidc {
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly lastDeviceCode: string;
  readonly tokenRequestCount: number;
  setIdentity(identity: MockIdentity): void;
  setDeviceState(state: MockDeviceState): void;
  close(): Promise<void>;
}

const CLIENT_ID = 'intentra-test';
const CLIENT_SECRET = 'test-client-secret';
export const MOCK_REDIRECT_URI = 'http://localhost:8080/api/auth/callback';

const DEVICE_CODE = 'device-code-secret';
const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

interface AuthorizationCode {
  readonly nonce: string;
  readonly codeChallenge: string;
  readonly redirectUri: string;
}

const readBody = async (request: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
};

const sendJson = (response: ServerResponse, status: number, body: unknown): void => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};

const base64url = (value: Buffer): string => value.toString('base64url');

export async function startMockOidc(initialIdentity: MockIdentity): Promise<MockOidc> {
  let identity = initialIdentity;
  let deviceState: MockDeviceState = 'pending';
  let tokenRequestCount = 0;
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const publicJwk = await exportJWK(publicKey);
  const kid = 'intentra-test-key';
  const codes = new Map<string, AuthorizationCode>();

  const signIdentityToken = async (audience: string, nonce?: string): Promise<string> =>
    new SignJWT({
      sub: identity.sub,
      email: identity.email,
      email_verified: identity.emailVerified ?? true,
      name: identity.name,
      ...(identity.picture ? { picture: identity.picture } : {}),
      groups: identity.groups,
      ...(nonce === undefined ? {} : { nonce }),
    })
      .setProtectedHeader({ alg: 'RS256', kid })
      .setIssuer(issuerUrl)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

  const sendDeviceToken = async (response: ServerResponse, audience: string): Promise<void> => {
    sendJson(response, 200, {
      access_token: 'mock-access-token',
      token_type: 'Bearer',
      expires_in: 300,
      id_token: await signIdentityToken(audience),
    });
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/.well-known/openid-configuration') {
      sendJson(response, 200, {
        issuer: issuerUrl,
        authorization_endpoint: `${issuerUrl}/authorize`,
        device_authorization_endpoint: `${issuerUrl}/device`,
        token_endpoint: `${issuerUrl}/token`,
        jwks_uri: `${issuerUrl}/jwks`,
        end_session_endpoint: `${issuerUrl}/logout`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        scopes_supported: ['openid', 'profile', 'email', 'groups'],
        token_endpoint_auth_methods_supported: ['client_secret_post'],
        code_challenge_methods_supported: ['S256'],
      });
      return;
    }
    if (url.pathname === '/jwks') {
      sendJson(response, 200, { keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }] });
      return;
    }
    if (url.pathname === '/device') {
      sendJson(response, 200, {
        device_code: DEVICE_CODE,
        user_code: 'ABCD-EFGH',
        verification_uri: `${issuerUrl}/verify`,
        verification_uri_complete: `${issuerUrl}/verify?user_code=ABCD-EFGH`,
        expires_in: 900,
        interval: 5,
      });
      return;
    }
    if (url.pathname === '/authorize') {
      const redirectUri = url.searchParams.get('redirect_uri') ?? '';
      const nonce = url.searchParams.get('nonce') ?? '';
      const codeChallenge = url.searchParams.get('code_challenge') ?? '';
      const state = url.searchParams.get('state') ?? '';
      const code = base64url(createHash('sha256').update(`${Date.now()}-${Math.random()}`).digest());
      codes.set(code, { nonce, codeChallenge, redirectUri });
      const target = new URL(redirectUri);
      target.searchParams.set('code', code);
      target.searchParams.set('state', state);
      response.writeHead(302, { location: target.toString() });
      response.end();
      return;
    }
    if (url.pathname === '/token') {
      tokenRequestCount += 1;
      const body = new URLSearchParams(await readBody(request));
      if (body.get('client_id') !== CLIENT_ID || body.get('client_secret') !== CLIENT_SECRET) {
        sendJson(response, 401, { error: 'invalid_client' });
        return;
      }
      if (body.get('grant_type') === DEVICE_GRANT_TYPE) {
        if (body.get('device_code') !== DEVICE_CODE) {
          sendJson(response, 400, { error: 'invalid_grant' });
          return;
        }
        switch (deviceState) {
          case 'pending':
            sendJson(response, 400, { error: 'authorization_pending' });
            return;
          case 'slow_down':
            sendJson(response, 400, { error: 'slow_down' });
            return;
          case 'denied':
            sendJson(response, 400, { error: 'access_denied' });
            return;
          case 'expired':
            sendJson(response, 400, { error: 'expired_token' });
            return;
          case 'server_error':
            sendJson(response, 500, { error: 'server_error' });
            return;
          case 'invalid_audience':
            await sendDeviceToken(response, 'another-client');
            return;
          case 'approved':
            await sendDeviceToken(response, CLIENT_ID);
            return;
        }
      }
      const code = body.get('code') ?? '';
      const pending = codes.get(code);
      if (!pending) {
        sendJson(response, 400, { error: 'invalid_grant' });
        return;
      }
      codes.delete(code);
      const verifier = body.get('code_verifier') ?? '';
      const challenge = base64url(createHash('sha256').update(verifier).digest());
      if (challenge !== pending.codeChallenge) {
        sendJson(response, 400, { error: 'invalid_grant', error_description: 'PKCE verification failed' });
        return;
      }
      sendJson(response, 200, {
        access_token: 'mock-access-token',
        token_type: 'Bearer',
        expires_in: 300,
        id_token: await signIdentityToken(CLIENT_ID, pending.nonce),
      });
      return;
    }
    sendJson(response, 404, { error: 'not_found' });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('mock OIDC has no port');
  const issuerUrl = `http://127.0.0.1:${address.port}`;

  return {
    issuer: issuerUrl,
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUri: MOCK_REDIRECT_URI,
    get lastDeviceCode() {
      return DEVICE_CODE;
    },
    get tokenRequestCount() {
      return tokenRequestCount;
    },
    setIdentity(next: MockIdentity) {
      identity = next;
    },
    setDeviceState(next: MockDeviceState) {
      deviceState = next;
    },
    close() {
      return new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}
