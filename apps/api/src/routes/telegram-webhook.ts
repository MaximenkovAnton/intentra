import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { ApiErrorSchema } from '@intentra/contracts';
import type { AppDeps } from '../deps.js';
import { HttpError } from '../errors.js';
import { secretMatches, TelegramRateLimiter } from '../channels/telegram.js';

const TelegramUpdateSchema = z.object({
  message: z
    .object({
      text: z.string().optional(),
      chat: z
        .object({
          id: z.union([z.number(), z.string()]).optional(),
          username: z.string().optional(),
        })
        .optional(),
      from: z.object({ username: z.string().optional() }).optional(),
    })
    .optional(),
});

const OkSchema = z.object({ ok: z.literal(true) });
const SECRET_HEADER = 'x-telegram-bot-api-secret-token';

export function registerTelegramWebhookRoutes(app: FastifyInstance, deps: AppDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const limiter = new TelegramRateLimiter();

  typed.post(
    '/api/webhooks/telegram',
    {
      schema: {
        body: TelegramUpdateSchema,
        response: { 200: OkSchema, 400: ApiErrorSchema, 401: ApiErrorSchema, 429: ApiErrorSchema },
      },
    },
    async (request) => {
      if (!limiter.hit(deps.now())) {
        throw new HttpError('LIMIT', 'Too many Telegram updates');
      }
      const expected = deps.config.channels.telegram?.webhookSecret;
      const provided = request.headers[SECRET_HEADER];
      const header = Array.isArray(provided) ? provided[0] : provided;
      if (expected === undefined || !secretMatches(expected, header)) {
        throw new HttpError('AUTH_REQUIRED', 'Invalid Telegram webhook secret');
      }
      await deps.channels.handleTelegramUpdate(request.body);
      return { ok: true } as const;
    },
  );
}
