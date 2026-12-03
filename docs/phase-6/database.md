# Database (Phase 6)

Migration **`20261206000000_listings`** ([SQL](../../prisma/migrations/20261206000000_listings/migration.sql)):

- 2 enum types (`ListingStatus`, `ListingActor`), 5 tables, 2 unique indexes, 3 other indexes, 5 foreign keys and **54 CHECK constraints**;
- one trigger (`listing_photos_delete_media`) that reuses the Phase 3 function `delete_profile_photo_media()`;
- one change to an existing object: `housing_amenity_chk` is dropped and re-created with `GEYSER` added (D63). Existing rows stay valid. Nothing else is altered.

The DDL comes from `prisma migrate diff` (Phase 5 schema → Phase 6 schema); the CHECK constraints from `node scripts/generate-listing-sql.mts --sql`, which reads the same catalog as the Zod schemas.

## Schema

```
users 1 ── * listings                         (owner_user_id, ON DELETE CASCADE)       (D55)
listings 1 ── * listing_amenities             (PK listing_id + amenity)
listings 1 ── * listing_rules                 (PK listing_id + rule_key; value)
listings 1 ── 0..12 listing_photos            (UNIQUE listing_id + position; UNIQUE storage_key)
listings 1 ── * listing_status_changes        (append-only history)                     (D69)
listing_photos ── media_objects               (bytes, by storage_key; deleted by trigger)
```

| Table                    | Purpose / notable columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listings`               | One row per listing. `owner_user_id`, `status` (`ListingStatus`, default `DRAFT`), `version`, `listing_type`, `provider_role`, `title` (80), `description` (1500), `country_code` (`IN`), `region`, `city`, `locality` + `locality_key` (same normalization as Phase 5), `landmark`, `currency` (`INR`), `rent_minor`, `rent_basis`, `payment_frequency`, `rent_negotiable`, `deposit_minor`, `maintenance` + `maintenance_minor`, `utilities`, `brokerage_minor`, `one_time_charges_minor`, `property_type`, `furnishing`, `bedrooms`, `bathrooms`, `floor`, `max_occupants`, `current_occupants`, `available_rooms`, `room_capacity`, `available_beds`, `suitable_for[]`, `availability` + `available_from` (`date`), `minimum_stay_months`, `lease_duration`, `notice_period_days`, and the lifecycle columns (`authority_confirmed_at`, `submitted_at`, `published_at`, `paused_at`, `archived_at`, `rejected_at`, `rejection_reason`, `availability_confirmed_at`, `status_changed_at`), timestamps. **No address or coordinate columns** (D56) |
| `listing_amenities`      | `amenity` (listing amenity code). Rows, so discovery can join against Phase 5's `housing_amenity_preferences` on the same codes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `listing_rules`          | `rule_key` + `value`; one CHECK lists every valid pair, so an unknown rule (e.g. `religion`) can't be stored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `listing_photos`         | `position` (0 = cover), `category`, `storage_key`, `content_type`, `width`, `height`, `byte_size`, `moderation_status` (Phase 3 `PhotoModerationStatus`, default `PENDING`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `listing_status_changes` | `from_status` (null for creation), `to_status`, `actor` (`OWNER` / `MODERATOR` / `SYSTEM`), `reason`, `created_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

**Indexes:** `listings (owner_user_id, status)` for "My listings"; `listings (status, region, city)` for discovery (Phase 7); `listing_status_changes (listing_id, created_at)`.

**Why this shape:** typed columns with CHECKs (database-level validation and plain predicates for discovery), rows for sets (amenities, rules), no JSON blobs, and listings kept separate from housing preferences — a listing states what a place _has_; preferences state what a person _wants_.

## Constraints

Generated from the catalog; see the [data dictionary](data-dictionary.md) for the values.

- **Vocabularies and ranges** on every coded or numeric column; money ≥ 0 and whole rupees; optional charges (`maintenance_minor`, brokerage, one-time) > 0 when present.
- **Type-specific columns**: `current_occupants` only for rooms, `available_rooms` only for private rooms, `room_capacity`/`available_beds` only for shared rooms; rooms are always `PER_PERSON`.
- **Cross-field**: rooms available ≤ bedrooms; beds ≤ room capacity; a maintenance amount only when `SEPARATE`; `available_from` only with `FROM_DATE`; `suitable_for` ⊆ the allowed list; `locality_key` is lower-case.
- **Completeness once submitted (D58)**: `listings_complete_when_submitted_chk` and `listings_details_complete_when_submitted_chk` require every submission field while the status is `PENDING_REVIEW`, `ACTIVE` or `PAUSED`; `listings_published_chk` requires `published_at` while active or paused.
- **Photos**: position ≥ 0 (the 12-photo cap and contiguous positions are enforced by the app under a row lock — the reorder briefly moves positions out of range), positive dimensions, known category.

Integration tests run 24 statements that bypass the app and check that each is rejected by a constraint.

## Concurrency and transactions

- Detail updates use **compare-and-swap** on `version` (and on the expected status), so a stale tab gets a 409 instead of overwriting.
- Lifecycle actions are conditional updates on the current status, in one transaction with their `listing_status_changes` row.
- Photo changes lock the listing row (`SELECT … FOR UPDATE`) so concurrent uploads can't exceed the limit or collide on positions.

## Missing values

| State                        | Storage                        | API                              |
| ---------------------------- | ------------------------------ | -------------------------------- |
| Detail not filled in yet     | `NULL` / empty array / no rows | `null` (or `[]` / `{}`)          |
| No deposit                   | `deposit_minor = 0`            | `0`                              |
| No brokerage / other charges | `NULL`                         | `null` (shown as "No brokerage") |
| House rule not stated        | no `listing_rules` row         | key absent; not shown publicly   |

## Rollback (fresh environments only; deletes all listings)

```sql
DELETE FROM media_objects WHERE key LIKE 'listing-photos/%';  -- DROP TABLE doesn't fire row triggers
DROP TABLE listing_status_changes, listing_photos, listing_rules, listing_amenities, listings;
DROP TYPE "ListingStatus", "ListingActor";
DELETE FROM housing_amenity_preferences WHERE amenity = 'GEYSER';
ALTER TABLE housing_amenity_preferences DROP CONSTRAINT housing_amenity_chk;
ALTER TABLE housing_amenity_preferences ADD CONSTRAINT housing_amenity_chk CHECK ("amenity" IN ('WIFI', 'WATER_SUPPLY', 'POWER_BACKUP', 'KITCHEN', 'WASHING_MACHINE', 'REFRIGERATOR', 'WATER_PURIFIER', 'BED', 'WARDROBE', 'STUDY_TABLE', 'AIR_CONDITIONING', 'ATTACHED_BATHROOM', 'BALCONY', 'LIFT', 'PARKING', 'SECURITY', 'CCTV', 'GYM', 'HOUSEKEEPING', 'COMMON_LOUNGE', 'PETS_ALLOWED', 'NEAR_PUBLIC_TRANSPORT'));
DELETE FROM _prisma_migrations WHERE migration_name = '20261206000000_listings';
```

Then revert the code to the Phase 5 commit (the app's catalog must match the constraint). In production, take a backup first (TRD §15).
