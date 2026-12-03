-- Phase 10: match-based messaging. Additive only: no existing table, column or constraint changes.
-- Rollback: docs/phase-10/database.md.

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_user_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "conversation_reads" (
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "last_read_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "conversation_reads_pkey" PRIMARY KEY ("conversation_id","user_id")
);
-- CreateIndex
CREATE UNIQUE INDEX "conversations_match_id_key" ON "conversations"("match_id");
-- CreateIndex
CREATE INDEX "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");
-- CreateIndex
CREATE INDEX "messages_sender_user_id_idx" ON "messages"("sender_user_id");
-- CreateIndex
CREATE UNIQUE INDEX "messages_conversation_id_sender_user_id_client_id_key" ON "messages"("conversation_id", "sender_user_id", "client_id");
-- CreateIndex
CREATE INDEX "conversation_reads_user_id_idx" ON "conversation_reads"("user_id");
-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conversation_reads_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conversation_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A message is never blank and never over the limit (the service trims first).
ALTER TABLE "messages" ADD CONSTRAINT "messages_body_chk" CHECK (char_length(btrim("body")) BETWEEN 1 AND 2000);

-- Activity never predates the conversation.
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_activity_chk" CHECK ("last_activity_at" >= "created_at");

-- Only the match's two people can write into its conversation: as the sender of a message, or
-- as the reader in conversation_reads. The service checks this first; the trigger is the
-- backstop (a CHECK can't look at other tables). TG_ARGV[0] names the user column.
CREATE FUNCTION "conversation_participant_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  member uuid := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "conversations" c
    JOIN "matches" m ON m."id" = c."match_id"
    WHERE c."id" = NEW."conversation_id" AND member IN (m."user_low_id", m."user_high_id")
  ) THEN
    RAISE EXCEPTION 'conversation: user is not a participant' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "messages_participant_trg"
  BEFORE INSERT OR UPDATE OF "conversation_id", "sender_user_id" ON "messages"
  FOR EACH ROW EXECUTE FUNCTION "conversation_participant_check"('sender_user_id');

CREATE TRIGGER "conversation_reads_participant_trg"
  BEFORE INSERT OR UPDATE OF "conversation_id", "user_id" ON "conversation_reads"
  FOR EACH ROW EXECUTE FUNCTION "conversation_participant_check"('user_id');
