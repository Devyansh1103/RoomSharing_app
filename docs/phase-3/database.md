# Database (Phase 3)

Migration **`20261203000000_profiles`** ([SQL](../../prisma/migrations/20261203000000_profiles/migration.sql)) is **purely additive**:

- 4 enums, 6 tables, 7 indexes, 5 foreign keys;
- 7 CHECK constraints;
- 1 trigger;
- a seed of 31 interests.

It doesn't alter `users` or `sessions`, so no existing data is touched.

How it was produced: `prisma migrate diff` from the committed Phase 2 schema to the new schema, with hand-written constraints, the trigger and the seed appended. It has been applied with `prisma migrate deploy` to PostgreSQL 18.7 in every integration and e2e run.

## Relationships

```
users 1 ──── 0..1 profiles          (profiles.user_id UNIQUE, ON DELETE CASCADE)
profiles 1 ── * profile_interests * ── 1 interests   (composite PK = no duplicates)
profiles 1 ── * profile_prompt_answers               (PK profile_id + prompt_key)
profiles 1 ── 0..6 profile_photos                    (UNIQUE profile_id + position; position 0 = main)
profile_photos.storage_key ··· media_objects.key     (logical link; see "Storage" below)
```

## Tables

### `profiles`

| Column                     | Type                      | Notes                                                                          |
| -------------------------- | ------------------------- | ------------------------------------------------------------------------------ |
| `id`                       | uuid PK                   | The id used by public APIs. The account id is never exposed                    |
| `user_id`                  | uuid **UNIQUE** FK→users  | One profile per account, enforced by the database. Cascade on user delete      |
| `display_name`             | varchar(40)               | CHECK not blank                                                                |
| `occupation_category`      | enum `OccupationCategory` | STUDENT, WORKING_PROFESSIONAL, RELOCATING, OTHER                               |
| `occupation_title`         | varchar(60) null          | Broad role or field. No employer column, by design                             |
| `bio`                      | varchar(500) null         |                                                                                |
| `visibility`               | enum `ProfileVisibility`  | DISCOVERABLE, LIMITED (default), HIDDEN. Indexed for discovery (a later phase) |
| `version`                  | int, default 1            | Optimistic-concurrency counter. CHECK ≥ 1                                      |
| `created_at`, `updated_at` | timestamptz(3)            |                                                                                |

### `interests` (catalog, TRD §5 "Interest")

`id` uuid PK · `slug` varchar(40) **UNIQUE**, CHECK lower-case kebab (`^[a-z0-9]+(-[a-z0-9]+)*$`) · `label` · `category` enum `InterestCategory` · `is_active` bool · `sort_order` int · `created_at`. Index on `(category, sort_order)`.

Seeded with 31 entries in 4 categories (Sports; Music and creativity; Entertainment; Lifestyle and activities).

- **To expand:** insert rows in a new migration.
- **To retire:** set `is_active = false`. Retired interests disappear from the catalog and every profile response, and can't be newly selected. Existing selections stay in the table until the person next saves their interests.
- **Hard deletes** cascade out of `profile_interests`.

### `profile_interests` (TRD §5 "UserInterest")

`profile_id` FK (cascade) + `interest_id` FK (cascade), **composite PK**, `created_at`. Index on `interest_id`, for "who likes X" queries in matching.

This is keyed by **profile**, not user: a documented deviation from the TRD's `user_id`, because interests are profile data and should be deleted with the profile.

### `profile_prompt_answers`

`profile_id` FK (cascade) + `prompt_key` varchar(40), **composite PK** · `answer` varchar(300), CHECK not blank · `updated_at`. Prompt keys are validated in code ([`catalog.ts`](../../src/lib/profile/catalog.ts)), so prompts can be added without a migration.

### `profile_photos`

| Column                                         | Notes                                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `id` uuid PK                                   | Appears in the photo URL. A new id on every upload                                                           |
| `profile_id` FK                                | Cascade                                                                                                      |
| `position` smallint                            | 0 = main photo. 1–5 reserved for additional photos (no UI yet). CHECK 0–5. **UNIQUE (profile_id, position)** |
| `storage_key`                                  | **UNIQUE**. `profile-photos/<32 hex>.webp`, random; never contains a filename                                |
| `content_type`, `width`, `height`, `byte_size` | Of the re-encoded image. CHECK positive                                                                      |
| `moderation_status`                            | enum PENDING (default) · APPROVED · REJECTED                                                                 |
| `created_at`                                   |                                                                                                              |

### `media_objects` (database storage driver)

`key` varchar(100) PK · `content_type` · `byte_size` (CHECK = `octet_length(data)`) · `data` bytea · `created_at`.

## Storage and the cleanup trigger

Image bytes live in `media_objects`, behind the `PhotoStorage` interface (decision D33), so an S3-compatible driver can replace it later. Because a different driver wouldn't use this table, `profile_photos.storage_key` is **not** a foreign key.

To guarantee no orphaned bytes, the trigger `profile_photos_delete_media` (AFTER DELETE ON `profile_photos`) deletes the matching `media_objects` row. It covers:

- replace and remove;
- cascades from profile or account deletion (tested).

The application also deletes the old key explicitly. That call is idempotent, and it is what a future S3 driver will rely on.

Size estimate: re-encoded WebP, ≤ 1024 px, is typically 20–150 KB per photo. At MVP scale that is fine in PostgreSQL; move to object storage before photo volume grows (see the Phase 4 readiness section of the implementation report).

## Migration and rollback

- **Forward:** `npm run db:migrate` (`prisma migrate deploy`).
- **Rollback** (fresh environments only, since it deletes profile data):

  ```sql
  DROP TRIGGER profile_photos_delete_media ON profile_photos;
  DROP FUNCTION delete_profile_photo_media();
  DROP TABLE profile_photos, profile_prompt_answers, profile_interests, interests, profiles, media_objects;
  DROP TYPE "PhotoModerationStatus", "InterestCategory", "OccupationCategory", "ProfileVisibility";
  DELETE FROM _prisma_migrations WHERE migration_name = '20261203000000_profiles';
  ```

  In production, take a backup first (TRD §15).

- **Seed data:** the interest seed uses `gen_random_uuid()`, which is built into PostgreSQL 13+.
- **Prisma and hand-written SQL:** Prisma doesn't model CHECK constraints or triggers and leaves them untouched in future diffs. Keep them when editing migrations by hand.

## Not added (later phases)

- Lifestyle and housing preferences (Phase 4+).
- User modes or roles.
- Age or age band (D10, still open).
- Gender.
- Locality.
- Verification records.
- Block relationships.

The profile table is ready for related tables to reference `profiles.id`.
