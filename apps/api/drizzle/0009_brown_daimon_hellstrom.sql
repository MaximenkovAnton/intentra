ALTER TABLE "runners" ADD COLUMN "adapters" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "runners" ADD COLUMN "max_concurrent_jobs" integer;--> statement-breakpoint
ALTER TABLE "runners" ADD COLUMN "cpu_cores" integer;--> statement-breakpoint
ALTER TABLE "runners" ADD COLUMN "cpu_load_percent" integer;--> statement-breakpoint
ALTER TABLE "runners" ADD COLUMN "memory_used_bytes" bigint;--> statement-breakpoint
ALTER TABLE "runners" ADD COLUMN "memory_total_bytes" bigint;