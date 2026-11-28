import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Database } from '../db/client.js';
import { notificationPreferences } from '../db/schema.js';
import { NOTIFICATION_KINDS } from './preferences.js';

const PURPOSE = 'email-unsubscribe:';

export function unsubscribeSignature(secret: string, userId: string): string {
  return createHmac('sha256', secret).update(`${PURPOSE}${userId}`).digest('base64url');
}

export function unsubscribeToken(secret: string, userId: string): string {
  return `${userId}.${unsubscribeSignature(secret, userId)}`;
}

export function verifyUnsubscribeToken(secret: string, token: string): string | null {
  const separator = token.indexOf('.');
  if (separator <= 0) return null;
  const userId = token.slice(0, separator);
  const provided = token.slice(separator + 1);
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(userId) || !/^[A-Za-z0-9_-]{43}$/.test(provided)) return null;
  const expected = unsubscribeSignature(secret, userId);
  if (!timingSafeEqual(Buffer.from(provided, 'base64url'), Buffer.from(expected, 'base64url'))) return null;
  return userId;
}

export async function unsubscribeAllEmail(db: Database, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    for (const kind of NOTIFICATION_KINDS) {
      await tx
        .insert(notificationPreferences)
        .values({ userId, kind, emailEnabled: false })
        .onConflictDoUpdate({
          target: [notificationPreferences.userId, notificationPreferences.kind],
          set: { emailEnabled: false },
        });
    }
  });
}

export function unsubscribePage(): string {
  return `<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Вы отписаны · You are unsubscribed</title></head>
<body>
<main>
<h1>Вы отписаны</h1>
<p>Мы больше не будем присылать вам письма о уведомлениях Intentra.</p>
<h2 lang="en">You are unsubscribed</h2>
<p lang="en">We will not send you Intentra notification emails anymore.</p>
</main>
</body>
</html>
`;
}
