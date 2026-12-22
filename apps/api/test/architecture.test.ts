import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const READ_MODELS = join(REPO_ROOT, 'apps/api/src/read-models');
const STUDY = join(REPO_ROOT, 'apps/api/src/study');
const NOTIFICATIONS = join(REPO_ROOT, 'apps/api/src/notifications');
const CHANNELS = join(REPO_ROOT, 'apps/api/src/channels');
const CONTRACTS = join(REPO_ROOT, 'packages/contracts/src');
const WEB_CHANNELS = join(REPO_ROOT, 'apps/web/src/channels');
const NOTIFICATION_SETTINGS_PAGE = join(REPO_ROOT, 'apps/web/src/pages/NotificationSettingsPage.tsx');
const AGENT_PROMPT = join(REPO_ROOT, 'apps/api/src/agents/prompt.ts');
const API_SRC = join(REPO_ROOT, 'apps/api/src');
const QUEUE_RULES = join(REPO_ROOT, 'apps/api/src/orchestrator/queue-rules.ts');
const ORCHESTRATOR_JOBS = join(REPO_ROOT, 'apps/api/src/orchestrator/jobs.ts');

const readSources = async (root: string): Promise<readonly { path: string; text: string }[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  return Promise.all(
    files.map(async (path) => ({ path: path.slice(REPO_ROOT.length), text: await readFile(path, 'utf8') })),
  );
};

const readWebSources = async (root: string): Promise<readonly { path: string; text: string }[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  return Promise.all(
    files.map(async (path) => ({ path: path.slice(REPO_ROOT.length), text: await readFile(path, 'utf8') })),
  );
};

const findAppImports = (sources: readonly { path: string; text: string }[]): string[] =>
  sources
    .filter(
      (source) =>
        source.text.includes('@intentra/api') ||
        source.text.includes('apps/api') ||
        source.text.includes('../../../apps'),
    )
    .map((source) => source.path);

describe('module boundaries', () => {
  it('keeps Fastify out of the read-model services and contracts independent of apps', async () => {
    const services = await readSources(READ_MODELS);
    const contracts = await readSources(CONTRACTS);
    // A scan over zero files would pass vacuously, so pin the module sets.
    expect(services.length).toBeGreaterThanOrEqual(5);
    expect(contracts.length).toBeGreaterThan(10);

    const fastifyImports = services.filter(
      (source) => source.text.includes("from 'fastify'") || source.text.includes('routes/'),
    );
    expect(fastifyImports.map((source) => source.path)).toEqual([]);

    const appImports = contracts.filter(
      (source) => source.text.includes('@intentra/api') || source.text.includes('../../../apps'),
    );
    expect(appImports.map((source) => source.path)).toEqual([]);
  });

  it('keeps Fastify and routes out of the study module and only the claims client uses fetch', async () => {
    const study = await readSources(STUDY);
    const contracts = await readSources(CONTRACTS);
    // A scan over zero files would pass vacuously, so pin the module sets.
    expect(study.length).toBeGreaterThanOrEqual(1);
    expect(contracts.length).toBeGreaterThan(10);

    const offenders = study.filter(
      (source) => source.text.includes("from 'fastify'") || source.text.includes('routes/'),
    );
    expect(offenders.map((source) => source.path)).toEqual([]);
    const fetchers = study.filter((source) => /\bfetch\s*\(/.test(source.text));
    expect(fetchers.map((source) => source.path)).toEqual(['apps/api/src/study/claims-client.ts']);
    expect(findAppImports(contracts)).toEqual([]);
  });

  it('keeps Fastify out of the notification services', async () => {
    const services = await readSources(NOTIFICATIONS);
    const contracts = await readSources(CONTRACTS);
    // A scan over zero files would pass vacuously, so pin the module sets.
    expect(services.length).toBeGreaterThanOrEqual(1);
    expect(contracts.length).toBeGreaterThan(10);

    const readModel = await readFile(join(READ_MODELS, 'notifications.ts'), 'utf8');
    expect(readModel.length).toBeGreaterThan(0);

    const offenders = [
      ...services.filter(
        (source) => source.text.includes("from 'fastify'") || source.text.includes('routes/'),
      ),
      ...(readModel.includes("from 'fastify'") || readModel.includes('routes/')
        ? [{ path: 'apps/api/src/read-models/notifications.ts', text: readModel }]
        : []),
    ];
    expect(offenders.map((source) => source.path)).toEqual([]);

    const appImports = contracts.filter(
      (source) => source.text.includes('@intentra/api') || source.text.includes('../../../apps'),
    );
    expect(appImports.map((source) => source.path)).toEqual([]);
  });

  it('keeps Fastify out of the channel services', async () => {
    const channels = await readSources(CHANNELS);
    const contracts = await readSources(CONTRACTS);
    const webChannels = await readWebSources(WEB_CHANNELS);
    const settingsPage = {
      path: 'apps/web/src/pages/NotificationSettingsPage.tsx',
      text: await readFile(NOTIFICATION_SETTINGS_PAGE, 'utf8'),
    };

    expect(channels.length).toBeGreaterThanOrEqual(6);
    expect(contracts.length).toBeGreaterThan(10);
    expect(webChannels.length).toBeGreaterThanOrEqual(1);
    expect(settingsPage.text.length).toBeGreaterThan(0);

    const offenders = channels
      .filter(
        (source) =>
          source.text.includes("from 'fastify'") ||
          source.text.includes('routes/') ||
          source.text.includes('../memory/'),
      )
      .map((source) => source.path);
    expect(offenders).toEqual([]);

    expect(findAppImports(contracts)).toEqual([]);
    expect(findAppImports(webChannels)).toEqual([]);
    expect(findAppImports([settingsPage])).toEqual([]);

    expect(channels.map((source) => source.path)).toEqual(
      expect.arrayContaining([
        'apps/api/src/channels/quiet-hours.ts',
        'apps/api/src/channels/transports.ts',
        'apps/api/src/channels/deliveries.ts',
        'apps/api/src/channels/service.ts',
      ]),
    );
  });

  it('keeps the agent prompt renderer free of database access', async () => {
    const source = await readFile(AGENT_PROMPT, 'utf8');
    expect(source.length).toBeGreaterThan(0);
    expect(source).not.toContain('../db/');
  });

  it('writes membership only through workspace_members', async () => {
    const sources = await readSources(API_SRC);
    expect(sources.length).toBeGreaterThan(20);

    const write = (name: string): RegExp => new RegExp(`\\.(insert|update|delete)\\(\\s*${name}\\b`);
    const normalized = sources.map((source) => ({ path: source.path, text: source.text.replace(/\s+/g, ' ') }));

    const offenders = normalized.filter((source) => write('projectMembers').test(source.text));
    expect(offenders.map((source) => source.path)).toEqual([]);

    const workspaceWrites = normalized.filter((source) => write('workspaceMembers').test(source.text));
    expect(workspaceWrites.map((source) => source.path).length).toBeGreaterThan(0);
  });

  it('writes runner bindings only through the binding service', async () => {
    const sources = await readSources(API_SRC);
    expect(sources.length).toBeGreaterThan(20);

    const normalized = sources.map((source) => ({
      path: source.path,
      text: source.text.replace(/\s+/g, ' '),
    }));
    const offenders = normalized
      .filter((source) => /\.(insert|update|delete)\(\s*projectRunners\b/.test(source.text))
      .map((source) => source.path);

    expect(offenders).toEqual(['apps/api/src/orchestrator/bindings.ts']);
  });

  it('writes intent runner groups only through the group service', async () => {
    const sources = await readSources(API_SRC);
    const write = /\.(insert|update|delete)\(\s*intentRunnerGroup(?:s|Projects)\b/;
    const normalized = sources.map((source) => ({
      path: source.path,
      text: source.text.replace(/\s+/g, ' '),
    }));
    const offenders = normalized.filter((source) => write.test(source.text)).map((source) => source.path);

    expect(offenders).toEqual(['apps/api/src/intents/runner-groups.ts']);
  });

  it('keeps the queue rules pure and the lane mapping in one module', async () => {
    const rules = await readFile(QUEUE_RULES, 'utf8');
    expect(rules.length).toBeGreaterThan(0);
    expect(rules).not.toContain("from 'fastify'");
    expect(rules).not.toContain('drizzle-orm');
    expect(rules).not.toContain('db/');
    expect(rules).not.toContain('routes/');

    const jobsSource = await readFile(ORCHESTRATOR_JOBS, 'utf8');
    expect(jobsSource).toContain('laneForKind');
  });

  it('writes escalations only through the intent service', async () => {
    const sources = await readSources(API_SRC);
    expect(sources.length).toBeGreaterThan(20);

    const write = /\.(insert|update|delete)\(\s*escalations\b/;
    const normalized = sources.map((source) => ({
      path: source.path,
      text: source.text.replace(/\s+/g, ' '),
    }));
    const offenders = normalized
      .filter((source) => write.test(source.text) && source.path !== 'apps/api/src/intents/service.ts')
      .map((source) => source.path);

    expect(offenders).toEqual([]);
    const serviceWrites = normalized.filter(
      (source) => source.path === 'apps/api/src/intents/service.ts' && write.test(source.text),
    );
    expect(serviceWrites).toHaveLength(1);
  });

  it('defines the active notification grouping once in the notification read model', async () => {
    const sources = await readSources(API_SRC);
    expect(sources.length).toBeGreaterThan(20);
    const definition = /export async function activeNotificationGroups\s*\(/;
    const owners = sources.filter((source) => definition.test(source.text)).map((source) => source.path);
    expect(owners).toEqual(['apps/api/src/read-models/notifications.ts']);

    const routes = await readSources(join(API_SRC, 'routes'));
    expect(routes.length).toBeGreaterThanOrEqual(10);
    const routeDefinitions = routes
      .filter((source) => /function activeNotificationGroups\s*\(/.test(source.text))
      .map((source) => source.path);
    expect(routeDefinitions).toEqual([]);
  });
});
