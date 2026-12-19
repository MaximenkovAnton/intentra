import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { createGuards } from '../src/auth/rbac.js';
import type { AuthUser } from '../src/auth/session.js';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/client.js';
import { openMigrationDatabase, runMigrations } from '../src/db/migrate.js';
import { baseEnv, hasDatabase, TEST_DATABASE_URL } from './harness.js';

const drizzleDir = fileURLToPath(new URL('../drizzle', import.meta.url));
const schemaPath = fileURLToPath(new URL('../src/db/schema.ts', import.meta.url));

/** appendix A.3: the five btree indexes with the exact columns Postgres renders in pg_indexes.indexdef. */
const btreeIndexes: Record<string, string> = {
  intents_status_created_idx: '(status, created_at)',
  stages_intent_started_idx: '(intent_id, started_at)',
  escalations_status_created_idx: '(status, created_at)',
  intents_project_accepted_idx: '(project_id, accepted_at)',
  users_active_project_idx: '(active_project_id)',
};

/** The matching Drizzle declaration of each btree index in schema.ts. */
const btreeDeclarations: Record<string, string> = {
  intents_status_created_idx: 'on(table.status, table.createdAt)',
  stages_intent_started_idx: 'on(table.intentId, table.startedAt)',
  escalations_status_created_idx: 'on(table.status, table.createdAt)',
  intents_project_accepted_idx: 'on(table.projectId, table.acceptedAt)',
  users_active_project_idx: 'on(table.activeProjectId)',
};

/** appendix A.3: the six trigram GIN indexes with the opclass tail Postgres renders in pg_indexes.indexdef. */
const ginIndexes: Record<string, string> = {
  projects_name_trgm_idx: 'name gin_trgm_ops',
  intents_title_trgm_idx: 'title gin_trgm_ops',
  intents_statement_trgm_idx: 'statement gin_trgm_ops',
  runners_name_trgm_idx: 'name gin_trgm_ops',
  memory_claims_key_trgm_idx: 'key gin_trgm_ops',
  memory_claims_statement_trgm_idx: 'statement gin_trgm_ops',
};

const indexNames = [...Object.keys(btreeIndexes), ...Object.keys(ginIndexes)];

/** AC-NT-17: the eight named indexes the notifications tables carry. */
const notificationIndexes: Record<string, { columns: string; partial?: readonly string[] }> = {
  notifications_user_source_uq: { columns: '(user_id, kind, source_id, episode_key)' },
  notifications_user_created_idx: { columns: '(user_id, created_at)' },
  notifications_user_unread_idx: {
    columns: '(user_id)',
    partial: ['read_at IS NULL', 'resolved_at IS NULL'],
  },
  notifications_created_at_idx: { columns: '(created_at)' },
  notifications_source_idx: { columns: '(kind, source_id)' },
  notifications_intent_idx: { columns: '(intent_id, kind)' },
  notifications_project_idx: { columns: '(project_id)' },
  notifications_runner_idx: { columns: '(runner_id)' },
};

const notificationTableNames = ['notifications', 'notification_preferences'] as const;

const channelTableNames = [
  'notification_deliveries',
  'push_subscriptions',
  'telegram_link_codes',
  'telegram_links',
  'notification_settings',
  'vapid_keys',
] as const;

const channelPreferenceColumns: Record<string, string> = {
  push_enabled: 'true',
  telegram_enabled: 'false',
  email_enabled: 'false',
};

const channelUniqueIndexes: Record<string, string> = {
  notification_deliveries_notification_channel_uq: '(notification_id, channel)',
  push_subscriptions_endpoint_uq: '(endpoint)',
  telegram_link_codes_code_hash_uq: '(code_hash)',
  telegram_links_chat_id_uq: '(chat_id)',
};

interface UserColumn {
  column_name: string;
  is_nullable: string;
  column_default: string | null;
}

interface CatalogueColumn extends UserColumn {
  udt_name: string;
}

interface IndexRow {
  indexname: string;
  indexdef: string;
}

type MigrationPool = ReturnType<typeof openMigrationDatabase>['pool'];

async function usersColumns(pool: MigrationPool): Promise<UserColumn[]> {
  const result = await pool.query<UserColumn>(
    `select column_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'users' and column_name = any($1::text[])
      order by column_name`,
    [['theme', 'timezone', 'active_project_id']],
  );
  return result.rows;
}

async function appliedIndexes(pool: MigrationPool): Promise<IndexRow[]> {
  const result = await pool.query<IndexRow>(
    `select indexname, indexdef from pg_indexes
      where schemaname = 'public' and indexname = any($1::text[])`,
    [indexNames],
  );
  return result.rows;
}

async function tableExists(pool: MigrationPool, table: string): Promise<boolean> {
  const result = await pool.query<{ reg: string | null }>('select to_regclass($1)::text as reg', [
    `public.${table}`,
  ]);
  return (result.rows[0]?.reg ?? null) !== null;
}

async function preferenceColumns(pool: MigrationPool): Promise<UserColumn[]> {
  const result = await pool.query<UserColumn>(
    `select column_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'notification_preferences'
        and column_name = any($1::text[])
      order by column_name`,
    [Object.keys(channelPreferenceColumns)],
  );
  return result.rows;
}

async function indexDefs(pool: MigrationPool, names: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const result = await pool.query<IndexRow>(
    `select indexname, indexdef from pg_indexes
      where schemaname = 'public' and indexname = any($1::text[])`,
    [names],
  );
  return new Map(result.rows.map((row) => [row.indexname, row.indexdef]));
}

function pulseMigrationFile(): string {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0006_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (file === undefined) throw new Error('no 0006_*.sql migration found');
  return join(drizzleDir, file);
}

/** The generated file separates statements with drizzle's `--> statement-breakpoint` marker. */
function upStatements(sql: string): string[] {
  return sql
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

/** The committed down SQL is one statement per line (or one multi-column ALTER), each terminated by `;`. */
function downStatements(sql: string): string[] {
  return sql
    .split('\n')
    .flatMap((line) => line.split(';'))
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0)
    .map((statement) => `${statement};`);
}

it('commits the front-office migration and its rollback', () => {
  const tag = '0010_front_office';
  expect(tag).toMatch(/^\d{4}_/);
  const number = Number.parseInt(tag.slice(0, 4), 10);
  expect(number).toBeGreaterThanOrEqual(9);

  const upSql = readFileSync(join(drizzleDir, `${tag}.sql`), 'utf8');
  const up = upStatements(upSql);
  expect(up[0]).toBe("SET lock_timeout = '10s';");
  expect(upSql).toContain('ADD COLUMN "author_user_id"');
  expect(upSql).toContain('ADD COLUMN "answer_custom"');
  expect(upSql).toContain('CONSTRAINT "intent_messages_author_user_id_users_id_fk"');
  expect(upSql).toContain('ON DELETE set null');

  const rollbackPath = join(drizzleDir, 'rollback', `${tag.slice(0, 4)}_front_office.down.sql`);
  const downSql = readFileSync(rollbackPath, 'utf8');
  const down = downStatements(downSql);
  expect(down[0]).toBe("SET lock_timeout = '10s';");
  expect(downSql).toContain('DROP COLUMN IF EXISTS "author_user_id"');
  expect(downSql).toContain('DROP COLUMN IF EXISTS "answer_custom"');

  expect(existsSync(join(drizzleDir, 'meta', `${tag.slice(0, 4)}_snapshot.json`))).toBe(true);
});

describe.skipIf(!hasDatabase)('migration client', () => {
  it('disables the interactive statement timeout for one-shot migrations', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      const result = await pool.query<{ statement_timeout: string }>(
        "select current_setting('statement_timeout') as statement_timeout",
      );
      expect(result.rows[0]?.statement_timeout).toBe('0');
    } finally {
      await pool.end();
    }
  });

  it('the 0005 migration adds the release tables and the runner policy columns', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      const tables = await pool.query<{ table_name: string }>(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name in ('releases', 'runner_update_events') order by table_name",
      );
      expect(tables.rows.map((row) => row.table_name)).toEqual(['releases', 'runner_update_events']);

      const columns = await pool.query<{ column_name: string; column_default: string | null; is_nullable: string }>(
        "select column_name, column_default, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'runners' and column_name in ('auto_update', 'pinned_version') order by column_name",
      );
      expect(columns.rows).toEqual([
        { column_name: 'auto_update', column_default: 'true', is_nullable: 'NO' },
        { column_name: 'pinned_version', column_default: null, is_nullable: 'YES' },
      ]);
    } finally {
      await pool.end();
    }
  });

  it('applies, rolls back and re-applies the Pulse migration on top of 0005', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      // 1. The global setup applied 0006: read-model columns and indexes.
      const columns = await usersColumns(pool);
      expect(columns.map((column) => column.column_name)).toEqual(['active_project_id', 'theme', 'timezone']);
      expect(columns.find((column) => column.column_name === 'theme')?.column_default).toContain("'dark'");
      expect(columns.find((column) => column.column_name === 'timezone')?.is_nullable).toBe('YES');
      expect(columns.find((column) => column.column_name === 'active_project_id')?.is_nullable).toBe('YES');

      const themeCheck = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'users_theme_check' and conrelid = 'public.users'::regclass`,
      );
      expect(themeCheck.rows).toHaveLength(1);
      const checkDefinition = themeCheck.rows[0]?.definition ?? '';
      for (const theme of ['light', 'dark', 'system']) expect(checkDefinition).toContain(theme);

      const activeProjectFk = await pool.query<{ confdeltype: string }>(
        `select confdeltype::text as confdeltype
           from pg_constraint
          where conname = 'users_active_project_id_projects_id_fk' and contype = 'f'`,
      );
      expect(activeProjectFk.rows[0]?.confdeltype).toBe('n');

      const indexes = await appliedIndexes(pool);
      expect(indexes).toHaveLength(indexNames.length);
      const indexByName = new Map(indexes.map((row) => [row.indexname, row.indexdef]));
      for (const [name, columnsDefinition] of Object.entries(btreeIndexes)) {
        const definition = indexByName.get(name);
        expect(definition).toBeDefined();
        expect(definition).toContain('USING btree');
        expect(definition).toContain(columnsDefinition);
      }
      for (const [name, opclassTail] of Object.entries(ginIndexes)) {
        const definition = indexByName.get(name);
        expect(definition).toBeDefined();
        expect(definition).toContain('USING gin');
        expect(definition).toContain(opclassTail);
      }

      // 2. Notifications tables, indexes and constraints.
      for (const table of notificationTableNames) expect(await tableExists(pool, table)).toBe(true);
      const notifIndexes = await indexDefs(pool, Object.keys(notificationIndexes));
      expect(notifIndexes.size).toBe(Object.keys(notificationIndexes).length);
      for (const [name, expected] of Object.entries(notificationIndexes)) {
        const definition = notifIndexes.get(name);
        expect(definition).toBeDefined();
        expect(definition).toContain('USING btree');
        expect(definition).toContain(expected.columns);
        if (name === 'notifications_user_source_uq') expect(definition).toContain('CREATE UNIQUE INDEX');
        for (const fragment of expected.partial ?? []) expect(definition).toContain(fragment);
      }
      const kindCheck = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'notifications_kind_check' and conrelid = 'public.notifications'::regclass`,
      );
      expect(kindCheck.rows).toHaveLength(1);
      for (const kind of ['escalation', 'acceptance', 'gate_failed', 'runner_offline']) {
        expect(kindCheck.rows[0]?.definition ?? '').toContain(kind);
      }
      const notificationUserFk = await pool.query<{ confdeltype: string }>(
        `select confdeltype::text as confdeltype
           from pg_constraint
          where conname = 'notifications_user_id_users_id_fk' and contype = 'f'`,
      );
      expect(notificationUserFk.rows[0]?.confdeltype).toBe('c');

      // 3. Channel tables, preference columns and unique indexes.
      for (const table of channelTableNames) expect(await tableExists(pool, table)).toBe(true);
      const prefs = await preferenceColumns(pool);
      expect(prefs.map((column) => column.column_name)).toEqual([
        'email_enabled',
        'push_enabled',
        'telegram_enabled',
      ]);
      for (const [name, expectedDefault] of Object.entries(channelPreferenceColumns)) {
        const column = prefs.find((candidate) => candidate.column_name === name);
        expect(column?.is_nullable).toBe('NO');
        expect(column?.column_default).toContain(expectedDefault);
      }
      const channelIndexes = await indexDefs(pool, Object.keys(channelUniqueIndexes));
      expect(channelIndexes.size).toBe(Object.keys(channelUniqueIndexes).length);
      for (const [name, expectedColumns] of Object.entries(channelUniqueIndexes)) {
        const definition = channelIndexes.get(name);
        expect(definition).toContain('CREATE UNIQUE INDEX');
        expect(definition).toContain(expectedColumns);
      }
      const deliveriesChannelCheck = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'notification_deliveries_channel_check'
            and conrelid = 'public.notification_deliveries'::regclass`,
      );
      expect(deliveriesChannelCheck.rows[0]?.definition ?? '').toContain('push');
      const deliveriesStatusCheck = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'notification_deliveries_status_check'
            and conrelid = 'public.notification_deliveries'::regclass`,
      );
      for (const status of ['pending', 'held', 'sent', 'failed', 'skipped', 'digested']) {
        expect(deliveriesStatusCheck.rows[0]?.definition ?? '').toContain(status);
      }
      const settingsFk = await pool.query<{ confdeltype: string }>(
        `select confdeltype::text as confdeltype
           from pg_constraint
          where conname = 'notification_settings_user_id_users_id_fk' and contype = 'f'`,
      );
      expect(settingsFk.rows[0]?.confdeltype).toBe('c');

      // 4. The committed SQL, journal and snapshot name migration 0006.
      const migrationPath = pulseMigrationFile();
      const upSql = readFileSync(migrationPath, 'utf8');
      const statements = upStatements(upSql);
      expect(statements[0]).toBe("SET lock_timeout = '10s';");
      expect(upSql.match(/gin_trgm_ops/g)).toHaveLength(6);
      expect(upSql.match(/USING gin \("[^"]+"\)/)).toBeNull();

      const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
        entries: { tag: string }[];
      };
      expect(journal.entries.some((entry) => /^0006_/.test(entry.tag))).toBe(true);
      expect(existsSync(join(drizzleDir, 'meta', '0006_snapshot.json'))).toBe(true);

      const schemaSource = readFileSync(schemaPath, 'utf8').split('\n');
      for (const name of Object.keys(ginIndexes)) {
        const declaration = schemaSource.find((line) => line.includes(`'${name}'`));
        expect(declaration).toBeDefined();
        expect(declaration).toContain(".using('gin',");
        expect(declaration).toContain(".op('gin_trgm_ops')");
      }
      for (const [name, declarationTail] of Object.entries(btreeDeclarations)) {
        const declaration = schemaSource.find((line) => line.includes(`'${name}'`));
        expect(declaration).toBeDefined();
        expect(declaration).not.toContain(".using('gin',");
        expect(declaration).toContain(declarationTail);
      }

      // 5. Rehearse the committed rollback, then re-apply the committed SQL directly
      //    (a second runMigrations would skip a recorded migration).
      const downSql = readFileSync(join(drizzleDir, 'rollback', '0006_pulse.down.sql'), 'utf8');
      const down = downStatements(downSql);
      expect(down[0]).toBe("SET lock_timeout = '10s';");
      for (const statement of down) await pool.query(statement);
      for (const table of [...notificationTableNames, ...channelTableNames]) {
        expect(await tableExists(pool, table)).toBe(false);
      }
      expect(await usersColumns(pool)).toHaveLength(0);
      expect(await appliedIndexes(pool)).toHaveLength(0);

      for (const statement of statements) await pool.query(statement);
      expect((await usersColumns(pool)).map((column) => column.column_name)).toEqual([
        'active_project_id',
        'theme',
        'timezone',
      ]);
      expect(await appliedIndexes(pool)).toHaveLength(indexNames.length);
      for (const table of [...notificationTableNames, ...channelTableNames]) {
        expect(await tableExists(pool, table)).toBe(true);
      }
      expect((await indexDefs(pool, Object.keys(notificationIndexes))).size).toBe(
        Object.keys(notificationIndexes).length,
      );
      expect((await indexDefs(pool, Object.keys(channelUniqueIndexes))).size).toBe(
        Object.keys(channelUniqueIndexes).length,
      );
    } finally {
      await pool.end();
    }
  });

  it('applies, rolls back and re-applies the agent catalogue migration 0008', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      for (const table of ['agents', 'skills', 'agent_skills']) {
        expect(await tableExists(pool, table)).toBe(true);
      }

      const catalogueIndexes: Record<string, string> = {
        agents_slug_uq: 'CREATE UNIQUE INDEX agents_slug_uq ON public.agents USING btree (slug)',
        agents_fallback_uq:
          'CREATE UNIQUE INDEX agents_fallback_uq ON public.agents USING btree (fallback) WHERE fallback',
        agents_sort_idx: 'CREATE INDEX agents_sort_idx ON public.agents USING btree (sort_order, slug)',
        skills_slug_uq: 'CREATE UNIQUE INDEX skills_slug_uq ON public.skills USING btree (slug)',
        agent_skills_skill_idx: 'CREATE INDEX agent_skills_skill_idx ON public.agent_skills USING btree (skill_id)',
      };
      const indexDefinitions = await indexDefs(pool, Object.keys(catalogueIndexes));
      expect(indexDefinitions.size).toBe(Object.keys(catalogueIndexes).length);
      for (const [name, expected] of Object.entries(catalogueIndexes)) {
        expect(indexDefinitions.get(name)).toBe(expected);
      }

      const primaryKeys = await pool.query<{ conname: string }>(
        `select conname from pg_constraint
          where conrelid = 'public.agent_skills'::regclass and contype = 'p'`,
      );
      expect(primaryKeys.rows.map((row) => row.conname)).toEqual(['agent_skills_agent_id_skill_id_pk']);
      const primaryKeyColumns = await pool.query<{ attname: string }>(
        `select a.attname
           from pg_constraint c
           cross join unnest(c.conkey) with ordinality as k(attnum, ord)
           join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
          where c.conrelid = 'public.agent_skills'::regclass and c.contype = 'p'
          order by k.ord`,
      );
      expect(primaryKeyColumns.rows.map((row) => row.attname)).toEqual(['agent_id', 'skill_id']);

      const foreignKeys = await pool.query<{ conname: string; confdeltype: string }>(
        `select conname, confdeltype::text as confdeltype from pg_constraint
          where conrelid = 'public.agent_skills'::regclass and contype = 'f'
          order by conname`,
      );
      expect(foreignKeys.rows).toEqual([
        { conname: 'agent_skills_agent_id_agents_id_fk', confdeltype: 'c' },
        { conname: 'agent_skills_skill_id_skills_id_fk', confdeltype: 'c' },
      ]);

      const catalogueColumns: Record<string, string[]> = {
        agents: [
          'id uuid NO gen_random_uuid()',
          'slug text NO ∅',
          'title text NO ∅',
          "description text NO ''::text",
          'goal text NO ∅',
          "stages _text NO '{}'::text[]",
          "stacks _text NO '{}'::text[]",
          'enabled bool NO true',
          'builtin bool NO false',
          'fallback bool NO false',
          'sort_order int4 NO 0',
          'created_at timestamptz NO now()',
          'updated_at timestamptz NO now()',
          "role text NO ''::text",
        ],
        skills: [
          'id uuid NO gen_random_uuid()',
          'slug text NO ∅',
          'title text NO ∅',
          "description text NO ''::text",
          'body text NO ∅',
          'builtin bool NO false',
          'created_at timestamptz NO now()',
          'updated_at timestamptz NO now()',
          'source_url text YES ∅',
          'source_updated_at timestamptz YES ∅',
        ],
        agent_skills: ['agent_id uuid NO ∅', 'skill_id uuid NO ∅'],
      };
      for (const [table, expected] of Object.entries(catalogueColumns)) {
        const columns = await pool.query<CatalogueColumn>(
          `select column_name, udt_name, is_nullable, column_default
             from information_schema.columns
            where table_schema = 'public' and table_name = $1
            order by ordinal_position`,
          [table],
        );
        expect(
          columns.rows.map(
            (column) =>
              `${column.column_name} ${column.udt_name} ${column.is_nullable} ${column.column_default ?? '∅'}`,
          ),
        ).toEqual(expected);
      }

      const migrationFiles = readdirSync(drizzleDir)
        .filter((name) => /^0008_.*\.sql$/.test(name))
        .sort();
      expect(migrationFiles).toHaveLength(1);
      const [migrationFile] = migrationFiles;
      if (migrationFile === undefined) throw new Error('no 0008_*.sql migration found');
      const upSql = readFileSync(join(drizzleDir, migrationFile), 'utf8');
      const statements = upStatements(upSql);
      expect(upSql.match(/CREATE TABLE/g)).toHaveLength(3);
      expect(upSql.match(/CREATE UNIQUE INDEX/g)).toHaveLength(3);
      expect(upSql.match(/CREATE INDEX/g)).toHaveLength(2);
      expect(upSql.match(/FOREIGN KEY/g)).toHaveLength(2);

      const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
        entries: { tag: string }[];
      };
      expect(journal.entries.some((entry) => /^0008_/.test(entry.tag))).toBe(true);
      expect(existsSync(join(drizzleDir, 'meta', '0008_snapshot.json'))).toBe(true);

      const insert = `insert into agents (slug, title, goal) values ('typescript-dev', 'TypeScript dev', 'Ship typed code')`;
      await pool.query(insert);
      await expect(pool.query(insert)).rejects.toMatchObject({ code: '23505' });

      const downSql = readFileSync(join(drizzleDir, 'rollback', '0008_agent_catalog.down.sql'), 'utf8');
      const down = downStatements(downSql);
      expect(down[0]).toBe("SET lock_timeout = '10s';");
      for (const statement of down) await pool.query(statement);
      for (const table of ['agent_skills', 'skills', 'agents']) {
        expect(await tableExists(pool, table)).toBe(false);
      }

      for (const statement of statements) await pool.query(statement);
      for (const table of ['agents', 'skills', 'agent_skills']) {
        expect(await tableExists(pool, table)).toBe(true);
      }
      expect((await indexDefs(pool, Object.keys(catalogueIndexes))).size).toBe(
        Object.keys(catalogueIndexes).length,
      );
    } finally {
      await pool.end();
    }
  });

  it('applies, rolls back and re-applies the front-office migration', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      // 1. The global setup applied the generated migration: both columns exist, nullable.
      const frontOfficeColumns = async (): Promise<ReadonlyMap<string, string>> => {
        const result = await pool.query<{ table_name: string; column_name: string; is_nullable: string }>(
          `select table_name, column_name, is_nullable
             from information_schema.columns
            where table_schema = 'public'
              and ((table_name = 'intent_messages' and column_name = 'author_user_id')
                or (table_name = 'escalations' and column_name = 'answer_custom'))`,
        );
        return new Map(
          result.rows.map((row) => [`${row.table_name}.${row.column_name}`, row.is_nullable]),
        );
      };
      const applied = await frontOfficeColumns();
      expect([...applied.keys()].sort()).toEqual(['escalations.answer_custom', 'intent_messages.author_user_id']);
      for (const nullable of applied.values()) expect(nullable).toBe('YES');

      const foreignKey = async (): Promise<{ conname: string; confdeltype: string }[]> => {
        const result = await pool.query<{ conname: string; confdeltype: string }>(
          `select conname, confdeltype::text as confdeltype
             from pg_constraint
            where conname = 'intent_messages_author_user_id_users_id_fk' and contype = 'f'`,
        );
        return result.rows;
      };
      expect(await foreignKey()).toEqual([
        { conname: 'intent_messages_author_user_id_users_id_fk', confdeltype: 'n' },
      ]);

      // No index is added: the participant derivation reads the existing intent/created and
      // intent/status indexes and the users primary key (spec §5).
      const addedIndexes = await pool.query<{ indexname: string }>(
        `select indexname from pg_indexes
          where schemaname = 'public' and indexdef like '%author_user_id%'`,
      );
      expect(addedIndexes.rows).toEqual([]);

      const tag = '0010_front_office';
      const number = tag.slice(0, 4);
      const upSql = readFileSync(join(drizzleDir, `${tag}.sql`), 'utf8');
      const statements = upStatements(upSql);
      const downSql = readFileSync(join(drizzleDir, 'rollback', `${number}_front_office.down.sql`), 'utf8');
      const down = downStatements(downSql);
      expect(down[0]).toBe("SET lock_timeout = '10s';");

      // 2. Rehearse the rollback: both columns and the FK disappear.
      for (const statement of down) await pool.query(statement);
      expect((await frontOfficeColumns()).size).toBe(0);
      expect(await foreignKey()).toEqual([]);

      // 3. Re-apply the committed SQL directly (a second runMigrations would skip a recorded tag).
      for (const statement of statements) await pool.query(statement);
      expect([...(await frontOfficeColumns()).keys()].sort()).toEqual([
        'escalations.answer_custom',
        'intent_messages.author_user_id',
      ]);
      expect(await foreignKey()).toEqual([
        { conname: 'intent_messages_author_user_id_users_id_fk', confdeltype: 'n' },
      ]);
    } finally {
      await pool.end();
    }
  });

  it('applies, rolls back and re-applies the runner telemetry migration 0009', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    const telemetryColumns = [
      'adapters',
      'max_concurrent_jobs',
      'cpu_cores',
      'cpu_load_percent',
      'memory_used_bytes',
      'memory_total_bytes',
    ];
    const readColumns = async (): Promise<CatalogueColumn[]> => {
      const result = await pool.query<CatalogueColumn>(
        `select column_name, udt_name, is_nullable, column_default
           from information_schema.columns
          where table_schema = 'public' and table_name = 'runners'
            and column_name = any($1::text[])
          order by ordinal_position`,
        [telemetryColumns],
      );
      return result.rows;
    };
    try {
      expect(
        (await readColumns()).map(
          (column) =>
            `${column.column_name} ${column.udt_name} ${column.is_nullable} ${column.column_default ?? '∅'}`,
        ),
      ).toEqual([
        "adapters jsonb NO '[]'::jsonb",
        'max_concurrent_jobs int4 YES ∅',
        'cpu_cores int4 YES ∅',
        'cpu_load_percent int4 YES ∅',
        'memory_used_bytes int8 YES ∅',
        'memory_total_bytes int8 YES ∅',
      ]);

      const migrationFiles = readdirSync(drizzleDir)
        .filter((name) => /^0009_.*\.sql$/.test(name))
        .sort();
      expect(migrationFiles).toHaveLength(1);
      const [migrationFile] = migrationFiles;
      if (migrationFile === undefined) throw new Error('no 0009_*.sql migration found');
      const upSql = readFileSync(join(drizzleDir, migrationFile), 'utf8');
      const statements = upStatements(upSql);
      expect(statements).toHaveLength(6);

      const downSql = readFileSync(
        join(drizzleDir, 'rollback', '0009_runners_telemetry.down.sql'),
        'utf8',
      );
      const down = downStatements(downSql);
      expect(down[0]).toBe("SET lock_timeout = '10s';");
      for (const statement of down) await pool.query(statement);
      expect(await readColumns()).toEqual([]);

      for (const statement of statements) await pool.query(statement);
      expect(await readColumns()).toHaveLength(telemetryColumns.length);
    } finally {
      await pool.end();
    }
  });
  it('commits the CLI login flow migration and its rollback', async () => {
    const migrationFiles = readdirSync(drizzleDir)
      .filter((name) => /^0011_.*\.sql$/.test(name))
      .sort();
    expect(migrationFiles).toHaveLength(1);
    const [migrationFile] = migrationFiles;
    if (migrationFile === undefined) throw new Error('no 0011_*.sql migration found');
    const upSql = readFileSync(join(drizzleDir, migrationFile), 'utf8');
    const statements = upStatements(upSql);
    expect(statements[0]).toBe("SET lock_timeout = '10s';");
    const columns = [
      'id',
      'flow_token_hash',
      'device_code_ciphertext',
      'user_code',
      'verification_uri',
      'verification_uri_complete',
      'interval_seconds',
      'last_polled_at',
      'expires_at',
      'status',
      'created_at',
      'updated_at',
    ];
    for (const column of columns) expect(upSql).toContain(`"${column}"`);
    expect(upSql).toContain('CREATE UNIQUE INDEX "cli_login_flows_token_hash_uq"');
    expect(upSql).toContain('CREATE INDEX "cli_login_flows_expires_at_idx"');
    expect(upSql).toContain('CONSTRAINT "cli_login_flows_status_check"');

    const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
      entries: { tag: string }[];
    };
    expect(journal.entries.some((entry) => entry.tag === '0011_moaning_maria_hill')).toBe(true);
    expect(existsSync(join(drizzleDir, 'meta', '0011_snapshot.json'))).toBe(true);

    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      expect(await tableExists(pool, 'cli_login_flows')).toBe(true);
      const applied = await pool.query<CatalogueColumn>(
        `select column_name, udt_name, is_nullable, column_default
           from information_schema.columns
          where table_schema = 'public' and table_name = 'cli_login_flows'
          order by ordinal_position`,
      );
      expect(applied.rows.map((column) => `${column.column_name} ${column.udt_name}`)).toEqual([
        'id uuid',
        'flow_token_hash text',
        'device_code_ciphertext text',
        'user_code text',
        'verification_uri text',
        'verification_uri_complete text',
        'interval_seconds int4',
        'last_polled_at timestamptz',
        'expires_at timestamptz',
        'status text',
        'created_at timestamptz',
        'updated_at timestamptz',
      ]);
      const indexes = await indexDefs(pool, [
        'cli_login_flows_token_hash_uq',
        'cli_login_flows_expires_at_idx',
      ]);
      expect(indexes.size).toBe(2);
      const checks = await pool.query<{ conname: string }>(
        `select conname from pg_constraint
          where conrelid = 'public.cli_login_flows'::regclass and contype = 'c'`,
      );
      expect(checks.rows.map((row) => row.conname)).toEqual(['cli_login_flows_status_check']);

      const down = downStatements(
        readFileSync(join(drizzleDir, 'rollback', '0011_cli_login_flows.down.sql'), 'utf8'),
      );
      expect(down[0]).toBe("SET lock_timeout = '10s';");
      for (const statement of down) await pool.query(statement);
      expect(await tableExists(pool, 'cli_login_flows')).toBe(false);
      for (const statement of statements) await pool.query(statement);
      expect(await tableExists(pool, 'cli_login_flows')).toBe(true);
    } finally {
      await pool.end();
    }
  });
});

const workflowModelTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0012_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0012_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const workflowModelUpSql = (): string => readFileSync(join(drizzleDir, `${workflowModelTag()}.sql`), 'utf8');

const taskRunColumns = async (
  pool: MigrationPool,
): Promise<CatalogueColumn[]> => {
  const result = await pool.query<CatalogueColumn>(
    `select column_name, udt_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'task_runs'
      order by ordinal_position`,
  );
  return result.rows;
};

const workflowColumn = async (
  pool: MigrationPool,
): Promise<{ udt_name: string; is_nullable: string; column_default: string | null } | undefined> => {
  const result = await pool.query<{ udt_name: string; is_nullable: string; column_default: string | null }>(
    `select udt_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'intents' and column_name = 'workflow_id'`,
  );
  return result.rows[0];
};

const sqlStateOf = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
    return 'no error';
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      const { code } = error as { code?: unknown };
      return typeof code === 'string' ? code : 'unknown';
    }
    return 'unknown';
  }
};

const firstId = async (pool: MigrationPool, sql: string, params: unknown[]): Promise<string> => {
  const result = await pool.query<{ id: string }>(sql, params);
  const id = result.rows[0]?.id;
  if (id === undefined) throw new Error('insert returned no row');
  return id;
};

const defaultWorkspaceId = async (pool: MigrationPool): Promise<string> => {
  await pool.query(
    `insert into workspaces (key, name) values ('default', 'Пространство') on conflict (key) do nothing`,
  );
  const result = await pool.query<{ id: string }>(`select id from workspaces where key = 'default'`);
  const id = result.rows[0]?.id;
  if (id === undefined) throw new Error('the default workspace is missing');
  return id;
};

describe.skipIf(!hasDatabase)('workflow model migration', () => {
  it('creates intents.workflow_id and the task_runs table on a fresh database', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      expect(await workflowColumn(pool)).toEqual({
        udt_name: 'text',
        is_nullable: 'YES',
        column_default: null,
      });
      expect(
        (await taskRunColumns(pool)).map(
          (column) =>
            `${column.column_name} ${column.udt_name} ${column.is_nullable} ${column.column_default ?? '(none)'}`,
        ),
      ).toEqual([
        'id uuid NO gen_random_uuid()',
        'intent_id uuid NO (none)',
        'task_id text NO (none)',
        'workflow_id text NO (none)',
        'stage_kind text NO (none)',
        'ordinal int4 NO (none)',
        'attempt int4 NO 0',
        "status text NO 'pending'::text",
        'job_id uuid YES (none)',
        'created_at timestamptz NO now()',
        'finished_at timestamptz YES (none)',
      ]);

      const foreignKeys = await pool.query<{ conname: string; confdeltype: string }>(
        `select conname, confdeltype::text as confdeltype
           from pg_constraint
          where contype = 'f' and conrelid = 'public.task_runs'::regclass
          order by conname`,
      );
      expect(foreignKeys.rows).toEqual([
        { conname: 'task_runs_intent_id_intents_id_fk', confdeltype: 'c' },
        { conname: 'task_runs_job_id_jobs_id_fk', confdeltype: 'n' },
      ]);

      const indexes = await pool.query<IndexRow>(
        `select indexname, indexdef from pg_indexes
          where schemaname = 'public' and tablename = 'task_runs'
          order by indexname`,
      );
      expect(indexes.rows.map((row) => row.indexname)).toEqual([
        'task_runs_intent_task_stage_attempt_uq',
        'task_runs_job_id_idx',
        'task_runs_pkey',
      ]);
      const byName = new Map(indexes.rows.map((row) => [row.indexname, row.indexdef]));
      expect(byName.get('task_runs_intent_task_stage_attempt_uq')).toContain('CREATE UNIQUE INDEX');
      expect(byName.get('task_runs_intent_task_stage_attempt_uq')).toContain(
        '(intent_id, task_id, stage_kind, attempt)',
      );
      expect(byName.get('task_runs_job_id_idx')).toContain('(job_id)');
    } finally {
      await pool.end();
    }
  });

  it('drops and recreates the workflow model with the rollback file', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      const upSql = workflowModelUpSql();
      const up = upStatements(upSql);
      expect(up[0]).toBe("SET lock_timeout = '10s';");
      expect(upSql).toContain(
        '-- Rollout order: migration, api, web, runner binaries; an old runner fails intake (retry, then block).',
      );
      expect(upSql.indexOf('CREATE TABLE "task_runs"')).toBeLessThan(
        upSql.indexOf('UPDATE "intents" SET "workflow_id" = \'delivery\''),
      );

      const downSql = readFileSync(
        join(drizzleDir, 'rollback', '0012_workflow_model.down.sql'),
        'utf8',
      );
      expect(downSql.trim()).toBe(
        [
          "SET lock_timeout = '10s';",
          'DROP TABLE IF EXISTS "task_runs";',
          'ALTER TABLE "intents" DROP COLUMN IF EXISTS "workflow_id";',
        ].join('\n'),
      );

      for (const statement of downStatements(downSql)) await pool.query(statement);
      expect(await tableExists(pool, 'task_runs')).toBe(false);
      expect(await workflowColumn(pool)).toBeUndefined();

      for (const statement of up) await pool.query(statement);
      expect(await tableExists(pool, 'task_runs')).toBe(true);
      expect((await workflowColumn(pool))?.udt_name).toBe('text');

      const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
        entries: { tag: string }[];
      };
      expect(journal.entries.some((entry) => /^0012_/.test(entry.tag))).toBe(true);
      expect(existsSync(join(drizzleDir, 'meta', '0012_snapshot.json'))).toBe(true);
    } finally {
      await pool.end();
    }
  });

  it('enforces one task run per task stage attempt', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      const userId = await firstId(
        pool,
        `insert into users (idp_subject, email, name) values ($1, $2, $3) returning id`,
        [`subject-${randomUUID()}`, `${randomUUID()}@example.com`, 'Task run'],
      );
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Task run project', userId, workspaceId],
      );
      const intentId = await firstId(
        pool,
        `insert into intents (project_id, title, statement, created_by) values ($1, $2, $3, $4) returning id`,
        [projectId, 'Task runs', 'One row per task stage attempt', userId],
      );
      const insert = (attempt: number): Promise<unknown> =>
        pool.query(
          `insert into task_runs (intent_id, task_id, workflow_id, stage_kind, ordinal, attempt)
           values ($1, 'api', 'bugfix', 'build', 1, $2)`,
          [intentId, attempt],
        );
      await insert(0);
      expect(await sqlStateOf(() => insert(0))).toBe('23505');
      await insert(1);
    } finally {
      await pool.end();
    }
  });

  it('backfills existing intents with the delivery workflow', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      const downSql = readFileSync(
        join(drizzleDir, 'rollback', '0012_workflow_model.down.sql'),
        'utf8',
      );
      for (const statement of downStatements(downSql)) await pool.query(statement);
      const userId = await firstId(
        pool,
        `insert into users (idp_subject, email, name) values ($1, $2, $3) returning id`,
        [`subject-${randomUUID()}`, `${randomUUID()}@example.com`, 'Backfill'],
      );
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Backfill project', userId, workspaceId],
      );
      const intentId = await firstId(
        pool,
        `insert into intents (project_id, title, statement, created_by) values ($1, $2, $3, $4) returning id`,
        [projectId, 'Pre-change intent', 'The row predates the workflow column', userId],
      );
      for (const statement of upStatements(workflowModelUpSql())) await pool.query(statement);
      const row = await pool.query<{ workflow_id: string | null }>(
        `select workflow_id from intents where id = $1`,
        [intentId],
      );
      expect(row.rows[0]?.workflow_id).toBe('delivery');
      for (const statement of downStatements(downSql)) await pool.query(statement);
      expect(await workflowColumn(pool)).toBeUndefined();
      for (const statement of upStatements(workflowModelUpSql())) await pool.query(statement);
    } finally {
      await pool.end();
    }
  });

  it('records the rollout order in the workflow-model migration', async () => {
    const upSql = workflowModelUpSql();
    expect(upSql).toContain(
      '-- Rollout order: migration, api, web, runner binaries; an old runner fails intake (retry, then block).',
    );
    expect(upStatements(upSql)[0]).toBe("SET lock_timeout = '10s';");
  });
});

const priorityMigrationTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0013_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0013_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const priorityUpSql = (): string =>
  readFileSync(join(drizzleDir, `${priorityMigrationTag()}.sql`), 'utf8');

const priorityDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0013_intent_priority.down.sql'), 'utf8');

const priorityColumn = async (
  pool: MigrationPool,
): Promise<{ udt_name: string; is_nullable: string; column_default: string | null } | undefined> => {
  const result = await pool.query<{ udt_name: string; is_nullable: string; column_default: string | null }>(
    `select udt_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'intents' and column_name = 'priority'`,
  );
  return result.rows[0];
};

describe.skipIf(!hasDatabase)('intent priority migration', () => {
  it('adds the intent priority column with the normal default and rehearses the rollback', async () => {
    const upSql = priorityUpSql();
    expect(upStatements(upSql)[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).toContain(
      'ALTER TABLE "intents" ADD COLUMN "priority" text DEFAULT \'normal\' NOT NULL;',
    );
    const downSql = priorityDownSql();
    expect(downStatements(downSql)[0]).toBe("SET lock_timeout = '10s';");
    expect(downSql).toContain('ALTER TABLE "intents" DROP COLUMN IF EXISTS "priority";');

    const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
      entries: { tag: string }[];
    };
    expect(journal.entries.some((entry) => /^0013_/.test(entry.tag))).toBe(true);
    expect(existsSync(join(drizzleDir, 'meta', '0013_snapshot.json'))).toBe(true);

    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      const column = await priorityColumn(pool);
      expect(column?.udt_name).toBe('text');
      expect(column?.is_nullable).toBe('NO');
      expect(column?.column_default).toContain("'normal'");

      for (const statement of downStatements(downSql)) await pool.query(statement);
      expect(await priorityColumn(pool)).toBeUndefined();

      for (const statement of upStatements(upSql)) await pool.query(statement);
      expect((await priorityColumn(pool))?.udt_name).toBe('text');
    } finally {
      await pool.end();
    }
  });

  it('backfills existing intents with the normal priority', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      for (const statement of downStatements(priorityDownSql())) await pool.query(statement);
      const userId = await firstId(
        pool,
        `insert into users (idp_subject, email, name) values ($1, $2, $3) returning id`,
        [`subject-${randomUUID()}`, `${randomUUID()}@example.com`, 'Priority backfill'],
      );
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Priority project', userId, workspaceId],
      );
      const intentId = await firstId(
        pool,
        `insert into intents (project_id, title, statement, created_by) values ($1, $2, $3, $4) returning id`,
        [projectId, 'Pre-change intent', 'The row predates the priority column', userId],
      );

      for (const statement of upStatements(priorityUpSql())) await pool.query(statement);
      const row = await pool.query<{ priority: string }>(`select priority from intents where id = $1`, [
        intentId,
      ]);
      expect(row.rows[0]?.priority).toBe('normal');
    } finally {
      await pool.end();
    }
  });
});

const pauseMigrationTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0014_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0014_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const pauseUpSql = (): string =>
  readFileSync(join(drizzleDir, `${pauseMigrationTag()}.sql`), 'utf8');

const pauseDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0014_intent_pause.down.sql'), 'utf8');

const pausedAtColumn = async (
  pool: MigrationPool,
): Promise<{ udt_name: string; is_nullable: string; column_default: string | null } | undefined> => {
  const result = await pool.query<{ udt_name: string; is_nullable: string; column_default: string | null }>(
    `select udt_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'intents' and column_name = 'paused_at'`,
  );
  return result.rows[0];
};

describe.skipIf(!hasDatabase)('intent pause migration', () => {
  it('adds the nullable intent paused_at column and rehearses the rollback', async () => {
    const upSql = pauseUpSql();
    expect(upStatements(upSql)[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).toContain('ALTER TABLE "intents" ADD COLUMN "paused_at" timestamp with time zone;');
    const downSql = pauseDownSql();
    expect(downStatements(downSql)[0]).toBe("SET lock_timeout = '10s';");
    expect(downSql).toContain('ALTER TABLE "intents" DROP COLUMN IF EXISTS "paused_at";');

    const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
      entries: { tag: string }[];
    };
    expect(journal.entries.some((entry) => /^0014_/.test(entry.tag))).toBe(true);
    expect(existsSync(join(drizzleDir, 'meta', '0014_snapshot.json'))).toBe(true);

    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      const column = await pausedAtColumn(pool);
      expect(column?.udt_name).toBe('timestamptz');
      expect(column?.is_nullable).toBe('YES');
      expect(column?.column_default).toBeNull();

      for (const statement of downStatements(downSql)) await pool.query(statement);
      expect(await pausedAtColumn(pool)).toBeUndefined();

      for (const statement of upStatements(upSql)) await pool.query(statement);
      expect((await pausedAtColumn(pool))?.udt_name).toBe('timestamptz');
    } finally {
      await pool.end();
    }
  });

  it('keeps an existing intent readable after the column is added and dropped', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      for (const statement of downStatements(pauseDownSql())) await pool.query(statement);
      const userId = await firstId(
        pool,
        `insert into users (idp_subject, email, name) values ($1, $2, $3) returning id`,
        [`subject-${randomUUID()}`, `${randomUUID()}@example.com`, 'Pause backfill'],
      );
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Pause project', userId, workspaceId],
      );
      const intentId = await firstId(
        pool,
        `insert into intents (project_id, title, statement, created_by) values ($1, $2, $3, $4) returning id`,
        [projectId, 'Pre-change intent', 'The row predates the pause column', userId],
      );

      for (const statement of upStatements(pauseUpSql())) await pool.query(statement);
      const row = await pool.query<{ paused_at: string | null }>(
        `select paused_at from intents where id = $1`,
        [intentId],
      );
      expect(row.rows[0]?.paused_at).toBeNull();
    } finally {
      await pool.end();
    }
  });
});

const workspaceMigrationTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0015_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0015_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const workspaceUpSql = (): string =>
  readFileSync(join(drizzleDir, `${workspaceMigrationTag()}.sql`), 'utf8');

const workspaceDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0015_workspace_model.down.sql'), 'utf8');

const relkindOf = async (pool: MigrationPool, relation: string): Promise<string | null> => {
  const result = await pool.query<{ relkind: string }>(
    `select relkind::text as relkind from pg_class where oid = to_regclass($1)`,
    [`public.${relation}`],
  );
  return result.rows[0]?.relkind ?? null;
};

const columnExists = async (
  pool: MigrationPool,
  table: string,
  column: string,
): Promise<boolean> => {
  const result = await pool.query<{ count: string }>(
    `select count(*)::text as count
       from information_schema.columns
      where table_schema = 'public' and table_name = $1 and column_name = $2`,
    [table, column],
  );
  return Number(result.rows[0]?.count ?? '0') > 0;
};

const intentScopeTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0016_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0016_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const intentScopeUpSql = (): string =>
  readFileSync(join(drizzleDir, `${intentScopeTag()}.sql`), 'utf8');

/** The large-table block runs outside a transaction, one statement per line. */
const intentScopePrecreateSql = (): string =>
  readFileSync(join(drizzleDir, 'pre', '0016_intent_scope_precreate.sql'), 'utf8');

const intentScopeDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0016_intent_scope.down.sql'), 'utf8');

interface JournalEntry {
  readonly idx: number;
  readonly when: number;
  readonly tag: string;
}

const journalEntries = (): JournalEntry[] => {
  const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
    entries: JournalEntry[];
  };
  return journal.entries;
};

const intentScopeJournalEntry = (): JournalEntry => {
  const entry = journalEntries().find((candidate) => candidate.tag === '0016_intent_scope');
  if (entry === undefined) throw new Error('the journal has no 0016_intent_scope entry');
  return entry;
};

const intentScopeIndexes = [
  'intents_workspace_created_idx',
  'intents_workspace_status_created_idx',
  'decisions_workspace_created_idx',
] as const;

interface IndexState {
  readonly oid: string;
  readonly valid: boolean;
}

const indexState = async (pool: MigrationPool, name: string): Promise<IndexState | null> => {
  const result = await pool.query<{ oid: string; indisvalid: boolean }>(
    `select c.oid::text as oid, i.indisvalid
       from pg_class c
       join pg_index i on i.indexrelid = c.oid
      where c.oid = to_regclass($1)`,
    [`public.${name}`],
  );
  const row = result.rows[0];
  return row === undefined ? null : { oid: row.oid, valid: row.indisvalid };
};

const columnOf = async (
  pool: MigrationPool,
  table: string,
  column: string,
): Promise<CatalogueColumn | undefined> => {
  const result = await pool.query<CatalogueColumn>(
    `select column_name, udt_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = $1 and column_name = $2`,
    [table, column],
  );
  return result.rows[0];
};

const intentScopeApplied = async (pool: MigrationPool): Promise<boolean> =>
  (await tableExists(pool, 'intent_projects')) ||
  (await columnExists(pool, 'intents', 'workspace_id'));

/**
 * Apply the committed 0016 file through the migration client. A rehearsal first rolls the schema
 * back to 0015, so the record of 0016 has to go: the migrator compares a file's folder millis with
 * the last recorded migration and skips every tag that is not newer.
 */
const applyIntentScope = async (
  db: Parameters<typeof runMigrations>[0],
  pool: MigrationPool,
): Promise<void> => {
  await pool.query('delete from drizzle.__drizzle_migrations where created_at >= $1', [
    intentScopeJournalEntry().when,
  ]);
  await runMigrations(db);
};

const resetTo0014 = async (pool: MigrationPool): Promise<void> => {
  if (!(await tableExists(pool, 'workspaces'))) return;
  await reachPre0022(pool);
  await reachPre0018(pool);
  // 0016 references workspaces, so its down has to run before the 0015 down drops that table.
  if (await intentScopeApplied(pool)) {
    for (const statement of downStatements(intentScopeDownSql())) await pool.query(statement);
  }
  for (const statement of downStatements(workspaceDownSql())) await pool.query(statement);
};

const apply0015 = async (pool: MigrationPool): Promise<void> => {
  for (const statement of upStatements(workspaceUpSql())) await pool.query(statement);
};

interface SeededUser {
  readonly id: string;
  readonly email: string;
}

interface SeededProject {
  readonly id: string;
  readonly key: string;
}

const seedMigrationUser = async (pool: MigrationPool, label: string): Promise<SeededUser> => {
  const suffix = randomUUID().slice(0, 8);
  const email = `${label}-${suffix}@example.com`;
  const id = await firstId(
    pool,
    `insert into users (idp_subject, email, name) values ($1, $2, $3) returning id`,
    [`subject-${label}-${suffix}`, email, label],
  );
  return { id, email };
};

const seedPreMigrationProject = async (
  pool: MigrationPool,
  label: string,
  createdBy: string,
): Promise<SeededProject> => {
  const key = `${label}-${randomUUID().slice(0, 8)}`;
  const id = await firstId(
    pool,
    `insert into projects (key, name, created_by) values ($1, $2, $3) returning id`,
    [key, label, createdBy],
  );
  return { id, key };
};

const authUserOf = (user: SeededUser): AuthUser => ({
  id: user.id,
  email: user.email,
  name: 'Migration test user',
  avatarUrl: null,
  locale: 'ru',
  isAdmin: false,
  theme: 'dark',
  density: 'comfortable',
  timezone: null,
  activeProject: null,
  activeWorkspace: null,
});

const guardRequest = (user: AuthUser, key: string): FastifyRequest =>
  ({ user, params: { key } }) as unknown as FastifyRequest;

describe.skipIf(!hasDatabase)('workspace model migration', () => {
  it('adds the workspace tables, the two columns and the project_members view', async () => {
    const upSql = workspaceUpSql();
    expect(upStatements(upSql)[0]).toBe("SET lock_timeout = '10s';");

    const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
      entries: { tag: string }[];
    };
    expect(journal.entries.some((entry) => /^0015_/.test(entry.tag))).toBe(true);
    expect(existsSync(join(drizzleDir, 'meta', '0015_snapshot.json'))).toBe(true);

    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      expect(await tableExists(pool, 'workspaces')).toBe(true);
      expect(await tableExists(pool, 'workspace_members')).toBe(true);
      expect(await relkindOf(pool, 'project_members')).toBe('v');

      const columns = await pool.query<CatalogueColumn>(
        `select column_name, udt_name, is_nullable, column_default
           from information_schema.columns
          where table_schema = 'public'
            and ((table_name = 'projects' and column_name = 'workspace_id')
              or (table_name = 'users' and column_name = 'active_workspace_id'))
          order by table_name, column_name`,
      );
      expect(columns.rows).toEqual([
        { column_name: 'workspace_id', udt_name: 'uuid', is_nullable: 'NO', column_default: null },
        {
          column_name: 'active_workspace_id',
          udt_name: 'uuid',
          is_nullable: 'YES',
          column_default: null,
        },
      ]);

      const viewColumns = await pool.query<{ column_name: string }>(
        `select column_name
           from information_schema.columns
          where table_schema = 'public' and table_name = 'project_members'
          order by ordinal_position`,
      );
      expect(viewColumns.rows.map((column) => column.column_name)).toEqual([
        'project_id',
        'user_id',
        'role',
        'created_at',
      ]);

      const indexes = await indexDefs(pool, [
        'workspaces_key_uq',
        'workspace_members_user_idx',
        'workspace_members_workspace_created_idx',
        'projects_workspace_idx',
        'users_active_workspace_idx',
      ]);
      expect(indexes.size).toBe(5);
      expect(indexes.get('workspaces_key_uq')).toContain('CREATE UNIQUE INDEX');
      expect(indexes.get('workspace_members_user_idx')).toContain('(user_id)');
      expect(indexes.get('workspace_members_workspace_created_idx')).toContain(
        '(workspace_id, created_at)',
      );
      expect(indexes.get('projects_workspace_idx')).toContain('(workspace_id)');
      expect(indexes.get('users_active_workspace_idx')).toContain('(active_workspace_id)');

      const foreignKeys = await pool.query<{ conname: string; confdeltype: string }>(
        `select conname, confdeltype::text as confdeltype
           from pg_constraint
          where contype = 'f' and conname = any($1::text[])
          order by conname`,
        [
          [
            'projects_workspace_id_workspaces_id_fk',
            'users_active_workspace_id_workspaces_id_fk',
            'workspace_members_user_id_users_id_fk',
            'workspace_members_workspace_id_workspaces_id_fk',
          ],
        ],
      );
      expect(foreignKeys.rows).toEqual([
        { conname: 'projects_workspace_id_workspaces_id_fk', confdeltype: 'r' },
        { conname: 'users_active_workspace_id_workspaces_id_fk', confdeltype: 'n' },
        { conname: 'workspace_members_user_id_users_id_fk', confdeltype: 'c' },
        { conname: 'workspace_members_workspace_id_workspaces_id_fk', confdeltype: 'c' },
      ]);
    } finally {
      await pool.end();
    }
  });

  it('creates one default workspace and attaches every project', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await resetTo0014(pool);
      const owner = await seedMigrationUser(pool, 'attach-owner');
      const alpha = await seedPreMigrationProject(pool, 'attach-alpha', owner.id);
      const beta = await seedPreMigrationProject(pool, 'attach-beta', owner.id);

      await apply0015(pool);

      const [workspace] = (
        await pool.query<{ id: string; key: string; name: string }>(
          `select id, key, name from workspaces`,
        )
      ).rows;
      if (!workspace) throw new Error('migration did not create the default workspace');
      expect(workspace.key).toBe('default');
      expect(workspace.name).toBe('Пространство');
      const workspaceCount = await pool.query<{ count: string }>(
        `select count(*)::text as count from workspaces`,
      );
      expect(workspaceCount.rows[0]?.count).toBe('1');

      const unattached = await pool.query<{ count: string }>(
        `select count(*)::text as count from projects where workspace_id is null`,
      );
      expect(unattached.rows[0]?.count).toBe('0');
      const attached = await pool.query<{ key: string }>(
        `select key from projects where workspace_id = $1 and key = any($2::text[]) order by key`,
        [workspace.id, [alpha.key, beta.key]],
      );
      expect(attached.rows.map((row) => row.key)).toEqual([alpha.key, beta.key]);
    } finally {
      await pool.end();
    }
  });

  it('maps owner, editor, viewer and no membership by D1', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await resetTo0014(pool);
      const owner = await seedMigrationUser(pool, 'd1-owner');
      const editor = await seedMigrationUser(pool, 'd1-editor');
      const viewer = await seedMigrationUser(pool, 'd1-viewer');
      const outsider = await seedMigrationUser(pool, 'd1-outsider');
      const ownerProject = await seedPreMigrationProject(pool, 'd1-owner-project', owner.id);
      const editorProject = await seedPreMigrationProject(pool, 'd1-editor-project', owner.id);
      const viewerProject = await seedPreMigrationProject(pool, 'd1-viewer-project', owner.id);
      await pool.query(
        `insert into project_members (project_id, user_id, role) values
           ($1, $4, 'owner'), ($1, $5, 'editor'),
           ($2, $5, 'editor'),
           ($3, $4, 'viewer'), ($3, $6, 'viewer')`,
        [ownerProject.id, editorProject.id, viewerProject.id, owner.id, editor.id, viewer.id],
      );

      await apply0015(pool);

      const [workspace] = (
        await pool.query<{ id: string }>(`select id from workspaces where key = 'default'`)
      ).rows;
      if (!workspace) throw new Error('migration did not create the default workspace');
      const members = await pool.query<{ email: string; role: string; direct: boolean }>(
        `select u.email, wm.role, wm.direct
           from workspace_members wm
           join users u on u.id = wm.user_id
          where wm.user_id = any($1::uuid[])
          order by u.email`,
        [[owner.id, editor.id, viewer.id, outsider.id]],
      );
      const roleByEmail = new Map(members.rows.map((row) => [row.email, row.role]));
      expect(roleByEmail.get(owner.email)).toBe('owner');
      expect(roleByEmail.get(editor.email)).toBe('editor');
      expect(roleByEmail.get(viewer.email)).toBe('viewer');
      expect(roleByEmail.has(outsider.email)).toBe(false);
      expect(members.rows.every((row) => row.direct === false)).toBe(true);

      const direct = await pool.query<{ count: string }>(
        `select count(*)::text as count from workspace_members where direct`,
      );
      expect(direct.rows[0]?.count).toBe('0');

      const users = await pool.query<{ id: string; active_workspace_id: string | null }>(
        `select id, active_workspace_id from users where id = any($1::uuid[])`,
        [[owner.id, editor.id, viewer.id, outsider.id]],
      );
      const activeByUser = new Map(users.rows.map((row) => [row.id, row.active_workspace_id]));
      for (const member of [owner, editor, viewer]) {
        expect(activeByUser.get(member.id)).toBe(workspace.id);
      }
      expect(activeByUser.get(outsider.id)).toBeNull();
      const outsiderMemberships = await pool.query<{ count: string }>(
        `select count(*)::text as count from workspace_members where user_id = $1`,
        [outsider.id],
      );
      expect(outsiderMemberships.rows[0]?.count).toBe('0');
    } finally {
      await pool.end();
    }
  });

  it('widens access to every project of the workspace', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    const { db, pool: guardedPool } = createDatabase(TEST_DATABASE_URL ?? '');
    try {
      await resetTo0014(pool);
      const viewer = await seedMigrationUser(pool, 'widen-viewer');
      const alpha = await seedPreMigrationProject(pool, 'widen-alpha', viewer.id);
      const beta = await seedPreMigrationProject(pool, 'widen-beta', viewer.id);
      await pool.query(
        `insert into project_members (project_id, user_id, role) values ($1, $2, 'viewer')`,
        [alpha.id, viewer.id],
      );

      await apply0015(pool);

      const guards = createGuards(db, loadConfig(baseEnv()), () => new Date());
      const user = authUserOf(viewer);
      for (const key of [alpha.key, beta.key]) {
        const request = guardRequest(user, key);
        await guards.projectAccess('viewer')(request);
        expect(request.project?.key).toBe(key);
      }
      const allowed = await guards.allowedProjectIds(user);
      expect(allowed).toContain(alpha.id);
      expect(allowed).toContain(beta.id);
      const roles = await pool.query<{ role: string }>(
        `select role from project_members where project_id = any($1::uuid[]) and user_id = $2 order by role`,
        [[alpha.id, beta.id], viewer.id],
      );
      expect(roles.rows.map((row) => row.role)).toEqual(['viewer', 'viewer']);
    } finally {
      await guardedPool.end();
      await pool.end();
    }
  });

  it('rejects writes to the project_members view', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await resetTo0014(pool);
      const writer = await seedMigrationUser(pool, 'view-writer');
      const project = await seedPreMigrationProject(pool, 'view-project', writer.id);
      await pool.query(
        `insert into project_members (project_id, user_id, role) values ($1, $2, 'viewer')`,
        [project.id, writer.id],
      );

      await apply0015(pool);

      expect(await relkindOf(pool, 'project_members')).toBe('v');
      const rows = await pool.query<{ count: string }>(
        `select count(*)::text as count from project_members where project_id = $1`,
        [project.id],
      );
      expect(Number(rows.rows[0]?.count)).toBeGreaterThan(0);
      await expect(
        pool.query(
          `insert into project_members (project_id, user_id, role) values ($1, $2, 'viewer')`,
          [project.id, writer.id],
        ),
      ).rejects.toThrow(/cannot insert into view/);
    } finally {
      await pool.end();
    }
  });

  it('rehearses the rollback and restores a project_members table', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await resetTo0014(pool);
      const owner = await seedMigrationUser(pool, 'rollback-owner');
      const member = await seedMigrationUser(pool, 'rollback-member');
      const first = await seedPreMigrationProject(pool, 'rollback-first', owner.id);
      const second = await seedPreMigrationProject(pool, 'rollback-second', owner.id);
      await pool.query(
        `insert into project_members (project_id, user_id, role) values
           ($1, $3, 'owner'), ($1, $4, 'editor'), ($2, $4, 'viewer')`,
        [first.id, second.id, owner.id, member.id],
      );

      await apply0015(pool);

      const viewRows = await pool.query<{ count: string }>(
        `select count(*)::text as count from project_members`,
      );
      const downSql = workspaceDownSql();
      const down = downStatements(downSql);
      expect(down[0]).toBe("SET lock_timeout = '10s';");
      for (const statement of down) await pool.query(statement);

      expect(await relkindOf(pool, 'project_members')).toBe('r');
      const tableRows = await pool.query<{ count: string }>(
        `select count(*)::text as count from project_members`,
      );
      expect(tableRows.rows[0]?.count).toBe(viewRows.rows[0]?.count);
      expect(await tableExists(pool, 'workspace_members')).toBe(false);
      expect(await tableExists(pool, 'workspaces')).toBe(false);
      expect(await columnExists(pool, 'projects', 'workspace_id')).toBe(false);
      expect(await columnExists(pool, 'users', 'active_workspace_id')).toBe(false);

      for (const statement of upStatements(workspaceUpSql())) await pool.query(statement);
      const reapplied = await pool.query<{ count: string; key: string }>(
        `select count(*)::text as count, min(key) as key from workspaces`,
      );
      expect(reapplied.rows[0]?.count).toBe('1');
      expect(reapplied.rows[0]?.key).toBe('default');
    } finally {
      await pool.end();
    }
  });
});

describe.skipIf(!hasDatabase)('intent scope migration', () => {
  it('applies the intent scope migration 0016', async () => {
    const upSql = intentScopeUpSql();
    const up = upStatements(upSql);
    const precreateSql = intentScopePrecreateSql();
    const entry = intentScopeJournalEntry();

    // 1. The committed files carry the documented shape.
    expect(intentScopeTag()).toBe('0016_intent_scope');
    expect(up[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).not.toContain('statement_timeout');
    expect(precreateSql).not.toContain('statement_timeout');
    expect(upSql).toContain('ALTER TABLE "intents" ADD COLUMN IF NOT EXISTS "workspace_id" uuid');
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "workspace_id" uuid');
    expect(upSql).toContain('WHERE "workspace_id" IS NULL AND "project_id" IS NOT NULL');
    expect(upSql).not.toContain('CREATE INDEX CONCURRENTLY');
    for (const name of intentScopeIndexes) {
      expect(upSql).toContain(`CREATE INDEX IF NOT EXISTS "${name}"`);
    }
    expect(up.slice(-3)).toEqual([
      'ANALYZE "intents";',
      'ANALYZE "decisions";',
      'ANALYZE "intent_projects";',
    ]);
    expect(precreateSql.match(/CREATE INDEX CONCURRENTLY IF NOT EXISTS/g)).toHaveLength(3);
    expect(precreateSql).toContain('ADD COLUMN IF NOT EXISTS workspace_id uuid');
    expect(downStatements(precreateSql)[0]).toBe("SET lock_timeout = '10s';");
    expect(precreateSql).not.toMatch(/DROP INDEX/);
    expect(entry.idx).toBe(16);
    // The journal timestamp must strictly increase and must not sit in the future: the migrator
    // skips an entry whose folder millis are not newer than the last recorded migration.
    const entries = journalEntries();
    const previous = entries[entries.findIndex((candidate) => candidate.idx === entry.idx) - 1];
    expect(previous).toBeDefined();
    expect(entry.when).toBeGreaterThan(previous?.when ?? 0);
    expect(entry.when).toBeLessThanOrEqual(Date.now());
    expect(existsSync(join(drizzleDir, 'meta', '0016_snapshot.json'))).toBe(true);

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      // 2. Reach 0015 and seed the rows the expand has to backfill.
      await resetTo0014(pool);
      await apply0015(pool);
      const owner = await seedMigrationUser(pool, 'scope-owner');
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
        [`scope-${randomUUID().slice(0, 8)}`, 'Scope project', owner.id, workspaceId],
      );
      const anchoredId = await firstId(
        pool,
        `insert into intents (project_id, title, statement, created_by) values ($1, $2, $3, $4) returning id`,
        [projectId, 'Anchored intent', 'The row predates intent_projects', owner.id],
      );
      const decisionId = await firstId(
        pool,
        `insert into decisions (project_id, question, answer, author_kind, author_id) values ($1, $2, $3, $4, $5) returning id`,
        [projectId, 'Which workspace?', 'The anchor project workspace', 'agent', 'orchestrator'],
      );

      // 3. The pre-create block: each CREATE INDEX CONCURRENTLY runs outside a transaction.
      //    It parses like the down files: one statement per line, each terminated by `;`.
      for (const statement of downStatements(precreateSql)) await pool.query(statement);
      expect(await columnExists(pool, 'intents', 'workspace_id')).toBe(true);
      const anchoredBefore = await pool.query<{ workspace_id: string | null }>(
        `select workspace_id from intents where id = $1`,
        [anchoredId],
      );
      expect(anchoredBefore.rows[0]?.workspace_id).toBe(workspaceId);
      const precreated = new Map<string, IndexState | null>();
      for (const name of intentScopeIndexes) {
        const state = await indexState(pool, name);
        expect(state).not.toBeNull();
        expect(state?.valid).toBe(true);
        precreated.set(name, state);
      }

      // The previous API keeps writing between the block and the deploy: workspace_id stays null.
      const windowIntentId = await firstId(
        pool,
        `insert into intents (project_id, title, statement, created_by) values ($1, $2, $3, $4) returning id`,
        [projectId, 'Window intent', 'The old API wrote this row after the block', owner.id],
      );

      // 4. 0016 through the migration client, and its record names the committed file.
      await applyIntentScope(db, pool);
      const recorded = await pool.query<{ hash: string }>(
        `select hash from drizzle.__drizzle_migrations where created_at = $1`,
        [entry.when],
      );
      expect(recorded.rows).toHaveLength(1);
      expect(recorded.rows[0]?.hash).toBe(createHash('sha256').update(upSql).digest('hex'));

      // 5. Additive, nullable columns and the guarded backfill from the anchor.
      expect(await columnOf(pool, 'intents', 'workspace_id')).toMatchObject({
        udt_name: 'uuid',
        is_nullable: 'YES',
      });
      expect(await columnOf(pool, 'decisions', 'workspace_id')).toMatchObject({
        udt_name: 'uuid',
        is_nullable: 'YES',
      });
      expect((await columnOf(pool, 'intents', 'project_id'))?.is_nullable).toBe('YES');
      expect((await columnOf(pool, 'decisions', 'project_id'))?.is_nullable).toBe('YES');
      expect(await columnOf(pool, 'project_runners', 'stale_at')).toMatchObject({
        udt_name: 'timestamptz',
        is_nullable: 'YES',
      });
      expect(await columnOf(pool, 'workspaces', 'reserved_interactive_share')).toMatchObject({
        udt_name: 'int4',
        is_nullable: 'NO',
        column_default: '20',
      });

      const backfilled = await pool.query<{ id: string; workspace_id: string | null }>(
        `select id, workspace_id from intents where id = any($1::uuid[])`,
        [[anchoredId, windowIntentId]],
      );
      expect(backfilled.rows).toHaveLength(2);
      for (const row of backfilled.rows) expect(row.workspace_id).toBe(workspaceId);
      const decisionWorkspace = await pool.query<{ workspace_id: string | null }>(
        `select workspace_id from decisions where id = $1`,
        [decisionId],
      );
      expect(decisionWorkspace.rows[0]?.workspace_id).toBe(workspaceId);

      // 6. One position-0 scope row per intent; the pre-created indexes were kept, not rebuilt.
      const scopeRows = await pool.query<{
        intent_id: string;
        project_id: string;
        position: number;
      }>(
        `select intent_id, project_id, position::int as position
           from intent_projects
          where intent_id = any($1::uuid[])
          order by intent_id`,
        [[anchoredId, windowIntentId]],
      );
      expect(scopeRows.rows).toHaveLength(2);
      for (const row of scopeRows.rows) {
        expect(row.project_id).toBe(projectId);
        expect(row.position).toBe(0);
      }
      const duplicated = await pool.query<{ count: string }>(
        `select count(*)::text as count
           from (select intent_id from intent_projects group by intent_id having count(*) > 1) duplicates`,
      );
      expect(duplicated.rows[0]?.count).toBe('0');
      for (const name of intentScopeIndexes) {
        const state = await indexState(pool, name);
        expect(state?.oid).toBe(precreated.get(name)?.oid);
        expect(state?.valid).toBe(true);
      }
      const indexDefinition = await indexDefs(pool, intentScopeIndexes);
      expect(indexDefinition.size).toBe(3);
      expect(indexDefinition.get('intents_workspace_created_idx')).toContain(
        '(workspace_id, created_at)',
      );
      expect(indexDefinition.get('intents_workspace_status_created_idx')).toContain(
        '(workspace_id, status, created_at)',
      );
      expect(indexDefinition.get('decisions_workspace_created_idx')).toContain(
        '(workspace_id, created_at)',
      );

      // 7. The two new tables, their indexes, the share check and the delete actions.
      expect(await tableExists(pool, 'intent_projects')).toBe(true);
      expect(await tableExists(pool, 'workspace_invitations')).toBe(true);
      const invitationIndexes = await indexDefs(pool, [
        'workspace_invitations_token_hash_uq',
        'workspace_invitations_workspace_created_idx',
      ]);
      expect(invitationIndexes.get('workspace_invitations_token_hash_uq')).toContain(
        'CREATE UNIQUE INDEX',
      );
      expect(invitationIndexes.get('workspace_invitations_workspace_created_idx')).toContain(
        '(workspace_id, created_at)',
      );
      const shareCheck = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'workspaces_reserved_interactive_share_check'
            and conrelid = 'public.workspaces'::regclass`,
      );
      expect(shareCheck.rows).toHaveLength(1);
      // Postgres normalises BETWEEN into the two comparison terms.
      const shareDefinition = shareCheck.rows[0]?.definition ?? '';
      expect(shareDefinition).toContain('reserved_interactive_share');
      expect(shareDefinition).toMatch(/>= 0/);
      expect(shareDefinition).toMatch(/<= 100/);
      const foreignKeys = await pool.query<{ conname: string; confdeltype: string }>(
        `select conname, confdeltype::text as confdeltype
           from pg_constraint
          where contype = 'f' and conname = any($1::text[])`,
        [
          [
            'intents_workspace_id_workspaces_id_fk',
            'decisions_workspace_id_workspaces_id_fk',
            'intents_project_id_projects_id_fk',
            'decisions_project_id_projects_id_fk',
            'intent_projects_intent_id_intents_id_fk',
            'intent_projects_project_id_projects_id_fk',
            'workspace_invitations_workspace_id_workspaces_id_fk',
          ],
        ],
      );
      const deleteAction = new Map(foreignKeys.rows.map((row) => [row.conname, row.confdeltype]));
      expect(deleteAction.get('intents_workspace_id_workspaces_id_fk')).toBe('r');
      expect(deleteAction.get('decisions_workspace_id_workspaces_id_fk')).toBe('r');
      expect(deleteAction.get('intents_project_id_projects_id_fk')).toBe('n');
      expect(deleteAction.get('decisions_project_id_projects_id_fk')).toBe('n');
      expect(deleteAction.get('intent_projects_intent_id_intents_id_fk')).toBe('c');
      expect(deleteAction.get('intent_projects_project_id_projects_id_fk')).toBe('c');
      expect(deleteAction.get('workspace_invitations_workspace_id_workspaces_id_fk')).toBe('c');
    } finally {
      await pool.end();
    }
  });

  it('rehearses the 0016 rollback with an anchorless intent and a project-less decision', async () => {
    const downSql = intentScopeDownSql();
    const down = downStatements(downSql);
    expect(down[0]).toBe("SET lock_timeout = '10s';");
    // Both project_id columns stay nullable, so an anchorless intent and a project-less decision
    // survive the down.
    expect(downSql).not.toContain('SET NOT NULL');

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await resetTo0014(pool);
      await apply0015(pool);
      await applyIntentScope(db, pool);
      expect(await tableExists(pool, 'intent_projects')).toBe(true);

      const owner = await seedMigrationUser(pool, 'scope-rollback-owner');
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
        [
          `rollback-scope-${randomUUID().slice(0, 8)}`,
          'Rollback scope project',
          owner.id,
          workspaceId,
        ],
      );
      // Anchored: the project column was set to null; the position-0 scope row names the anchor.
      const anchoredId = await firstId(
        pool,
        `insert into intents (workspace_id, project_id, title, statement, created_by) values ($1, null, $2, $3, $4) returning id`,
        [workspaceId, 'Rollback anchored intent', 'The scope row holds the anchor', owner.id],
      );
      await pool.query(
        `insert into intent_projects (intent_id, project_id, position) values ($1, $2, 0)`,
        [anchoredId, projectId],
      );
      // Anchorless: project_id NULL and no scope row.
      const anchorlessId = await firstId(
        pool,
        `insert into intents (workspace_id, project_id, title, statement, created_by) values ($1, null, $2, $3, $4) returning id`,
        [workspaceId, 'Rollback anchorless intent', 'No project and no scope row', owner.id],
      );
      // A decision an anchorless intent drops has a null project.
      const decisionId = await firstId(
        pool,
        `insert into decisions (workspace_id, project_id, question, answer, author_kind, author_id) values ($1, null, $2, $3, $4, $5) returning id`,
        [null, 'Rollback project-less decision', 'The down keeps this row', 'agent', owner.id],
      );

      await reachPre0018(pool);
      for (const statement of down) await pool.query(statement);

      const intentsAfter = await pool.query<{ id: string; project_id: string | null }>(
        `select id, project_id from intents where id = any($1::uuid[])`,
        [[anchoredId, anchorlessId]],
      );
      const projectByIntent = new Map(intentsAfter.rows.map((row) => [row.id, row.project_id]));
      expect(projectByIntent.get(anchoredId)).toBe(projectId);
      expect(projectByIntent.get(anchorlessId)).toBeNull();
      const decisionAfter = await pool.query<{ project_id: string | null; question: string }>(
        `select project_id, question from decisions where id = $1`,
        [decisionId],
      );
      expect(decisionAfter.rows[0]?.project_id).toBeNull();
      expect(decisionAfter.rows[0]?.question).toBe('Rollback project-less decision');
      expect((await columnOf(pool, 'decisions', 'project_id'))?.is_nullable).toBe('YES');

      // The expand tables, columns and indexes are gone.
      expect(await tableExists(pool, 'intent_projects')).toBe(false);
      expect(await tableExists(pool, 'workspace_invitations')).toBe(false);
      expect(await columnExists(pool, 'intents', 'workspace_id')).toBe(false);
      expect(await columnExists(pool, 'decisions', 'workspace_id')).toBe(false);
      expect(await columnExists(pool, 'workspaces', 'reserved_interactive_share')).toBe(false);
      expect(await columnExists(pool, 'project_runners', 'stale_at')).toBe(false);
      for (const name of intentScopeIndexes) {
        expect(await indexState(pool, name)).toBeNull();
      }
      const restoredForeignKeys = await pool.query<{ conname: string; confdeltype: string }>(
        `select conname, confdeltype::text as confdeltype
           from pg_constraint
          where contype = 'f'
            and conname in ('intents_project_id_projects_id_fk', 'decisions_project_id_projects_id_fk')
          order by conname`,
      );
      expect(restoredForeignKeys.rows).toEqual([
        { conname: 'decisions_project_id_projects_id_fk', confdeltype: 'c' },
        { conname: 'intents_project_id_projects_id_fk', confdeltype: 'c' },
      ]);

      // Leave the shared test database fully migrated for the rest of the suite.
      await applyIntentScope(db, pool);
      expect(await tableExists(pool, 'intent_projects')).toBe(true);
      const restored = await pool.query<{ project_id: string | null; workspace_id: string | null }>(
        `select project_id, workspace_id from intents where id = $1`,
        [anchoredId],
      );
      expect(restored.rows[0]?.project_id).toBe(projectId);
      expect(restored.rows[0]?.workspace_id).toBe(workspaceId);
    } finally {
      await pool.end();
    }
  });
});

const batchedQuestionsTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0017_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0017_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const batchedQuestionsUpSql = (): string =>
  readFileSync(join(drizzleDir, `${batchedQuestionsTag()}.sql`), 'utf8');

const batchedQuestionsDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0017_batched_questions_down.sql'), 'utf8');

const batchedQuestionsJournalEntry = (): JournalEntry => {
  const entry = journalEntries().find((candidate) => candidate.tag === '0017_batched_questions');
  if (entry === undefined) throw new Error('the journal has no 0017_batched_questions entry');
  return entry;
};

const reachPre0017 = async (pool: MigrationPool): Promise<void> => {
  if (!(await columnExists(pool, 'escalations', 'batch_id'))) return;
  for (const statement of downStatements(batchedQuestionsDownSql())) await pool.query(statement);
};

const applyBatchedQuestions = async (
  db: Parameters<typeof runMigrations>[0],
  pool: MigrationPool,
): Promise<void> => {
  await pool.query('delete from drizzle.__drizzle_migrations where created_at >= $1', [
    batchedQuestionsJournalEntry().when,
  ]);
  await runMigrations(db);
};

const seedBatchedIntent = async (
  pool: MigrationPool,
  label: string,
): Promise<{ readonly intentId: string }> => {
  const owner = await seedMigrationUser(pool, label);
  const workspaceId = await defaultWorkspaceId(pool);
  const projectId = await firstId(
    pool,
    `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
    [`${label}-${randomUUID().slice(0, 8)}`, 'Batched project', owner.id, workspaceId],
  );
  const intentId = await firstId(
    pool,
    `insert into intents (workspace_id, project_id, title, statement, created_by) values ($1, $2, $3, $4, $5) returning id`,
    [workspaceId, projectId, 'Batched questions', 'A row written by the previous API', owner.id],
  );
  return { intentId };
};

describe.skipIf(!hasDatabase)('batched questions migration', () => {
  it('applies the batched questions migration 0017', async () => {
    const upSql = batchedQuestionsUpSql();
    const up = upStatements(upSql);
    const entry = batchedQuestionsJournalEntry();

    expect(batchedQuestionsTag()).toBe('0017_batched_questions');
    expect(up[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "batch_id" text');
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "kind" text');
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "position" integer DEFAULT 0 NOT NULL');
    expect(upSql).toContain('UPDATE "escalations" SET "batch_id" = "id"::text WHERE "batch_id" IS NULL');
    expect(upSql).toContain(`UPDATE "escalations" SET "kind" = 'decision' WHERE "kind" IS NULL`);
    expect(upSql).toContain('CREATE INDEX IF NOT EXISTS "escalations_intent_batch_idx"');
    expect(up.at(-1)).toBe('ANALYZE "escalations";');
    expect(upSql).not.toContain('CREATE INDEX CONCURRENTLY');
    expect(entry.idx).toBe(17);
    const entries = journalEntries();
    const previous = entries[entries.findIndex((candidate) => candidate.idx === entry.idx) - 1];
    expect(previous).toBeDefined();
    expect(entry.when).toBeGreaterThan(previous?.when ?? 0);
    expect(entry.when).toBeLessThanOrEqual(Date.now());
    expect(existsSync(join(drizzleDir, 'meta', '0017_snapshot.json'))).toBe(true);

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0017(pool);
      expect(await columnExists(pool, 'escalations', 'batch_id')).toBe(false);
      expect(await columnExists(pool, 'escalations', 'kind')).toBe(false);
      expect(await columnExists(pool, 'escalations', 'position')).toBe(false);
      const { intentId } = await seedBatchedIntent(pool, 'batched-owner');
      const escalationId = await firstId(
        pool,
        `insert into escalations (intent_id, stage, question, context, default_option) values ($1, $2, $3, $4, $5) returning id`,
        [intentId, 'intake', 'Which store backs the queue?', 'A pre-0017 row', 'a'],
      );

      await applyBatchedQuestions(db, pool);
      const recorded = await pool.query<{ hash: string }>(
        `select hash from drizzle.__drizzle_migrations where created_at = $1`,
        [entry.when],
      );
      expect(recorded.rows).toHaveLength(1);
      expect(recorded.rows[0]?.hash).toBe(createHash('sha256').update(upSql).digest('hex'));

      expect(await columnOf(pool, 'escalations', 'batch_id')).toMatchObject({
        udt_name: 'text',
        is_nullable: 'YES',
      });
      expect(await columnOf(pool, 'escalations', 'kind')).toMatchObject({
        udt_name: 'text',
        is_nullable: 'YES',
      });
      expect(await columnOf(pool, 'escalations', 'position')).toMatchObject({
        udt_name: 'int4',
        is_nullable: 'NO',
        column_default: '0',
      });
      const backfilled = await pool.query<{
        batch_id: string | null;
        kind: string | null;
        position: number;
      }>(`select batch_id, kind, position::int as position from escalations where id = $1`, [
        escalationId,
      ]);
      expect(backfilled.rows[0]).toEqual({
        batch_id: escalationId,
        kind: 'decision',
        position: 0,
      });
      expect(
        (await indexDefs(pool, ['escalations_intent_batch_idx'])).get(
          'escalations_intent_batch_idx',
        ),
      ).toContain('(intent_id, batch_id)');
    } finally {
      await pool.end();
    }
  });

  it('rehearses the 0017 rollback on a one-question batch', async () => {
    const downSql = batchedQuestionsDownSql();
    const down = downStatements(downSql);
    expect(down[0]).toBe("SET lock_timeout = '10s';");
    expect(downSql).toContain('DROP INDEX IF EXISTS "escalations_intent_batch_idx"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "position"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "kind"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "batch_id"');

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      if (!(await columnExists(pool, 'escalations', 'batch_id'))) {
        await applyBatchedQuestions(db, pool);
      }
      const { intentId } = await seedBatchedIntent(pool, 'batched-rollback-owner');
      const escalationId = randomUUID();
      await pool.query(
        `insert into escalations (id, intent_id, batch_id, kind, position, stage, question, context, default_option) values ($1, $2, $3, 'decision', 0, 'intake', $4, $5, 'a')`,
        [escalationId, intentId, escalationId, 'Rollback question', 'A one-question batch'],
      );

      for (const statement of down) await pool.query(statement);

      expect(await columnExists(pool, 'escalations', 'batch_id')).toBe(false);
      expect(await columnExists(pool, 'escalations', 'kind')).toBe(false);
      expect(await columnExists(pool, 'escalations', 'position')).toBe(false);
      expect(await indexState(pool, 'escalations_intent_batch_idx')).toBeNull();
      const survivor = await pool.query<{ question: string; status: string }>(
        `select question, status from escalations where id = $1`,
        [escalationId],
      );
      expect(survivor.rows[0]).toEqual({ question: 'Rollback question', status: 'open' });

      await applyBatchedQuestions(db, pool);
      expect(await columnExists(pool, 'escalations', 'batch_id')).toBe(true);
      const restored = await pool.query<{
        batch_id: string | null;
        kind: string | null;
        position: number;
      }>(`select batch_id, kind, position::int as position from escalations where id = $1`, [
        escalationId,
      ]);
      expect(restored.rows[0]).toEqual({
        batch_id: escalationId,
        kind: 'decision',
        position: 0,
      });
    } finally {
      await pool.end();
    }
  });
});


const runnerGroupsTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0018_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0018_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const runnerGroupsUpSql = (): string =>
  readFileSync(join(drizzleDir, `${runnerGroupsTag()}.sql`), 'utf8');

const runnerGroupsDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0018_intent_runner_groups_down.sql'), 'utf8');

const runnerGroupsJournalEntry = (): JournalEntry => {
  const entry = journalEntries().find((candidate) => candidate.tag === '0018_intent_runner_groups');
  if (entry === undefined) throw new Error('the journal has no 0018_intent_runner_groups entry');
  return entry;
};

const applyRunnerGroups = async (
  db: Parameters<typeof runMigrations>[0],
  pool: MigrationPool,
): Promise<void> => {
  await pool.query('delete from drizzle.__drizzle_migrations where created_at >= $1', [
    runnerGroupsJournalEntry().when,
  ]);
  await runMigrations(db);
};

const seedScopedIntent = async (
  pool: MigrationPool,
  label: string,
): Promise<{ readonly intentId: string; readonly projectIds: readonly string[] }> => {
  const owner = await seedMigrationUser(pool, label);
  const workspaceId = await defaultWorkspaceId(pool);
  const projectIds: string[] = [];
  for (const suffix of ['a', 'b']) {
    projectIds.push(
      await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, $2, $3, $4) returning id`,
        [`${label}-${suffix}-${randomUUID().slice(0, 8)}`, `Runner group ${suffix}`, owner.id, workspaceId],
      ),
    );
  }
  const intentId = await firstId(
    pool,
    `insert into intents (workspace_id, project_id, title, statement, created_by) values ($1, $2, $3, $4, $5) returning id`,
    [workspaceId, projectIds[0], 'Runner groups', 'A scoped intent', owner.id],
  );
  for (const [position, projectId] of projectIds.entries()) {
    await pool.query(
      `insert into intent_projects (intent_id, project_id, position) values ($1, $2, $3)`,
      [intentId, projectId, position],
    );
  }
  return { intentId, projectIds };
};

const reachPre0018 = async (pool: MigrationPool): Promise<void> => {
  if (!(await tableExists(pool, 'intent_runner_groups'))) return;
  for (const statement of downStatements(runnerGroupsDownSql())) await pool.query(statement);
};

describe.skipIf(!hasDatabase)('intent runner groups migration', () => {
  it('applies 0018 runner groups with a default group per scoped intent', async () => {
    const upSql = runnerGroupsUpSql();
    const up = upStatements(upSql);
    const entry = runnerGroupsJournalEntry();

    expect(runnerGroupsTag()).toBe('0018_intent_runner_groups');
    expect(up[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).toContain('CREATE TABLE IF NOT EXISTS "intent_runner_groups"');
    expect(upSql).toContain('CREATE TABLE IF NOT EXISTS "intent_runner_group_projects"');
    expect(upSql).toContain(
      'INSERT INTO "intent_runner_groups" ("intent_id", "position") SELECT DISTINCT "intent_id", 0 FROM "intent_projects"',
    );
    expect(upSql).toContain(
      'FOREIGN KEY ("intent_id","project_id") REFERENCES "public"."intent_projects"("intent_id","project_id")',
    );
    expect(upSql).not.toContain('CREATE INDEX CONCURRENTLY');
    expect(entry.idx).toBe(18);
    const entries = journalEntries();
    const previous = entries[entries.findIndex((candidate) => candidate.idx === entry.idx) - 1];
    expect(previous).toBeDefined();
    expect(entry.when).toBeGreaterThan(previous?.when ?? 0);
    expect(entry.when).toBeLessThanOrEqual(Date.now());
    expect(existsSync(join(drizzleDir, 'meta', '0018_snapshot.json'))).toBe(true);

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0018(pool);
      expect(await tableExists(pool, 'intent_runner_groups')).toBe(false);
      const { intentId, projectIds } = await seedScopedIntent(pool, 'groups-owner');

      await applyRunnerGroups(db, pool);
      const groups = await pool.query<{ id: string; position: number; runner_id: string | null }>(
        `select id, position::int as position, runner_id from intent_runner_groups where intent_id = $1`,
        [intentId],
      );
      expect(groups.rows).toHaveLength(1);
      expect(groups.rows[0]).toMatchObject({ position: 0, runner_id: null });
      const relations = await pool.query<{ project_id: string }>(
        `select project_id from intent_runner_group_projects where intent_id = $1 order by project_id`,
        [intentId],
      );
      expect(relations.rows.map((row) => row.project_id).sort()).toEqual([...projectIds].sort());

      const secondGroupId = await firstId(
        pool,
        `insert into intent_runner_groups (intent_id, position) values ($1, 1) returning id`,
        [intentId],
      );
      await expect(
        pool.query(
          `insert into intent_runner_group_projects (intent_id, group_id, project_id) values ($1, $2, $3)`,
          [intentId, secondGroupId, projectIds[0]],
        ),
      ).rejects.toMatchObject({ code: '23505' });
      await pool.query('delete from intent_runner_groups where id = $1', [secondGroupId]);
    } finally {
      await pool.end();
    }
  });

  it('rehearses the 0018 rollback and rebuilds one auto group', async () => {
    const downSql = runnerGroupsDownSql();
    const down = downStatements(downSql);
    expect(down[0]).toBe("SET lock_timeout = '10s';");
    expect(downSql).toContain('DROP TABLE IF EXISTS intent_runner_group_projects');
    expect(downSql).toContain('DROP TABLE IF EXISTS intent_runner_groups');

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0018(pool);
      const { intentId } = await seedScopedIntent(pool, 'groups-rollback-owner');
      await applyRunnerGroups(db, pool);
      const runnerId = await firstId(
        pool,
        `insert into runners (name, token_hash, owner_user_id, os, arch, version) values ('rollback-runner', $1, (select created_by from intents where id = $2), 'linux', 'x86_64', '0.1.0') returning id`,
        [createHash('sha256').update(randomUUID()).digest('hex'), intentId],
      );
      await pool.query(`update intent_runner_groups set runner_id = $1 where intent_id = $2`, [
        runnerId,
        intentId,
      ]);

      for (const statement of down) await pool.query(statement);

      expect(await tableExists(pool, 'intent_runner_groups')).toBe(false);
      expect(await tableExists(pool, 'intent_runner_group_projects')).toBe(false);

      await applyRunnerGroups(db, pool);
      const groups = await pool.query<{ position: number; runner_id: string | null }>(
        `select position::int as position, runner_id from intent_runner_groups where intent_id = $1`,
        [intentId],
      );
      expect(groups.rows).toEqual([{ position: 0, runner_id: null }]);
      const relations = await pool.query<{ project_id: string }>(
        `select project_id from intent_runner_group_projects where intent_id = $1`,
        [intentId],
      );
      expect(relations.rows).toHaveLength(2);
    } finally {
      await pool.end();
    }
  });
});

const queueLaneTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0019_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0019_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const queueLaneUpSql = (): string => readFileSync(join(drizzleDir, `${queueLaneTag()}.sql`), 'utf8');

const queueLaneDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0019_queue_lane_down.sql'), 'utf8');

const queueLaneJournalEntry = (): JournalEntry => {
  const entry = journalEntries().find((candidate) => candidate.tag === '0019_queue_lane');
  if (entry === undefined) throw new Error('the journal has no 0019_queue_lane entry');
  return entry;
};

const applyQueueLane = async (
  db: Parameters<typeof runMigrations>[0],
  pool: MigrationPool,
): Promise<void> => {
  await pool.query('delete from drizzle.__drizzle_migrations where created_at >= $1', [
    queueLaneJournalEntry().when,
  ]);
  await runMigrations(db);
};

const reachPre0019 = async (pool: MigrationPool): Promise<void> => {
  if (!(await columnExists(pool, 'jobs', 'lane'))) return;
  for (const statement of downStatements(queueLaneDownSql())) await pool.query(statement);
};

const seedLaneJob = async (
  pool: MigrationPool,
  intentId: string,
  kind: string,
): Promise<string> =>
  firstId(
    pool,
    `insert into jobs (intent_id, runtime, payload) values ($1, 'test', $2::jsonb) returning id`,
    [intentId, JSON.stringify({ kind, prompt: 'test' })],
  );

describe.skipIf(!hasDatabase)('queue lane migration', () => {
  it('applies the queue lane migration 0019', async () => {
    const upSql = queueLaneUpSql();
    const up = upStatements(upSql);
    const entry = queueLaneJournalEntry();

    expect(queueLaneTag()).toBe('0019_queue_lane');
    expect(up[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).toContain('ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "lane" text NOT NULL DEFAULT \'batch\'');
    expect(upSql).toContain('CONSTRAINT "jobs_lane_check" CHECK ("lane" IN (\'batch\',\'interactive\'))');
    expect(upSql).toContain(
      'UPDATE "jobs" SET "lane" = \'interactive\' WHERE "lane" = \'batch\' AND "payload"->>\'kind\' IN (\'intake\',\'discuss\')',
    );
    expect(upSql).toContain('ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_lane_check"');
    expect(upSql).toContain('ALTER TABLE "runners" ADD COLUMN IF NOT EXISTS "batch_paused_at" timestamp with time zone');
    expect(upSql).toContain('ALTER TABLE "runners" ADD COLUMN IF NOT EXISTS "capacity" integer NOT NULL DEFAULT 1');
    expect(upSql).not.toContain('jobs_status_lane_created_idx');
    expect(upSql).not.toContain('CREATE INDEX CONCURRENTLY');
    expect(entry.idx).toBe(19);
    const entries = journalEntries();
    const previous = entries[entries.findIndex((candidate) => candidate.idx === entry.idx) - 1];
    expect(previous).toBeDefined();
    expect(entry.when).toBeGreaterThan(previous?.when ?? 0);
    expect(entry.when).toBeLessThanOrEqual(Date.now());
    expect(existsSync(join(drizzleDir, 'meta', '0019_snapshot.json'))).toBe(true);

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0019(pool);
      expect(await columnExists(pool, 'jobs', 'lane')).toBe(false);
      const owner = await seedMigrationUser(pool, 'lane-owner');
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, 'Lane project', $2, $3) returning id`,
        [`lane-${randomUUID().slice(0, 8)}`, owner.id, workspaceId],
      );
      const intentId = await firstId(
        pool,
        `insert into intents (workspace_id, project_id, title, statement, created_by) values ($1, $2, 'Queue lane', 'A queued intent', $3) returning id`,
        [workspaceId, projectId, owner.id],
      );
      const intakeJobId = await seedLaneJob(pool, intentId, 'intake');
      const buildJobId = await seedLaneJob(pool, intentId, 'build');
      const discussJobId = await seedLaneJob(pool, intentId, 'discuss');

      await applyQueueLane(db, pool);

      const lanes = await pool.query<{ id: string; lane: string }>(
        `select id, lane from jobs where intent_id = $1`,
        [intentId],
      );
      expect(Object.fromEntries(lanes.rows.map((row) => [row.id, row.lane]))).toEqual({
        [intakeJobId]: 'interactive',
        [buildJobId]: 'batch',
        [discussJobId]: 'interactive',
      });
      expect(await columnExists(pool, 'runners', 'batch_paused_at')).toBe(true);
      expect(await columnExists(pool, 'runners', 'capacity')).toBe(true);
      const runnerId = await firstId(
        pool,
        `insert into runners (name, token_hash, owner_user_id, os, arch, version) values ('lane-runner', $1, $2, 'linux', 'x86_64', '0.1.0') returning id`,
        [createHash('sha256').update(randomUUID()).digest('hex'), owner.id],
      );
      const capacityResult = await pool.query<{ capacity: number }>(
        'select capacity::int as capacity from runners where id = $1',
        [runnerId],
      );
      expect(capacityResult.rows[0]?.capacity).toBe(1);
      await expect(pool.query('update runners set capacity = 0 where id = $1', [runnerId])).rejects.toMatchObject({
        code: '23514',
      });
    } finally {
      await pool.end();
    }
  });

  it('rehearses the 0019 rollback', async () => {
    const downSql = queueLaneDownSql();
    const down = downStatements(downSql);
    expect(down[0]).toBe("SET lock_timeout = '10s';");
    expect(downSql).not.toContain('jobs_status_lane_created_idx');
    expect(downSql).toContain('ALTER TABLE "runners" DROP COLUMN IF EXISTS "capacity"');

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0019(pool);
      const owner = await seedMigrationUser(pool, 'lane-rollback-owner');
      const workspaceId = await defaultWorkspaceId(pool);
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by, workspace_id) values ($1, 'Rollback lane project', $2, $3) returning id`,
        [`lane-rb-${randomUUID().slice(0, 8)}`, owner.id, workspaceId],
      );
      const intentId = await firstId(
        pool,
        `insert into intents (workspace_id, project_id, title, statement, created_by) values ($1, $2, 'Queue lane rollback', 'A queued intent', $3) returning id`,
        [workspaceId, projectId, owner.id],
      );
      await seedLaneJob(pool, intentId, 'discuss');
      await applyQueueLane(db, pool);

      for (const statement of down) await pool.query(statement);

      expect(await columnExists(pool, 'jobs', 'lane')).toBe(false);
      expect(await columnExists(pool, 'runners', 'capacity')).toBe(false);
      expect(await columnExists(pool, 'runners', 'batch_paused_at')).toBe(false);

      await applyQueueLane(db, pool);
      const laneResult = await pool.query<{ lane: string }>(
        'select lane from jobs where intent_id = $1',
        [intentId],
      );
      expect(laneResult.rows[0]?.lane).toBe('interactive');
    } finally {
      await pool.end();
    }
  });
});

const invitationRevocationTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0020_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0020_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const invitationRevocationUpSql = (): string =>
  readFileSync(join(drizzleDir, `${invitationRevocationTag()}.sql`), 'utf8');

const invitationRevocationDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0020_invitation_revocation_down.sql'), 'utf8');

const invitationRevocationJournalEntry = (): JournalEntry => {
  const entry = journalEntries().find((candidate) => candidate.tag === '0020_invitation_revocation');
  if (entry === undefined) throw new Error('the journal has no 0020_invitation_revocation entry');
  return entry;
};

const applyInvitationRevocation = async (
  db: Parameters<typeof runMigrations>[0],
  pool: MigrationPool,
): Promise<void> => {
  await pool.query('delete from drizzle.__drizzle_migrations where created_at >= $1', [
    invitationRevocationJournalEntry().when,
  ]);
  await runMigrations(db);
};

const reachPre0020 = async (pool: MigrationPool): Promise<void> => {
  if (!(await columnExists(pool, 'workspace_invitations', 'revoked_at'))) return;
  for (const statement of downStatements(invitationRevocationDownSql())) await pool.query(statement);
};

const seedPendingInvitation = async (
  pool: MigrationPool,
  label: string,
): Promise<{ readonly invitationId: string; readonly ownerId: string }> => {
  const owner = await seedMigrationUser(pool, label);
  const workspaceId = await defaultWorkspaceId(pool);
  const invitationId = await firstId(
    pool,
    `insert into workspace_invitations (workspace_id, role, token_hash, invited_by, expires_at)
     values ($1, 'editor', $2, $3, now() + interval '7 days') returning id`,
    [workspaceId, createHash('sha256').update(randomUUID()).digest('hex'), owner.id],
  );
  return { invitationId, ownerId: owner.id };
};

describe.skipIf(!hasDatabase)('invitation revocation migration', () => {
  it('applies 0020 invitation revocation', async () => {
    const upSql = invitationRevocationUpSql();
    const up = upStatements(upSql);
    const entry = invitationRevocationJournalEntry();

    expect(invitationRevocationTag()).toBe('0020_invitation_revocation');
    expect(up[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).toContain(
      'ALTER TABLE "workspace_invitations" ADD COLUMN IF NOT EXISTS "revoked_at" timestamp with time zone',
    );
    expect(upSql).toContain(
      'ALTER TABLE "workspace_invitations" ADD COLUMN IF NOT EXISTS "revoked_by" uuid',
    );
    expect(upSql).toContain('CONSTRAINT "workspace_invitations_revoked_by_users_id_fk"');
    expect(upSql).toContain('ON DELETE set null');
    expect(entry.idx).toBe(20);
    const entries = journalEntries();
    const previous = entries[entries.findIndex((candidate) => candidate.idx === entry.idx) - 1];
    expect(previous).toBeDefined();
    expect(entry.when).toBeGreaterThan(previous?.when ?? 0);
    expect(entry.when).toBeLessThanOrEqual(Date.now());
    expect(existsSync(join(drizzleDir, 'meta', '0020_snapshot.json'))).toBe(true);

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0020(pool);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_at')).toBe(false);
      const { invitationId, ownerId } = await seedPendingInvitation(pool, 'revoke-owner');

      await applyInvitationRevocation(db, pool);

      expect(await columnExists(pool, 'workspace_invitations', 'revoked_at')).toBe(true);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_by')).toBe(true);
      const revoked = await pool.query<{ revoked_at: Date | null; revoked_by: string | null }>(
        `update workspace_invitations set revoked_at = now(), revoked_by = $2
          where id = $1 returning revoked_at, revoked_by`,
        [invitationId, ownerId],
      );
      expect(revoked.rows[0]?.revoked_at).toBeInstanceOf(Date);
      expect(revoked.rows[0]?.revoked_by).toBe(ownerId);

      for (const statement of up) await pool.query(statement);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_at')).toBe(true);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_by')).toBe(true);
    } finally {
      await pool.end();
    }
  });

  it('rehearses the 0020 rollback', async () => {
    const downSql = invitationRevocationDownSql();
    const down = downStatements(downSql);
    expect(down[0]).toBe("SET lock_timeout = '10s';");
    expect(downSql).toContain('DROP COLUMN IF EXISTS "revoked_by"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "revoked_at"');

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0020(pool);
      await seedPendingInvitation(pool, 'revoke-rollback-owner');
      await applyInvitationRevocation(db, pool);

      for (const statement of down) await pool.query(statement);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_at')).toBe(false);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_by')).toBe(false);

      await applyInvitationRevocation(db, pool);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_at')).toBe(true);
      expect(await columnExists(pool, 'workspace_invitations', 'revoked_by')).toBe(true);
    } finally {
      await pool.end();
    }
  });
});

const skillSourceTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0021_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0021_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const skillSourceUpSql = (): string =>
  readFileSync(join(drizzleDir, `${skillSourceTag()}.sql`), 'utf8');

const skillSourceDownSql = (): string =>
  readFileSync(join(drizzleDir, 'rollback', '0021_skill_source_down.sql'), 'utf8');

const skillSourceJournalEntry = (): JournalEntry => {
  const entry = journalEntries().find((candidate) => candidate.tag === '0021_skill_source');
  if (entry === undefined) throw new Error('the journal has no 0021_skill_source entry');
  return entry;
};

describe.skipIf(!hasDatabase)('skill source migration', () => {
  it('applies and rolls back 0021 skill source', async () => {
    const upSql = skillSourceUpSql();
    const up = upStatements(upSql);
    const down = downStatements(skillSourceDownSql());
    const entry = skillSourceJournalEntry();

    expect(skillSourceTag()).toBe('0021_skill_source');
    expect(up[0]).toBe("SET lock_timeout = '10s';");
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "source_url" text');
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "source_updated_at" timestamp with time zone');
    expect(down[0]).toBe("SET lock_timeout = '10s';");
    expect(down.join('\n')).toContain('DROP COLUMN IF EXISTS "source_url"');
    expect(down.join('\n')).toContain('DROP COLUMN IF EXISTS "source_updated_at"');
    expect(entry.idx).toBe(21);
    const entries = journalEntries();
    const previous = entries[entries.findIndex((candidate) => candidate.idx === entry.idx) - 1];
    expect(previous).toBeDefined();
    expect(entry.when).toBeGreaterThan(previous?.when ?? 0);
    expect(entry.when).toBeLessThanOrEqual(Date.now());
    expect(existsSync(join(drizzleDir, 'meta', '0021_snapshot.json'))).toBe(true);

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      for (const statement of down) await pool.query(statement);
      expect(await columnExists(pool, 'skills', 'source_url')).toBe(false);
      expect(await columnExists(pool, 'skills', 'source_updated_at')).toBe(false);

      await pool.query('delete from drizzle.__drizzle_migrations where created_at >= $1', [entry.when]);
      await runMigrations(db);

      expect(await columnExists(pool, 'skills', 'source_url')).toBe(true);
      expect(await columnExists(pool, 'skills', 'source_updated_at')).toBe(true);

      const inserted = await pool.query<{ source_url: string | null }>(
        `insert into skills (slug, title, body, source_url)
         values ('skill-source-migration', 'Source migration', 'Body', 'https://example.com/SKILL.md')
         returning source_url`,
      );
      expect(inserted.rows[0]?.source_url).toBe('https://example.com/SKILL.md');
      await pool.query(`delete from skills where slug = 'skill-source-migration'`);

      for (const statement of up) await pool.query(statement);
      expect(await columnExists(pool, 'skills', 'source_url')).toBe(true);
    } finally {
      await pool.end();
    }
  });
});

const densityAndAgentRoleTag = (): string => {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0022_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (files.length !== 1 || file === undefined) throw new Error('expected one 0022_*.sql migration');
  return file.slice(0, -'.sql'.length);
};

const densityAndAgentRoleUpSql = (): string =>
  readFileSync(join(drizzleDir, `${densityAndAgentRoleTag()}.sql`), 'utf8');

const densityAndAgentRoleDownSql = (): string =>
  readFileSync(
    join(drizzleDir, 'rollback', '0022_density_and_agent_role_down.sql'),
    'utf8',
  );

const densityAndAgentRoleJournalEntry = (): JournalEntry => {
  const entry = journalEntries().find((candidate) => candidate.tag === '0022_density_and_agent_role');
  if (entry === undefined) throw new Error('the journal has no 0022_density_and_agent_role entry');
  return entry;
};

const reachPre0022 = async (pool: MigrationPool): Promise<void> => {
  const hasRole = await columnExists(pool, 'agents', 'role');
  const hasDensity = await columnExists(pool, 'users', 'density');
  if (!hasRole && !hasDensity) return;
  for (const statement of downStatements(densityAndAgentRoleDownSql())) await pool.query(statement);
};

describe.skipIf(!hasDatabase)('density and agent role migration', () => {
  it('applies and rolls back 0022 density and agent role', async () => {
    const upSql = densityAndAgentRoleUpSql();
    const down = downStatements(densityAndAgentRoleDownSql());
    const entry = densityAndAgentRoleJournalEntry();

    expect(densityAndAgentRoleTag()).toBe('0022_density_and_agent_role');
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "role" text NOT NULL DEFAULT \'\'');
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "density" text NOT NULL DEFAULT \'comfortable\'');
    expect(upSql).toContain('users_density_check');
    expect(down.join('\n')).toContain('DROP COLUMN IF EXISTS "role"');
    expect(down.join('\n')).toContain('DROP COLUMN IF EXISTS "density"');
    expect(down.join('\n')).toContain('DROP CONSTRAINT IF EXISTS "users_density_check"');
    expect(entry.idx).toBe(22);
    const entries = journalEntries();
    const previous = entries[entries.findIndex((candidate) => candidate.idx === entry.idx) - 1];
    expect(previous).toBeDefined();
    expect(entry.when).toBeGreaterThan(previous?.when ?? 0);
    expect(entry.when).toBeLessThanOrEqual(Date.now());
    expect(existsSync(join(drizzleDir, 'meta', '0022_snapshot.json'))).toBe(true);

    const { db, pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      await reachPre0022(pool);
      expect(await columnExists(pool, 'agents', 'role')).toBe(false);
      expect(await columnExists(pool, 'users', 'density')).toBe(false);

      await pool.query('delete from drizzle.__drizzle_migrations where created_at >= $1', [
        entry.when,
      ]);
      await runMigrations(db);

      expect(await columnExists(pool, 'agents', 'role')).toBe(true);
      expect(await columnExists(pool, 'users', 'density')).toBe(true);
      expect(await columnOf(pool, 'users', 'density')).toMatchObject({
        is_nullable: 'NO',
        column_default: "'comfortable'::text",
      });
      expect(await columnOf(pool, 'agents', 'role')).toMatchObject({
        is_nullable: 'NO',
        column_default: "''::text",
      });
      const check = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'users_density_check' and conrelid = 'public.users'::regclass`,
      );
      expect(check.rows[0]?.definition).toContain("'comfortable'");
      expect(check.rows[0]?.definition).toContain("'compact'");
    } finally {
      await pool.end();
    }
  });
});
