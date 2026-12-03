SET lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE "cli_login_flows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"flow_token_hash" text NOT NULL,
	"device_code_ciphertext" text,
	"user_code" text NOT NULL,
	"verification_uri" text NOT NULL,
	"verification_uri_complete" text,
	"interval_seconds" integer NOT NULL,
	"last_polled_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cli_login_flows_status_check" CHECK ("cli_login_flows"."status" in ('pending', 'consumed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "cli_login_flows_token_hash_uq" ON "cli_login_flows" USING btree ("flow_token_hash");--> statement-breakpoint
CREATE INDEX "cli_login_flows_expires_at_idx" ON "cli_login_flows" USING btree ("expires_at");