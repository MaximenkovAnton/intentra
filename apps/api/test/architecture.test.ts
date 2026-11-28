import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const READ_MODELS = join(REPO_ROOT, 'apps/api/src/read-models');
const NOTIFICATIONS = join(REPO_ROOT, 'apps/api/src/notifications');
const CONTRACTS = join(REPO_ROOT, 'packages/contracts/src');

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
});
