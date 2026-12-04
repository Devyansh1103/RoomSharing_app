import type { VerificationCheck } from "@/types/domain";
import { effectiveStatus, type VerificationStatusValue } from "./states";

/**
 * What other members may know about someone's checks (Phase 12, D153): only that a specific check
 * is currently complete. Nothing in progress, declined, expired or cancelled; never a number,
 * address, provider, note or reference. Email and phone show no date; identity and listing
 * reviews show the date they completed (KB §13: say when).
 */

interface CheckRow {
  type: "PHONE" | "IDENTITY" | "PROPERTY";
  status: VerificationStatusValue;
  verifiedAt: Date | null;
  expiresAt: Date | null;
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

function completed(rows: CheckRow[], type: CheckRow["type"], now: Date) {
  return rows.find((row) => row.type === type && effectiveStatus(row, now) === "VERIFIED");
}

export function personChecks(
  source: { emailVerifiedAt: Date | null; verifications: CheckRow[] },
  now = new Date(),
): VerificationCheck[] {
  const checks: VerificationCheck[] = [];
  if (source.emailVerifiedAt) checks.push({ type: "email", status: "verified" });
  if (completed(source.verifications, "PHONE", now)) {
    checks.push({ type: "phone", status: "verified" });
  }
  const identity = completed(source.verifications, "IDENTITY", now);
  if (identity) {
    checks.push({
      type: "identity",
      status: "verified",
      ...(identity.verifiedAt && { completedOn: isoDay(identity.verifiedAt) }),
    });
  }
  return checks;
}

export function listingChecks(rows: CheckRow[], now = new Date()): VerificationCheck[] {
  const review = completed(rows, "PROPERTY", now);
  if (!review) return [];
  return [
    {
      type: "property",
      status: "verified",
      ...(review.verifiedAt && { completedOn: isoDay(review.verifiedAt) }),
    },
  ];
}

/** Prisma select for the rows the functions above need (completed checks only). */
export const completedChecksWhere = { status: "VERIFIED" } as const;
export const checkRowSelect = {
  type: true,
  status: true,
  verifiedAt: true,
  expiresAt: true,
} as const;
