SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_density_check";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "density";--> statement-breakpoint
ALTER TABLE "agents" DROP COLUMN IF EXISTS "role";
