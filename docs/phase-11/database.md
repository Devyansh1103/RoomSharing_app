# Phase 11: notifications database

Migration `prisma/migrations/20261211000000_notifications/migration.sql`. It is **additive only**: three enums, four new tables and two trigger functions. No existing table, column or constraint changes.

## Tables

### `notifications`: the in-app record (the source of truth)

| Column            | Type                 | Notes                                                                                                              |
| ----------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `id`              | uuid PK              |                                                                                                                    |
| `user_id`         | uuid                 | The recipient. FK → `users.id`, cascade                                                                            |
| `type`            | `NotificationType`   | `MATCH_CREATED`, `NEW_MESSAGE`, `INQUIRY_RECEIVED/ACCEPTED/DECLINED/WITHDRAWN/CLOSED`, `LISTING_APPROVED/REJECTED` |
| `match_id`        | uuid, null           | FK → `matches.id`, cascade                                                                                         |
| `conversation_id` | uuid, null           | FK → `conversations.id`, cascade                                                                                   |
| `inquiry_id`      | uuid, null           | FK → `listing_inquiries.id`, cascade                                                                               |
| `listing_id`      | uuid, null           | FK → `listings.id`, cascade                                                                                        |
| `dedupe_key`      | varchar(120)         | Unique per user: the same event can't notify the same person twice                                                 |
| `item_count`      | int, default 1       | `NEW_MESSAGE`: how many messages it stands for. CHECK ≥ 1                                                          |
| `created_at`      | timestamptz(3)       |                                                                                                                    |
| `event_at`        | timestamptz(3)       | When the latest event it stands for happened. Orders the list                                                      |
| `read_at`         | timestamptz(3), null | Null = unread. CHECK ≥ `created_at`                                                                                |

**What is not stored: any text.** No title, body, name, listing title, message text or URL. They are worked out when the notification is read (see the [API](api.md#notification-object)), so they follow the current privacy state of the people and listings involved, and a notification can't leak something that has since been hidden. The link is built from the type and the target id.

Indexes:

- `(user_id, event_at DESC, id DESC)`: the list (keyset paging);
- unique `(user_id, dedupe_key)`: idempotency;
- partial unique `notifications_unread_message_key (user_id, conversation_id) WHERE type = 'NEW_MESSAGE' AND read_at IS NULL`: **at most one unread message notification per person per conversation**. A new message updates it (`item_count + 1`, `event_at`) with `INSERT … ON CONFLICT … DO UPDATE`, instead of adding another row;
- partial `notifications_unread_idx (user_id) WHERE read_at IS NULL`: the unread count;
- one index per target column, for the foreign keys and cascades.

Dedupe keys: `match:<matchId>:<matchedAt ms>` (so a re-match after an unmatch is news again), `inquiry:<id>:received|accept|decline|withdraw|close`, `listing-status:<statusChangeId>`, `message:<messageId>` (the first message of a group).

### `notification_preferences`: one row per person, created on first change

| Column                     | Type           | Default | Notes                                                        |
| -------------------------- | -------------- | ------- | ------------------------------------------------------------ |
| `user_id`                  | uuid PK        |         | FK → `users.id`, cascade                                     |
| `matches`                  | boolean        | true    | Topic switches. Off = no notification at all, on any channel |
| `messages`                 | boolean        | true    |                                                              |
| `inquiries`                | boolean        | true    |                                                              |
| `listings`                 | boolean        | true    |                                                              |
| `email_enabled`            | boolean        | false   | Email copies. Off unless the person turns it on              |
| `created_at`, `updated_at` | timestamptz(3) |         |                                                              |

No row means the defaults. Browser push has no column: it is on for a browser when that browser has a row in `push_subscriptions`.

### `push_subscriptions`: browsers that turned push on

| Column                     | Type                  | Notes                                                                                         |
| -------------------------- | --------------------- | --------------------------------------------------------------------------------------------- |
| `id`                       | uuid PK               |                                                                                               |
| `user_id`                  | uuid                  | FK → `users.id`, cascade                                                                      |
| `session_id`               | uuid                  | FK → `sessions.id`, **cascade**: signing out removes the browser's subscription               |
| `endpoint`                 | varchar(1024), unique | The push service URL. CHECK `LIKE 'https://%'`; the API also allowlists the host              |
| `p256dh`                   | varchar(128)          | The browser's public encryption key                                                           |
| `auth`                     | varchar(64)           | The browser's auth secret                                                                     |
| `created_at`, `updated_at` | timestamptz(3)        |                                                                                               |
| `last_used_at`             | timestamptz(3), null  | Last successful send                                                                          |
| `failure_count`            | int                   | Consecutive failures; the row is deleted after 5, or at once on 404/410 from the push service |

The endpoint and keys are treated like credentials: they are never returned by the API or logged. Trigger `push_subscription_session_check()` makes sure `user_id` is the session's user.

### `notification_deliveries`: the outbox for email and push

| Column                     | Type                  | Notes                                                                                                          |
| -------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `id`                       | uuid PK               | Also the idempotency key given to the email provider                                                           |
| `notification_id`          | uuid                  | FK → `notifications.id`, cascade                                                                               |
| `channel`                  | `NotificationChannel` | `EMAIL` or `PUSH`. Unique `(notification_id, channel)`                                                         |
| `status`                   | `DeliveryStatus`      | `PENDING` → `SENT`, `FAILED` or `SKIPPED`                                                                      |
| `attempts`                 | int                   | CHECK ≥ 0                                                                                                      |
| `next_attempt_at`          | timestamptz(3)        | When it is due. Also the lease while an attempt runs (claimed rows are pushed 2 minutes ahead)                 |
| `last_attempt_at`          | timestamptz(3), null  |                                                                                                                |
| `delivered_at`             | timestamptz(3), null  | When the provider **accepted** it. Not proof that it reached the person                                        |
| `failure_code`             | varchar(40), null     | A short code (`provider-unavailable`, `already-read`, `preference-off`, `no-device`…), never raw provider text |
| `provider_message_id`      | varchar(200), null    |                                                                                                                |
| `created_at`, `updated_at` | timestamptz(3)        |                                                                                                                |

Rows are written **in the same transaction** as the notification, so a notification and its pending copies either both exist or neither does. Index `notification_deliveries_due_idx (next_attempt_at) WHERE status = 'PENDING'` serves the worker.

The worker claims due rows with `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)`, so several app instances can run it without sending anything twice. Temporary failures are retried after 1 min, 5 min, 30 min and 2 h, then marked `FAILED` (5 attempts in all). Before each attempt it checks again and **skips** (`SKIPPED`) when: the notification was read meanwhile, the topic or email was turned off, the account is no longer active, the channel isn't configured, or no browser is registered. A failure never touches the notification itself.

## Constraints in the database

| Rule                                                                                                                            | Enforced by                                              |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Each type points at exactly its kind of target                                                                                  | `notifications_target_chk`                               |
| The recipient is a party to the target (match person, conversation participant, inquiry sender or listing owner, listing owner) | trigger `notification_recipient_check()`                 |
| The same event notifies a person once                                                                                           | unique `(user_id, dedupe_key)`                           |
| One unread message notification per conversation per person                                                                     | partial unique `notifications_unread_message_key`        |
| Positive counts; read after created                                                                                             | `notifications_item_count_chk`, `notifications_read_chk` |
| One copy per channel per notification                                                                                           | unique `(notification_id, channel)`                      |
| A push subscription belongs to its session's account                                                                            | trigger `push_subscription_session_check()`              |
| Push endpoints are https                                                                                                        | `push_subscriptions_endpoint_chk`                        |

The services check all of these first. The database is the backstop (covered by integration tests).

## Retention

- **Notifications** are kept until what they are about is deleted (cascade: match, conversation, inquiry, listing, or the account). There is **no time-based clean-up yet**. A suggested policy, for product and legal review: delete read notifications after 90 days and unread ones after 1 year. The list is paged, so the size only matters for storage.
- **Deliveries** are kept with their notification. Suggested: delete `SENT`, `SKIPPED` and `FAILED` rows after 30 days.
- **Push subscriptions** go when the session ends (sign-out, expiry, revocation), when the push service says they are gone, after 5 consecutive failures, or when the person turns push off.
- Deleting an account deletes all of the above by cascade.

None of these is a legal claim. The suggested clean-ups aren't implemented.

## Rollback

The migration is additive, so rolling back loses only notification data (records, preferences, push registrations and the outbox). Stop the app first, so no worker is writing. Then run:

```sql
BEGIN;
DROP TRIGGER IF EXISTS "push_subscriptions_session_trg" ON "push_subscriptions";
DROP TRIGGER IF EXISTS "notifications_recipient_trg" ON "notifications";
DROP FUNCTION IF EXISTS "push_subscription_session_check"();
DROP FUNCTION IF EXISTS "notification_recipient_check"();
DROP TABLE IF EXISTS "notification_deliveries";
DROP TABLE IF EXISTS "push_subscriptions";
DROP TABLE IF EXISTS "notification_preferences";
DROP TABLE IF EXISTS "notifications";
DROP TYPE IF EXISTS "DeliveryStatus";
DROP TYPE IF EXISTS "NotificationChannel";
DROP TYPE IF EXISTS "NotificationType";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261211000000_notifications';
COMMIT;
```

Then deploy the Phase 10 code. Phase 10 code never reads these tables, so it is also safe to roll back the code alone and leave the tables in place.

The development moderation script (`scripts/dev-moderate-listing.mjs`) now also writes a `LISTING_APPROVED`/`LISTING_REJECTED` notification. With the tables dropped, use the Phase 10 version of the script.
