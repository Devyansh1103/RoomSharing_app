import "server-only";
import { VERIFICATION_LIMITS } from "@/lib/verification/catalog";
import type { ReviewQueueItem } from "@/lib/verification/types";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";
import {
  announceNotifications,
  createNotifications,
  type CreatedNotification,
} from "@/server/notifications/service";
import { auditDedupeKey, transition, TransitionError, verificationRowSelect } from "./records";

/**
 * Listing review by staff (Phase 12, D152). Only for accounts with the VERIFICATION_REVIEWER role
 * (checked by the routes before anything here runs). This is the minimum the workflow needs — a
 * queue, start and decide — not the admin console (Phase 15).
 *
 * - A reviewer never reviews their own listing (also a database CHECK).
 * - A review started by one reviewer is decided by that reviewer.
 * - Every action is a transition with the reviewer's id in the audit trail.
 * - What a reviewer sees: the listing's id, title, city and status, and the request's dates —
 *   the same listing the public sees. No account data, no other checks.
 */

const QUEUE_SIZE = 50;

export async function listReviewQueue(reviewerId: string): Promise<ReviewQueueItem[]> {
  const rows = await getDb().verification.findMany({
    where: {
      type: "PROPERTY",
      status: { in: ["PENDING", "IN_REVIEW"] },
      userId: { not: reviewerId },
    },
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    take: QUEUE_SIZE,
    select: {
      id: true,
      status: true,
      submittedAt: true,
      reviewedByUserId: true,
      listing: { select: { id: true, title: true, city: true, status: true } },
    },
  });
  return rows
    .filter((row) => row.listing !== null)
    .map((row) => ({
      id: row.id,
      status: row.status,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      listing: {
        id: row.listing!.id,
        title: row.listing!.title,
        city: row.listing!.city,
        status: row.listing!.status,
      },
      inReviewByYou: row.status === "IN_REVIEW" && row.reviewedByUserId === reviewerId,
    }));
}

export type ReviewActionResult =
  | { ok: true }
  | {
      ok: false;
      code: "not-found" | "own-listing" | "invalid-transition" | "claimed" | "listing-not-live";
    };

async function loadForReview(reviewerId: string, verificationId: string) {
  const row = await getDb().verification.findFirst({
    where: { id: verificationId, type: "PROPERTY" },
    select: {
      ...verificationRowSelect,
      listing: { select: { status: true, owner: { select: { status: true } } } },
    },
  });
  if (!row || !row.listing) return { error: "not-found" as const };
  if (row.userId === reviewerId) return { error: "own-listing" as const };
  return { row };
}

export async function startReview(
  reviewerId: string,
  verificationId: string,
  now = new Date(),
): Promise<ReviewActionResult> {
  const loaded = await loadForReview(reviewerId, verificationId);
  if ("error" in loaded) return { ok: false, code: loaded.error! };
  const { row } = loaded;
  if (row.status !== "PENDING") return { ok: false, code: "invalid-transition" };
  try {
    await getDb().$transaction((tx) =>
      transition(tx, {
        row,
        to: "IN_REVIEW",
        actor: "REVIEWER",
        actorUserId: reviewerId,
        action: "review-started",
        data: { reviewedByUserId: reviewerId },
        at: now,
      }),
    );
  } catch (error) {
    if (error instanceof TransitionError) return { ok: false, code: "invalid-transition" };
    throw error;
  }
  log.info("verification.review_started", { verificationId, reviewerId });
  return { ok: true };
}

export async function decideReview(
  reviewerId: string,
  verificationId: string,
  decision: "VERIFIED" | "REJECTED",
  note: string | null,
  now = new Date(),
): Promise<ReviewActionResult> {
  const loaded = await loadForReview(reviewerId, verificationId);
  if ("error" in loaded) return { ok: false, code: loaded.error! };
  const { row } = loaded;
  if (row.status !== "PENDING" && row.status !== "IN_REVIEW") {
    return { ok: false, code: "invalid-transition" };
  }
  if (row.status === "IN_REVIEW" && row.reviewedByUserId !== reviewerId) {
    return { ok: false, code: "claimed" };
  }
  const live = row.listing!.status === "ACTIVE" && row.listing!.owner.status === "ACTIVE";
  if (decision === "VERIFIED" && !live) return { ok: false, code: "listing-not-live" };

  let created: CreatedNotification[] = [];
  try {
    created = await getDb().$transaction(async (tx) => {
      const auditId = await transition(tx, {
        row,
        to: decision,
        actor: "REVIEWER",
        actorUserId: reviewerId,
        action: decision === "VERIFIED" ? "approved" : "declined",
        data: {
          reviewedByUserId: reviewerId,
          reviewedAt: now,
          ...(decision === "VERIFIED"
            ? {
                verifiedAt: now,
                expiresAt: new Date(now.getTime() + VERIFICATION_LIMITS.propertyValidityMs),
                decisionNote: null,
              }
            : { decisionNote: note }),
        },
        at: now,
      });
      return createNotifications(tx, [
        {
          userId: row.userId,
          type: decision === "VERIFIED" ? "LISTING_VERIFIED" : "LISTING_VERIFICATION_DECLINED",
          target: { listingId: row.listingId! },
          dedupeKey: auditDedupeKey(auditId),
          at: now,
        },
      ]);
    });
  } catch (error) {
    if (error instanceof TransitionError) return { ok: false, code: "invalid-transition" };
    throw error;
  }
  await announceNotifications(created);
  log.info("verification.review_decided", { verificationId, reviewerId, decision });
  return { ok: true };
}
