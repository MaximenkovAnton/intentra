import { describe, expect, it } from 'vitest';
import { PUSH_ENDPOINT_HOSTS, type VapidConfig } from '@intentra/contracts';
import {
  InvalidPushEndpointError,
  WebPushSender,
  type PushTarget,
  type WebPushClient,
} from '../src/channels/transports.js';

interface RecordedCall {
  readonly subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
  readonly payload: string;
  readonly options: { timeout: number; TTL: number };
}

class FakeWebPushClient implements WebPushClient {
  vapidDetails: readonly [string, string, string] | null = null;
  readonly calls: RecordedCall[] = [];
  rejection: unknown = null;

  setVapidDetails(subject: string, publicKey: string, privateKey: string): void {
    this.vapidDetails = [subject, publicKey, privateKey];
  }

  async sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: { timeout: number; TTL: number },
  ): Promise<unknown> {
    this.calls.push({ subscription, payload, options });
    if (this.rejection !== null) throw this.rejection;
    return {};
  }
}

const vapid: VapidConfig = {
  subject: 'mailto:noreply@example.com',
  publicKey: 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  privateKey: 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
};

const target: PushTarget = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  p256dh: 'p256dh-value',
  auth: 'auth-value',
};

const payload = '{"kind":"escalation","projectName":"Alpha","title":"Alpha rollout","deepLink":"/intents/1"}';

describe('channel transports', () => {
  it('calls web-push with the timeout and treats 410/404/403 as a dead endpoint', async () => {
    const client = new FakeWebPushClient();
    const sender = new WebPushSender(vapid, client);

    expect(client.vapidDetails).toEqual([vapid.subject, vapid.publicKey, vapid.privateKey]);

    await expect(sender.send(target, payload)).resolves.toEqual({ status: 200 });
    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]).toEqual({
      subscription: {
        endpoint: target.endpoint,
        keys: { p256dh: target.p256dh, auth: target.auth },
      },
      payload,
      options: { timeout: 5_000, TTL: 3_600 },
    });

    for (const status of [410, 404, 403]) {
      client.rejection = { statusCode: status };
      await expect(sender.send(target, payload)).resolves.toEqual({ status });
    }

    client.rejection = { statusCode: 500 };
    await expect(sender.send(target, payload)).resolves.toEqual({ status: 500 });

    client.rejection = new Error('network down');
    await expect(sender.send(target, payload)).rejects.toThrow('network down');
  });

  it('rejects a non-push-service endpoint before requesting it', async () => {
    const client = new FakeWebPushClient();
    const sender = new WebPushSender(vapid, client);

    const rejected = [
      'http://fcm.googleapis.com/x',
      'https://127.0.0.1/x',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/x',
      'https://evil.example.com/x',
    ];
    for (const endpoint of rejected) {
      await expect(sender.send({ ...target, endpoint }, payload)).rejects.toBeInstanceOf(
        InvalidPushEndpointError,
      );
    }
    expect(client.calls).toHaveLength(0);

    const allowed = [
      ...PUSH_ENDPOINT_HOSTS.map((host) => `https://${host}/x`),
      'https://westus.notify.windows.com/x',
    ];
    for (const endpoint of allowed) {
      await expect(sender.send({ ...target, endpoint }, payload)).resolves.toEqual({ status: 200 });
    }
    expect(client.calls).toHaveLength(allowed.length);
  });
});
