import { and, eq, lte } from 'drizzle-orm';
import type { DeviceStartResponse } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { cliLoginFlows, type UserRow } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { openDeviceCode, sealDeviceCode } from './device-codes.js';
import { provisionUser } from './provisioning.js';
import type { OidcService } from './oidc.js';
import {
  createSession,
  findSession,
  generateToken,
  hashToken,
  toAuthUser,
  type AuthUser,
} from './session.js';

export interface DeviceStartDeps {
  readonly db: Database;
  readonly oidc: OidcService;
  readonly sessionSecret: string;
  readonly now: () => Date;
}

export interface DeviceLoginDeps extends DeviceStartDeps {
  readonly adminGroup: string;
}

export interface DeviceRequestMeta {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

export type DevicePollOutcome =
  | { readonly kind: 'pending'; readonly intervalSeconds: number }
  | { readonly kind: 'slow_down'; readonly intervalSeconds: number }
  | { readonly kind: 'expired' }
  | { readonly kind: 'denied' }
  | { readonly kind: 'consumed' }
  | {
      readonly kind: 'authorized';
      readonly token: string;
      readonly expiresAt: Date;
      readonly user: AuthUser;
      readonly subject: string;
    };

const INTERVAL_STEP_SECONDS = 5;

export async function startDeviceLogin(deps: DeviceStartDeps): Promise<DeviceStartResponse> {
  const now = deps.now();
  await deps.db.delete(cliLoginFlows).where(lte(cliLoginFlows.expiresAt, now));
  const authorization = await deps.oidc.startDeviceAuthorization();
  const flowId = generateToken();
  const expiresAt = new Date(now.getTime() + authorization.expiresInSeconds * 1000);
  await deps.db.insert(cliLoginFlows).values({
    flowTokenHash: hashToken(flowId),
    deviceCodeCiphertext: sealDeviceCode(deps.sessionSecret, authorization.deviceCode),
    userCode: authorization.userCode,
    verificationUri: authorization.verificationUri,
    verificationUriComplete: authorization.verificationUriComplete,
    intervalSeconds: authorization.intervalSeconds,
    lastPolledAt: now,
    expiresAt,
    status: 'pending',
    updatedAt: now,
  });
  return {
    flowId,
    userCode: authorization.userCode,
    verificationUri: authorization.verificationUri,
    verificationUriComplete: authorization.verificationUriComplete,
    expiresAt: expiresAt.toISOString(),
    intervalSeconds: authorization.intervalSeconds,
  };
}

const deletePendingFlow = async (deps: DeviceLoginDeps, id: string): Promise<boolean> => {
  const deleted = await deps.db
    .delete(cliLoginFlows)
    .where(and(eq(cliLoginFlows.id, id), eq(cliLoginFlows.status, 'pending')))
    .returning({ id: cliLoginFlows.id });
  return deleted.length > 0;
};

const raiseInterval = async (
  deps: DeviceLoginDeps,
  id: string,
  intervalSeconds: number,
  now: Date,
): Promise<boolean> => {
  const updated = await deps.db
    .update(cliLoginFlows)
    .set({ intervalSeconds, lastPolledAt: now, updatedAt: now })
    .where(and(eq(cliLoginFlows.id, id), eq(cliLoginFlows.status, 'pending')))
    .returning({ id: cliLoginFlows.id });
  return updated.length > 0;
};

export async function pollDeviceLogin(
  deps: DeviceLoginDeps,
  flowId: string,
  request: DeviceRequestMeta,
): Promise<DevicePollOutcome> {
  const now = deps.now();
  const [row] = await deps.db
    .select()
    .from(cliLoginFlows)
    .where(eq(cliLoginFlows.flowTokenHash, hashToken(flowId)))
    .limit(1);
  if (!row) throw new HttpError('NOT_FOUND', 'Device flow not found');
  if (row.status === 'consumed') return { kind: 'consumed' };
  if (row.expiresAt.getTime() <= now.getTime()) {
    return (await deletePendingFlow(deps, row.id)) ? { kind: 'expired' } : { kind: 'consumed' };
  }
  const deviceCode =
    row.deviceCodeCiphertext === null ? null : openDeviceCode(deps.sessionSecret, row.deviceCodeCiphertext);
  if (deviceCode === null) {
    return (await deletePendingFlow(deps, row.id)) ? { kind: 'expired' } : { kind: 'consumed' };
  }
  if (now.getTime() - row.lastPolledAt.getTime() < row.intervalSeconds * 1000) {
    const intervalSeconds = row.intervalSeconds + INTERVAL_STEP_SECONDS;
    return (await raiseInterval(deps, row.id, intervalSeconds, now))
      ? { kind: 'slow_down', intervalSeconds }
      : { kind: 'consumed' };
  }
  const stamped = await deps.db
    .update(cliLoginFlows)
    .set({ lastPolledAt: now, updatedAt: now })
    .where(and(eq(cliLoginFlows.id, row.id), eq(cliLoginFlows.status, 'pending')))
    .returning({ id: cliLoginFlows.id });
  if (stamped.length === 0) return { kind: 'consumed' };

  const state = await deps.oidc.pollDeviceAuthorization(deviceCode);
  switch (state.kind) {
    case 'pending':
      return { kind: 'pending', intervalSeconds: row.intervalSeconds };
    case 'slow_down': {
      const intervalSeconds = row.intervalSeconds + INTERVAL_STEP_SECONDS;
      return (await raiseInterval(deps, row.id, intervalSeconds, now))
        ? { kind: 'slow_down', intervalSeconds }
        : { kind: 'consumed' };
    }
    case 'denied':
      return (await deletePendingFlow(deps, row.id)) ? { kind: 'denied' } : { kind: 'consumed' };
    case 'expired':
      return (await deletePendingFlow(deps, row.id)) ? { kind: 'expired' } : { kind: 'consumed' };
    case 'authorized': {
      const consumed = await deps.db
        .update(cliLoginFlows)
        .set({ status: 'consumed', deviceCodeCiphertext: null, updatedAt: now })
        .where(and(eq(cliLoginFlows.id, row.id), eq(cliLoginFlows.status, 'pending')))
        .returning({ id: cliLoginFlows.id });
      if (consumed.length === 0) return { kind: 'consumed' };
      let user: UserRow;
      try {
        user = await provisionUser(deps.db, state.identity, deps.adminGroup);
      } catch (error) {
        if (error instanceof HttpError && error.code === 'AUTH_REQUIRED') {
          await deps.db.delete(cliLoginFlows).where(eq(cliLoginFlows.id, row.id));
        }
        throw error;
      }
      const session = await createSession(deps.db, {
        userId: user.id,
        authMethod: 'device',
        ip: request.ip,
        userAgent: request.userAgent,
        now,
      });
      const authenticated = await findSession(deps.db, session.token, now);
      if (!authenticated) throw new Error('device session was not persisted');
      return {
        kind: 'authorized',
        token: session.token,
        expiresAt: session.expiresAt,
        user: toAuthUser(authenticated.user, authenticated.activeProjectKey, authenticated.activeWorkspaceKey),
        subject: state.identity.subject,
      };
    }
  }
}
