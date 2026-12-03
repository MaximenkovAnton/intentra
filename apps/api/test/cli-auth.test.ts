import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedUser,
  sha256,
  type Harness,
} from './harness.js';
import { startMockOidc, type MockDeviceState, type MockIdentity, type MockOidc } from './mock-oidc.js';
import { openEventStream, streamEnded } from './sse.js';
import { auditLog, cliLoginFlows, intents, sessions } from '../src/db/schema.js';
import { createSession, SESSION_COOKIE, SESSION_TTL_MS } from '../src/auth/session.js';

const identity: MockIdentity = {
  sub: 'oidc-subject-1',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  picture: 'https://avatar.example.com/ada.png',
  groups: ['engineering'],
};

const CLOCK = new Date('2026-12-03T00:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const FLOW_ID = /^[A-Za-z0-9_-]{43}$/;

interface StartBody {
  flowId: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string | null;
  expiresAt: string;
  intervalSeconds: number;
}

interface PollBody {
  status: 'pending' | 'slow_down' | 'expired' | 'denied' | 'authorized';
  intervalSeconds?: number;
  token?: string;
  expiresAt?: string;
  user?: { id: string; email: string; activeProject: string | null };
}

describe.skipIf(!hasDatabase)('CLI device login and bearer sessions', () => {
  let oidc: MockOidc;
  let harness: Harness;
  let clock = CLOCK;

  const overrides = (): Record<string, string> => ({
    AUTH_MODE: 'oidc',
    OIDC_ISSUER: oidc.issuer,
    OIDC_CLIENT_ID: oidc.clientId,
    OIDC_CLIENT_SECRET: oidc.clientSecret,
    OIDC_REDIRECT_URI: oidc.redirectUri,
    OIDC_ADMIN_GROUP: 'intentra-admins',
  });

  const advance = (seconds: number): void => {
    clock = new Date(clock.getTime() + seconds * 1000);
  };

  const startFlow = async (target: Harness = harness): Promise<StartBody> => {
    const response = await target.app.inject({ method: 'POST', url: '/api/auth/device/start' });
    expect(response.statusCode).toBe(200);
    return response.json<StartBody>();
  };

  const pollFlow = async (flowId: string, target: Harness = harness) =>
    target.app.inject({ method: 'POST', url: '/api/auth/device/poll', payload: { flowId } });

  const loginThroughDevice = async (
    state: MockDeviceState = 'approved',
    target: Harness = harness,
  ): Promise<{ flow: StartBody; body: PollBody }> => {
    oidc.setDeviceState(state);
    const flow = await startFlow(target);
    advance(5);
    const response = await pollFlow(flow.flowId, target);
    expect(response.statusCode).toBe(200);
    return { flow, body: response.json<PollBody>() };
  };

  const bearer = (token: string): { authorization: string } => ({ authorization: `Bearer ${token}` });

  const flowRows = (): Promise<(typeof cliLoginFlows.$inferSelect)[]> =>
    harness.db.select().from(cliLoginFlows);

  const sessionRows = (): Promise<(typeof sessions.$inferSelect)[]> =>
    harness.db.select().from(sessions);

  beforeAll(async () => {
    oidc = await startMockOidc(identity);
    harness = await createHarness(overrides(), { now: () => clock });
  });

  afterAll(async () => {
    await harness.close();
    await oidc.close();
  });

  beforeEach(async () => {
    clock = CLOCK;
    oidc.setIdentity(identity);
    oidc.setDeviceState('pending');
    await resetDatabase(harness.db);
  });

  it('starts a device flow with the IdP user code and interval', async () => {
    const body = await startFlow();
    expect(body.flowId).toMatch(FLOW_ID);
    expect(body.userCode).toBe('ABCD-EFGH');
    expect(body.verificationUri).toBe(`${oidc.issuer}/verify`);
    expect(body.verificationUriComplete).toBe(`${oidc.issuer}/verify?user_code=ABCD-EFGH`);
    expect(body.intervalSeconds).toBe(5);
    expect(new Date(body.expiresAt).getTime()).toBe(clock.getTime() + 900_000);
  });

  it('stores only the flow hash and the encrypted device code', async () => {
    const body = await startFlow();
    const [row] = await flowRows();
    expect(row).toBeDefined();
    expect(row?.flowTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.flowTokenHash).toBe(sha256(body.flowId));
    expect(row?.deviceCodeCiphertext).toMatch(/^v1\./);
    expect(row?.deviceCodeCiphertext).not.toContain(oidc.lastDeviceCode);
    expect(JSON.stringify(row)).not.toContain(body.flowId);
  });

  it('deletes expired flow rows when a flow starts', async () => {
    await harness.db.insert(cliLoginFlows).values({
      flowTokenHash: 'a'.repeat(64),
      deviceCodeCiphertext: null,
      userCode: 'OLD-CODE',
      verificationUri: `${oidc.issuer}/verify`,
      intervalSeconds: 5,
      lastPolledAt: clock,
      expiresAt: new Date(clock.getTime() - 1_000),
      status: 'pending',
    });
    expect(await flowRows()).toHaveLength(1);
    await startFlow();
    const rows = await flowRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.expiresAt.getTime()).toBeGreaterThan(clock.getTime());
  });

  it('returns 404 on the device endpoints without OIDC', async () => {
    const devHarness = await createHarness();
    try {
      const start = await devHarness.app.inject({ method: 'POST', url: '/api/auth/device/start' });
      expect(start.statusCode).toBe(404);
      expect(start.json<{ code: string }>().code).toBe('NOT_FOUND');
      const poll = await devHarness.app.inject({
        method: 'POST',
        url: '/api/auth/device/poll',
        payload: { flowId: 'x'.repeat(43) },
      });
      expect(poll.statusCode).toBe(404);
      expect(poll.json<{ code: string }>().code).toBe('NOT_FOUND');
    } finally {
      await devHarness.close();
    }
  });

  it('returns pending before the user approves', async () => {
    oidc.setDeviceState('pending');
    const flow = await startFlow();
    advance(5);
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(200);
    expect(response.json<PollBody>()).toEqual({ status: 'pending', intervalSeconds: 5 });
  });

  it('returns slow_down when polled before the interval', async () => {
    const flow = await startFlow();
    advance(5);
    const first = await pollFlow(flow.flowId);
    expect(first.json<PollBody>()).toEqual({ status: 'pending', intervalSeconds: 5 });
    advance(1);
    const before = oidc.tokenRequestCount;
    const early = await pollFlow(flow.flowId);
    expect(early.statusCode).toBe(200);
    expect(early.json<PollBody>()).toEqual({ status: 'slow_down', intervalSeconds: 10 });
    expect(oidc.tokenRequestCount - before).toBe(0);
    const [row] = await flowRows();
    expect(row?.intervalSeconds).toBe(10);
    expect(row?.lastPolledAt.getTime()).toBe(clock.getTime());
  });

  it('raises the interval when the IdP answers slow_down', async () => {
    oidc.setDeviceState('slow_down');
    const flow = await startFlow();
    advance(5);
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(200);
    expect(response.json<PollBody>()).toEqual({ status: 'slow_down', intervalSeconds: 10 });
    const [row] = await flowRows();
    expect(row?.intervalSeconds).toBe(10);
  });

  it('completes a device login through polling', async () => {
    const { body } = await loginThroughDevice();
    expect(body.status).toBe('authorized');
    expect(body.token).toMatch(FLOW_ID);
    expect(body.user?.email).toBe('ada@example.com');
    expect(body.user?.activeProject).toBeNull();
    expect(new Date(String(body.expiresAt)).getTime()).toBe(clock.getTime() + SESSION_TTL_MS);
  });

  it('creates a device session with the standard lifetime', async () => {
    const { body } = await loginThroughDevice();
    const rows = await sessionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.authMethod).toBe('device');
    expect(rows[0]?.tokenHash).toBe(sha256(String(body.token)));
    expect(rows[0]?.expiresAt.getTime()).toBe(clock.getTime() + SESSION_TTL_MS);
  });

  it('scrubs the device code when the flow is consumed', async () => {
    const { flow } = await loginThroughDevice();
    const rows = await flowRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBeDefined();
    expect(rows[0]?.status).toBe('consumed');
    expect(rows[0]?.deviceCodeCiphertext).toBeNull();
    expect(rows[0]?.flowTokenHash).toBe(sha256(flow.flowId));
  });

  it('returns 410 when a consumed flow is polled again', async () => {
    const { flow } = await loginThroughDevice();
    const replay = await pollFlow(flow.flowId);
    expect(replay.statusCode).toBe(410);
    expect(replay.json<{ status: string; token?: string }>()).toEqual({ status: 'expired' });
    expect(replay.json<Record<string, unknown>>()).not.toHaveProperty('token');
    advance(1_000);
    const replayAfterExpiry = await pollFlow(flow.flowId);
    expect(replayAfterExpiry.statusCode).toBe(410);
    expect(replayAfterExpiry.json<{ status: string }>()).toEqual({ status: 'expired' });
  });

  it('returns denied when the IdP denies the grant', async () => {
    oidc.setDeviceState('denied');
    const flow = await startFlow();
    advance(5);
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(200);
    expect(response.json<PollBody>()).toEqual({ status: 'denied' });
    expect(await flowRows()).toHaveLength(0);
    expect(await sessionRows()).toHaveLength(0);
  });

  it('returns expired when the IdP device code has expired', async () => {
    oidc.setDeviceState('expired');
    const flow = await startFlow();
    advance(5);
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(200);
    expect(response.json<PollBody>()).toEqual({ status: 'expired' });
    expect(await flowRows()).toHaveLength(0);
  });

  it('expires a flow at the stored lifetime without an IdP call', async () => {
    const flow = await startFlow();
    advance(901);
    const before = oidc.tokenRequestCount;
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(200);
    expect(response.json<PollBody>()).toEqual({ status: 'expired' });
    expect(oidc.tokenRequestCount - before).toBe(0);
    expect(await flowRows()).toHaveLength(0);
  });

  it('returns expired when the stored device code cannot be decrypted', async () => {
    const flow = await startFlow();
    const [row] = await flowRows();
    if (!row) throw new Error('no flow row');
    const [version, iv, ciphertext, tag] = (row.deviceCodeCiphertext ?? '').split('.');
    if (!version || !iv || !ciphertext || !tag) throw new Error('no sealed device code');
    const flipped = Buffer.from(
      Buffer.from(tag, 'base64url').map((byte) => byte ^ 1),
    ).toString('base64url');
    await harness.db
      .update(cliLoginFlows)
      .set({ deviceCodeCiphertext: `${version}.${iv}.${ciphertext}.${flipped}` })
      .where(eq(cliLoginFlows.id, row.id));
    advance(5);
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(200);
    expect(response.json<PollBody>()).toEqual({ status: 'expired' });
    expect(await flowRows()).toHaveLength(0);
    expect(await sessionRows()).toHaveLength(0);
  });

  it('rejects an unknown flow id', async () => {
    const response = await pollFlow('A'.repeat(43));
    expect(response.statusCode).toBe(404);
    expect(response.json<{ code: string }>().code).toBe('NOT_FOUND');
  });

  it('rejects a poll without a flow id', async () => {
    const empty = await harness.app.inject({ method: 'POST', url: '/api/auth/device/poll', payload: {} });
    expect(empty.statusCode).toBe(400);
    expect(empty.json<{ code: string }>().code).toBe('VALIDATION');
    const blank = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/device/poll',
      payload: { flowId: '' },
    });
    expect(blank.statusCode).toBe(400);
    expect(blank.json<{ code: string }>().code).toBe('VALIDATION');
  });

  it('returns 502 when the IdP fails', async () => {
    const failingOidc = await startMockOidc(identity);
    const failingHarness = await createHarness({
      AUTH_MODE: 'oidc',
      OIDC_ISSUER: failingOidc.issuer,
      OIDC_CLIENT_ID: failingOidc.clientId,
      OIDC_CLIENT_SECRET: failingOidc.clientSecret,
      OIDC_REDIRECT_URI: failingOidc.redirectUri,
      OIDC_ADMIN_GROUP: 'intentra-admins',
    });
    await failingOidc.close();
    try {
      const start = await failingHarness.app.inject({ method: 'POST', url: '/api/auth/device/start' });
      expect(start.statusCode).toBe(502);
      expect(start.json<{ code: string }>().code).toBe('UPSTREAM_FAILED');
    } finally {
      await failingHarness.close();
    }
    const flow = await startFlow();
    oidc.setDeviceState('server_error');
    advance(5);
    const poll = await pollFlow(flow.flowId);
    expect(poll.statusCode).toBe(502);
    expect(poll.json<{ code: string }>().code).toBe('UPSTREAM_FAILED');
  });

  it('refuses to link an unverified email', async () => {
    await seedUser(harness.db, { email: 'ada@example.com' });
    oidc.setIdentity({ ...identity, emailVerified: false });
    oidc.setDeviceState('approved');
    const flow = await startFlow();
    advance(5);
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(401);
    expect(response.json<{ code: string }>().code).toBe('AUTH_REQUIRED');
    expect(await sessionRows()).toHaveLength(0);
    expect(await flowRows()).toHaveLength(0);
  });

  it('bearer session reads projects and intents', async () => {
    const user = await seedUser(harness.db, { email: 'ada@example.com', name: 'Ada Lovelace' });
    const project = await seedProject(harness.db, user.id);
    const [intent] = await harness.db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Bearer reads',
        statement: 'A bearer session reads the same routes as a cookie session.',
        createdBy: user.id,
      })
      .returning();
    if (!intent) throw new Error('intent insert returned no row');
    const session = await createSession(harness.db, {
      userId: user.id,
      authMethod: 'device',
      ip: null,
      userAgent: 'vitest',
      now: clock,
    });
    const me = await harness.app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(session.token) });
    expect(me.statusCode).toBe(200);
    expect(me.json<{ email: string }>().email).toBe('ada@example.com');
    const projects = await harness.app.inject({
      method: 'GET',
      url: '/api/projects',
      headers: bearer(session.token),
    });
    expect(projects.statusCode).toBe(200);
    expect(projects.json<{ items: { key: string }[] }>().items.map((item) => item.key)).toContain('intentra');
    const detail = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intent.id}`,
      headers: bearer(session.token),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json<{ intent: { id: string } }>().intent.id).toBe(intent.id);
  });

  it('renews a near-expiry bearer session without a cookie', async () => {
    const user = await seedUser(harness.db);
    const seedNow = new Date(clock.getTime() - 2 * DAY_MS);
    const bearerSession = await createSession(harness.db, {
      userId: user.id,
      authMethod: 'device',
      ip: null,
      userAgent: 'vitest',
      now: seedNow,
    });
    expect(bearerSession.expiresAt.getTime()).toBe(clock.getTime() + 12 * DAY_MS);
    const bearerResponse = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: bearer(bearerSession.token),
    });
    expect(bearerResponse.statusCode).toBe(200);
    expect(bearerResponse.headers['set-cookie']).toBeUndefined();
    const [bearerRow] = await harness.db
      .select()
      .from(sessions)
      .where(eq(sessions.id, bearerSession.sessionId));
    expect(bearerRow?.expiresAt.getTime()).toBe(clock.getTime() + SESSION_TTL_MS);

    const cookieSession = await createSession(harness.db, {
      userId: user.id,
      authMethod: 'dev',
      ip: null,
      userAgent: 'vitest',
      now: seedNow,
    });
    const cookieResponse = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: `${SESSION_COOKIE}=${cookieSession.token}` },
    });
    expect(cookieResponse.statusCode).toBe(200);
    expect(String(cookieResponse.headers['set-cookie'])).toContain('intentra_session=');
  });

  it('rejects an invalid bearer token even with a valid cookie', async () => {
    const user = await seedUser(harness.db);
    const cookieSession = await createSession(harness.db, {
      userId: user.id,
      authMethod: 'dev',
      ip: null,
      userAgent: 'vitest',
      now: clock,
    });
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: `${SESSION_COOKIE}=${cookieSession.token}`, authorization: 'Bearer not-a-session' },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json<{ code: string }>().code).toBe('AUTH_REQUIRED');
  });

  it('logout deletes the bearer session', async () => {
    const { body } = await loginThroughDevice();
    const token = String(body.token);
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: bearer(token),
    });
    expect(response.statusCode).toBe(200);
    expect(typeof response.json<{ redirectUrl: string | null }>().redirectUrl).toBe('string');
    expect(response.json<{ redirectUrl: string | null }>().redirectUrl).toContain('/logout');
    expect(response.headers['set-cookie']).toBeUndefined();
    const after = await harness.app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(token) });
    expect(after.statusCode).toBe(401);
  });

  it('opens the event stream with a bearer token', async () => {
    const user = await seedUser(harness.db);
    const project = await seedProject(harness.db, user.id);
    const session = await createSession(harness.db, {
      userId: user.id,
      authMethod: 'device',
      ip: null,
      userAgent: 'vitest',
      now: clock,
    });
    const address = await harness.app.listen({ port: 0, host: '127.0.0.1' });
    const stream = await openEventStream(address, '', { authorization: session.token });
    try {
      const event = harness.events.publish({
        type: 'intent.updated',
        projectId: project.id,
        data: { intentId: project.id },
      });
      expect(stream.contentType).toContain('text/event-stream');
      const buffer = await stream.readUntil((text) => text.includes(event.id));
      expect(buffer).toContain(event.id);
    } finally {
      stream.abort();
    }
  });

  it('closes the event stream when the bearer session is deleted', async () => {
    const user = await seedUser(harness.db);
    await seedProject(harness.db, user.id);
    const session = await createSession(harness.db, {
      userId: user.id,
      authMethod: 'device',
      ip: null,
      userAgent: 'vitest',
      now: clock,
    });
    const heartbeatHarness = await createHarness(overrides(), {
      now: () => clock,
      sseHeartbeatMs: 50,
    });
    try {
      const address = await heartbeatHarness.app.listen({ port: 0, host: '127.0.0.1' });
      const stream = await openEventStream(address, '', { authorization: session.token });
      await heartbeatHarness.db.delete(sessions).where(eq(sessions.id, session.sessionId));
      const buffer = await streamEnded(stream);
      expect(buffer).not.toContain('data: ');
    } finally {
      await heartbeatHarness.close();
    }
  });

  it('keeps the cookie login and the origin guard unchanged', async () => {
    const loginResponse = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/login?redirect=/projects',
      headers: { 'user-agent': 'vitest' },
    });
    expect(loginResponse.statusCode).toBe(302);
    const location = loginResponse.headers.location;
    expect(typeof location).toBe('string');
    const stateCookie = loginResponse.cookies.find((cookie) => cookie.name === 'intentra_oidc');
    expect(stateCookie).toBeDefined();
    const authorizeResponse = await fetch(String(location), { redirect: 'manual' });
    expect(authorizeResponse.status).toBe(302);
    const callbackUrl = new URL(String(authorizeResponse.headers.get('location')));
    const callbackResponse = await harness.app.inject({
      method: 'GET',
      url: `${callbackUrl.pathname}${callbackUrl.search}`,
      headers: { cookie: `intentra_oidc=${stateCookie?.value ?? ''}`, 'user-agent': 'vitest' },
    });
    expect(callbackResponse.statusCode).toBe(302);
    const sessionCookie = callbackResponse.cookies.find((cookie) => cookie.name === 'intentra_session');
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite?.toLowerCase()).toBe('lax');

    const crossSite = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        cookie: `${SESSION_COOKIE}=${sessionCookie?.value ?? ''}`,
        origin: 'https://evil.example.com',
      },
    });
    expect(crossSite.statusCode).toBe(403);
    expect(crossSite.json<{ code: string }>().code).toBe('FORBIDDEN');
  });

  it('records a device login without secrets', async () => {
    const { body, flow } = await loginThroughDevice();
    const rows = await harness.db.select().from(auditLog).where(eq(auditLog.action, 'auth.login'));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.meta).toEqual(expect.objectContaining({ method: 'device' }));
    const serialized = JSON.stringify(rows[0]?.meta);
    expect(serialized).not.toContain(String(body.token));
    expect(serialized).not.toContain(oidc.lastDeviceCode);
    expect(serialized).not.toContain(flow.flowId);
    expect(serialized).not.toContain(flow.userCode);
  });

  it('completes a login across instances and a restart', async () => {
    const instanceA = await createHarness(overrides(), { now: () => clock });
    const instanceB = await createHarness(overrides(), { now: () => clock });
    try {
      oidc.setDeviceState('approved');
      const firstFlow = await startFlow(instanceA);
      advance(5);
      const firstPoll = await pollFlow(firstFlow.flowId, instanceB);
      expect(firstPoll.statusCode).toBe(200);
      expect(firstPoll.json<PollBody>().status).toBe('authorized');
    } finally {
      await instanceA.close();
      await instanceB.close();
    }
    const restartedA = await createHarness(overrides(), { now: () => clock });
    const secondFlow = await (async () => {
      try {
        return await startFlow(restartedA);
      } finally {
        await restartedA.close();
      }
    })();
    const restartedB = await createHarness(overrides(), { now: () => clock });
    try {
      oidc.setDeviceState('approved');
      advance(5);
      const secondPoll = await pollFlow(secondFlow.flowId, restartedB);
      expect(secondPoll.statusCode).toBe(200);
      expect(secondPoll.json<PollBody>().status).toBe('authorized');
    } finally {
      await restartedB.close();
    }
  });

  it('rejects an invalid ID token', async () => {
    oidc.setDeviceState('invalid_audience');
    const flow = await startFlow();
    advance(5);
    const response = await pollFlow(flow.flowId);
    expect(response.statusCode).toBe(502);
    expect(response.json<{ code: string }>().code).toBe('UPSTREAM_FAILED');
    expect(await sessionRows()).toHaveLength(0);
    const rows = await flowRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('pending');
  });
});
