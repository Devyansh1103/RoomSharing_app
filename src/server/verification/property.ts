import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { CONSENT_VERSIONS } from "@/lib/verification/catalog";
import { effectiveStatus } from "@/lib/verification/states";
import type { ListingCheckView } from "@/lib/verification/types";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";
import {
  announceNotifications,
  createNotifications,
  type CreatedNotification,
} from "@/server/notifications/service";
import {
  auditDedupeKey,
  createCheck,
  transition,
  TransitionError,
  verificationRowSelect,
  type VerificationRow,
} from "./records";

/**
 * Listing review (Phase 12, D151): the "property" check. Separate from the owner's own checks.
 *
 * The owner asks for a review of a live listing (with a short attestation they're allowed to list
 * it); a reviewer with the VERIFICATION_REVIEWER role starts it and decides. What a reviewer
 * checks is the Proposed checklist in docs/phase-12 — the listing's own details for clarity and
 * consistency. It is NOT a check of ownership, legal title or the property's condition, and no
 * documents are collected (no approved policy for handling them exists). The badge says only
 * "Listing reviewed" and when.
 *
 * Editing a live listing ends the review (it was of the earlier version); a review also expires
 * after 12 months.
 */

type Tx = Prisma.TransactionClient;

const listingSelect = {
  id: true,
  title: true,
  status: true,
  ownerUserId: true,
  owner: { select: { emailVerifiedAt: true, status: true } },
  verifications: { where: { type: "PROPERTY" }, select: verificationRowSelect },
} satisfies Prisma.ListingSelect;

type ListingWithCheck = Prisma.ListingGetPayload<{ select: typeof listingSelect }>;

function blockedBy(listing: ListingWithCheck, now: Date): ListingCheckView["blockedBy"] {
  const row = listing.verifications[0];
  const status = row ? effectiveStatus(row, now) : "NOT_STARTED";
  if (status === "VERIFIED") return "verified";
  if (status === "PENDING" || status === "IN_REVIEW") return "in-progress";
  if (listing.status !== "ACTIVE") return "listing-not-live";
  if (!listing.owner.emailVerifiedAt) return "email-not-verified";
  return null;
}

function toView(listing: ListingWithCheck, now: Date): ListingCheckView {
  const row = listing.verifications[0];
  const status = row ? effectiveStatus(row, now) : "NOT_STARTED";
  const blocked = blockedBy(listing, now);
  const iso = (date: Date | null | undefined) => date?.toISOString() ?? null;
  return {
    listingId: listing.id,
    listingTitle: listing.title,
    status,
    submittedAt: iso(row?.submittedAt),
    reviewedAt: iso(row?.reviewedAt),
    verifiedAt: status === "VERIFIED" ? iso(row?.verifiedAt) : null,
    expiresAt: status === "VERIFIED" ? iso(row?.expiresAt) : null,
    decisionNote: status === "REJECTED" ? (row?.decisionNote ?? null) : null,
    reason: status === "EXPIRED" || status === "CANCELLED" ? (row?.failureCode ?? null) : null,
    canRequest: blocked === null,
    blockedBy: blocked,
  };
}

export async function listingCheckViews(
  ownerId: string,
  now = new Date(),
): Promise<ListingCheckView[]> {
  const rows = await getDb().listing.findMany({
    where: { ownerUserId: ownerId, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "desc" },
    select: listingSelect,
  });
  return rows.map((row) => toView(row, now));
}

/** The owner's view of one listing's review; null when it isn't theirs (or doesn't exist). */
export async function listingCheckView(
  ownerId: string,
  listingId: string,
  now = new Date(),
): Promise<ListingCheckView | null> {
  const row = await getDb().listing.findFirst({
    where: { id: listingId, ownerUserId: ownerId },
    select: listingSelect,
  });
  return row ? toView(row, now) : null;
}

export type ListingReviewResult =
  | { ok: true; check: ListingCheckView }
  | { ok: false; code: "not-found" }
  | { ok: false; code: "not-eligible"; reason: NonNullable<ListingCheckView["blockedBy"]> };

export async function requestListingReview(
  ownerId: string,
  listingId: string,
  now = new Date(),
): Promise<ListingReviewResult> {
  const db = getDb();
  const listing = await db.listing.findFirst({
    where: { id: listingId, ownerUserId: ownerId },
    select: listingSelect,
  });
  if (!listing) return { ok: false, code: "not-found" };
  const blocked = blockedBy(listing, now);
  if (blocked) return { ok: false, code: "not-eligible", reason: blocked };
  const row = listing.verifications[0];

  let created: CreatedNotification[] = [];
  try {
    created = await db.$transaction(async (tx) => {
      await tx.verificationConsent.create({
        data: {
          userId: ownerId,
          type: "PROPERTY",
          listingId,
          consentVersion: CONSENT_VERSIONS.PROPERTY,
          consentedAt: now,
        },
      });
      const data = {
        submittedAt: now,
        reviewedAt: null,
        reviewedByUserId: null,
        decisionNote: null,
        verifiedAt: null,
        expiresAt: null,
        failureCode: null,
      };
      let auditId: string;
      if (!row) {
        ({ auditEventId: auditId } = await createCheck(tx, {
          type: "PROPERTY",
          userId: ownerId,
          listingId,
          status: "PENDING",
          actor: "USER",
          actorUserId: ownerId,
          action: "requested",
          data,
        }));
      } else {
        const from = row.status === "VERIFIED" ? await expire(tx, row, "validity-ended", now) : row;
        auditId = await transition(tx, {
          row: from,
          to: "PENDING",
          actor: "USER",
          actorUserId: ownerId,
          action: "requested",
          data,
          at: now,
        });
      }
      return createNotifications(tx, [
        {
          userId: ownerId,
          type: "LISTING_VERIFICATION_SUBMITTED",
          target: { listingId },
          dedupeKey: auditDedupeKey(auditId),
          at: now,
          alreadyRead: true,
        },
      ]);
    });
  } catch (error) {
    // Changed meanwhile (e.g. in another tab): report what it is now.
    if (!(error instanceof TransitionError)) throw error;
  }
  await announceNotifications(created);
  log.info("verification.listing_review_requested", { userId: ownerId, listingId });
  return { ok: true, check: (await listingCheckView(ownerId, listingId, now))! };
}

async function expire(tx: Tx, row: VerificationRow, code: string, now: Date) {
  await transition(tx, { row, to: "EXPIRED", actor: "SYSTEM", action: "expired", code, at: now });
  return { ...row, status: "EXPIRED" as const };
}

/** The owner withdraws a request, or removes a completed review (the badge goes with it). */
export async function cancelListingReview(
  ownerId: string,
  listingId: string,
  now = new Date(),
): Promise<ListingReviewResult | { ok: false; code: "nothing-to-cancel" }> {
  const db = getDb();
  const listing = await db.listing.findFirst({
    where: { id: listingId, ownerUserId: ownerId },
    select: listingSelect,
  });
  if (!listing) return { ok: false, code: "not-found" };
  const row = listing.verifications[0];
  if (!row || !["PENDING", "IN_REVIEW", "VERIFIED"].includes(row.status)) {
    return { ok: false, code: "nothing-to-cancel" };
  }
  try {
    await db.$transaction(async (tx) => {
      await transition(tx, {
        row,
        to: "CANCELLED",
        actor: "USER",
        actorUserId: ownerId,
        action: row.status === "VERIFIED" ? "removed" : "withdrawn",
        data: { verifiedAt: null, expiresAt: null, failureCode: null },
        at: now,
      });
      await tx.verificationConsent.updateMany({
        where: { userId: ownerId, type: "PROPERTY", listingId, withdrawnAt: null },
        data: { withdrawnAt: now },
      });
    });
  } catch (error) {
    if (error instanceof TransitionError) return { ok: false, code: "nothing-to-cancel" };
    throw error;
  }
  log.info("verification.listing_review_cancelled", { userId: ownerId, listingId });
  return { ok: true, check: (await listingCheckView(ownerId, listingId, now))! };
}

/**
 * Called inside the transaction that edits a live listing: the review was of the earlier version,
 * so it ends. A completed review expires (and the owner is told); one in progress is cancelled.
 */
export async function endListingReviewOnEdit(
  tx: Tx,
  listingId: string,
  now = new Date(),
): Promise<CreatedNotification[]> {
  const row = await tx.verification.findFirst({
    where: { listingId, type: "PROPERTY", status: { in: ["PENDING", "IN_REVIEW", "VERIFIED"] } },
    select: verificationRowSelect,
  });
  if (!row) return [];
  const verified = row.status === "VERIFIED";
  let auditId: string;
  try {
    auditId = await transition(tx, {
      row,
      to: verified ? "EXPIRED" : "CANCELLED",
      actor: "SYSTEM",
      action: "listing-edited",
      code: "listing-edited",
      data: { failureCode: "listing-edited" },
      at: now,
    });
  } catch (error) {
    // Changed at the same moment (e.g. a reviewer's decision): never block the owner's edit.
    if (error instanceof TransitionError) return [];
    throw error;
  }
  if (!verified) return [];
  return createNotifications(tx, [
    {
      userId: row.userId,
      type: "LISTING_VERIFICATION_EXPIRED",
      target: { listingId },
      dedupeKey: auditDedupeKey(auditId),
      at: now,
      // They just edited it themselves; the listing page tells them. Kept in history.
      alreadyRead: true,
    },
  ]);
}
