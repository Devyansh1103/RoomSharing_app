# Phase 10: messaging database

Migration `prisma/migrations/20261210000000_messaging/migration.sql`. It is **additive only**: three new tables and one trigger function. No existing table, column or constraint changes.

## Tables

### `conversations`: one per match, created on first use

| Column             | Type           | Notes                                                                              |
| ------------------ | -------------- | ---------------------------------------------------------------------------------- |
| `id`               | uuid PK        |                                                                                    |
| `match_id`         | uuid, unique   | FK → `matches.id`, `ON DELETE CASCADE`. **Unique: one conversation per match**     |
| `created_at`       | timestamptz(3) |                                                                                    |
| `last_activity_at` | timestamptz(3) | The newest message's time (or `created_at`); orders the list. CHECK ≥ `created_at` |
| `updated_at`       | timestamptz(3) |                                                                                    |

The participants aren't stored. They are the match's `user_low_id` and `user_high_id`, so they can never disagree with the match (D115). Whether a conversation is open, ended or paused is also derived, from the match's status and both people's account and profile (D116), not stored.

### `messages`

| Column            | Type           | Notes                                                                                 |
| ----------------- | -------------- | ------------------------------------------------------------------------------------- |
| `id`              | uuid PK        |                                                                                       |
| `conversation_id` | uuid           | FK → `conversations.id`, `ON DELETE CASCADE`                                          |
| `sender_user_id`  | uuid           | FK → `users.id`, `ON DELETE CASCADE`. Must be one of the match's two people (trigger) |
| `client_id`       | uuid           | The sender's idempotency key                                                          |
| `body`            | varchar(2000)  | CHECK `char_length(btrim(body)) BETWEEN 1 AND 2000`                                   |
| `created_at`      | timestamptz(3) |                                                                                       |

Indexes:

- unique `(conversation_id, sender_user_id, client_id)`: a retried send can't create a second copy;
- `(conversation_id, created_at)`: history pages and the last-message preview;
- `(sender_user_id)`: account deletion and the foreign key.

There is no edit or delete column: messages can't be edited or deleted in this phase (D125).

### `conversation_reads`: read positions

| Column            | Type           | Notes                                                              |
| ----------------- | -------------- | ------------------------------------------------------------------ |
| `conversation_id` | uuid           | PK part; FK → `conversations.id`, cascade                          |
| `user_id`         | uuid           | PK part; FK → `users.id`, cascade. Must be a participant (trigger) |
| `last_read_at`    | timestamptz(3) | Everything up to here has been read                                |

One row per person per conversation, rather than one per message. It only moves forward: `INSERT … ON CONFLICT DO UPDATE … WHERE last_read_at < EXCLUDED.last_read_at`. Unread count = messages from the other person with `created_at > last_read_at`. Sending a message moves your own position to that message, so replying counts as having read what came before. Index `(user_id)` serves the total unread count.

## Constraints in the database

| Rule                                                | Enforced by                                                                       |
| --------------------------------------------------- | --------------------------------------------------------------------------------- |
| One conversation per match                          | unique `conversations.match_id`                                                   |
| A sender or reader is one of the match's two people | trigger `conversation_participant_check()` on `messages` and `conversation_reads` |
| No blank or oversized message                       | `messages_body_chk`                                                               |
| No duplicate message from a retry                   | unique `(conversation_id, sender_user_id, client_id)`                             |
| Activity time never before creation                 | `conversations_activity_chk`                                                      |

The service checks all of these first. The database is the backstop.

What the database does **not** enforce: that the match is still active when a message is written. That is checked in the send transaction, under a `FOR SHARE` lock on the match row, because the history must stay valid after an unmatch.

## Retention and deletion (assumptions, not legal advice)

- Messages are kept **while both accounts and the match exist**. An unmatch keeps them (read-only by default, D117). Re-matching reopens the same history.
- **Deleting an account** deletes, by cascade, that person's matches, and with them the conversations, **both people's** messages in those conversations, and the read positions.
- There is no time-based expiry, export or per-message deletion yet.
- How long messages should be kept, and whether the other person keeps a copy after an account deletion, are **product, legal and privacy decisions to confirm before launch** (D126). This document makes no claim that the current behaviour meets any particular law.
- Message text never appears in application logs. Logs record only event names and ids (`messaging.conversation_created`, `messaging.message_sent`).

## Rollback

Run this inside a transaction against the target database, then deploy the Phase 9 code:

```sql
BEGIN;
DROP TABLE IF EXISTS conversation_reads;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS conversations;
DROP FUNCTION IF EXISTS conversation_participant_check();
DELETE FROM _prisma_migrations WHERE migration_name = '20261210000000_messaging';
COMMIT;
```

Rolling back **deletes every conversation, message and read position**. No other data is affected: accounts, profiles, likes, matches, listings and inquiries stay. Re-deploying recreates empty tables.

**Verification:** see the completion report, section 5.
