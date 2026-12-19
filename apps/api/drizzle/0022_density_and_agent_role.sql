SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN IF NOT EXISTS "role" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "density" text NOT NULL DEFAULT 'comfortable';--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_density_check') THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_density_check" CHECK ("density" IN ('comfortable','compact'));
  END IF;
END $$;
