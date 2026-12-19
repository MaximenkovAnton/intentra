import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AgentSchema, SkillSchema } from '@intentra/contracts';
import { createDatabase, type Database, type DatabaseClient } from '../src/db/client.js';
import { agentSkills, agents, skills } from '../src/db/schema.js';
import { SEED_AGENTS } from '../src/agents/seed/agents.js';
import { SEED_SKILLS } from '../src/agents/seed/skills.js';
import { seedAgentCatalog } from '../src/agents/seed/index.js';
import { baseEnv, hasDatabase, resetDatabase, TEST_DATABASE_URL } from './harness.js';

const CATALOGUE_AGENTS = 23;
const CATALOGUE_SKILLS = 16;
const SERVER_START_TIMEOUT_MS = 15_000;
const MAX_SKILL_BODY_BYTES = 8 * 1024;
const MIN_SKILL_BODY_BYTES = 1024;
const MAX_SKILLS_BYTES_PER_AGENT = 48 * 1024;

const VERIFICATION_POLICY =
  'Verify your change with the linters and only the unit/integration tests affected by it; the full unit/integration suite, e2e and architecture tests belong to the intent verify stage — run them early only when the task itself is to write or change such a test, or when a test that used to pass now fails.';

const SERVER_ENTRY = fileURLToPath(new URL('../src/server.ts', import.meta.url));
const API_ROOT = fileURLToPath(new URL('..', import.meta.url));

interface Catalogue {
  readonly agentRows: (typeof agents.$inferSelect)[];
  readonly skillRows: (typeof skills.$inferSelect)[];
  readonly linkRows: (typeof agentSkills.$inferSelect)[];
}

async function readCatalogue(db: Database): Promise<Catalogue> {
  const agentRows = await db.select().from(agents).orderBy(agents.sortOrder, agents.slug);
  const skillRows = await db.select().from(skills).orderBy(skills.slug);
  const linkRows = await db.select().from(agentSkills);
  return { agentRows, skillRows, linkRows };
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        reject(new Error('freePort: no TCP address'));
        return;
      }
      server.close(() => resolve(address.port));
    });
  });
}

async function waitFor(check: () => Promise<boolean>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out after ${timeoutMs} ms`);
}

describe.skipIf(!hasDatabase)('agent catalogue seed', () => {
  let client: DatabaseClient;

  beforeAll(() => {
    client = createDatabase(TEST_DATABASE_URL ?? '');
  });

  afterAll(async () => {
    await resetDatabase(client.db);
    await client.pool.end();
  });

  it('seeds the built-in catalogue once', async () => {
    await resetDatabase(client.db);
    const result = await seedAgentCatalog(client.db);

    expect(result).toEqual({ seeded: true, agents: CATALOGUE_AGENTS, skills: CATALOGUE_SKILLS });
    const { agentRows, skillRows, linkRows } = await readCatalogue(client.db);
    expect(agentRows).toHaveLength(CATALOGUE_AGENTS);
    expect(skillRows).toHaveLength(CATALOGUE_SKILLS);
    expect(agentRows.every((row) => row.builtin)).toBe(true);
    expect(skillRows.every((row) => row.builtin)).toBe(true);

    const skillSlugById = new Map(skillRows.map((row) => [row.id, row.slug]));
    const agentIdBySlug = new Map(agentRows.map((row) => [row.slug, row.id]));
    for (const seedAgent of SEED_AGENTS) {
      const agentId = agentIdBySlug.get(seedAgent.slug);
      if (agentId === undefined) throw new Error(`seed agent ${seedAgent.slug} was not inserted`);
      const linkedSlugs = linkRows
        .filter((link) => link.agentId === agentId)
        .map((link) => {
          const slug = skillSlugById.get(link.skillId);
          if (slug === undefined) throw new Error(`link of ${seedAgent.slug} points at an unknown skill`);
          return slug;
        })
        .sort();
      expect(linkedSlugs).toEqual([...seedAgent.skillSlugs].sort());

      const row = agentRows.find((candidate) => candidate.id === agentId);
      if (row === undefined) throw new Error(`missing row for ${seedAgent.slug}`);
      expect(row.goal).toBe(seedAgent.goal);
      expect(row.title).toBe(seedAgent.title);
      expect(row.role).toBe(seedAgent.role);
    }
  });

  it('second call is a no-op', async () => {
    await resetDatabase(client.db);
    const first = await seedAgentCatalog(client.db);
    expect(first.seeded).toBe(true);
    const before = await readCatalogue(client.db);

    const second = await seedAgentCatalog(client.db);
    expect(second).toEqual({ seeded: false, agents: 0, skills: 0 });
    expect(await readCatalogue(client.db)).toEqual(before);
  });

  it('backfills an empty role from the seed or the title', async () => {
    await resetDatabase(client.db);
    await seedAgentCatalog(client.db);
    const { agentRows } = await readCatalogue(client.db);
    const analyst = agentRows.find((row) => row.slug === 'business-analyst');
    if (analyst === undefined) throw new Error('business-analyst fixture missing');
    await client.db.update(agents).set({ role: '' }).where(eq(agents.id, analyst.id));
    const [custom] = await client.db
      .insert(agents)
      .values({ slug: 'custom-role', title: 'Custom role', goal: 'x' })
      .returning();
    if (custom === undefined) throw new Error('custom agent fixture missing');

    const second = await seedAgentCatalog(client.db);
    expect(second).toEqual({ seeded: false, agents: 0, skills: 0 });
    const after = await readCatalogue(client.db);
    expect(after.agentRows.find((row) => row.id === analyst.id)?.role).toBe('Researcher');
    expect(after.agentRows.find((row) => row.id === custom.id)?.role).toBe('Custom role');
  });

  it('catalogue is valid', async () => {
    await resetDatabase(client.db);
    await seedAgentCatalog(client.db);
    const { agentRows, skillRows, linkRows } = await readCatalogue(client.db);

    for (const row of skillRows) {
      SkillSchema.parse({
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        body: row.body,
        builtin: row.builtin,
        sourceUrl: row.sourceUrl,
        sourceUpdatedAt: row.sourceUpdatedAt === null ? null : row.sourceUpdatedAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
      expect(row.body.length).toBeGreaterThanOrEqual(MIN_SKILL_BODY_BYTES);
      expect(row.body.length).toBeLessThanOrEqual(MAX_SKILL_BODY_BYTES);
    }

    const skillSlugById = new Map(skillRows.map((row) => [row.id, row.slug]));
    const skillBodyBySlug = new Map(skillRows.map((row) => [row.slug, row.body]));
    const linkedSlugSets = new Map<string, string[]>();
    for (const link of linkRows) {
      const agentSlug = agentRows.find((row) => row.id === link.agentId)?.slug;
      const skillSlug = skillSlugById.get(link.skillId);
      if (agentSlug === undefined || skillSlug === undefined) {
        throw new Error(`link ${link.agentId}/${link.skillId} points outside the catalogue`);
      }
      linkedSlugSets.set(agentSlug, [...(linkedSlugSets.get(agentSlug) ?? []), skillSlug]);
    }

    for (const row of agentRows) {
      const skillSlugs = linkedSlugSets.get(row.slug) ?? [];
      AgentSchema.parse({
        id: row.id,
        slug: row.slug,
        title: row.title,
        role: row.role,
        description: row.description,
        goal: row.goal,
        stages: row.stages,
        stacks: row.stacks,
        skillSlugs,
        enabled: row.enabled,
        builtin: row.builtin,
        fallback: row.fallback,
        runs: 0,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
      expect(skillSlugs.length).toBeLessThanOrEqual(20);
      const totalBytes = skillSlugs.reduce((sum, slug) => sum + (skillBodyBySlug.get(slug)?.length ?? 0), 0);
      expect(totalBytes).toBeLessThanOrEqual(MAX_SKILLS_BYTES_PER_AGENT);
    }

    const fallbacks = agentRows.filter((row) => row.fallback);
    expect(fallbacks.map((row) => row.slug)).toEqual(['general-purpose']);
    expect(fallbacks[0]?.stages).toEqual([]);
    expect(fallbacks[0]?.stacks).toEqual([]);
    expect(agentRows.filter((row) => row.stages.length === 0).map((row) => row.slug)).toEqual([
      'general-purpose',
    ]);

    expect(new Set(agentRows.map((row) => row.slug)).size).toBe(agentRows.length);
    expect(new Set(skillRows.map((row) => row.slug)).size).toBe(skillRows.length);
    expect([...skillSlugById.values()].sort()).toEqual(SEED_SKILLS.map((skill) => skill.slug).sort());
  });

  it('server startup seeds', async () => {
    await resetDatabase(client.db);
    const port = await freePort();
    const child = spawn(process.execPath, ['--import', 'tsx', SERVER_ENTRY], {
      cwd: API_ROOT,
      env: { ...baseEnv({ PORT: String(port) }) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });

    try {
      await waitFor(async () => {
        if (child.exitCode !== null) {
          throw new Error(`server exited with code ${child.exitCode}: ${output}`);
        }
        try {
          const response = await fetch(`http://127.0.0.1:${port}/healthz`);
          await response.text();
          return response.ok;
        } catch {
          return false;
        }
      }, SERVER_START_TIMEOUT_MS);
      if (child.exitCode !== null) throw new Error(`server exited early: ${output}`);

      const { agentRows, skillRows } = await readCatalogue(client.db);
      expect(agentRows).toHaveLength(CATALOGUE_AGENTS);
      expect(skillRows).toHaveLength(CATALOGUE_SKILLS);
    } finally {
      const exited = child.exitCode === null ? once(child, 'exit') : Promise.resolve();
      child.kill('SIGTERM');
      await exited;
    }
  });
});

it('dev goals carry the verification policy', () => {
  const buildSlugs = SEED_AGENTS.filter((agent) => agent.stages.includes('build')).map((agent) => agent.slug);
  expect(buildSlugs.sort()).toEqual([
    'db-expert',
    'docker-expert',
    'infra-dev',
    'java-dev',
    'kotlin-dev',
    'react-dev',
    'rust-dev',
    'specialist',
    'typescript-dev',
  ]);

  const cases = [
    ...buildSlugs.map((slug) => ({ slug, policy: VERIFICATION_POLICY })),
    { slug: 'general-purpose', policy: VERIFICATION_POLICY },
  ];
  for (const { slug, policy } of cases) {
    const agent = SEED_AGENTS.find((candidate) => candidate.slug === slug);
    if (agent === undefined) throw new Error(`missing seed agent ${slug}`);
    expect(agent.goal).toContain(policy);
  }
});

it('seeds an agent for every task stage kind', () => {
  const stagesOf = (slug: string): readonly string[] => {
    const agent = SEED_AGENTS.find((candidate) => candidate.slug === slug);
    if (agent === undefined) throw new Error(`missing seed agent ${slug}`);
    return agent.stages;
  };
  expect(stagesOf('architect')).toContain('research');
  expect(stagesOf('business-analyst')).toContain('docs');
  expect(stagesOf('test-writer')).toContain('tests');
  expect(stagesOf('test-writer')).toContain('reproduce');
});

it('seeds the card fields and the task workflows in the agent goals', () => {
  const frontOffice = SEED_AGENTS.find((agent) => agent.slug === 'product-front-office');
  const planner = SEED_AGENTS.find((agent) => agent.slug === 'planner');
  if (frontOffice === undefined || planner === undefined) throw new Error('missing seed agent');
  for (const field of ['kind', 'purpose', 'expectedOutcome', 'alternatives']) {
    expect(frontOffice.goal).toContain(field);
  }
  expect(planner.goal).toContain('feature-delivery, quick-fix, bugfix, test-authoring, research, docs');
});

it('seeds the date-based ADR naming rule', () => {
  const architect = SEED_AGENTS.find((agent) => agent.slug === 'architect');
  const analyst = SEED_AGENTS.find((agent) => agent.slug === 'business-analyst');
  if (architect === undefined || analyst === undefined) throw new Error('missing seed agent');
  for (const literal of [
    'docs/adr/YYYY-MM-DD-topic.md',
    '# YYYY-MM-DD: Topic',
    'no sequential numbers',
    'distinct topic slugs',
    'a reference uses the file name',
    'supersedes <file>',
  ]) {
    expect(architect.goal).toContain(literal);
  }
  expect(architect.goal).not.toContain('supersedes <id>');
  expect(analyst.goal).toContain('the ADR file names');
  expect(analyst.goal).not.toContain('the ADR ids');
});

it('attaches the modern web guidance skill to the web agent', () => {
  const reactDev = SEED_AGENTS.find((agent) => agent.slug === 'react-dev');
  if (reactDev === undefined) throw new Error('missing seed agent react-dev');
  expect(reactDev.skillSlugs).toContain('modern-web-guidance');
  expect(reactDev.goal).toContain(
    'Load the modern-web-guidance skill before every HTML, CSS or client-side JavaScript change',
  );
  const skill = SEED_SKILLS.find((candidate) => candidate.slug === 'modern-web-guidance');
  if (skill === undefined) throw new Error('missing seed skill modern-web-guidance');
  expect(skill.body).toContain('npx -y modern-web-guidance@latest search');
  expect(skill.sourceUrl).toBe(
    'https://raw.githubusercontent.com/GoogleChrome/modern-web-guidance/main/skills/modern-web-guidance/SKILL.md',
  );
});

it('catalogue goals demand the project expectations', () => {
  const goalOf = (slug: string): string => {
    const agent = SEED_AGENTS.find((candidate) => candidate.slug === slug);
    if (agent === undefined) throw new Error(`missing seed agent ${slug}`);
    return agent.goal;
  };
  expect(goalOf('architect')).toContain('Every architecture rule the project names has a test');
  expect(goalOf('planner')).toContain('The plan carries the project expectations');
  expect(goalOf('planner')).toContain('Plan one proof per result');
  expect(goalOf('verifier')).toContain('A test that needs a database, a port, a service or a clock');
  expect(goalOf('verifier')).toContain('A missing one is a contradicted claim');
  expect(goalOf('test-writer')).toContain('A test that needs a database, a port, a service or a clock');
});
