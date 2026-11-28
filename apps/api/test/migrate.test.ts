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

interface UserColumn {
  column_name: string;
  is_nullable: string;
  column_default: string | null;
}

interface IndexRow {
  indexname: string;
  indexdef: string;
}

async function usersColumns(pool: ReturnType<typeof openMigrationDatabase>['pool']): Promise<UserColumn[]> {
  const result = await pool.query<UserColumn>(
    `select column_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'users' and column_name = any($1::text[])
      order by column_name`,
    [['theme', 'timezone', 'active_project_id']],
  );
  return result.rows;
}

async function appliedIndexes(pool: ReturnType<typeof openMigrationDatabase>['pool']): Promise<IndexRow[]> {
  const result = await pool.query<IndexRow>(
    `select indexname, indexdef from pg_indexes
      where schemaname = 'public' and indexname = any($1::text[])`,
    [indexNames],
  );
  return result.rows;
}

function newestAdditiveMigration(): string {
  const files = readdirSync(drizzleDir)
    .filter((file) => /^0005_.*\.sql$/.test(file))
    .sort();
  const [file] = files.slice(-1);
  if (file === undefined) throw new Error('no 0005_*.sql migration found');
  return join(drizzleDir, file);
}

/** The generated file separates statements with drizzle's `--> statement-breakpoint` marker. */
function upStatements(sql: string): string[] {
  return sql
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

/** The committed down SQL is one statement per line, each terminated by `;`. */
function downStatements(sql: string): string[] {
  return sql
    .split('\n')
    .flatMap((line) => line.split(';'))
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0)
    .map((statement) => `${statement};`);
}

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

  it('applies, rolls back and re-applies the additive migration', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      // 1. The global setup applied 0005: columns, check, FK and the eleven indexes are present.
      const columns = await usersColumns(pool);
      expect(columns.map((column) => column.column_name)).toEqual(['active_project_id', 'theme', 'timezone']);
      const theme = columns.find((column) => column.column_name === 'theme');
      expect(theme?.is_nullable).toBe('NO');
      expect(theme?.column_default).toContain("'dark'");
      expect(columns.find((column) => column.column_name === 'timezone')?.is_nullable).toBe('YES');
      expect(columns.find((column) => column.column_name === 'active_project_id')?.is_nullable).toBe('YES');

      const themeCheck = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'users_theme_check' and conrelid = 'public.users'::regclass`,
      );
      expect(themeCheck.rows).toHaveLength(1);
      const checkDefinition = themeCheck.rows[0]?.definition ?? '';
      expect(checkDefinition).toContain('light');
      expect(checkDefinition).toContain('dark');
      expect(checkDefinition).toContain('system');

      const activeProjectFk = await pool.query<{ confdeltype: string }>(
        `select confdeltype::text as confdeltype
           from pg_constraint
          where conname = 'users_active_project_id_projects_id_fk' and contype = 'f'`,
      );
      expect(activeProjectFk.rows[0]?.confdeltype).toBe('n');

      const indexes = await appliedIndexes(pool);
      expect(indexes).toHaveLength(indexNames.length);
      const indexDefs = new Map(indexes.map((row) => [row.indexname, row.indexdef]));
      for (const [name, columnsDefinition] of Object.entries(btreeIndexes)) {
        const definition = indexDefs.get(name);
        expect(definition).toBeDefined();
        expect(definition).toContain('USING btree');
        expect(definition).toContain(columnsDefinition);
      }
      for (const [name, opclassTail] of Object.entries(ginIndexes)) {
        const definition = indexDefs.get(name);
        expect(definition).toBeDefined();
        expect(definition).toContain('USING gin');
        expect(definition).toContain(opclassTail);
      }

      // 2. The committed generated SQL and its journal/snapshot metadata match the applied schema.
      const migrationPath = newestAdditiveMigration();
      const upSql = readFileSync(migrationPath, 'utf8');
      expect(upSql.match(/gin_trgm_ops/g)).toHaveLength(6);
      expect(upSql.match(/USING gin \("[^"]+"\)/)).toBeNull();
      const statements = upStatements(upSql);
      expect(statements[0]).toBe("SET lock_timeout = '10s';");

      const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
        entries: { tag: string }[];
      };
      expect(journal.entries.some((entry) => /^0005_/.test(entry.tag))).toBe(true);
      expect(existsSync(join(drizzleDir, 'meta', '0005_snapshot.json'))).toBe(true);

      // The GIN indexes are declared with the explicit trigram opclass (fact 095c6187).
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

      // 3. Rehearse the committed rollback: the columns, check, FK and indexes are gone.
      const downSql = readFileSync(join(drizzleDir, 'rollback', '0005_read_models.down.sql'), 'utf8');
      for (const statement of downStatements(downSql)) await pool.query(statement);
      expect(await usersColumns(pool)).toHaveLength(0);
      expect(await appliedIndexes(pool)).toHaveLength(0);

      // 4. Re-apply by executing 0005_*.sql directly: a second runMigrations would skip a recorded
      //    migration (fact ac92bdac).
      for (const statement of statements) await pool.query(statement);
      const reappliedColumns = await usersColumns(pool);
      expect(reappliedColumns.map((column) => column.column_name)).toEqual([
        'active_project_id',
        'theme',
        'timezone',
      ]);
      expect(await appliedIndexes(pool)).toHaveLength(indexNames.length);
      expect(statements[0]).toBe("SET lock_timeout = '10s';");
    } finally {
      await pool.end();
    }
  });
});

/** AC-NT-17: the eight named indexes the notifications migration creates. */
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

type MigrationPool = ReturnType<typeof openMigrationDatabase>['pool'];

async function tableExists(pool: MigrationPool, table: string): Promise<boolean> {
  const result = await pool.query<{ reg: string | null }>('select to_regclass($1)::text as reg', [
    `public.${table}`,
  ]);
  return (result.rows[0]?.reg ?? null) !== null;
}

async function notificationIndexDefs(pool: MigrationPool): Promise<ReadonlyMap<string, string>> {
  const result = await pool.query<IndexRow>(
    `select indexname, indexdef from pg_indexes
      where schemaname = 'public' and indexname = any($1::text[])`,
    [Object.keys(notificationIndexes)],
  );
  return new Map(result.rows.map((row) => [row.indexname, row.indexdef]));
}

describe.skipIf(!hasDatabase)('notifications migration', () => {
  it('applies, rolls back and re-applies the notifications migration', async () => {
    const { pool } = openMigrationDatabase(TEST_DATABASE_URL ?? '');
    try {
      // 1. The global setup applied 0006: both tables, the eight indexes, the check and the FKs exist.
      expect(await tableExists(pool, 'notifications')).toBe(true);
      expect(await tableExists(pool, 'notification_preferences')).toBe(true);

      const episodeKey = await pool.query<UserColumn>(
        `select column_name, is_nullable, column_default
           from information_schema.columns
          where table_schema = 'public' and table_name = 'notifications' and column_name = 'episode_key'`,
      );
      expect(episodeKey.rows[0]?.is_nullable).toBe('NO');
      expect(episodeKey.rows[0]?.column_default).toBe("''::text");

      const kindCheck = await pool.query<{ definition: string }>(
        `select pg_get_constraintdef(oid) as definition
           from pg_constraint
          where conname = 'notifications_kind_check' and conrelid = 'public.notifications'::regclass`,
      );
      expect(kindCheck.rows).toHaveLength(1);
      const checkDefinition = kindCheck.rows[0]?.definition ?? '';
      for (const kind of ['escalation', 'acceptance', 'gate_failed', 'runner_offline']) {
        expect(checkDefinition).toContain(kind);
      }

      const userFk = await pool.query<{ confdeltype: string }>(
        `select confdeltype::text as confdeltype
           from pg_constraint
          where conname = 'notifications_user_id_users_id_fk' and contype = 'f'`,
      );
      expect(userFk.rows[0]?.confdeltype).toBe('c');

      const indexes = await notificationIndexDefs(pool);
      expect(indexes.size).toBe(Object.keys(notificationIndexes).length);
      for (const [name, expected] of Object.entries(notificationIndexes)) {
        const definition = indexes.get(name);
        expect(definition).toBeDefined();
        expect(definition).toContain('USING btree');
        expect(definition).toContain(expected.columns);
        if (name === 'notifications_user_source_uq') expect(definition).toContain('CREATE UNIQUE INDEX');
        for (const fragment of expected.partial ?? []) expect(definition).toContain(fragment);
      }

      // The existing 0005 assertions stay valid: the users columns are unchanged by 0006.
      const legacyUsers = await usersColumns(pool);
      expect(legacyUsers.map((column) => column.column_name)).toEqual([
        'active_project_id',
        'theme',
        'timezone',
      ]);

      // 2. The committed SQL, journal and snapshot name migration 0006.
      const files = readdirSync(drizzleDir).filter((file) => /^0006_.*\.sql$/.test(file));
      expect(files).toHaveLength(1);
      const [migrationFile] = files;
      if (migrationFile === undefined) throw new Error('no 0006_*.sql migration found');
      const upSql = readFileSync(join(drizzleDir, migrationFile), 'utf8');
      const statements = upStatements(upSql);
      expect(statements[0]).toBe("SET lock_timeout = '10s';");

      const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf8')) as {
        entries: { tag: string }[];
      };
      expect(journal.entries.at(-1)?.tag).toMatch(/^0006_/);
      expect(existsSync(join(drizzleDir, 'meta', '0006_snapshot.json'))).toBe(true);

      // 3. The committed rollback drops both tables.
      const downSql = readFileSync(
        join(drizzleDir, 'rollback', '0006_notifications.down.sql'),
        'utf8',
      );
      for (const statement of downStatements(downSql)) await pool.query(statement);
      for (const table of notificationTableNames) expect(await tableExists(pool, table)).toBe(false);

      // 4. Re-apply the up SQL directly: both tables and the eight indexes return.
      for (const statement of statements) await pool.query(statement);
      for (const table of notificationTableNames) expect(await tableExists(pool, table)).toBe(true);
      expect((await notificationIndexDefs(pool)).size).toBe(Object.keys(notificationIndexes).length);
      expect(upStatements(upSql)[0]).toBe("SET lock_timeout = '10s';");
    } finally {
      await pool.end();
    }
  });
});
