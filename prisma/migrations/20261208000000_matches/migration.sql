-- Phase 8: roommate matches. Additive only: no existing table, column or constraint changes.
-- Rollback: docs/phase-8/database.md.

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('ACTIVE', 'UNMATCHED');

-- CreateTable
CREATE TABLE "matches" (
    "id" UUID NOT NULL,
    "user_low_id" UUID NOT NULL,
    "user_high_id" UUID NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "matched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unmatched_at" TIMESTAMPTZ(3),
    "unmatched_by_user_id" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "matches_user_low_id_status_matched_at_idx" ON "matches"("user_low_id", "status", "matched_at");

-- CreateIndex
CREATE INDEX "matches_user_high_id_status_matched_at_idx" ON "matches"("user_high_id", "status", "matched_at");

-- CreateIndex
CREATE UNIQUE INDEX "matches_user_low_id_user_high_id_key" ON "matches"("user_low_id", "user_high_id");

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_user_low_id_fkey" FOREIGN KEY ("user_low_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_user_high_id_fkey" FOREIGN KEY ("user_high_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_unmatched_by_user_id_fkey" FOREIGN KEY ("unmatched_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- One row per pair, smaller UUID first. This also makes matching yourself impossible.
ALTER TABLE "matches" ADD CONSTRAINT "matches_pair_order_chk" CHECK ("user_low_id" < "user_high_id");

-- An active match has no unmatch time; an unmatched one always has one.
ALTER TABLE "matches" ADD CONSTRAINT "matches_status_chk" CHECK (
  ("status" = 'ACTIVE' AND "unmatched_at" IS NULL AND "unmatched_by_user_id" IS NULL)
  OR ("status" = 'UNMATCHED' AND "unmatched_at" IS NOT NULL)
);

ALTER TABLE "matches" ADD CONSTRAINT "matches_matched_after_created_chk" CHECK ("matched_at" >= "created_at");

-- BEGIN backfill
-- Likes recorded before matching existed (Phase 7) that are already mutual become matches now,
-- under the same rule the app applies to a new like (see matchIfMutual): both accounts active,
-- both profiles Discoverable or Limited, both with housing preferences. Re-runnable.
INSERT INTO "matches" ("id", "user_low_id", "user_high_id", "updated_at")
SELECT gen_random_uuid(), a."actor_user_id", a."target_user_id", CURRENT_TIMESTAMP
FROM "roommate_discovery_actions" a
JOIN "roommate_discovery_actions" b
  ON b."actor_user_id" = a."target_user_id"
 AND b."target_user_id" = a."actor_user_id"
 AND b."action" = 'LIKE'
WHERE a."action" = 'LIKE'
  AND a."actor_user_id" < a."target_user_id"
  AND (
    SELECT count(*)
    FROM "profiles" p
    JOIN "users" u ON u."id" = p."user_id"
    JOIN "housing_preferences" h ON h."profile_id" = p."id"
    WHERE p."user_id" IN (a."actor_user_id", a."target_user_id")
      AND p."visibility" IN ('DISCOVERABLE', 'LIMITED')
      AND u."status" = 'ACTIVE'
  ) = 2
ON CONFLICT ("user_low_id", "user_high_id") DO NOTHING;
-- END backfill
