SET lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "intent_runner_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_id" uuid NOT NULL,
	"runner_id" uuid,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intent_runner_groups_intent_id_intents_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."intents"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "intent_runner_groups_runner_id_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "intent_runner_groups_intent_position_uq" ON "intent_runner_groups" USING btree ("intent_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "intent_runner_groups_intent_id_uq" ON "intent_runner_groups" USING btree ("intent_id","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "intent_runner_groups_intent_idx" ON "intent_runner_groups" USING btree ("intent_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "intent_runner_groups_runner_idx" ON "intent_runner_groups" USING btree ("runner_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "intent_runner_group_projects" (
	"intent_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "intent_runner_group_projects_group_id_project_id_pk" PRIMARY KEY("group_id","project_id"),
	CONSTRAINT "intent_runner_group_projects_intent_id_group_id_intent_runner_groups_intent_id_id_fk" FOREIGN KEY ("intent_id","group_id") REFERENCES "public"."intent_runner_groups"("intent_id","id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "intent_runner_group_projects_intent_id_project_id_intent_projects_intent_id_project_id_fk" FOREIGN KEY ("intent_id","project_id") REFERENCES "public"."intent_projects"("intent_id","project_id") ON DELETE cascade ON UPDATE no action
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "intent_runner_group_projects_intent_project_uq" ON "intent_runner_group_projects" USING btree ("intent_id","project_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "intent_runner_group_projects_group_idx" ON "intent_runner_group_projects" USING btree ("group_id");--> statement-breakpoint
INSERT INTO "intent_runner_groups" ("intent_id", "position") SELECT DISTINCT "intent_id", 0 FROM "intent_projects" ON CONFLICT ("intent_id", "position") DO NOTHING;--> statement-breakpoint
INSERT INTO "intent_runner_group_projects" ("intent_id", "group_id", "project_id") SELECT ip."intent_id", g."id", ip."project_id" FROM "intent_projects" ip JOIN "intent_runner_groups" g ON g."intent_id" = ip."intent_id" AND g."position" = 0 ON CONFLICT ("group_id", "project_id") DO NOTHING;--> statement-breakpoint
ANALYZE "intent_runner_groups";--> statement-breakpoint
ANALYZE "intent_runner_group_projects";
