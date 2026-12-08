import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openMigrationDatabase } from '../src/db/migrate.js';
import { hasDatabase, TEST_DATABASE_URL } from './harness.js';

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
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by) values ($1, $2, $3) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Task run project', userId],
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
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by) values ($1, $2, $3) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Backfill project', userId],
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
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by) values ($1, $2, $3) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Priority project', userId],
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
      const projectId = await firstId(
        pool,
        `insert into projects (key, name, created_by) values ($1, $2, $3) returning id`,
        [`key-${randomUUID().slice(0, 8)}`, 'Pause project', userId],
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
