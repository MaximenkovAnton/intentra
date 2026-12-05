SET lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE "task_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_id" uuid NOT NULL,
	"task_id" text NOT NULL,
	"workflow_id" text NOT NULL,
	"stage_kind" text NOT NULL,
	"ordinal" integer NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"job_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "workflow_id" text;--> statement-breakpoint
ALTER TABLE "task_runs" ADD CONSTRAINT "task_runs_intent_id_intents_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."intents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_runs" ADD CONSTRAINT "task_runs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "task_runs_intent_task_stage_attempt_uq" ON "task_runs" USING btree ("intent_id","task_id","stage_kind","attempt");--> statement-breakpoint
CREATE INDEX "task_runs_job_id_idx" ON "task_runs" USING btree ("job_id");--> statement-breakpoint
-- Rollout order: migration, api, web, runner binaries; an old runner fails intake (retry, then block).
UPDATE "intents" SET "workflow_id" = 'delivery';