import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  ApiErrorSchema,
  ChannelSettingsSchema,
  IdSchema,
  PushSubscriptionInputSchema,
  PushSubscriptionViewSchema,
  TelegramLinkCodeSchema,
  TelegramLinkStateSchema,
  UpdateChannelSettingsInputSchema,
} from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import type { Guards } from '../auth/rbac.js';
import { currentUser } from '../auth/rbac.js';

const SubscriptionParams = z.object({ id: IdSchema });
const RemoveResultSchema = z.object({ removed: z.boolean() });

export function registerChannelRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/channels',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: { 200: ChannelSettingsSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      return deps.channels.readSettings(user.id);
    },
  );

  typed.patch(
    '/api/channels',
    {
      preHandler: [guards.requireUser],
      schema: {
        body: UpdateChannelSettingsInputSchema,
        response: { 200: ChannelSettingsSchema, 400: ApiErrorSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => {
      const user = currentUser(request);
      return deps.channels.updateSettings(user.id, request.body);
    },
  );

  typed.post(
    '/api/channels/push/subscriptions',
    {
      preHandler: [guards.requireUser],
      schema: {
        body: PushSubscriptionInputSchema,
        response: {
          201: PushSubscriptionViewSchema,
          400: ApiErrorSchema,
          401: ApiErrorSchema,
          409: ApiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const subscription = await deps.channels.addSubscription(user.id, request.body);
      return reply.status(201).send(subscription);
    },
  );

  typed.delete(
    '/api/channels/push/subscriptions/:id',
    {
      preHandler: [guards.requireUser],
      schema: {
        params: SubscriptionParams,
        response: { 200: RemoveResultSchema, 400: ApiErrorSchema, 401: ApiErrorSchema, 404: ApiErrorSchema },
      },
    },
    async (request) => deps.channels.deleteSubscription(currentUser(request).id, request.params.id),
  );

  typed.post(
    '/api/channels/telegram/link',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: { 200: TelegramLinkCodeSchema, 401: ApiErrorSchema, 429: ApiErrorSchema },
      },
    },
    async (request) => deps.channels.issueTelegramLink(currentUser(request).id),
  );

  typed.delete(
    '/api/channels/telegram/link',
    {
      preHandler: [guards.requireUser],
      schema: {
        response: { 200: TelegramLinkStateSchema, 401: ApiErrorSchema },
      },
    },
    async (request) => deps.channels.unlinkTelegram(currentUser(request).id),
  );
}
