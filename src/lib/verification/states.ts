/**
 * Verification statuses and the transitions allowed between them (Phase 12, D145).
 *
 * Every check (phone, identity, listing review) has its own status. Who may move it is part of
 * the rule: the person a check is about can start, retry or cancel it, but can never make it
 * VERIFIED. Only the system (a correct one-time code, for phone), the identity provider (a
 * signed webhook) or a reviewer (listing review) can. The services call `canTransition` before
 * every change and write the change to the audit trail.
 */

export const VERIFICATION_STATUSES = [
  "NOT_STARTED",
  "PENDING",
  "IN_REVIEW",
  "VERIFIED",
  "REJECTED",
  "EXPIRED",
  "CANCELLED",
  "FAILED",
] as const;
export type VerificationStatusValue = (typeof VERIFICATION_STATUSES)[number];

export type VerificationTypeValue = "PHONE" | "IDENTITY" | "PROPERTY";
export type VerificationActorValue = "USER" | "SYSTEM" | "PROVIDER" | "REVIEWER";

type Table = Partial<Record<VerificationStatusValue, readonly VerificationStatusValue[]>>;

const RETRYABLE = ["NOT_STARTED", "REJECTED", "FAILED", "EXPIRED", "CANCELLED"] as const;

/** Per actor: from → allowed targets. */
const TRANSITIONS: Record<VerificationActorValue, Table> = {
  // Start (or retry), and cancel/withdraw. Never VERIFIED, REJECTED or IN_REVIEW.
  USER: {
    ...Object.fromEntries(RETRYABLE.map((s) => [s, ["PENDING"] as const])),
    PENDING: ["CANCELLED"],
    IN_REVIEW: ["CANCELLED"],
    VERIFIED: ["CANCELLED"],
  },
  // A correct code (phone only), timeouts, too many wrong codes, expiry and listing changes.
  SYSTEM: {
    PENDING: ["VERIFIED", "FAILED", "EXPIRED", "CANCELLED"],
    IN_REVIEW: ["CANCELLED", "EXPIRED"],
    VERIFIED: ["EXPIRED"],
  },
  // A provider's signed result, including a later reversal of a VERIFIED result.
  PROVIDER: {
    PENDING: ["IN_REVIEW", "VERIFIED", "REJECTED", "FAILED", "EXPIRED", "CANCELLED"],
    IN_REVIEW: ["VERIFIED", "REJECTED", "FAILED", "EXPIRED", "CANCELLED"],
    VERIFIED: ["REJECTED", "EXPIRED"],
  },
  // A reviewer with the VERIFICATION_REVIEWER role (listing reviews only).
  REVIEWER: {
    PENDING: ["IN_REVIEW", "VERIFIED", "REJECTED"],
    IN_REVIEW: ["VERIFIED", "REJECTED"],
  },
};

/** Which actors may touch which check at all. */
const ACTORS_BY_TYPE: Record<VerificationTypeValue, readonly VerificationActorValue[]> = {
  PHONE: ["USER", "SYSTEM"],
  IDENTITY: ["USER", "PROVIDER", "SYSTEM"],
  PROPERTY: ["USER", "REVIEWER", "SYSTEM"],
};

export function canTransition(
  type: VerificationTypeValue,
  actor: VerificationActorValue,
  from: VerificationStatusValue,
  to: VerificationStatusValue,
): boolean {
  if (!ACTORS_BY_TYPE[type].includes(actor)) return false;
  // The system confirms only phone numbers (by code). Identity and listing results come from
  // the provider or a reviewer.
  if (actor === "SYSTEM" && to === "VERIFIED" && type !== "PHONE") return false;
  return TRANSITIONS[actor][from]?.includes(to) ?? false;
}

/** Statuses in which a check is under way (start again replaces it; cancel ends it). */
export const IN_PROGRESS: readonly VerificationStatusValue[] = ["PENDING", "IN_REVIEW"];

/**
 * The status to show: a VERIFIED check whose expiry has passed is EXPIRED, even before the
 * background sweep has written that down. Badges use this, so they never outlive the check.
 */
export function effectiveStatus(
  row: { status: VerificationStatusValue; expiresAt: Date | null },
  now = new Date(),
): VerificationStatusValue {
  if (row.status === "VERIFIED" && row.expiresAt && row.expiresAt.getTime() <= now.getTime()) {
    return "EXPIRED";
  }
  return row.status;
}
