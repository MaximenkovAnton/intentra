SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN IF NOT EXISTS "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN IF NOT EXISTS "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "reserved_interactive_share" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_reserved_interactive_share_check" CHECK ("reserved_interactive_share" between 0 and 100);--> statement-breakpoint
ALTER TABLE "project_runners" ADD COLUMN IF NOT EXISTS "stale_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "intents" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "intents" DROP CONSTRAINT IF EXISTS "intents_project_id_projects_id_fk";--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "decisions" DROP CONSTRAINT IF EXISTS "decisions_project_id_projects_id_fk";--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "intent_projects" (
	"intent_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "intent_projects_intent_id_project_id_pk" PRIMARY KEY("intent_id","project_id"),
	CONSTRAINT "intent_projects_intent_id_intents_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."intents"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "intent_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "intent_projects_intent_position_uq" ON "intent_projects" USING btree ("intent_id","position");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "intent_projects_project_idx" ON "intent_projects" USING btree ("project_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"email" text,
	"role" text NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	CONSTRAINT "workspace_invitations_role_check" CHECK ("role" in ('owner', 'editor', 'viewer')),
	CONSTRAINT "workspace_invitations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "workspace_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action,
	CONSTRAINT "workspace_invitations_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_invitations_token_hash_uq" ON "workspace_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_invitations_workspace_created_idx" ON "workspace_invitations" USING btree ("workspace_id","created_at");--> statement-breakpoint
UPDATE "intents" SET "workspace_id" = (SELECT "workspace_id" FROM "projects" WHERE "projects"."id" = "intents"."project_id") WHERE "workspace_id" IS NULL AND "project_id" IS NOT NULL;--> statement-breakpoint
UPDATE "decisions" SET "workspace_id" = (SELECT "workspace_id" FROM "projects" WHERE "projects"."id" = "decisions"."project_id") WHERE "workspace_id" IS NULL AND "project_id" IS NOT NULL;--> statement-breakpoint
INSERT INTO "intent_projects" ("intent_id", "project_id", "position")
SELECT "id", "project_id", 0 FROM "intents" WHERE "project_id" IS NOT NULL
ON CONFLICT ("intent_id", "project_id") DO NOTHING;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "intents_workspace_created_idx" ON "intents" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "intents_workspace_status_created_idx" ON "intents" USING btree ("workspace_id","status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "decisions_workspace_created_idx" ON "decisions" USING btree ("workspace_id","created_at");--> statement-breakpoint
ANALYZE "intents";--> statement-breakpoint
ANALYZE "decisions";--> statement-breakpoint
ANALYZE "intent_projects";
