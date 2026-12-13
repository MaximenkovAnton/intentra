SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "workspace_invitations" DROP CONSTRAINT IF EXISTS "workspace_invitations_revoked_by_users_id_fk";--> statement-breakpoint
ALTER TABLE "workspace_invitations" DROP COLUMN IF EXISTS "revoked_by";--> statement-breakpoint
ALTER TABLE "workspace_invitations" DROP COLUMN IF EXISTS "revoked_at";
