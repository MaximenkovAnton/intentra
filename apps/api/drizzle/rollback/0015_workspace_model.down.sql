SET lock_timeout = '10s';
-- Rollback note: this restores project_members as a table from the view rows at the workspace
-- role. It cannot restore the original per-project roles, and it drops every workspace other
-- than the default together with its name and memberships.
CREATE TABLE project_members_restore AS SELECT * FROM project_members;
DROP VIEW project_members;
ALTER TABLE project_members_restore RENAME TO project_members;
ALTER TABLE "project_members" ALTER COLUMN "project_id" SET NOT NULL;
ALTER TABLE "project_members" ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE "project_members" ALTER COLUMN "role" SET NOT NULL;
ALTER TABLE "project_members" ALTER COLUMN "created_at" SET NOT NULL;
ALTER TABLE "project_members" ALTER COLUMN "created_at" SET DEFAULT now();
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_user_id_pk" PRIMARY KEY ("project_id", "user_id");
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX IF NOT EXISTS "project_members_user_idx" ON "project_members" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "project_members_project_created_idx" ON "project_members" USING btree ("project_id","created_at");
ALTER TABLE "users" DROP COLUMN IF EXISTS "active_workspace_id";
ALTER TABLE "projects" DROP COLUMN IF EXISTS "workspace_id";
DROP TABLE IF EXISTS "workspace_members";
DROP TABLE IF EXISTS "workspaces";
