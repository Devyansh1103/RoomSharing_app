import "server-only";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";
import {
  announceNotifications,
  createNotifications,
  type CreatedNotification,
} from "@/server/notifications/service";
import { auditDedupeKey, transition, TransitionError, verificationRowSelect } from "./records";

/**
 * Writes down checks whose time is up (Phase 12). Badges already hide an expired check the moment
 * it expires (effectiveStatus), so this only records it as EXPIRED, adds the audit event and tells
 * the person. Runs with the notification worker (delivery.ts schedule); safe to run on several
 * instances (each change is a compare-and-swap).
 */
export async function sweepExpiredVerifications(now = new Date(), batch = 100): Promise<number> {
  const rows = await getDb().verification.findMany({
    where: { status: "VERIFIED", expiresAt: { lte: now } },
    orderBy: { expiresAt: "asc" },
    take: batch,
    select: verificationRowSelect,
  });
  let expired = 0;
  for (const row of rows) {
    let created: CreatedNotification[] = [];
    try {
      created = await getDb().$transaction(async (tx) => {
        const auditId = await transition(tx, {
          row,
          to: "EXPIRED",
          actor: "SYSTEM",
          action: "expired",
          code: "validity-ended",
          at: now,
        });
        if (row.type === "PHONE") return [];
        return createNotifications(tx, [
          {
            userId: row.userId,
            type: row.type === "IDENTITY" ? "IDENTITY_EXPIRED" : "LISTING_VERIFICATION_EXPIRED",
            target: row.type === "PROPERTY" ? { listingId: row.listingId! } : {},
            dedupeKey: auditDedupeKey(auditId),
            at: now,
          },
        ]);
      });
      expired += 1;
    } catch (error) {
      if (!(error instanceof TransitionError)) throw error;
    }
    await announceNotifications(created);
  }
  if (expired > 0) log.info("verification.expired_sweep", { expired });
  return expired;
}

const timer = globalThis as unknown as {
  __roomsharingVerificationSweep?: ReturnType<typeof setInterval>;
};

/** Starts the periodic sweep (once per process), alongside the notification worker. */
export function startVerificationExpirySweep(intervalMs = 5 * 60_000): void {
  if (process.env.NODE_ENV === "test" || timer.__roomsharingVerificationSweep) return;
  const run = () => {
    sweepExpiredVerifications().catch(() => log.warn("verification.expired_sweep_failed", {}));
  };
  timer.__roomsharingVerificationSweep = setInterval(run, intervalMs);
  timer.__roomsharingVerificationSweep.unref?.();
  run();
}
