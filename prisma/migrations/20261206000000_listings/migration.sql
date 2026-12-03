-- Phase 6: listings (owner_user_id, lifecycle, amenities, rules, photos, status history).
-- Prisma DDL generated with `prisma migrate diff`; CHECK constraints generated with
-- `node scripts/generate-listing-sql.mts --sql` from src/lib/listings/catalog.ts.
-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'PAUSED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ListingActor" AS ENUM ('OWNER', 'MODERATOR', 'SYSTEM');

-- CreateTable
CREATE TABLE "listings" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "status" "ListingStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "listing_type" VARCHAR(20) NOT NULL,
    "provider_role" VARCHAR(32),
    "title" VARCHAR(80),
    "description" VARCHAR(1500),
    "country_code" CHAR(2) NOT NULL DEFAULT 'IN',
    "region" VARCHAR(40),
    "city" VARCHAR(60),
    "locality" VARCHAR(60),
    "locality_key" VARCHAR(60),
    "landmark" VARCHAR(80),
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "rent_minor" INTEGER,
    "rent_basis" VARCHAR(12),
    "payment_frequency" VARCHAR(12) NOT NULL DEFAULT 'MONTHLY',
    "rent_negotiable" BOOLEAN NOT NULL DEFAULT false,
    "deposit_minor" INTEGER,
    "maintenance" VARCHAR(12),
    "maintenance_minor" INTEGER,
    "utilities" VARCHAR(16),
    "brokerage_minor" INTEGER,
    "one_time_charges_minor" INTEGER,
    "property_type" VARCHAR(24),
    "furnishing" VARCHAR(16),
    "bedrooms" SMALLINT,
    "bathrooms" SMALLINT,
    "floor" SMALLINT,
    "max_occupants" SMALLINT,
    "current_occupants" SMALLINT,
    "available_rooms" SMALLINT,
    "room_capacity" SMALLINT,
    "available_beds" SMALLINT,
    "suitable_for" VARCHAR(32)[] DEFAULT ARRAY[]::VARCHAR(32)[],
    "availability" VARCHAR(12),
    "available_from" DATE,
    "minimum_stay_months" SMALLINT,
    "lease_duration" VARCHAR(16),
    "notice_period_days" SMALLINT,
    "authority_confirmed_at" TIMESTAMPTZ(3),
    "submitted_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "paused_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "rejected_at" TIMESTAMPTZ(3),
    "rejection_reason" VARCHAR(500),
    "availability_confirmed_at" TIMESTAMPTZ(3),
    "status_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_amenities" (
    "listing_id" UUID NOT NULL,
    "amenity" VARCHAR(32) NOT NULL,

    CONSTRAINT "listing_amenities_pkey" PRIMARY KEY ("listing_id","amenity")
);

-- CreateTable
CREATE TABLE "listing_rules" (
    "listing_id" UUID NOT NULL,
    "rule_key" VARCHAR(32) NOT NULL,
    "value" VARCHAR(32) NOT NULL,

    CONSTRAINT "listing_rules_pkey" PRIMARY KEY ("listing_id","rule_key")
);

-- CreateTable
CREATE TABLE "listing_photos" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "category" VARCHAR(20) NOT NULL,
    "storage_key" VARCHAR(100) NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "moderation_status" "PhotoModerationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_status_changes" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "from_status" "ListingStatus",
    "to_status" "ListingStatus" NOT NULL,
    "actor" "ListingActor" NOT NULL,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_status_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "listings_owner_user_id_status_idx" ON "listings"("owner_user_id", "status");

-- CreateIndex
CREATE INDEX "listings_status_region_city_idx" ON "listings"("status", "region", "city");

-- CreateIndex
CREATE UNIQUE INDEX "listing_photos_storage_key_key" ON "listing_photos"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "listing_photos_listing_id_position_key" ON "listing_photos"("listing_id", "position");

-- CreateIndex
CREATE INDEX "listing_status_changes_listing_id_created_at_idx" ON "listing_status_changes"("listing_id", "created_at");

-- AddForeignKey
ALTER TABLE "listings" ADD CONSTRAINT "listings_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_amenities" ADD CONSTRAINT "listing_amenities_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_rules" ADD CONSTRAINT "listing_rules_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_status_changes" ADD CONSTRAINT "listing_status_changes_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ─── Hand-written / generated additions (Prisma does not model CHECK constraints or triggers) ───

ALTER TABLE "listings" ADD CONSTRAINT "listings_listing_type_chk" CHECK ("listing_type" IN ('PRIVATE_ROOM', 'SHARED_ROOM', 'ENTIRE_FLAT'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_provider_role_chk" CHECK ("provider_role" IS NULL OR "provider_role" IN ('OWNER', 'AUTHORIZED_REPRESENTATIVE', 'CURRENT_OCCUPANT'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_country_chk" CHECK ("country_code" IN ('IN'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_currency_chk" CHECK ("currency" IN ('INR'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_region_chk" CHECK ("region" IS NULL OR "region" IN ('andaman-nicobar', 'andhra-pradesh', 'arunachal-pradesh', 'assam', 'bihar', 'chandigarh', 'chhattisgarh', 'dadra-nagar-haveli-daman-diu', 'delhi', 'goa', 'gujarat', 'haryana', 'himachal-pradesh', 'jammu-kashmir', 'jharkhand', 'karnataka', 'kerala', 'ladakh', 'lakshadweep', 'madhya-pradesh', 'maharashtra', 'manipur', 'meghalaya', 'mizoram', 'nagaland', 'odisha', 'puducherry', 'punjab', 'rajasthan', 'sikkim', 'tamil-nadu', 'telangana', 'tripura', 'uttar-pradesh', 'uttarakhand', 'west-bengal'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_title_chk" CHECK ("title" IS NULL OR length(btrim("title")) >= 1);
ALTER TABLE "listings" ADD CONSTRAINT "listings_description_chk" CHECK ("description" IS NULL OR length(btrim("description")) >= 1);
ALTER TABLE "listings" ADD CONSTRAINT "listings_city_chk" CHECK ("city" IS NULL OR length(btrim("city")) >= 2);
ALTER TABLE "listings" ADD CONSTRAINT "listings_landmark_chk" CHECK ("landmark" IS NULL OR length(btrim("landmark")) >= 2);
ALTER TABLE "listings" ADD CONSTRAINT "listings_locality_chk" CHECK (("locality" IS NULL AND "locality_key" IS NULL) OR ("locality" IS NOT NULL AND "locality_key" IS NOT NULL AND length(btrim("locality")) >= 2 AND "locality_key" = lower(btrim("locality_key"))));
ALTER TABLE "listings" ADD CONSTRAINT "listings_rent_minor_chk" CHECK ("rent_minor" IS NULL OR ("rent_minor" >= 0 AND "rent_minor" <= 100000000 AND "rent_minor" % 100 = 0));
ALTER TABLE "listings" ADD CONSTRAINT "listings_deposit_minor_chk" CHECK ("deposit_minor" IS NULL OR ("deposit_minor" >= 0 AND "deposit_minor" <= 500000000 AND "deposit_minor" % 100 = 0));
ALTER TABLE "listings" ADD CONSTRAINT "listings_maintenance_minor_chk" CHECK ("maintenance_minor" IS NULL OR ("maintenance_minor" > 0 AND "maintenance_minor" <= 100000000 AND "maintenance_minor" % 100 = 0));
ALTER TABLE "listings" ADD CONSTRAINT "listings_brokerage_minor_chk" CHECK ("brokerage_minor" IS NULL OR ("brokerage_minor" > 0 AND "brokerage_minor" <= 500000000 AND "brokerage_minor" % 100 = 0));
ALTER TABLE "listings" ADD CONSTRAINT "listings_one_time_charges_minor_chk" CHECK ("one_time_charges_minor" IS NULL OR ("one_time_charges_minor" > 0 AND "one_time_charges_minor" <= 500000000 AND "one_time_charges_minor" % 100 = 0));
ALTER TABLE "listings" ADD CONSTRAINT "listings_rent_basis_chk" CHECK ("rent_basis" IS NULL OR "rent_basis" IN ('PER_PERSON', 'TOTAL'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_room_rent_basis_chk" CHECK ("listing_type" = 'ENTIRE_FLAT' OR "rent_basis" IS NULL OR "rent_basis" = 'PER_PERSON');
ALTER TABLE "listings" ADD CONSTRAINT "listings_payment_frequency_chk" CHECK ("payment_frequency" IN ('MONTHLY', 'QUARTERLY'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_maintenance_chk" CHECK ("maintenance" IS NULL OR "maintenance" IN ('INCLUDED', 'SEPARATE', 'NONE'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_maintenance_amount_chk" CHECK ("maintenance_minor" IS NULL OR ("maintenance" IS NOT NULL AND "maintenance" = 'SEPARATE'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_utilities_chk" CHECK ("utilities" IS NULL OR "utilities" IN ('INCLUDED', 'PARTLY_INCLUDED', 'SEPARATE'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_property_type_chk" CHECK ("property_type" IS NULL OR "property_type" IN ('APARTMENT', 'INDEPENDENT_HOUSE'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_furnishing_chk" CHECK ("furnishing" IS NULL OR "furnishing" IN ('FURNISHED', 'SEMI_FURNISHED', 'UNFURNISHED'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_bedrooms_chk" CHECK ("bedrooms" IS NULL OR "bedrooms" BETWEEN 1 AND 10);
ALTER TABLE "listings" ADD CONSTRAINT "listings_bathrooms_chk" CHECK ("bathrooms" IS NULL OR "bathrooms" BETWEEN 1 AND 10);
ALTER TABLE "listings" ADD CONSTRAINT "listings_floor_chk" CHECK ("floor" IS NULL OR "floor" BETWEEN 0 AND 80);
ALTER TABLE "listings" ADD CONSTRAINT "listings_max_occupants_chk" CHECK ("max_occupants" IS NULL OR "max_occupants" BETWEEN 1 AND 20);
ALTER TABLE "listings" ADD CONSTRAINT "listings_current_occupants_chk" CHECK ("current_occupants" IS NULL OR "current_occupants" BETWEEN 0 AND 19);
ALTER TABLE "listings" ADD CONSTRAINT "listings_available_rooms_chk" CHECK ("available_rooms" IS NULL OR "available_rooms" BETWEEN 1 AND 10);
ALTER TABLE "listings" ADD CONSTRAINT "listings_room_capacity_chk" CHECK ("room_capacity" IS NULL OR "room_capacity" BETWEEN 2 AND 6);
ALTER TABLE "listings" ADD CONSTRAINT "listings_available_beds_chk" CHECK ("available_beds" IS NULL OR "available_beds" BETWEEN 1 AND 6);
ALTER TABLE "listings" ADD CONSTRAINT "listings_current_occupants_type_chk" CHECK ("current_occupants" IS NULL OR "listing_type" IN ('PRIVATE_ROOM', 'SHARED_ROOM'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_available_rooms_type_chk" CHECK ("available_rooms" IS NULL OR "listing_type" IN ('PRIVATE_ROOM'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_room_capacity_type_chk" CHECK ("room_capacity" IS NULL OR "listing_type" IN ('SHARED_ROOM'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_available_beds_type_chk" CHECK ("available_beds" IS NULL OR "listing_type" IN ('SHARED_ROOM'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_rooms_vs_bedrooms_chk" CHECK ("available_rooms" IS NULL OR "bedrooms" IS NULL OR "available_rooms" <= "bedrooms");
ALTER TABLE "listings" ADD CONSTRAINT "listings_beds_vs_capacity_chk" CHECK ("available_beds" IS NULL OR "room_capacity" IS NULL OR "available_beds" <= "room_capacity");
ALTER TABLE "listings" ADD CONSTRAINT "listings_suitable_for_chk" CHECK ("suitable_for" <@ ARRAY['STUDENTS', 'WORKING_PROFESSIONALS']::varchar(32)[]);
ALTER TABLE "listings" ADD CONSTRAINT "listings_availability_chk" CHECK ("availability" IS NULL OR "availability" IN ('IMMEDIATE', 'FROM_DATE'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_available_from_chk" CHECK ("available_from" IS NULL OR ("availability" IS NOT NULL AND "availability" = 'FROM_DATE'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_minimum_stay_months_chk" CHECK ("minimum_stay_months" IS NULL OR "minimum_stay_months" BETWEEN 0 AND 24);
ALTER TABLE "listings" ADD CONSTRAINT "listings_lease_duration_chk" CHECK ("lease_duration" IS NULL OR "lease_duration" IN ('LT_1M', 'M1_3', 'M3_6', 'M6_12', 'GT_12M', 'FLEXIBLE'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_notice_period_days_chk" CHECK ("notice_period_days" IS NULL OR "notice_period_days" IN (0, 15, 30, 60));
ALTER TABLE "listings" ADD CONSTRAINT "listings_version_chk" CHECK ("version" >= 1);
ALTER TABLE "listings" ADD CONSTRAINT "listings_complete_when_submitted_chk" CHECK ("status" NOT IN ('PENDING_REVIEW', 'ACTIVE', 'PAUSED') OR ("provider_role" IS NOT NULL AND "title" IS NOT NULL AND "description" IS NOT NULL AND "region" IS NOT NULL AND "city" IS NOT NULL AND "locality" IS NOT NULL AND "rent_minor" IS NOT NULL AND "rent_basis" IS NOT NULL AND "deposit_minor" IS NOT NULL AND "maintenance" IS NOT NULL AND "utilities" IS NOT NULL AND "property_type" IS NOT NULL AND "furnishing" IS NOT NULL AND "bedrooms" IS NOT NULL AND "bathrooms" IS NOT NULL AND "max_occupants" IS NOT NULL AND "availability" IS NOT NULL AND "authority_confirmed_at" IS NOT NULL AND "submitted_at" IS NOT NULL));
ALTER TABLE "listings" ADD CONSTRAINT "listings_details_complete_when_submitted_chk" CHECK ("status" NOT IN ('PENDING_REVIEW', 'ACTIVE', 'PAUSED') OR (("maintenance" <> 'SEPARATE' OR "maintenance_minor" IS NOT NULL) AND ("availability" <> 'FROM_DATE' OR "available_from" IS NOT NULL) AND ("listing_type" = 'ENTIRE_FLAT' OR "current_occupants" IS NOT NULL) AND ("listing_type" <> 'PRIVATE_ROOM' OR "available_rooms" IS NOT NULL) AND ("listing_type" <> 'SHARED_ROOM' OR ("room_capacity" IS NOT NULL AND "available_beds" IS NOT NULL))));
ALTER TABLE "listings" ADD CONSTRAINT "listings_published_chk" CHECK ("status" NOT IN ('ACTIVE', 'PAUSED') OR "published_at" IS NOT NULL);
ALTER TABLE "listing_amenities" ADD CONSTRAINT "listing_amenities_amenity_chk" CHECK ("amenity" IN ('WIFI', 'WATER_SUPPLY', 'POWER_BACKUP', 'GEYSER', 'KITCHEN', 'WASHING_MACHINE', 'REFRIGERATOR', 'WATER_PURIFIER', 'BED', 'WARDROBE', 'STUDY_TABLE', 'AIR_CONDITIONING', 'ATTACHED_BATHROOM', 'BALCONY', 'LIFT', 'PARKING', 'SECURITY', 'CCTV', 'GYM', 'HOUSEKEEPING', 'COMMON_LOUNGE', 'NEAR_PUBLIC_TRANSPORT'));
ALTER TABLE "listing_rules" ADD CONSTRAINT "listing_rules_value_chk" CHECK (("rule_key" = 'smoking' AND "value" IN ('NOT_ALLOWED', 'OUTSIDE_ONLY', 'ALLOWED')) OR ("rule_key" = 'alcohol' AND "value" IN ('NOT_ALLOWED', 'OCCASIONAL', 'ALLOWED')) OR ("rule_key" = 'pets' AND "value" IN ('NOT_ALLOWED', 'DISCUSS', 'ALLOWED')) OR ("rule_key" = 'guests' AND "value" IN ('DAY_ONLY', 'OVERNIGHT_WITH_NOTICE', 'WELCOME')) OR ("rule_key" = 'cooking' AND "value" IN ('FULL', 'LIGHT', 'NONE')) OR ("rule_key" = 'quietHours' AND "value" IN ('FROM_10PM', 'FROM_11PM', 'FROM_MIDNIGHT', 'NONE')) OR ("rule_key" = 'sharedSpaces' AND "value" IN ('CLEAN_AFTER_USE', 'ROTA', 'HOUSEKEEPING')));
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_category_chk" CHECK ("category" IN ('BEDROOM', 'LIVING_ROOM', 'KITCHEN', 'BATHROOM', 'BALCONY', 'EXTERIOR', 'OTHER'));
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_position_chk" CHECK ("position" >= 0);
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_dimensions_chk" CHECK ("width" > 0 AND "height" > 0 AND "byte_size" > 0);
ALTER TABLE "listing_status_changes" ADD CONSTRAINT "listing_status_changes_reason_chk" CHECK ("reason" IS NULL OR length(btrim("reason")) >= 1);
ALTER TABLE "housing_amenity_preferences" DROP CONSTRAINT "housing_amenity_chk";
ALTER TABLE "housing_amenity_preferences" ADD CONSTRAINT "housing_amenity_chk" CHECK ("amenity" IN ('WIFI', 'WATER_SUPPLY', 'POWER_BACKUP', 'GEYSER', 'KITCHEN', 'WASHING_MACHINE', 'REFRIGERATOR', 'WATER_PURIFIER', 'BED', 'WARDROBE', 'STUDY_TABLE', 'AIR_CONDITIONING', 'ATTACHED_BATHROOM', 'BALCONY', 'LIFT', 'PARKING', 'SECURITY', 'CCTV', 'GYM', 'HOUSEKEEPING', 'COMMON_LOUNGE', 'PETS_ALLOWED', 'NEAR_PUBLIC_TRANSPORT'));

-- When a listing photo row disappears (remove, or a cascade from listing/user deletion), delete
-- its bytes from the database storage driver too. Reuses the Phase 3 function, which deletes
-- the media object for OLD.storage_key. Harmless with other storage drivers.
CREATE TRIGGER "listing_photos_delete_media"
AFTER DELETE ON "listing_photos"
FOR EACH ROW EXECUTE FUNCTION "delete_profile_photo_media"();
