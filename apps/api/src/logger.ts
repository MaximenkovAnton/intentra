import { pino, type Logger } from 'pino';

export function createLogger(level: string): Logger {
  return pino({
    level,
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'res.headers["set-cookie"]',
        '*.token',
        '*.sessionSecret',
        '*.clientSecret',
        '*.registrationToken',
        'botToken',
        'webhookSecret',
        'smtpPassword',
        'smtpUrl',
        'vapidPrivateKey',
        'privateKey',
        'unsubscribeSecret',
        'channels.telegram.botToken',
        'channels.telegram.webhookSecret',
        'channels.vapid.privateKey',
        'channels.email.smtpUrl',
        'channels.email.unsubscribeSecret',
      ],
      censor: '[redacted]',
    },
  });
}
