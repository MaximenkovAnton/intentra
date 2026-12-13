SET lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspaces_key_uq" ON "workspaces" USING btree ("key");--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_workspace_idx" ON "projects" USING btree ("workspace_id");--> statement-breakpoint
INSERT INTO "workspaces" ("key", "name") VALUES ('default', 'Пространство') ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
UPDATE "projects" SET "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "key" = 'default') WHERE "workspace_id" IS NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_members" (
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"direct" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_members_workspace_id_user_id_pk" PRIMARY KEY("workspace_id","user_id"),
	CONSTRAINT "workspace_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "workspace_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_members_user_idx" ON "workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_members_workspace_created_idx" ON "workspace_members" USING btree ("workspace_id","created_at");--> statement-breakpoint
INSERT INTO "workspace_members" ("workspace_id", "user_id", "role", "direct", "created_at")
SELECT (SELECT "id" FROM "workspaces" WHERE "key" = 'default'), "pm"."user_id", CASE max(CASE "pm"."role" WHEN 'owner' THEN 3 WHEN 'editor' THEN 2 ELSE 1 END) WHEN 3 THEN 'owner' WHEN 2 THEN 'editor' ELSE 'viewer' END, false, min("pm"."created_at")
FROM "project_members" "pm"
GROUP BY "pm"."user_id"
ON CONFLICT ("workspace_id", "user_id") DO NOTHING;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "active_workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_active_workspace_id_workspaces_id_fk" FOREIGN KEY ("active_workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_active_workspace_idx" ON "users" USING btree ("active_workspace_id");--> statement-breakpoint
UPDATE "users" SET "active_workspace_id" = (SELECT "id" FROM "workspaces" WHERE "key" = 'default') WHERE "id" IN (SELECT "user_id" FROM "workspace_members" WHERE "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "key" = 'default'));--> statement-breakpoint
DROP TABLE IF EXISTS "project_members";--> statement-breakpoint
CREATE OR REPLACE VIEW "project_members" AS
SELECT "p"."id" AS "project_id", "wm"."user_id", "wm"."role", "wm"."created_at"
FROM "projects" "p"
JOIN "workspace_members" "wm" ON "wm"."workspace_id" = "p"."workspace_id";
