# Phase 12 — Database changes

Two migrations, applied in order:

1. `20261212000000_verification_notification_types` adds nine `NotificationType` values. PostgreSQL
   can't use a new enum value in the same transaction that adds it, so these are in their own
   migration.
2. `20261212000100_verification` adds the tables below, their constraints and triggers, and widens
   the notification CHECK and recipient trigger to cover the new types.

## Tables

| Table                         | Holds                                                                                                                                                                                                                                                         | Personal data                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `email_verification_tokens`   | One pending email link per account: SHA-256 of the token, the address it was sent to, created and expiry times. Deleted when used, replaced, or when the account is deleted                                                                                   | The address, which is the account's own. Never the token                                                                 |
| `verifications`               | One row per check: `type` (PHONE, IDENTITY, PROPERTY), the person it's about, the listing (PROPERTY), `status`, provider name and reference (IDENTITY), `phone_e164` (PHONE), dates, reviewer, a reviewer's note (PROPERTY declined) and a short failure code | Phone number while in progress or verified. **No documents, document numbers, Aadhaar data, OTPs or provider responses** |
| `verification_consents`       | Each consent: who, which check (and listing), the version of the text agreed to, when, and when withdrawn                                                                                                                                                     | None beyond the account id                                                                                               |
| `verification_audit_events`   | Every status change: actor kind (USER, REVIEWER, PROVIDER, SYSTEM), actor id, action, from and to status, short code, time                                                                                                                                    | None beyond account ids                                                                                                  |
| `verification_webhook_events` | `(provider, event_id)` of each provider webhook already applied, for replay protection                                                                                                                                                                        | None                                                                                                                     |
| `phone_otp_challenges`        | Each code sent: account, number, **HMAC of the code** (keyed by `VERIFICATION_SECRET`, salted with the challenge id), wrong tries, created, expires, closed                                                                                                   | The number. Never the code                                                                                               |
| `user_roles`                  | Staff roles: `(user_id, role)`. Only `VERIFICATION_REVIEWER` exists                                                                                                                                                                                           | None                                                                                                                     |

## Integrity rules in the database

- `verifications_subject_chk`: a listing only on PROPERTY checks, and always on them.
- `verifications_phone_chk`: a number only on PHONE checks, always `^\+91[6-9]\d{9}$`. A VERIFIED
  phone check must have one.
- `verifications_verified_chk`: VERIFIED needs `verified_at`.
- `verifications_reviewer_chk`: the reviewer is never the person the check is about.
- Unique: one PHONE and one IDENTITY check per person, and one PROPERTY check per listing.
- Unique: a number can be **verified** on only one account (`verifications_verified_phone_key`,
  partial on `status = 'VERIFIED'`).
- Unique: `(provider, provider_reference)`.
- Trigger `verification_listing_owner_check`: a listing review, and a consent to one, belong to
  the listing's owner.
- OTP and token rows: expiry after creation, and attempts ≥ 0.
- `notifications_target_chk`, recreated:
  - the five account notices (`EMAIL_VERIFIED`, `PHONE_VERIFIED`, `IDENTITY_*`) have **no**
    target;
  - the four `LISTING_VERIFICATION_*` / `LISTING_VERIFIED` notices have only `listing_id`.
- `notification_recipient_check()`, replaced: as in Phase 11, plus a notification with no target
  is allowed. The CHECK above limits that to the account notices.

Deleting an account deletes all of these rows by cascade. A reviewer's id on a decided review
becomes `NULL` (`ON DELETE SET NULL`). The audit event keeps the action without the id.

## Retention (proposed, D154 — needs legal review)

| Data                      | Kept                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Email tokens              | Until used, replaced or the account is deleted. Expired ones are useless (24 h) but stay until replaced. A periodic clean-up is suggested |
| OTP challenges            | Until the account is deleted. **Suggested:** delete after 30 days. They are needed for the 24-hour per-number cap only                    |
| Verification rows         | While the account or listing exists. A cancelled phone check keeps no number                                                              |
| Consents and audit events | While the account exists, as the record of what was agreed and decided                                                                    |
| Webhook event ids         | Until cleaned up. **Suggested:** 30 days (`received_at` is indexed)                                                                       |

No time-based clean-up job exists yet.

## Rollback

Take a backup first. Rolling back deletes every verification record. Email confirmations
(`users.email_verified_at`) are untouched. Run in one transaction, newest migration first:

```sql
BEGIN;
-- 20261212000100_verification
DELETE FROM "notifications" WHERE "type" IN ('EMAIL_VERIFIED','PHONE_VERIFIED','IDENTITY_VERIFIED',
  'IDENTITY_NOT_VERIFIED','IDENTITY_EXPIRED','LISTING_VERIFICATION_SUBMITTED','LISTING_VERIFIED',
  'LISTING_VERIFICATION_DECLINED','LISTING_VERIFICATION_EXPIRED');
DROP TABLE "verification_audit_events", "verification_consents", "verification_webhook_events",
  "phone_otp_challenges", "email_verification_tokens", "user_roles", "verifications";
DROP FUNCTION IF EXISTS "verification_listing_owner_check"() CASCADE;
DROP TYPE "VerificationType", "VerificationStatus", "VerificationActor", "UserRole";
-- Restore the Phase 11 notification CHECK and recipient trigger function: re-run their
-- definitions from prisma/migrations/<phase 11 notifications migration>/migration.sql.
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN
  ('20261212000100_verification', '20261212000000_verification_notification_types');
COMMIT;
```

PostgreSQL can't drop enum values. The nine `NotificationType` values from the first migration
stay, unused, after a rollback. Removing them would mean recreating the type. That is harmless to
leave, and re-applying the migration later then fails on `ADD VALUE`. Either edit the first
migration to `ADD VALUE IF NOT EXISTS` before re-applying, or recreate the type.
