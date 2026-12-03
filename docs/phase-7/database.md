# Phase 7: database changes

Migration: `prisma/migrations/20261207000000_discovery/migration.sql`. **Additive only.** No existing table, column or constraint changes, so code from Phase 6 keeps working against the new schema.

## New enum

| Enum             | Values         |
| ---------------- | -------------- |
| `RoommateAction` | `LIKE`, `PASS` |

## New tables

### `roommate_discovery_actions`

One row per (actor, target) pair: the actor's **current** decision about another member. It only records interest. No match, conversation or notification is created (that's Phase 8 and later).

| Column           | Type             | Notes                                               |
| ---------------- | ---------------- | --------------------------------------------------- |
| `id`             | uuid PK          |                                                     |
| `actor_user_id`  | uuid → `users`   | Who decided. `ON DELETE CASCADE`                    |
| `target_user_id` | uuid → `users`   | Who it's about. `ON DELETE CASCADE`                 |
| `action`         | `RoommateAction` | Latest decision; changing it replaces the old value |
| `created_at`     | timestamptz      |                                                     |
| `updated_at`     | timestamptz      | Time of the latest decision                         |

Constraints and indexes:

- `UNIQUE (actor_user_id, target_user_id)` stops duplicates, including under concurrent requests.
- `CHECK (actor_user_id <> target_user_id)` (`roommate_discovery_actions_not_self_chk`) means nobody can act on themselves.
- `(target_user_id, action)` supports the feed's "not yet decided" filter and Phase 8's "who liked me" / mutual-like lookup.

The rows are keyed on **accounts**, not profiles. If someone deletes and later recreates their profile, earlier decisions still apply, and Phase 8 can match on accounts.

### `saved_listings`

A bookmark. It is **not** a roommate like or a match.

| Column       | Type              | Notes                   |
| ------------ | ----------------- | ----------------------- |
| `user_id`    | uuid → `users`    | `ON DELETE CASCADE`     |
| `listing_id` | uuid → `listings` | `ON DELETE CASCADE`     |
| `created_at` | timestamptz       | Order of the saved list |

- The primary key `(user_id, listing_id)` stops duplicates.
- `(user_id, created_at)` serves the saved list and its keyset paging.
- `(listing_id)` serves cascades and future "how many saves" counts.

A saved row stays when the listing is paused, archived or rejected. The saved list then shows "No longer available" without any details, and the room reappears if it's listed again. The listing's owner can't see who saved it.

## New indexes on `listings`

| Index                              | Used by                                |
| ---------------------------------- | -------------------------------------- |
| `listings_status_published_at_idx` | Room discovery, "Newest listings" sort |
| `listings_status_rent_minor_idx`   | Rent sorts and rent range filters      |
| `listings_locality_key_idx`        | Area filter                            |

These sit alongside Phase 6's `(status, region, city)` index. Roommate discovery uses existing Phase 3–5 indexes (`profiles.visibility`, housing preference and settings keys).

## Rollback

Run inside a transaction against the target database, then deploy the Phase 6 code:

```sql
BEGIN;
DROP TABLE IF EXISTS saved_listings;
DROP TABLE IF EXISTS roommate_discovery_actions;
DROP TYPE IF EXISTS "RoommateAction";
DROP INDEX IF EXISTS listings_status_published_at_idx;
DROP INDEX IF EXISTS listings_status_rent_minor_idx;
DROP INDEX IF EXISTS listings_locality_key_idx;
DELETE FROM _prisma_migrations WHERE migration_name = '20261207000000_discovery';
COMMIT;
```

Rolling back **deletes every like, pass and saved listing**. No other data is affected.

**Verification:** see the completion report, section 10.
