-- Phase 7: discovery. Roommate like/pass decisions and saved listings. Additive only:
-- no existing table, column or constraint changes. Rollback: docs/phase-7/database.md.

-- CreateEnum
CREATE TYPE "RoommateAction" AS ENUM ('LIKE', 'PASS');

-- CreateTable
CREATE TABLE "roommate_discovery_actions" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "target_user_id" UUID NOT NULL,
    "action" "RoommateAction" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roommate_discovery_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_listings" (
    "user_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_listings_pkey" PRIMARY KEY ("user_id","listing_id")
);

-- CreateIndex
CREATE INDEX "roommate_discovery_actions_target_user_id_action_idx" ON "roommate_discovery_actions"("target_user_id", "action");

-- CreateIndex
CREATE UNIQUE INDEX "roommate_discovery_actions_actor_user_id_target_user_id_key" ON "roommate_discovery_actions"("actor_user_id", "target_user_id");

-- CreateIndex
CREATE INDEX "saved_listings_user_id_created_at_idx" ON "saved_listings"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "saved_listings_listing_id_idx" ON "saved_listings"("listing_id");

-- CreateIndex
CREATE INDEX "listings_status_published_at_idx" ON "listings"("status", "published_at");

-- CreateIndex
CREATE INDEX "listings_status_rent_minor_idx" ON "listings"("status", "rent_minor");

-- CreateIndex
CREATE INDEX "listings_locality_key_idx" ON "listings"("locality_key");

-- AddForeignKey
ALTER TABLE "roommate_discovery_actions" ADD CONSTRAINT "roommate_discovery_actions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roommate_discovery_actions" ADD CONSTRAINT "roommate_discovery_actions_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_listings" ADD CONSTRAINT "saved_listings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_listings" ADD CONSTRAINT "saved_listings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A person can't like or pass themselves (also refused by the API).
ALTER TABLE "roommate_discovery_actions" ADD CONSTRAINT "roommate_discovery_actions_not_self_chk" CHECK ("actor_user_id" <> "target_user_id");
