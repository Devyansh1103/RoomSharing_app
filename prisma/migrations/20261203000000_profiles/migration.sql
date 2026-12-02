-- CreateEnum
CREATE TYPE "ProfileVisibility" AS ENUM ('DISCOVERABLE', 'LIMITED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "OccupationCategory" AS ENUM ('STUDENT', 'WORKING_PROFESSIONAL', 'RELOCATING', 'OTHER');

-- CreateEnum
CREATE TYPE "InterestCategory" AS ENUM ('SPORTS', 'MUSIC_CREATIVE', 'ENTERTAINMENT', 'LIFESTYLE');

-- CreateEnum
CREATE TYPE "PhotoModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "display_name" VARCHAR(40) NOT NULL,
    "occupation_category" "OccupationCategory" NOT NULL,
    "occupation_title" VARCHAR(60),
    "bio" VARCHAR(500),
    "visibility" "ProfileVisibility" NOT NULL DEFAULT 'LIMITED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interests" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(40) NOT NULL,
    "label" VARCHAR(40) NOT NULL,
    "category" "InterestCategory" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_interests" (
    "profile_id" UUID NOT NULL,
    "interest_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profile_interests_pkey" PRIMARY KEY ("profile_id","interest_id")
);

-- CreateTable
CREATE TABLE "profile_prompt_answers" (
    "profile_id" UUID NOT NULL,
    "prompt_key" VARCHAR(40) NOT NULL,
    "answer" VARCHAR(300) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "profile_prompt_answers_pkey" PRIMARY KEY ("profile_id","prompt_key")
);

-- CreateTable
CREATE TABLE "profile_photos" (
    "id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL DEFAULT 0,
    "storage_key" VARCHAR(100) NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "moderation_status" "PhotoModerationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profile_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_objects" (
    "key" VARCHAR(100) NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_objects_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "profiles_user_id_key" ON "profiles"("user_id");

-- CreateIndex
CREATE INDEX "profiles_visibility_idx" ON "profiles"("visibility");

-- CreateIndex
CREATE UNIQUE INDEX "interests_slug_key" ON "interests"("slug");

-- CreateIndex
CREATE INDEX "interests_category_sort_order_idx" ON "interests"("category", "sort_order");

-- CreateIndex
CREATE INDEX "profile_interests_interest_id_idx" ON "profile_interests"("interest_id");

-- CreateIndex
CREATE UNIQUE INDEX "profile_photos_storage_key_key" ON "profile_photos"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "profile_photos_profile_id_position_key" ON "profile_photos"("profile_id", "position");

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_interests" ADD CONSTRAINT "profile_interests_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_interests" ADD CONSTRAINT "profile_interests_interest_id_fkey" FOREIGN KEY ("interest_id") REFERENCES "interests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_prompt_answers" ADD CONSTRAINT "profile_prompt_answers_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_photos" ADD CONSTRAINT "profile_photos_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ─── Hand-written additions (Prisma does not model CHECK constraints or triggers) ───

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_display_name_not_blank_chk" CHECK (length(btrim("display_name")) > 0);
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_version_positive_chk" CHECK ("version" >= 1);
ALTER TABLE "interests" ADD CONSTRAINT "interests_slug_format_chk" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "profile_prompt_answers" ADD CONSTRAINT "profile_prompt_answers_not_blank_chk" CHECK (length(btrim("answer")) > 0);
ALTER TABLE "profile_photos" ADD CONSTRAINT "profile_photos_position_range_chk" CHECK ("position" BETWEEN 0 AND 5);
ALTER TABLE "profile_photos" ADD CONSTRAINT "profile_photos_dimensions_chk" CHECK ("width" > 0 AND "height" > 0 AND "byte_size" > 0);
ALTER TABLE "media_objects" ADD CONSTRAINT "media_objects_size_chk" CHECK ("byte_size" > 0 AND "byte_size" = octet_length("data"));

-- When a photo row disappears (replace, remove, or a cascade from profile/user deletion),
-- delete its bytes from the database storage driver too, so no orphaned images remain.
-- Harmless with other storage drivers (no matching row).
CREATE FUNCTION "delete_profile_photo_media"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "media_objects" WHERE "key" = OLD."storage_key";
  RETURN OLD;
END;
$$;

CREATE TRIGGER "profile_photos_delete_media"
AFTER DELETE ON "profile_photos"
FOR EACH ROW EXECUTE FUNCTION "delete_profile_photo_media"();

-- Seed the interest catalog (reference data; expand by inserting rows, retire with is_active = false).
INSERT INTO "interests" ("id", "slug", "label", "category", "sort_order") VALUES
    (gen_random_uuid(), 'badminton', 'Badminton', 'SPORTS', 10),
    (gen_random_uuid(), 'cricket', 'Cricket', 'SPORTS', 20),
    (gen_random_uuid(), 'football', 'Football', 'SPORTS', 30),
    (gen_random_uuid(), 'basketball', 'Basketball', 'SPORTS', 40),
    (gen_random_uuid(), 'running', 'Running', 'SPORTS', 50),
    (gen_random_uuid(), 'gym', 'Gym', 'SPORTS', 60),
    (gen_random_uuid(), 'yoga', 'Yoga', 'SPORTS', 70),
    (gen_random_uuid(), 'swimming', 'Swimming', 'SPORTS', 80),
    (gen_random_uuid(), 'singing', 'Singing', 'MUSIC_CREATIVE', 10),
    (gen_random_uuid(), 'guitar', 'Guitar', 'MUSIC_CREATIVE', 20),
    (gen_random_uuid(), 'flute', 'Flute', 'MUSIC_CREATIVE', 30),
    (gen_random_uuid(), 'music', 'Music', 'MUSIC_CREATIVE', 40),
    (gen_random_uuid(), 'photography', 'Photography', 'MUSIC_CREATIVE', 50),
    (gen_random_uuid(), 'drawing', 'Drawing', 'MUSIC_CREATIVE', 60),
    (gen_random_uuid(), 'dance', 'Dance', 'MUSIC_CREATIVE', 70),
    (gen_random_uuid(), 'writing', 'Writing', 'MUSIC_CREATIVE', 80),
    (gen_random_uuid(), 'movies', 'Movies', 'ENTERTAINMENT', 10),
    (gen_random_uuid(), 'anime', 'Anime', 'ENTERTAINMENT', 20),
    (gen_random_uuid(), 'gaming', 'Gaming', 'ENTERTAINMENT', 30),
    (gen_random_uuid(), 'reading', 'Reading', 'ENTERTAINMENT', 40),
    (gen_random_uuid(), 'series', 'Series', 'ENTERTAINMENT', 50),
    (gen_random_uuid(), 'podcasts', 'Podcasts', 'ENTERTAINMENT', 60),
    (gen_random_uuid(), 'board-games', 'Board games', 'ENTERTAINMENT', 70),
    (gen_random_uuid(), 'travel', 'Travel', 'LIFESTYLE', 10),
    (gen_random_uuid(), 'cooking', 'Cooking', 'LIFESTYLE', 20),
    (gen_random_uuid(), 'exploring-cafes', 'Exploring cafes', 'LIFESTYLE', 30),
    (gen_random_uuid(), 'fitness', 'Fitness', 'LIFESTYLE', 40),
    (gen_random_uuid(), 'technology', 'Technology', 'LIFESTYLE', 50),
    (gen_random_uuid(), 'startups', 'Startups', 'LIFESTYLE', 60),
    (gen_random_uuid(), 'volunteering', 'Volunteering', 'LIFESTYLE', 70),
    (gen_random_uuid(), 'gardening', 'Gardening', 'LIFESTYLE', 80);
