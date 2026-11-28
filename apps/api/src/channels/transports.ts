import * as webpush from 'web-push';
import nodemailer from 'nodemailer';
import { isAllowedPushEndpoint } from '@intentra/contracts';
import type { VapidConfig } from '../config.js';

export interface PushTarget {
  readonly id: string;
  readonly userId: string;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export interface TransportResult {
  readonly status: number;
  readonly description?: string;
}

export interface PushTransport {
  send(target: PushTarget, payload: string): Promise<TransportResult>;
}

export interface TelegramTransport {
  send(chatId: string, text: string): Promise<TransportResult>;
}

export interface EmailMessage {
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<TransportResult>;
}

export interface ChannelTransports {
  readonly push: PushTransport;
  readonly telegram: TelegramTransport;
  readonly email: EmailTransport;
}

export interface ChannelTransportOverrides {
  readonly push?: PushTransport;
  readonly telegram?: TelegramTransport;
  readonly email?: EmailTransport;
}

export class InvalidPushEndpointError extends Error {
  override readonly name = 'InvalidPushEndpointError';
}

export interface WebPushClient {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: { timeout: number; TTL: number },
  ): Promise<unknown>;
}

const WEB_PUSH_OPTIONS = { timeout: 5_000, TTL: 3_600 } as const;

const statusOf = (error: unknown): number => {
  if (typeof error === 'object' && error !== null) {
    if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode;
    if ('status' in error && typeof error.status === 'number') return error.status;
    if ('status' in error && typeof error.status === 'string') return Number(error.status);
  }
  return 0;
};

export class WebPushSender implements PushTransport {
  constructor(
    vapid: VapidConfig,
    private readonly client: WebPushClient = webpush,
  ) {
    this.client.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  }

  async send(target: PushTarget, payload: string): Promise<TransportResult> {
    if (!isAllowedPushEndpoint(target.endpoint)) throw new InvalidPushEndpointError('unsupported push endpoint');
    try {
      await this.client.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        payload,
        WEB_PUSH_OPTIONS,
      );
      return { status: 200 };
    } catch (error: unknown) {
      const status = statusOf(error);
      if (status === 0) throw error;
      return { status };
    }
  }
}

export class TelegramSender implements TelegramTransport {
  constructor(
    private readonly botToken: string,
    private readonly fetchImpl: typeof fetch = globalThis.fetch,
  ) {}

  async send(chatId: string, text: string): Promise<TransportResult> {
    const response = await this.fetchImpl(`https://api.telegram.org/bot${this.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    });
    if (response.status === 200) return { status: 200 };
    let description: string | undefined;
    try {
      const body = (await response.json()) as { description?: unknown };
      description = typeof body.description === 'string' ? body.description : undefined;
    } catch {
      description = undefined;
    }
    return { status: response.status, ...(description === undefined ? {} : { description }) };
  }
}

export interface MailTransportClient {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    headers: Record<string, string>;
  }): Promise<unknown>;
}

const MAIL_OPTIONS = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 10_000 } as const;

export class EmailSender implements EmailTransport {
  private readonly mailer: MailTransportClient;

  constructor(smtpUrl: string, client?: MailTransportClient) {
    this.mailer = client ?? nodemailer.createTransport({ url: smtpUrl, ...MAIL_OPTIONS });
  }

  async send(message: EmailMessage): Promise<TransportResult> {
    await this.mailer.sendMail({
      from: message.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      headers: { ...message.headers },
    });
    return { status: 200 };
  }
}

export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const keys = webpush.generateVAPIDKeys();
  return { publicKey: keys.publicKey, privateKey: keys.privateKey };
}
