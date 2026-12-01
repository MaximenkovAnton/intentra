SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN "answer_custom" text;--> statement-breakpoint
ALTER TABLE "intent_messages" ADD COLUMN "author_user_id" uuid;--> statement-breakpoint
ALTER TABLE "intent_messages" ADD CONSTRAINT "intent_messages_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;