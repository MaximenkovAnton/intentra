SET lock_timeout = '10s';
ALTER TABLE projects DROP COLUMN IF EXISTS source_paths;
