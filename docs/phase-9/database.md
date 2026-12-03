# Phase 9: database changes

Migration: `prisma/migrations/20261209000000_listing_inquiries/migration.sql`. **Additive only.** No existing table, column or constraint changes, so Phase 8 code keeps working against the new schema.

An inquiry is its own record. It is not stored as a like, match or saved listing, and it creates none of them.

## New enum

| Enum            | Values                                                             |
| --------------- | ------------------------------------------------------------------ |
| `InquiryStatus` | `PENDING`, `VIEWED`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `CLOSED` |

## New table: `listing_inquiries`

| Column              | Type                  | Notes                                                                   |
| ------------------- | --------------------- | ----------------------------------------------------------------------- |
| `id`                | uuid PK               | The inquiry id used in URLs and the API                                 |
| `listing_id`        | uuid → `listings`     | `ON DELETE CASCADE`                                                     |
| `requester_user_id` | uuid → `users`        | The sender. `ON DELETE CASCADE`                                         |
| `status`            | `InquiryStatus`       | `PENDING` by default                                                    |
| `message`           | varchar(500), null    | The optional introduction, normalised and content-checked on the server |
| `created_at`        | timestamptz           | When it was sent                                                        |
| `viewed_at`         | timestamptz, nullable | When the owner first opened it (also set by accept or decline)          |
| `responded_at`      | timestamptz, nullable | When the owner accepted or declined it                                  |
| `withdrawn_at`      | timestamptz, nullable | When the sender withdrew it                                             |
| `closed_at`         | timestamptz, nullable | When the owner closed it                                                |
| `updated_at`        | timestamptz           |                                                                         |

### No recipient column

The recipient is always the listing's owner. The service reads `listings.owner_user_id` on every request; the client never sends it (D103).

Storing it again would add a second copy that could disagree with the listing. Listing ownership never changes: no code path updates `owner_user_id`.

"Inquiries received" therefore joins through `listings` (`listing.owner_user_id = me`), using the existing `listings (owner_user_id, status)` index and the new `(listing_id, created_at)` index.

### No `moderation_state` column

The TRD lists `moderation_state`. It isn't added (D112): messages are checked when they are written, and there is no moderation tooling until Phase 15. A nullable column can be added when reporting arrives.

### Constraints

| Constraint                              | Rule                                                                                                       | Why                                                                                                   |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `listing_inquiries_one_active_key`      | **Partial** `UNIQUE (requester_user_id, listing_id) WHERE status IN ('PENDING','VIEWED','ACCEPTED')`       | One active inquiry per person per listing, even under concurrent sends. Finished ones stay as history |
| `listing_inquiries_status_chk`          | Each status has exactly its timestamps (see below)                                                         | The status can't contradict the timestamps                                                            |
| `listing_inquiries_message_chk`         | `message IS NULL OR char_length(btrim(message)) BETWEEN 1 AND 500`                                         | Never blank, never over the limit                                                                     |
| `listing_inquiries_not_own_listing_trg` | `BEFORE INSERT OR UPDATE OF listing_id, requester_user_id`: refuses a row whose requester owns the listing | A CHECK can't look at `listings`; the service checks first, this is the backstop                      |

Status and timestamps (`listing_inquiries_status_chk`):

| Status      | `viewed_at` | `responded_at` | `withdrawn_at` | `closed_at` |
| ----------- | ----------- | -------------- | -------------- | ----------- |
| `PENDING`   | null        | null           | null           | null        |
| `VIEWED`    | set         | null           | null           | null        |
| `ACCEPTED`  | set         | set            | null           | null        |
| `DECLINED`  | set         | set            | null           | null        |
| `WITHDRAWN` | either      | null           | set            | null        |
| `CLOSED`    | set         | set            | null           | set         |

Prisma can't declare partial indexes, CHECKs or triggers, so they live only in the migration SQL. They are noted on the model in `schema.prisma`, as the Phase 6 CHECKs are.

### Indexes

| Index                                                | Used by                                                                            |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `listing_inquiries_requester_user_id_created_at_idx` | "Sent" (newest first), the daily cap, a person's history for one listing; cascades |
| `listing_inquiries_listing_id_created_at_idx`        | "Received" (through the owner's listings, newest first); cascades from `listings`  |
| `listing_inquiries_one_active_key` (partial, unique) | "Is there an active inquiry?" on the room page and when sending                    |

## Concurrency

- **Sending** runs in a transaction under a transaction-scoped advisory lock on the pair: `pg_advisory_xact_lock(hashtextextended('inquiry:<requester>:<listing>', 0))`. Inside it: the listing is active and not the sender's own; there's no active inquiry; the history allows another (D104); the daily cap. Two simultaneous sends from the same person are serialized, so the second gets 409 `INQUIRY_EXISTS`. The partial unique index is the backstop.
- **Status changes** are one conditional update: `UPDATE … WHERE id = $1 AND status = <the status that was checked>`. If someone else changed it in between (for example accept and withdraw at the same moment), nothing is written and the request gets 409. Exactly one of two racing changes wins; an integration test covers this.

## Rollback

Run this inside a transaction against the target database, then deploy the Phase 8 code:

```sql
BEGIN;
DROP TABLE IF EXISTS listing_inquiries;
DROP FUNCTION IF EXISTS listing_inquiries_not_own_listing();
DROP TYPE IF EXISTS "InquiryStatus";
DELETE FROM _prisma_migrations WHERE migration_name = '20261209000000_listing_inquiries';
COMMIT;
```

Rolling back **deletes every inquiry**. No other data is affected: listings, accounts, likes, matches and saved listings stay. Re-deploying recreates an empty table.

**Verification:** see the completion report, section 5.
