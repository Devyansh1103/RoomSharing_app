# Phase 8: database changes

Migration: `prisma/migrations/20261208000000_matches/migration.sql`. **Additive only.** No existing table, column or constraint changes, so Phase 7 code keeps working against the new schema.

Likes and passes are not duplicated: matching reads the Phase 7 `roommate_discovery_actions` rows. The new table only records that a pair **is** (or was) matched.

## New enum

| Enum          | Values                |
| ------------- | --------------------- |
| `MatchStatus` | `ACTIVE`, `UNMATCHED` |

## New table: `matches`

One row per pair of accounts, ever. Unmatching keeps the row, and matching again re-activates the same row.

| Column                 | Type                     | Notes                                                                       |
| ---------------------- | ------------------------ | --------------------------------------------------------------------------- |
| `id`                   | uuid PK                  | The match id used in URLs and the API                                       |
| `user_low_id`          | uuid → `users`           | The smaller of the two account ids. `ON DELETE CASCADE`                     |
| `user_high_id`         | uuid → `users`           | The larger of the two. `ON DELETE CASCADE`                                  |
| `status`               | `MatchStatus`            | `ACTIVE` by default                                                         |
| `created_at`           | timestamptz              | When the pair first matched                                                 |
| `matched_at`           | timestamptz              | When the current match started (reset when an unmatched pair matches again) |
| `unmatched_at`         | timestamptz, nullable    | When it was ended                                                           |
| `unmatched_by_user_id` | uuid → `users`, nullable | Which of the two ended it. `ON DELETE SET NULL`                             |
| `updated_at`           | timestamptz              |                                                                             |

**No compatibility score is stored.** It is computed when read, from both people's current answers, and is tagged with an algorithm version (`compat-v1`). That way it is always current, identical for both people, and can't go stale when someone edits their preferences or changes what they share.

### Constraints

| Constraint                             | Rule                                                                | Why                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `matches_user_low_id_user_high_id_key` | `UNIQUE (user_low_id, user_high_id)`                                | One row per pair, even under concurrent likes                                                   |
| `matches_pair_order_chk`               | `user_low_id < user_high_id`                                        | Canonical order, so (A, B) and (B, A) can't both exist. Also makes matching yourself impossible |
| `matches_status_chk`                   | `ACTIVE` ⇒ no unmatch time or person; `UNMATCHED` ⇒ an unmatch time | The status can't contradict the timestamps                                                      |
| `matches_matched_after_created_chk`    | `matched_at >= created_at`                                          |                                                                                                 |

`unmatched_by_user_id` may be null on an `UNMATCHED` row only if that account was deleted. In practice deleting either member deletes the row anyway, through the cascade.

### Indexes

| Index                                        | Used by                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| `matches_user_low_id_status_matched_at_idx`  | "My matches" (newest first), when the viewer is the low side; cascades |
| `matches_user_high_id_status_matched_at_idx` | The same, when the viewer is the high side; cascades                   |
| `matches_user_low_id_user_high_id_key`       | Pair lookup when a like arrives                                        |

The mutual-like check uses the existing Phase 7 unique index on `roommate_discovery_actions (actor_user_id, target_user_id)`.

## Backfill

Likes recorded under Phase 7 never created matches. People you've liked also leave your discovery feed, so without a backfill, a pair that already liked each other would never match.

The migration therefore inserts a match for every pair that has **two LIKE rows**, where **both** are matchable under the same rule the app applies to a new like:

- the account is active;
- the profile is Discoverable or Limited;
- the person has housing preferences.

It uses `ON CONFLICT DO NOTHING`, so it can be re-run safely.

The backfill is tested in two places:

- an integration test runs the exact SQL between the `BEGIN backfill` / `END backfill` markers against seeded likes;
- the rollback check re-deploys the migration over existing likes (see the completion report).

## Concurrency

Every request that can change whether a pair is matched first takes a transaction-scoped advisory lock on the pair: `pg_advisory_xact_lock(hashtextextended('match:<low>:<high>', 0))`. These requests are:

- like or pass;
- undoing a like or pass;
- unmatching.

Two people liking each other at the same moment are therefore serialized, and the second request always sees the first like. The unique pair constraint is the backstop.

## Rollback

Run this inside a transaction against the target database, then deploy the Phase 7 code:

```sql
BEGIN;
DROP TABLE IF EXISTS matches;
DROP TYPE IF EXISTS "MatchStatus";
DELETE FROM _prisma_migrations WHERE migration_name = '20261208000000_matches';
COMMIT;
```

Rolling back **deletes every match and unmatch record**. Likes and passes stay, including the passes created by unmatching. No other data is affected. Re-deploying recreates matches from mutual likes through the backfill. Pairs where someone unmatched don't come back, because the unmatching person's like became a pass.

**Verification:** see the completion report, section 4.
