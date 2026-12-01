SET lock_timeout = '10s';
ALTER TABLE "intent_messages" DROP COLUMN IF EXISTS "author_user_id";
ALTER TABLE "escalations" DROP COLUMN IF EXISTS "answer_custom";
