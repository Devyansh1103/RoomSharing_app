-- Phase 12, part 1 of 2: notification types for verification. A separate migration because
-- PostgreSQL can't use a new enum value in the transaction that adds it, and part 2's CHECK and
-- trigger use them. Rollback: docs/phase-12/database.md.
ALTER TYPE "NotificationType" ADD VALUE 'EMAIL_VERIFIED';
ALTER TYPE "NotificationType" ADD VALUE 'PHONE_VERIFIED';
ALTER TYPE "NotificationType" ADD VALUE 'IDENTITY_VERIFIED';
ALTER TYPE "NotificationType" ADD VALUE 'IDENTITY_NOT_VERIFIED';
ALTER TYPE "NotificationType" ADD VALUE 'IDENTITY_EXPIRED';
ALTER TYPE "NotificationType" ADD VALUE 'LISTING_VERIFICATION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE 'LISTING_VERIFIED';
ALTER TYPE "NotificationType" ADD VALUE 'LISTING_VERIFICATION_DECLINED';
ALTER TYPE "NotificationType" ADD VALUE 'LISTING_VERIFICATION_EXPIRED';
