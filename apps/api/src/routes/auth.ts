import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  ApiErrorSchema,
  DevicePollExpiredSchema,
  DevicePollInputSchema,
  DevicePollResponseSchema,
  DeviceStartResponseSchema,
  type DevicePollResponse,
  LogoutResponseSchema,
  MeSchema,
  UpdateMeInputSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser } from '../auth/rbac.js';
import { HttpError } from '../errors.js';
import {
  createSession,
  deleteSession,
  OIDC_STATE_COOKIE,
  oidcStateCookieOptions,
  SESSION_COOKIE,
  sessionCookieOptions,
  toAuthUser,
} from '../auth/session.js';
import { pollDeviceLogin, startDeviceLogin, type DevicePollOutcome } from '../auth/device-login.js';
import { openOidcState, safeRedirectPath, sealOidcState } from '../auth/state.js';
import { provisionUser } from '../auth/provisioning.js';
import { provisionDevUser } from '../auth/dev.js';
import { recordAudit } from '../services/audit.js';
import { and, eq, isNull } from 'drizzle-orm';
import { projectMembers, projects, users } from '../db/schema.js';

const requestMeta = (request: { ip: string; headers: Record<string, string | string[] | undefined> }) => {
  const agent = request.headers['user-agent'];
  return { ip: request.ip, userAgent: typeof agent === 'string' ? agent : null };
};

const membershipProjectKey = async (
  db: AppDeps['db'],
  key: string | null,
  userId: string,
): Promise<string | null> => {
  if (key === null) return null;
  const [row] = await db
    .select({ key: projects.key })
    .from(projects)
    .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
    .where(
      and(
        eq(projects.key, key),
        eq(projectMembers.userId, userId),
        isNull(projects.archivedAt),
      ),
    )
    .limit(1);
  return row?.key ?? null;
};

const devicePollBody = (outcome: DevicePollOutcome): DevicePollResponse => {
  switch (outcome.kind) {
    case 'pending':
    case 'slow_down':
      return { status: outcome.kind, intervalSeconds: outcome.intervalSeconds };
    case 'expired':
    case 'denied':
      return { status: outcome.kind };
    case 'consumed':
      return { status: 'expired' };
    case 'authorized':
      return {
        status: 'authorized',
        token: outcome.token,
        expiresAt: outcome.expiresAt.toISOString(),
        user: outcome.user,
      };
  }
};

export function registerAuthRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/auth/login',
    {
      schema: {
        querystring: z.object({ redirect: z.string().max(500).optional() }),
      },
    },
    async (request, reply) => {
      const redirectPath = safeRedirectPath(request.query.redirect);
      const cookiePath = oidcStateCookieOptions(deps.config);
      if (!deps.oidc) {
        const user = await provisionDevUser(deps.db);
        const session = await createSession(deps.db, {
          userId: user.id,
          authMethod: 'dev',
          ...requestMeta(request),
          now: deps.now(),
        });
        reply.setCookie(SESSION_COOKIE, session.token, sessionCookieOptions(deps.config, session.expiresAt));
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: user.id,
          action: 'auth.login',
          meta: { method: 'dev' },
        });
        return reply.redirect(`${deps.config.publicUrl}${redirectPath}`, 302);
      }
      const { url, pending } = await deps.oidc.createAuthorizationRequest(redirectPath);
      reply.setCookie(OIDC_STATE_COOKIE, sealOidcState(deps.config.sessionSecret, pending), cookiePath);
      return reply.redirect(url.toString(), 302);
    },
  );

  typed.get(
    '/api/auth/callback',
    {
      schema: {
        querystring: z.object({
          code: z.string().optional(),
          state: z.string().optional(),
          error: z.string().optional(),
          iss: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      if (!deps.oidc) throw new HttpError('NOT_FOUND', 'OIDC is not enabled');
      const oidcConfig = deps.config.oidc;
      if (!oidcConfig) throw new HttpError('NOT_FOUND', 'OIDC is not configured');
      if (request.query.error) {
        const target = `${deps.config.publicUrl}/auth/error?error=${encodeURIComponent(request.query.error)}`;
        return reply.redirect(target, 302);
      }
      const sealed = request.cookies[OIDC_STATE_COOKIE];
      if (!sealed) throw new HttpError('VALIDATION', 'Missing OIDC state cookie');
      const pending = openOidcState(deps.config.sessionSecret, sealed);
      reply.clearCookie(OIDC_STATE_COOKIE, { path: oidcStateCookieOptions(deps.config).path });
      if (!pending) throw new HttpError('VALIDATION', 'Invalid OIDC state cookie');
      if (!request.query.code || request.query.state !== pending.state) {
        throw new HttpError('FORBIDDEN', 'Invalid OIDC state');
      }
      const callbackUrl = new URL(request.url, oidcConfig.redirectUri);
      const identity = await deps.oidc.completeLogin(callbackUrl, pending);
      const user = await provisionUser(deps.db, identity, oidcConfig.adminGroup);
      const session = await createSession(deps.db, {
        userId: user.id,
        authMethod: 'oidc',
        ...requestMeta(request),
        now: deps.now(),
      });
      reply.setCookie(SESSION_COOKIE, session.token, sessionCookieOptions(deps.config, session.expiresAt));
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: user.id,
        action: 'auth.login',
        meta: { method: 'oidc', subject: identity.subject },
      });
      return reply.redirect(`${deps.config.publicUrl}${pending.redirectPath}`, 302);
    },
  );

  typed.post(
    '/api/auth/device/start',
    {
      schema: {
        response: {
          200: DeviceStartResponseSchema,
          404: ApiErrorSchema,
          502: ApiErrorSchema,
        },
      },
    },
    async () => {
      if (!deps.oidc) throw new HttpError('NOT_FOUND', 'OIDC is not enabled');
      return startDeviceLogin({
        db: deps.db,
        oidc: deps.oidc,
        sessionSecret: deps.config.sessionSecret,
        now: deps.now,
      });
    },
  );

  typed.post(
    '/api/auth/device/poll',
    {
      schema: {
        body: DevicePollInputSchema,
        response: {
          200: DevicePollResponseSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          404: ApiErrorSchema,
          410: DevicePollExpiredSchema,
          502: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const oidcConfig = deps.config.oidc;
      if (!deps.oidc || !oidcConfig) throw new HttpError('NOT_FOUND', 'OIDC is not enabled');
      const outcome = await pollDeviceLogin(
        {
          db: deps.db,
          oidc: deps.oidc,
          sessionSecret: deps.config.sessionSecret,
          adminGroup: oidcConfig.adminGroup,
          now: deps.now,
        },
        request.body.flowId,
        requestMeta(request),
      );
      if (outcome.kind === 'authorized') {
        await recordAudit(deps.db, {
          actorKind: 'user',
          actorId: outcome.user.id,
          action: 'auth.login',
          meta: { method: 'device', subject: outcome.subject },
        });
      }
      const body = devicePollBody(outcome);
      if (outcome.kind === 'consumed') reply.status(410);
      return body;
    },
  );

  typed.post(
    '/api/auth/logout',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: {
          200: LogoutResponseSchema,
          401: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      if (request.authToken) await deleteSession(deps.db, request.authToken);
      if (request.authKind === 'cookie') reply.clearCookie(SESSION_COOKIE, { path: '/' });
      await recordAudit(deps.db, { actorKind: 'user', actorId: user.id, action: 'auth.logout' });
      return { redirectUrl: deps.oidc?.endSessionUrl()?.toString() ?? null };
    },
  );

  typed.get(
    '/api/auth/me',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: {
          200: MeSchema,
          401: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      return { ...user, activeProject: await membershipProjectKey(deps.db, user.activeProject, user.id) };
    },
  );

  typed.patch(
    '/api/auth/me',
    {
      preHandler: [guards.requireUser],
      schema: {
        body: UpdateMeInputSchema,
        response: {
          200: MeSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          403: ApiErrorSchema,
        },
      },
    },
    async (request) => {
      const user = currentUser(request);
      const body = request.body;
      if (body.timezone !== undefined && body.timezone !== null) {
        try {
          new Intl.DateTimeFormat('en-US', { timeZone: body.timezone });
        } catch {
          throw new HttpError('VALIDATION', 'Invalid timezone');
        }
      }
      let activeProjectId: string | null | undefined;
      let activeProjectKey: string | null | undefined;
      if (body.activeProject !== undefined) {
        if (body.activeProject === null) {
          activeProjectId = null;
          activeProjectKey = null;
        } else {
          const [project] = await deps.db
            .select()
            .from(projects)
            .where(eq(projects.key, body.activeProject))
            .limit(1);
          if (!project || project.archivedAt !== null) throw new HttpError('FORBIDDEN', 'Forbidden');
          const [membership] = await deps.db
            .select({ userId: projectMembers.userId })
            .from(projectMembers)
            .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, user.id)))
            .limit(1);
          if (membership === undefined) throw new HttpError('FORBIDDEN', 'Forbidden');
          activeProjectId = project.id;
          activeProjectKey = project.key;
        }
      }
      const [updated] = await deps.db
        .update(users)
        .set({
          ...(body.locale === undefined ? {} : { locale: body.locale }),
          ...(body.theme === undefined ? {} : { theme: body.theme }),
          ...(body.density === undefined ? {} : { density: body.density }),
          ...(body.timezone === undefined ? {} : { timezone: body.timezone }),
          ...(activeProjectId === undefined ? {} : { activeProjectId }),
        })
        .where(eq(users.id, user.id))
        .returning();
      if (!updated) throw new HttpError('AUTH_REQUIRED', 'Authentication required');
      await recordAudit(deps.db, {
        actorKind: 'user',
        actorId: user.id,
        action: 'user.profile.update',
        meta: { fields: Object.keys(body) },
      });
      return toAuthUser(
        updated,
        activeProjectKey === undefined
          ? await membershipProjectKey(deps.db, user.activeProject, user.id)
          : activeProjectKey,
        user.activeWorkspace,
      );
    },
  );
}
