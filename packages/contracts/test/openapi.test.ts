import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../src/index.js';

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
});
