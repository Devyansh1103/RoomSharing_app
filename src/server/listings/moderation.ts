import "server-only";
import { LISTING_LIMITS, MODERATOR_TRANSITIONS } from "@/lib/listings/catalog";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";

/**
 * Moderator decisions on listings (KB §12, PRD §8.7). Deliberately NOT exposed over HTTP:
 * there is no moderator role or admin tool until the Admin phase (PRD §8.10). These are the
 * transitions that tool will call; until then they are used by tests and, in development
 * only, by scripts/dev-moderate-listing.mjs (which applies the same guarded updates).
 */

export type ModerationResult =
  { ok: true } | { ok: false; code: "not-found" | "invalid-transition" };

/** PENDING_REVIEW → ACTIVE. The photos that were reviewed with it are approved too. */
export async function approveListing(listingId: string): Promise<ModerationResult> {
  const db = getDb();
  const now = new Date();
  const applied = await db.$transaction(async (tx) => {
    const row = await tx.listing.findUnique({
      where: { id: listingId },
      select: { status: true, publishedAt: true },
    });
    if (!row) return "not-found" as const;
    const { count } = await tx.listing.updateMany({
      where: { id: listingId, status: { in: MODERATOR_TRANSITIONS.approve.from } },
      data: {
        status: "ACTIVE",
        statusChangedAt: now,
        publishedAt: row.publishedAt ?? now,
        availabilityConfirmedAt: now,
        rejectionReason: null,
        version: { increment: 1 },
      },
    });
    if (count === 0) return "invalid-transition" as const;
    await tx.listingPhoto.updateMany({
      where: { listingId, moderationStatus: "PENDING" },
      data: { moderationStatus: "APPROVED" },
    });
    await tx.listingStatusChange.create({
      data: { listingId, fromStatus: row.status, toStatus: "ACTIVE", actor: "MODERATOR" },
    });
    return "ok" as const;
  });
  if (applied !== "ok") return { ok: false, code: applied };
  log.info("listing.approved", { listingId });
  return { ok: true };
}

/** PENDING_REVIEW / ACTIVE / PAUSED → REJECTED, with a reason the owner can read. */
export async function rejectListing(listingId: string, reason: string): Promise<ModerationResult> {
  const text = reason.trim().slice(0, LISTING_LIMITS.rejectionReasonMax);
  if (!text) throw new Error("A rejection needs a reason the owner can act on.");
  const db = getDb();
  const now = new Date();
  const applied = await db.$transaction(async (tx) => {
    const row = await tx.listing.findUnique({ where: { id: listingId }, select: { status: true } });
    if (!row) return "not-found" as const;
    const { count } = await tx.listing.updateMany({
      where: { id: listingId, status: { in: MODERATOR_TRANSITIONS.reject.from } },
      data: {
        status: "REJECTED",
        statusChangedAt: now,
        rejectedAt: now,
        rejectionReason: text,
        pausedAt: null,
        version: { increment: 1 },
      },
    });
    if (count === 0) return "invalid-transition" as const;
    await tx.listingStatusChange.create({
      data: {
        listingId,
        fromStatus: row.status,
        toStatus: "REJECTED",
        actor: "MODERATOR",
        reason: text,
      },
    });
    return "ok" as const;
  });
  if (applied !== "ok") return { ok: false, code: applied };
  log.info("listing.rejected", { listingId });
  return { ok: true };
}
