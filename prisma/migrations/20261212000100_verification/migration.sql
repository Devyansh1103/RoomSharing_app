-- Phase 12, part 2 of 2: verification (email links, phone codes, identity and listing checks,
-- consents, audit trail, webhook replay protection, reviewer roles). Additive only, apart from
-- the notifications CHECK and recipient trigger, which gain the Phase 12 types.
-- Rollback: docs/phase-12/database.md.

-- CreateEnum
CREATE TYPE "VerificationType" AS ENUM ('PHONE', 'IDENTITY', 'PROPERTY');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('NOT_STARTED', 'PENDING', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "VerificationActor" AS ENUM ('USER', 'REVIEWER', 'PROVIDER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('VERIFICATION_REVIEWER');


-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifications" (
    "id" UUID NOT NULL,
    "type" "VerificationType" NOT NULL,
    "user_id" UUID NOT NULL,
    "listing_id" UUID,
    "status" "VerificationStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "provider" VARCHAR(40),
    "provider_reference" VARCHAR(200),
    "phone_e164" VARCHAR(16),
    "submitted_at" TIMESTAMPTZ(3),
    "reviewed_at" TIMESTAMPTZ(3),
    "verified_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "reviewed_by_user_id" UUID,
    "decision_note" VARCHAR(500),
    "failure_code" VARCHAR(40),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "VerificationType" NOT NULL,
    "listing_id" UUID,
    "consent_version" VARCHAR(32) NOT NULL,
    "consented_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "verification_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_audit_events" (
    "id" UUID NOT NULL,
    "verification_id" UUID NOT NULL,
    "actor" "VerificationActor" NOT NULL,
    "actor_user_id" UUID,
    "action" VARCHAR(40) NOT NULL,
    "from_status" "VerificationStatus",
    "to_status" "VerificationStatus" NOT NULL,
    "code" VARCHAR(40),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_webhook_events" (
    "provider" VARCHAR(40) NOT NULL,
    "event_id" VARCHAR(200) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_webhook_events_pkey" PRIMARY KEY ("provider","event_id")
);

-- CreateTable
CREATE TABLE "phone_otp_challenges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phone_e164" VARCHAR(16) NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "phone_otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role" "UserRole" NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "email_verification_tokens_user_id_created_at_idx" ON "email_verification_tokens"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "verifications_type_status_submitted_at_idx" ON "verifications"("type", "status", "submitted_at");

-- CreateIndex
CREATE INDEX "verifications_listing_id_idx" ON "verifications"("listing_id");

-- CreateIndex
CREATE INDEX "verifications_reviewed_by_user_id_idx" ON "verifications"("reviewed_by_user_id");

-- CreateIndex
CREATE INDEX "verification_consents_user_id_type_idx" ON "verification_consents"("user_id", "type");

-- CreateIndex
CREATE INDEX "verification_consents_listing_id_idx" ON "verification_consents"("listing_id");

-- CreateIndex
CREATE INDEX "verification_audit_events_verification_id_created_at_idx" ON "verification_audit_events"("verification_id", "created_at");

-- CreateIndex
CREATE INDEX "verification_audit_events_actor_user_id_idx" ON "verification_audit_events"("actor_user_id");

-- CreateIndex
CREATE INDEX "verification_webhook_events_received_at_idx" ON "verification_webhook_events"("received_at");

-- CreateIndex
CREATE INDEX "phone_otp_challenges_user_id_created_at_idx" ON "phone_otp_challenges"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "phone_otp_challenges_phone_e164_created_at_idx" ON "phone_otp_challenges"("phone_e164", "created_at");

-- AddForeignKey
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_consents" ADD CONSTRAINT "verification_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_consents" ADD CONSTRAINT "verification_consents_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_audit_events" ADD CONSTRAINT "verification_audit_events_verification_id_fkey" FOREIGN KEY ("verification_id") REFERENCES "verifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_audit_events" ADD CONSTRAINT "verification_audit_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phone_otp_challenges" ADD CONSTRAINT "phone_otp_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Integrity rules (the services check all of these first; the database is the backstop) ──

-- PROPERTY checks are about a listing; PHONE and IDENTITY checks are about a person only.
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_subject_chk"
  CHECK (("type" = 'PROPERTY') = ("listing_id" IS NOT NULL));
-- A phone number only on PHONE checks, always in E.164 for an Indian mobile number.
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_phone_chk"
  CHECK (("phone_e164" IS NULL OR ("type" = 'PHONE' AND "phone_e164" ~ '^\+91[6-9][0-9]{9}$'))
     AND NOT ("type" = 'PHONE' AND "status" = 'VERIFIED' AND "phone_e164" IS NULL));
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_verified_chk"
  CHECK ("status" <> 'VERIFIED' OR "verified_at" IS NOT NULL);
-- Nobody reviews their own check.
ALTER TABLE "verifications" ADD CONSTRAINT "verifications_reviewer_chk"
  CHECK ("reviewed_by_user_id" IS NULL OR "reviewed_by_user_id" <> "user_id");

-- One phone check and one identity check per person; one review per listing.
CREATE UNIQUE INDEX "verifications_user_check_key" ON "verifications"("user_id", "type")
  WHERE "type" IN ('PHONE', 'IDENTITY');
CREATE UNIQUE INDEX "verifications_listing_key" ON "verifications"("listing_id")
  WHERE "type" = 'PROPERTY';
-- A phone number can be verified on one account at a time.
CREATE UNIQUE INDEX "verifications_verified_phone_key" ON "verifications"("phone_e164")
  WHERE "type" = 'PHONE' AND "status" = 'VERIFIED';
-- Provider webhooks find the check by the provider's reference.
CREATE UNIQUE INDEX "verifications_provider_reference_key" ON "verifications"("provider", "provider_reference")
  WHERE "provider_reference" IS NOT NULL;

ALTER TABLE "verification_consents" ADD CONSTRAINT "verification_consents_subject_chk"
  CHECK (("type" = 'PROPERTY') = ("listing_id" IS NOT NULL));
ALTER TABLE "verification_consents" ADD CONSTRAINT "verification_consents_withdrawn_chk"
  CHECK ("withdrawn_at" IS NULL OR "withdrawn_at" >= "consented_at");

ALTER TABLE "phone_otp_challenges" ADD CONSTRAINT "phone_otp_challenges_phone_chk"
  CHECK ("phone_e164" ~ '^\+91[6-9][0-9]{9}$');
ALTER TABLE "phone_otp_challenges" ADD CONSTRAINT "phone_otp_challenges_attempts_chk" CHECK ("attempts" >= 0);
ALTER TABLE "phone_otp_challenges" ADD CONSTRAINT "phone_otp_challenges_expiry_chk" CHECK ("expires_at" > "created_at");
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_expiry_chk"
  CHECK ("expires_at" > "created_at");

-- A listing review belongs to the listing's owner, and a consent to the person who gave it.
CREATE FUNCTION "verification_listing_owner_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."listing_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "listings" l WHERE l."id" = NEW."listing_id" AND l."owner_user_id" = NEW."user_id"
  ) THEN
    RAISE EXCEPTION 'verification: listing belongs to another account' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "verifications_listing_owner_trg"
  BEFORE INSERT OR UPDATE OF "user_id", "listing_id" ON "verifications"
  FOR EACH ROW EXECUTE FUNCTION "verification_listing_owner_check"();
CREATE TRIGGER "verification_consents_listing_owner_trg"
  BEFORE INSERT OR UPDATE OF "user_id", "listing_id" ON "verification_consents"
  FOR EACH ROW EXECUTE FUNCTION "verification_listing_owner_check"();

-- ── Notifications: the Phase 12 types ──
-- Account notices (email, phone, identity) are about the recipient and point at nothing; listing
-- review notices point at the listing.
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_target_chk";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_target_chk" CHECK (
  CASE "type"
    WHEN 'MATCH_CREATED' THEN "match_id" IS NOT NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'NEW_MESSAGE' THEN "conversation_id" IS NOT NULL AND "match_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'LISTING_APPROVED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    WHEN 'LISTING_REJECTED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    WHEN 'LISTING_VERIFICATION_SUBMITTED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    WHEN 'LISTING_VERIFIED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    WHEN 'LISTING_VERIFICATION_DECLINED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    WHEN 'LISTING_VERIFICATION_EXPIRED' THEN "listing_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL
    WHEN 'EMAIL_VERIFIED' THEN "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'PHONE_VERIFIED' THEN "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'IDENTITY_VERIFIED' THEN "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'IDENTITY_NOT_VERIFIED' THEN "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    WHEN 'IDENTITY_EXPIRED' THEN "match_id" IS NULL AND "conversation_id" IS NULL AND "inquiry_id" IS NULL AND "listing_id" IS NULL
    ELSE "inquiry_id" IS NOT NULL AND "match_id" IS NULL AND "conversation_id" IS NULL AND "listing_id" IS NULL
  END
);

-- As Phase 11, plus: a notification with no target is about its recipient (allowed; the CHECK
-- above limits that to the account notices). LISTING_VERIFICATION_* use the listing-owner rule.
CREATE OR REPLACE FUNCTION "notification_recipient_check"() RETURNS trigger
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
  ELSE
    allowed := TRUE;
  END IF;
  IF allowed IS NOT TRUE THEN
    RAISE EXCEPTION 'notification: recipient is not a party to its target' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
