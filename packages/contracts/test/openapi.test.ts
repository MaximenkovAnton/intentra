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
    '/api/workspaces',
    '/api/workspaces/{key}',
    '/api/workspaces/{key}/members',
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
    '/api/intents/{id}/retry',
    '/api/intents/{id}/start',
    '/api/intents/{id}/drop',
    '/api/intents/{id}/spec',
    '/api/intents/{id}/findings',
    '/api/intents/{id}/plan',
    '/api/intents/{id}/jobs',
    '/api/intents/{id}/evidence',
    '/api/admin/releases',
    '/api/admin/releases/{version}/yank',
    '/api/runners/update',
    '/api/runners/update/artifact/{fileName}',
    '/api/runners/update/report',
    '/api/runners/{id}/update-policy',
    '/api/workflows',
  ])('documents %s', (path) => {
    expect(document.paths?.[path]).toBeDefined();
  });

  it('declares the session cookie security scheme and API error component', () => {
    expect(document.components?.securitySchemes?.session).toMatchObject({
      type: 'apiKey',
      in: 'cookie',
      name: 'intentra_session',
    });
    expect(document.components?.securitySchemes?.releasePublish).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });
    expect(document.components?.securitySchemes?.runnerToken).toMatchObject({
      type: 'http',
      scheme: 'bearer',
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
      '/api/workspaces/{key}/memory',
      '/api/workspaces/{key}/memory/search',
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
      '/api/workspaces/{key}/memory',
      '/api/workspaces/{key}/memory/search',
      '/api/intents/{id}/memory',
      '/api/memory/health',
    ]));
    expect(Object.keys(committed.components?.schemas ?? {})).toEqual(
      expect.arrayContaining(['MemoryBundle', 'MemoryHealth']),
    );

    const webTypes = read('apps/web/src/api/schema.d.ts');
    expect(webTypes).toContain('"/api/projects/{key}/memory/bundle"');
    expect(webTypes).toContain('"/api/workspaces/{key}/memory"');
    expect(webTypes).toContain('"/api/workspaces/{key}/memory/search"');
    expect(webTypes).toContain('"/api/intents/{id}/memory"');
    expect(webTypes).toContain('"/api/memory/health"');
    expect(webTypes).toContain('MemoryBundle: {');
    expect(webTypes).toContain('MemoryHealth: {');
  });

  it('documents the project study state and source set paths', () => {
    for (const [path, method] of [
      ['/api/projects/{key}/sources', 'get'],
      ['/api/projects/{key}/sources', 'put'],
      ['/api/projects/{key}/study', 'get'],
      ['/api/projects/{key}/study/refresh', 'post'],
    ] as const) {
      const operation = document.paths?.[path]?.[method];
      expect(operation).toBeDefined();
      expect(operation?.security).toEqual([{ session: [] }, { bearerSession: [] }]);
    }
    expect(document.paths?.['/api/projects/{key}/memory/sources']).toBeUndefined();
    expect(document.paths?.['/api/projects/{key}/memory/study']).toBeUndefined();
    for (const name of [
      'ProjectSources',
      'UpdateProjectSourcesInput',
      'StudyRunState',
      'StudyRunStage',
      'StudyRun',
      'StudyRefreshBlocker',
      'StudyOverview',
      'StudyRefreshResult',
      'StudyResult',
      'StudyClaimDraft',
    ]) {
      expect(document.components?.schemas?.[name]).toBeDefined();
    }

    const committed = JSON.parse(read('packages/contracts/openapi.json')) as typeof document;
    expect(Object.keys(committed.paths ?? {})).toEqual(expect.arrayContaining([
      '/api/projects/{key}/sources',
      '/api/projects/{key}/study',
      '/api/projects/{key}/study/refresh',
    ]));
    expect(Object.keys(committed.components?.schemas ?? {})).toEqual(
      expect.arrayContaining(['StudyOverview', 'StudyRun', 'StudyRunStage']),
    );
    const webTypes = read('apps/web/src/api/schema.d.ts');
    expect(document.paths?.['/api/projects/{key}/memory/sources']).toBeUndefined();
    expect(document.paths?.['/api/projects/{key}/memory/study']).toBeUndefined();
    expect(webTypes).toContain('"/api/projects/{key}/sources"');
    expect(webTypes).toContain('"/api/projects/{key}/study"');
    expect(webTypes).toContain('"/api/projects/{key}/study/refresh"');
    expect(webTypes).not.toContain('"/api/projects/{key}/memory/sources"');
    expect(webTypes).toContain('StudyOverview: {');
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

  it('documents the release channel endpoints', () => {
    expect(document.paths?.['/api/admin/releases']?.post).toBeDefined();
    expect(document.paths?.['/api/admin/releases/{version}/yank']?.post).toBeDefined();
    expect(document.paths?.['/api/runners/update']?.get).toBeDefined();
    expect(document.paths?.['/api/runners/update/artifact/{fileName}']?.get).toBeDefined();
    expect(document.paths?.['/api/runners/update/report']?.post).toBeDefined();
    expect(document.paths?.['/api/runners/{id}/update-policy']?.put).toBeDefined();
  });

  it('documents the workflows endpoint and schemas', () => {
    expect(document.paths?.['/api/workflows']?.get?.security).toEqual([
      { session: [] },
      { bearerSession: [] },
    ]);
    expect(document.paths?.['/api/workflows']?.get?.responses?.['200']).toMatchObject({
      content: {
        'application/json': { schema: document.components?.schemas?.WorkflowList },
      },
    });
    expect(document.paths?.['/api/workflows']?.get?.responses?.['401']).toBeDefined();
    expect(document.components?.schemas?.Workflow).toBeDefined();
    expect(document.components?.schemas?.WorkflowStage).toBeDefined();
    expect(document.components?.schemas?.WorkflowList).toBeDefined();
  });

  it('registers the release schemas as OpenAPI components', () => {
    for (const name of [
      'UpdateAsset',
      'UpdateManifest',
      'ReleasePublishInput',
      'RunnerUpdate',
      'UpdatePolicyInput',
      'UpdateReportInput',
      'Release',
      'ReleaseYankInput',
      'RunnerLastUpdate',
    ]) {
      expect(document.components?.schemas?.[name]).toBeDefined();
    }
  });

  const agentPathMethods = {
    '/api/admin/agents': ['get', 'post'],
    '/api/admin/agents/{id}': ['patch', 'delete'],
    '/api/admin/agents/{id}/skills/{slug}': ['delete'],
    '/api/admin/skills': ['get', 'post'],
    '/api/admin/skills/{id}': ['patch', 'delete'],
    '/api/admin/skills/{id}/refresh-source': ['post'],
  } as const;

  type AgentMethod = 'get' | 'post' | 'patch' | 'delete';

  const agentOperation = (path: string, method: AgentMethod) => {
    const operation = document.paths?.[path]?.[method];
    expect(operation).toBeDefined();
    return operation;
  };

  const requestSchema = (path: string, method: AgentMethod) => {
    const body = agentOperation(path, method)?.requestBody;
    return body === undefined || !('content' in body) ? undefined : body.content['application/json']?.schema;
  };

  const responseSchema = (path: string, method: AgentMethod, status: string) => {
    const response = agentOperation(path, method)?.responses?.[status];
    return response === undefined || !('content' in response)
      ? undefined
      : response.content?.['application/json']?.schema;
  };

  it('documents every agent catalogue admin path', () => {
    const apiError = document.components?.schemas?.ApiError;
    expect(apiError).toBeDefined();
    expect(apiError).toMatchObject({
      required: ['code', 'message'],
      properties: {
        code: {
          enum: expect.arrayContaining(['VALIDATION', 'AUTH_REQUIRED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT']),
        },
      },
    });
    expect(document.tags).toContainEqual({ name: 'agents' });

    for (const [path, methods] of Object.entries(agentPathMethods)) {
      expect(Object.keys(document.paths?.[path] ?? {}).sort()).toEqual([...methods].sort());
      for (const method of methods) {
        const operation = agentOperation(path, method);
        expect(operation?.tags).toEqual(['agents']);
        expect(operation?.security).toEqual([{ session: [] }, { bearerSession: [] }]);
        for (const [status, response] of Object.entries(operation?.responses ?? {})) {
          if (response === undefined || Number(status) < 400) continue;
          const schema = 'content' in response ? response.content?.['application/json']?.schema : undefined;
          expect(schema).toEqual(apiError);
        }
      }
    }

    expect(requestSchema('/api/admin/agents', 'post')).toEqual(document.components?.schemas?.CreateAgentInput);
    expect(requestSchema('/api/admin/skills', 'post')).toEqual(document.components?.schemas?.CreateSkillInput);
    expect(requestSchema('/api/admin/agents/{id}', 'patch')).toEqual(
      document.components?.schemas?.UpdateAgentInput,
    );
    expect(requestSchema('/api/admin/skills/{id}', 'patch')).toEqual(
      document.components?.schemas?.UpdateSkillInput,
    );
    expect(agentOperation('/api/admin/agents/{id}', 'patch')?.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'id', in: 'path', required: true })]),
    );
    expect(
      (agentOperation('/api/admin/agents/{id}/skills/{slug}', 'delete')?.parameters ?? []).map(
        (parameter) => ('name' in parameter ? parameter.name : undefined),
      ),
    ).toEqual(['id', 'slug']);

    const listParameters = agentOperation('/api/admin/agents', 'get')?.parameters ?? [];
    expect(listParameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'cursor',
          in: 'query',
          required: false,
          schema: expect.objectContaining({ minLength: 1, maxLength: 200 }),
        }),
        expect.objectContaining({
          name: 'limit',
          in: 'query',
          required: false,
          schema: expect.objectContaining({ maximum: 50, default: 50 }),
        }),
      ]),
    );
    expect(agentOperation('/api/admin/skills', 'get')?.parameters).toEqual(listParameters);

    expect(responseSchema('/api/admin/agents', 'get', '200')).toEqual(document.components?.schemas?.AgentList);
    expect(responseSchema('/api/admin/skills', 'get', '200')).toEqual(document.components?.schemas?.SkillList);
    expect(responseSchema('/api/admin/agents', 'post', '201')).toEqual(document.components?.schemas?.Agent);
    expect(responseSchema('/api/admin/skills', 'post', '201')).toEqual(document.components?.schemas?.Skill);
    expect(responseSchema('/api/admin/agents/{id}', 'patch', '200')).toEqual(document.components?.schemas?.Agent);
    expect(responseSchema('/api/admin/skills/{id}', 'patch', '200')).toEqual(document.components?.schemas?.Skill);
    expect(responseSchema('/api/admin/skills/{id}/refresh-source', 'post', '200')).toEqual(
      document.components?.schemas?.Skill,
    );

    for (const [path, method] of [
      ['/api/admin/agents/{id}', 'delete'],
      ['/api/admin/agents/{id}/skills/{slug}', 'delete'],
      ['/api/admin/skills/{id}', 'delete'],
    ] as const) {
      const response = agentOperation(path, method)?.responses?.['204'];
      expect(response).toBeDefined();
      expect(response !== undefined && 'content' in response).toBe(false);
    }

    for (const [path, method, statuses] of [
      ['/api/admin/agents', 'get', ['200', '400', '401', '403']],
      ['/api/admin/agents', 'post', ['201', '400', '401', '403', '409']],
      ['/api/admin/agents/{id}', 'patch', ['200', '400', '401', '403', '404', '409']],
      ['/api/admin/agents/{id}', 'delete', ['204', '401', '403', '404', '409']],
      ['/api/admin/agents/{id}/skills/{slug}', 'delete', ['204', '401', '403', '404']],
      ['/api/admin/skills', 'get', ['200', '400', '401', '403']],
      ['/api/admin/skills', 'post', ['201', '400', '401', '403', '409']],
      ['/api/admin/skills/{id}', 'patch', ['200', '400', '401', '403', '404']],
      ['/api/admin/skills/{id}/refresh-source', 'post', ['200', '400', '401', '403', '404', '502']],
      ['/api/admin/skills/{id}', 'delete', ['204', '401', '403', '404']],
    ] as const) {
      expect(Object.keys(agentOperation(path, method)?.responses ?? {}).sort()).toEqual([...statuses].sort());
    }
  });

  it('registers the agent catalogue schemas', () => {
    for (const name of [
      'Agent',
      'AgentList',
      'CreateAgentInput',
      'UpdateAgentInput',
      'Skill',
      'SkillList',
      'CreateSkillInput',
      'UpdateSkillInput',
    ]) {
      expect(document.components?.schemas?.[name]).toBeDefined();
    }
    expect(document.components?.schemas?.PlanTask).toEqual(
      expect.objectContaining({
        properties: expect.objectContaining({
          stack: { type: 'string', minLength: 1, maxLength: 32 },
        }),
      }),
    );
  });

  it('exposes the runner summary and telemetry fields in the committed artifacts', () => {
    const runner = document.components?.schemas?.Runner;
    expect(runner).toEqual(
      expect.objectContaining({
        properties: expect.objectContaining({
          adapters: expect.anything(),
          maxConcurrentJobs: expect.anything(),
          cpuLoadPercent: expect.anything(),
          memoryTotalBytes: expect.anything(),
        }),
      }),
    );
    const summary = document.components?.schemas?.RunnerSummary;
    expect(summary).toEqual(
      expect.objectContaining({ properties: expect.objectContaining({ ownerName: expect.anything() }) }),
    );
    const webTypes = read('apps/web/src/api/schema.d.ts');
    expect(webTypes).toContain('ownerName');
  });

  it('keeps the committed openapi.json in sync with the generator', () => {
    const committed = readFileSync(fileURLToPath(new URL('../openapi.json', import.meta.url)), 'utf8');
    expect(committed).toBe(`${JSON.stringify(document, null, 2)}\n`);

    const webTypes = read('apps/web/src/api/schema.d.ts');
    const block = /"\/api\/intents\/\{id\}": \{[\s\S]*?\n {4}\};/.exec(webTypes)?.[0] ?? '';
    expect(block).toContain('patch: {');
  });

  it('keeps the generated artifacts in sync with the device endpoints', () => {
    expect(document.paths?.['/api/auth/device/start']).toBeDefined();
    expect(document.paths?.['/api/auth/device/poll']).toBeDefined();
    expect(document.components?.securitySchemes?.bearerSession).toEqual({
      type: 'http',
      scheme: 'bearer',
    });
    const methods = ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'] as const;
    const operations = Object.values(document.paths ?? {}).flatMap((path) =>
      methods.flatMap((method) => {
        const operation = path[method];
        return operation === undefined ? [] : [operation];
      }),
    );
    const sessionOperations = operations.filter(
      (operation) =>
        Array.isArray(operation.security) && operation.security.some((entry) => 'session' in entry),
    );
    expect(sessionOperations).toHaveLength(102);
    expect(document.paths?.['/api/intents/{id}/answers']?.post).toBeDefined();
    expect(document.paths?.['/api/intents/{id}/answer']?.post?.deprecated).toBe(true);
    expect(document.components?.schemas?.AnswerBatchInput).toBeDefined();
    expect(document.components?.schemas?.BatchAnswerChoice).toBeDefined();
    expect(document.components?.schemas?.IntentBatchAnswerResult).toBeDefined();
    expect(document.paths?.['/api/workspaces']?.get).toBeDefined();
    expect(document.paths?.['/api/workspaces']?.post).toBeDefined();
    expect(document.paths?.['/api/workspaces/{key}']?.get).toBeDefined();
    expect(document.paths?.['/api/workspaces/{key}']?.patch).toBeDefined();
    expect(document.paths?.['/api/workspaces/{key}/members']?.get).toBeDefined();
    expect(document.paths?.['/api/workspaces/{key}/members']?.post).toBeDefined();
    expect(document.paths?.['/api/workspaces/{key}/invitations/{id}']?.delete?.security).toEqual([
      { session: [] },
      { bearerSession: [] },
    ]);
    const invitationList = document.paths?.['/api/workspaces/{key}/invitations']?.get?.responses?.[200];
    const invitationListSchema =
      invitationList !== undefined && 'content' in invitationList
        ? invitationList.content?.['application/json']?.schema
        : undefined;
    expect(invitationListSchema).toMatchObject({
      properties: {
        items: {
          items: {
            properties: {
              status: { enum: ['pending', 'accepted', 'expired', 'revoked'] },
              revokedAt: { type: ['string', 'null'], format: 'date-time' },
            },
            required: expect.arrayContaining(['revokedAt']),
          },
        },
      },
    });
    expect(document.paths?.['/api/workspaces/{key}/queue']?.get).toBeDefined();
    expect(document.paths?.['/api/runners/{id}/batch-pause']?.put).toBeDefined();
    expect(document.components?.schemas?.QueueView).toBeDefined();
    expect(document.components?.schemas?.BatchPauseInput).toBeDefined();
    expect(document.paths?.['/api/me/context']?.patch).toBeDefined();
    expect(document.components?.schemas?.Workspace).toBeDefined();
    expect(document.components?.schemas?.WorkspaceDetail).toBeDefined();
    expect(document.components?.schemas?.WorkspaceList).toBeDefined();
    expect(document.components?.schemas?.CreateWorkspaceInput).toBeDefined();
    expect(document.components?.schemas?.UpdateWorkspaceInput).toBeDefined();
    expect(document.components?.schemas?.SetActiveWorkspaceInput).toBeDefined();
    expect(document.paths?.['/api/intents/{id}']?.patch).toBeDefined();
    expect(document.components?.schemas?.IntentPriority).toBeDefined();
    expect(document.components?.schemas?.UpdateIntentInput).toBeDefined();
    expect(document.paths?.['/api/intents/{id}/start']?.post?.security).toEqual([
      { session: [] },
      { bearerSession: [] },
    ]);
    const dropRequest = document.paths?.['/api/intents/{id}/drop']?.post?.requestBody;
    const dropBody =
      dropRequest !== undefined && 'content' in dropRequest
        ? dropRequest.content?.['application/json']?.schema
        : undefined;
    expect(dropBody).toMatchObject({ required: ['reason'], properties: { reason: { maxLength: 2000 } } });
    expect(document.components?.schemas?.DropIntentInput).toBeDefined();
    for (const operation of sessionOperations) {
      expect(operation.security).toContainEqual({ bearerSession: [] });
    }
    expect(document.paths?.['/api/auth/me']?.get?.security).toEqual([{ session: [] }, { bearerSession: [] }]);
    const webTypes = read('apps/web/src/api/schema.d.ts');
    expect(webTypes).toContain('"/api/auth/device/start"');
    expect(webTypes).toContain('UpdateIntentInput');
    const committed = readFileSync(fileURLToPath(new URL('../openapi.json', import.meta.url)), 'utf8');
    expect(committed).toBe(`${JSON.stringify(document, null, 2)}\n`);
  });
});
