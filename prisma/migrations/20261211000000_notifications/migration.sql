-- Phase 11: notifications (in-app, email and Web Push). Additive only: no existing table, column or
-- constraint changes. Rollback: docs/phase-11/database.md.

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('MATCH_CREATED', 'NEW_MESSAGE', 'INQUIRY_RECEIVED', 'INQUIRY_ACCEPTED', 'INQUIRY_DECLINED', 'INQUIRY_WITHDRAWN', 'INQUIRY_CLOSED', 'LISTING_APPROVED', 'LISTING_REJECTED');
-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('EMAIL', 'PUSH');
-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');
-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "match_id" UUID,
    "conversation_id" UUID,
    "inquiry_id" UUID,
    "listing_id" UUID,
    "dedupe_key" VARCHAR(120) NOT NULL,
    "item_count" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "event_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "matches" BOOLEAN NOT NULL DEFAULT true,
    "messages" BOOLEAN NOT NULL DEFAULT true,
    "inquiries" BOOLEAN NOT NULL DEFAULT true,
    "listings" BOOLEAN NOT NULL DEFAULT true,
    "email_enabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id")
);
-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "endpoint" VARCHAR(1024) NOT NULL,
    "p256dh" VARCHAR(128) NOT NULL,
    "auth" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "last_used_at" TIMESTAMPTZ(3),
    "failure_count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_attempt_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "failure_code" VARCHAR(40),
    "provider_message_id" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "notifications_user_id_event_at_id_idx" ON "notifications"("user_id", "event_at" DESC, "id" DESC);
-- CreateIndex
CREATE INDEX "notifications_match_id_idx" ON "notifications"("match_id");
-- CreateIndex
CREATE INDEX "notifications_conversation_id_idx" ON "notifications"("conversation_id");
-- CreateIndex
CREATE INDEX "notifications_inquiry_id_idx" ON "notifications"("inquiry_id");
-- CreateIndex
CREATE INDEX "notifications_listing_id_idx" ON "notifications"("listing_id");
-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_dedupe_key_key" ON "notifications"("user_id", "dedupe_key");
-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");
-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");
-- CreateIndex
CREATE INDEX "push_subscriptions_session_id_idx" ON "push_subscriptions"("session_id");
-- CreateIndex
CREATE INDEX "notification_deliveries_status_next_attempt_at_idx" ON "notification_deliveries"("status", "next_attempt_at");
-- CreateIndex
CREATE UNIQUE INDEX "notification_deliveries_notification_id_channel_key" ON "notification_deliveries"("notification_id", "channel");
-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_inquiry_id_fkey" FOREIGN KEY ("inquiry_id") REFERENCES "listing_inquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Each type points at exactly the thing it is about.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_target_chk" CHECK (
  CASE "type"
    WHEN 'MATCH_CREATED' THEN "match_id" IS NOT NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'NEW_MESSAGE' THEN "conversation_id" IS NOT NULL AND "match_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'LISTING_APPROVED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    WHEN 'LISTING_REJECTED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    ELSE "inquiry_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "listing_id" IS NULL
  END
);
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_item_count_chk" CHECK ("item_count" >= 1);
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_read_chk" CHECK ("read_at" IS NULL OR "read_at" >= "created_at");

-- At most one unread "new message" notification per person per conversation: further messages
-- update it (item_count, event_at) instead of piling up. Also the ON CONFLICT target for that.
CREATE UNIQUE INDEX "notifications_unread_message_key" ON "notifications"("user_id", "conversation_id")
  WHERE "type" = 'NEW_MESSAGE' AND "read_at" IS NULL;

-- Unread count for the bell.
CREATE INDEX "notifications_unread_idx" ON "notifications"("user_id") WHERE "read_at" IS NULL;

-- The worker only ever looks for pending deliveries that are due.
CREATE INDEX "notification_deliveries_due_idx" ON "notification_deliveries"("next_attempt_at") WHERE "status" = 'PENDING';
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_attempts_chk" CHECK ("attempts" >= 0);

-- Push services are https only.
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_endpoint_chk" CHECK ("endpoint" LIKE 'https://%');

-- A notification goes only to someone the thing it is about belongs to: one of the match's two
-- people, a participant of the conversation, the inquiry's sender or the listing's owner, or the
-- listing's owner. The services check this first; the trigger is the backstop.
CREATE FUNCTION "notification_recipient_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  allowed boolean;
BEGIN
  IF NEW."match_id" IS NOT NULL THEN
    SELECT NEW."user_id" IN (m."user_low_id", m."user_high_id") INTO allowed
    FROM "matches" m WHERE m."id" = NEW."match_id";
  ELSIF NEW."conversation_id" IS NOT NULL THEN
    SELECT NEW."user_id" IN (m."user_low_id", m."user_high_id") INTO allowed
    FROM "conversations" c JOIN "matches" m ON m."id" = c."match_id" WHERE c."id" = NEW."conversation_id";
  ELSIF NEW."inquiry_id" IS NOT NULL THEN
    SELECT NEW."user_id" IN (i."requester_user_id", l."owner_user_id") INTO allowed
    FROM "listing_inquiries" i JOIN "listings" l ON l."id" = i."listing_id" WHERE i."id" = NEW."inquiry_id";
  ELSIF NEW."listing_id" IS NOT NULL THEN
    SELECT NEW."user_id" = l."owner_user_id" INTO allowed FROM "listings" l WHERE l."id" = NEW."listing_id";
  END IF;
  IF allowed IS NOT TRUE THEN
    RAISE EXCEPTION 'notification: recipient is not a party to its target' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "notifications_recipient_trg"
  BEFORE INSERT OR UPDATE OF "user_id", "match_id", "conversation_id", "inquiry_id", "listing_id" ON "notifications"
  FOR EACH ROW EXECUTE FUNCTION "notification_recipient_check"();

-- A push subscription belongs to the account of the session that registered it.
CREATE FUNCTION "push_subscription_session_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "sessions" s WHERE s."id" = NEW."session_id" AND s."user_id" = NEW."user_id") THEN
    RAISE EXCEPTION 'push subscription: session belongs to another account' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "push_subscriptions_session_trg"
  BEFORE INSERT OR UPDATE OF "user_id", "session_id" ON "push_subscriptions"
  FOR EACH ROW EXECUTE FUNCTION "push_subscription_session_check"();
