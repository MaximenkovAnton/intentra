import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ApiErrorSchema } from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import { HttpError } from '../errors.js';
import { unsubscribePage } from '../channels/unsubscribe.js';

const UnsubscribeQuery = z.object({ token: z.string().min(1).max(256) });
const UnsubscribeResultSchema = z.object({ emailDisabled: z.boolean() });

export function registerEmailUnsubscribeRoutes(app: FastifyInstance, deps: AppDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  app.get('/api/channels/email/unsubscribe', async (request, reply) => {
    const parsed = UnsubscribeQuery.safeParse(request.query);
    if (!parsed.success) throw new HttpError('VALIDATION', 'Invalid unsubscribe token');
    const userId = deps.channels.verifyUnsubscribeToken(parsed.data.token);
    if (userId === null) throw new HttpError('VALIDATION', 'Invalid unsubscribe token');
    await deps.channels.unsubscribeEmail(userId);
    reply.header('Cache-Control', 'no-store');
    reply.header('Content-Security-Policy', "default-src 'none'");
    return reply.type('text/html; charset=utf-8').send(unsubscribePage());
  });

  typed.post(
    '/api/channels/email/unsubscribe',
    {
      schema: {
        querystring: UnsubscribeQuery,
        response: { 200: UnsubscribeResultSchema, 400: ApiErrorSchema },
      },
    },
    async (request) => {
      const userId = deps.channels.verifyUnsubscribeToken(request.query.token);
      if (userId === null) throw new HttpError('VALIDATION', 'Invalid unsubscribe token');
      await deps.channels.unsubscribeEmail(userId);
      return { emailDisabled: true };
    },
  );
}
