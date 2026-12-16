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
});
