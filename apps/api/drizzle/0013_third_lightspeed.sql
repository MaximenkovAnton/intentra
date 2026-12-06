SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "priority" text DEFAULT 'normal' NOT NULL;
