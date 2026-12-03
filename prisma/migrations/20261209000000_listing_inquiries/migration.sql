-- Phase 9: listing inquiries. Additive only: no existing table, column or constraint changes.
-- Rollback: docs/phase-9/database.md.

-- CreateEnum
CREATE TYPE "InquiryStatus" AS ENUM ('PENDING', 'VIEWED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'CLOSED');

-- CreateTable
CREATE TABLE "listing_inquiries" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "requester_user_id" UUID NOT NULL,
    "status" "InquiryStatus" NOT NULL DEFAULT 'PENDING',
    "message" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "viewed_at" TIMESTAMPTZ(3),
    "responded_at" TIMESTAMPTZ(3),
    "withdrawn_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "listing_inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "listing_inquiries_requester_user_id_created_at_idx" ON "listing_inquiries"("requester_user_id", "created_at");

-- CreateIndex
CREATE INDEX "listing_inquiries_listing_id_created_at_idx" ON "listing_inquiries"("listing_id", "created_at");

-- AddForeignKey
ALTER TABLE "listing_inquiries" ADD CONSTRAINT "listing_inquiries_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_inquiries" ADD CONSTRAINT "listing_inquiries_requester_user_id_fkey" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- At most one active inquiry (PENDING, VIEWED or ACCEPTED) per person per listing, even under
-- concurrent requests. Finished ones (DECLINED, WITHDRAWN, CLOSED) are kept as history.
CREATE UNIQUE INDEX "listing_inquiries_one_active_key" ON "listing_inquiries"("requester_user_id", "listing_id")
  WHERE "status" IN ('PENDING', 'VIEWED', 'ACCEPTED');

-- The status can't contradict the timestamps. Accepting or declining also records viewed_at.
ALTER TABLE "listing_inquiries" ADD CONSTRAINT "listing_inquiries_status_chk" CHECK (
  ("status" = 'PENDING' AND "viewed_at" IS NULL AND "responded_at" IS NULL
    AND "withdrawn_at" IS NULL AND "closed_at" IS NULL)
  OR ("status" = 'VIEWED' AND "viewed_at" IS NOT NULL AND "responded_at" IS NULL
    AND "withdrawn_at" IS NULL AND "closed_at" IS NULL)
  OR ("status" IN ('ACCEPTED', 'DECLINED') AND "viewed_at" IS NOT NULL
    AND "responded_at" IS NOT NULL AND "withdrawn_at" IS NULL AND "closed_at" IS NULL)
  OR ("status" = 'WITHDRAWN' AND "withdrawn_at" IS NOT NULL AND "responded_at" IS NULL
    AND "closed_at" IS NULL)
  OR ("status" = 'CLOSED' AND "viewed_at" IS NOT NULL AND "responded_at" IS NOT NULL
    AND "closed_at" IS NOT NULL AND "withdrawn_at" IS NULL)
);

-- The introduction is optional, but never blank and never over 500 characters.
ALTER TABLE "listing_inquiries" ADD CONSTRAINT "listing_inquiries_message_chk" CHECK (
  "message" IS NULL OR char_length(btrim("message")) BETWEEN 1 AND 500
);

-- Nobody can send an inquiry about their own listing. The service checks this first; the
-- trigger is the backstop (a CHECK can't look at the listings table).
CREATE FUNCTION "listing_inquiries_not_own_listing"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "listings"
    WHERE "id" = NEW."listing_id" AND "owner_user_id" = NEW."requester_user_id"
  ) THEN
    RAISE EXCEPTION 'listing_inquiries: requester owns the listing' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "listing_inquiries_not_own_listing_trg"
  BEFORE INSERT OR UPDATE OF "listing_id", "requester_user_id" ON "listing_inquiries"
  FOR EACH ROW EXECUTE FUNCTION "listing_inquiries_not_own_listing"();
