SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "theme" text DEFAULT 'dark' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "timezone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "active_project_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_active_project_id_projects_id_fk" FOREIGN KEY ("active_project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "escalations_status_created_idx" ON "escalations" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "intents_status_created_idx" ON "intents" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "intents_project_accepted_idx" ON "intents" USING btree ("project_id","accepted_at");--> statement-breakpoint
CREATE INDEX "intents_title_trgm_idx" ON "intents" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "intents_statement_trgm_idx" ON "intents" USING gin ("statement" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "memory_claims_key_trgm_idx" ON "memory_claims" USING gin ("key" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "memory_claims_statement_trgm_idx" ON "memory_claims" USING gin ("statement" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "projects_name_trgm_idx" ON "projects" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "runners_name_trgm_idx" ON "runners" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "stages_intent_started_idx" ON "stages" USING btree ("intent_id","started_at");--> statement-breakpoint
CREATE INDEX "users_active_project_idx" ON "users" USING btree ("active_project_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_theme_check" CHECK ("users"."theme" in ('light', 'dark', 'system'));