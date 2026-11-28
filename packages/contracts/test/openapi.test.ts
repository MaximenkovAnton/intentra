import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../src/index.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (relativePath: string): string => readFileSync(join(repoRoot, relativePath), 'utf8');

describe('OpenAPI 3.1 document', () => {
  const document = buildOpenApiDocument();

  it('is an OpenAPI 3.1 document with info and servers', () => {
    expect(document.openapi).toBe('3.1.0');
    expect(document.info.title).toBe('Intentra API');
    expect(document.servers).toBeDefined();
  });

  it.each([
    '/api/auth/login',
    '/api/auth/callback',
    '/api/auth/logout',
    '/api/auth/me',
    '/api/projects',
    '/api/projects/{key}',
    '/api/projects/{key}/members',
    '/api/runners',
    '/api/runners/register',
    '/api/runners/ws',
    '/metrics',
    '/api/runners/{id}/rotate-token',
    '/api/events',
    '/api/projects/{key}/intents',
    '/api/intents/{id}',
    '/api/intents/{id}/messages',
    '/api/intents/{id}/answer',
    '/api/intents/{id}/accept',
    '/api/intents/{id}/rework',
    '/api/intents/{id}/cancel',
    '/api/intents/{id}/spec',
    '/api/intents/{id}/findings',
    '/api/intents/{id}/plan',
    '/api/intents/{id}/jobs',
    '/api/intents/{id}/evidence',
  ])('documents %s', (path) => {
    expect(document.paths?.[path]).toBeDefined();
  });

  it('declares the session cookie security scheme and API error component', () => {
    expect(document.components?.securitySchemes?.session).toMatchObject({
      type: 'apiKey',
      in: 'cookie',
      name: 'intentra_session',
    });
    expect(document.components?.schemas?.ApiError).toBeDefined();
  });

  it('documents every read-model path', () => {
    const paths = document.paths;

    expect(paths?.['/api/me/context']?.get).toBeDefined();
    expect(paths?.['/api/today']?.get).toBeDefined();
    expect(paths?.['/api/intents']?.get).toBeDefined();
    expect(paths?.['/api/intents/{id}/overview']?.get).toBeDefined();
    expect(paths?.['/api/intents/{id}/messages']?.get).toBeDefined();
    expect(paths?.['/api/intents/{id}/spec/versions']?.get).toBeDefined();
    expect(paths?.['/api/projects/{key}/runners']?.get).toBeDefined();
    expect(paths?.['/api/search']?.get).toBeDefined();

    expect(paths?.['/api/auth/me']?.get).toBeDefined();
    expect(paths?.['/api/auth/me']?.patch).toBeDefined();
    expect(paths?.['/api/auth/me']?.patch?.requestBody).toBeDefined();

    expect(paths?.['/api/runners/{id}']?.get).toBeDefined();
    expect(paths?.['/api/runners/{id}']?.patch).toBeDefined();
    expect(paths?.['/api/runners/{id}']?.delete).toBeDefined();

    const eventParameters = paths?.['/api/events']?.get?.parameters ?? [];
    const projectParameter = eventParameters.find(
      (parameter) => 'name' in parameter && parameter.name === 'project',
    );
    expect(projectParameter).toMatchObject({ in: 'query', required: false });
  });

  it('documents every notification path and the regenerated artifacts', () => {
    const paths = document.paths;
    expect(paths?.['/api/notifications']?.get).toBeDefined();
    expect(paths?.['/api/notifications/unread-count']?.get).toBeDefined();
    expect(paths?.['/api/notifications/{id}/read']?.patch).toBeDefined();
    expect(paths?.['/api/notifications/read-all']?.post).toBeDefined();
    expect(document.components?.schemas?.NotificationItem).toBeDefined();

    const committed = JSON.parse(read('packages/contracts/openapi.json')) as typeof document;
    expect(Object.keys(committed.paths ?? {})).toEqual(
      expect.arrayContaining([
        '/api/notifications',
        '/api/notifications/unread-count',
        '/api/notifications/{id}/read',
        '/api/notifications/read-all',
      ]),
    );
    expect(Object.keys(committed.components?.schemas ?? {})).toEqual(
      expect.arrayContaining(['NotificationItem', 'NotificationList', 'NotificationReadAck']),
    );

    const webTypes = read('apps/web/src/api/schema.d.ts');
    expect(webTypes).toContain('NotificationItem:');
    expect(webTypes).toContain('"/api/notifications/{id}/read"');
  });

  it('registers the memory read paths and the committed contract matches', () => {
    for (const path of [
      '/api/projects/{key}/memory/bundle',
      '/api/intents/{id}/memory',
      '/api/memory/health',
    ]) {
      expect(document.paths?.[path]?.get).toBeDefined();
    }
    expect(document.components?.schemas?.MemoryBundle).toBeDefined();
    expect(document.components?.schemas?.MemoryHealth).toBeDefined();

    const committed = JSON.parse(read('packages/contracts/openapi.json')) as typeof document;
    expect(Object.keys(committed.paths ?? {})).toEqual(expect.arrayContaining([
      '/api/projects/{key}/memory/bundle',
      '/api/intents/{id}/memory',
      '/api/memory/health',
    ]));
    expect(Object.keys(committed.components?.schemas ?? {})).toEqual(
      expect.arrayContaining(['MemoryBundle', 'MemoryHealth']),
    );

    const webTypes = read('apps/web/src/api/schema.d.ts');
    expect(webTypes).toContain('"/api/projects/{key}/memory/bundle"');
    expect(webTypes).toContain('"/api/intents/{id}/memory"');
    expect(webTypes).toContain('"/api/memory/health"');
    expect(webTypes).toContain('MemoryBundle: {');
    expect(webTypes).toContain('MemoryHealth: {');
  });

  it('documents every channel path', () => {
    const channelPaths = [
      '/api/channels',
      '/api/channels/push/subscriptions',
      '/api/channels/push/subscriptions/{id}',
      '/api/channels/telegram/link',
      '/api/webhooks/telegram',
      '/api/channels/email/unsubscribe',
    ];
    for (const path of channelPaths) {
      expect(document.paths?.[path]).toBeDefined();
    }
    expect(document.paths?.['/api/channels']?.get).toBeDefined();
    expect(document.paths?.['/api/channels']?.patch).toBeDefined();
    expect(document.paths?.['/api/channels/push/subscriptions']?.post).toBeDefined();
    expect(document.paths?.['/api/channels/push/subscriptions/{id}']?.delete).toBeDefined();
    expect(document.paths?.['/api/channels/telegram/link']?.post).toBeDefined();
    expect(document.paths?.['/api/channels/telegram/link']?.delete).toBeDefined();
    expect(document.paths?.['/api/webhooks/telegram']?.post).toBeDefined();
    expect(document.paths?.['/api/channels/email/unsubscribe']?.get).toBeDefined();
    expect(document.paths?.['/api/channels/email/unsubscribe']?.post).toBeDefined();
    expect(document.components?.schemas?.ChannelSettings).toBeDefined();

    const committed = JSON.parse(read('packages/contracts/openapi.json')) as typeof document;
    expect(Object.keys(committed.paths ?? {})).toEqual(expect.arrayContaining(channelPaths));
    expect(Object.keys(committed.components?.schemas ?? {})).toEqual(
      expect.arrayContaining(['ChannelSettings']),
    );

    const webTypes = read('apps/web/src/api/schema.d.ts');
    expect(webTypes).toContain('"/api/channels"');
    expect(webTypes).toContain('"/api/channels/push/subscriptions"');
    expect(webTypes).toContain('"/api/webhooks/telegram"');
    expect(webTypes).toContain('ChannelSettings: {');
  });
});
