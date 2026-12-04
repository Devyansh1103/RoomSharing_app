/**
 * Verification shapes returned by the API (Phase 12). Each check is separate: there is no single
 * "verified" flag. These views go only to the person a check is about (and, for the review queue,
 * to reviewers). Other members only ever see completed checks as badges (VerificationCheck in
 * src/types/domain.ts), never statuses in progress, numbers, notes or provider details.
 */

import type { VerificationStatusValue } from "./states";

export interface EmailCheckView {
  /** NOT_STARTED, PENDING (a link was sent and hasn't expired) or VERIFIED. */
  status: "NOT_STARTED" | "PENDING" | "VERIFIED";
  verifiedAt: string | null;
  /** Links can be sent from this server (an email provider is configured). */
  available: boolean;
}

export interface PhoneCheckView {
  status: VerificationStatusValue;
  /** The owner's own number, masked ("+91 ••••••3210"); null when none is on file. */
  maskedNumber: string | null;
  verifiedAt: string | null;
  /** Codes can be sent from this server (an SMS provider is configured). */
  available: boolean;
  /** While a code is out: when it stops working, and when another may be sent. */
  codeExpiresAt: string | null;
  resendAvailableAt: string | null;
  /** Wrong codes still allowed for the code that's out. */
  attemptsLeft: number | null;
  /** FAILED: why, as a short code ("too-many-attempts", "code-expired"). */
  reason: string | null;
}

export interface IdentityCheckView {
  status: VerificationStatusValue;
  verifiedAt: string | null;
  expiresAt: string | null;
  /** An identity provider is configured on this server. */
  available: boolean;
  /** The person agreed to the current consent text (and hasn't withdrawn). */
  consented: boolean;
  /** FAILED / REJECTED: a short code, never the provider's text. */
  reason: string | null;
}

export interface ListingCheckView {
  listingId: string;
  listingTitle: string | null;
  status: VerificationStatusValue;
  submittedAt: string | null;
  reviewedAt: string | null;
  verifiedAt: string | null;
  expiresAt: string | null;
  /** The reviewer's note when it was declined. Only the owner sees it. */
  decisionNote: string | null;
  /** Why the listing ended up EXPIRED or CANCELLED early, e.g. "listing-edited". */
  reason: string | null;
  /** May ask for a review now; otherwise `blockedBy` says why not. */
  canRequest: boolean;
  blockedBy: "listing-not-live" | "email-not-verified" | "in-progress" | "verified" | null;
}

/** GET /api/verification/me */
export interface VerificationOverview {
  email: EmailCheckView;
  phone: PhoneCheckView;
  identity: IdentityCheckView;
  /** One per listing the person owns that isn't archived. */
  listings: ListingCheckView[];
  /** Has the VERIFICATION_REVIEWER role (shows the review queue link). */
  reviewer: boolean;
}

/** GET /api/review/verifications — what a reviewer needs, nothing more. */
export interface ReviewQueueItem {
  id: string;
  status: VerificationStatusValue;
  submittedAt: string | null;
  listing: { id: string; title: string | null; city: string | null; status: string };
  /** The reviewer who started it (IN_REVIEW), so two don't work on one. */
  inReviewByYou: boolean;
}
