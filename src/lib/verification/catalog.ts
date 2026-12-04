/**
 * Verification wording, consent texts and limits (Phase 12). Pure data shared by the server and
 * the UI, so what people agree to is exactly what the server records (by version).
 *
 * Status of this text: Proposed (decision D150). It describes what this codebase does. It has not
 * been reviewed by a lawyer, and the identity text must be completed with the chosen provider's
 * details (name, what it collects, where and how long it keeps it) before identity checks go live.
 */

import type { VerificationStatusValue } from "./states";

/** Bump a version whenever its text changes: consents record the version people agreed to. */
export const CONSENT_VERSIONS = {
  IDENTITY: "identity-2026-12-draft",
  PROPERTY: "listing-review-2026-12",
} as const;

export interface ConsentText {
  version: string;
  title: string;
  /** Each a short plain paragraph. */
  points: { heading: string; text: string }[];
  agreeLabel: string;
}

export const IDENTITY_CONSENT: ConsentText = {
  version: CONSENT_VERSIONS.IDENTITY,
  title: "Before you check your identity",
  points: [
    {
      heading: "What happens",
      text: "You'll be taken to an identity verification provider. They ask for an identity document and may ask for a selfie, and check them using their own process.",
    },
    {
      heading: "What we keep",
      text: "Only the outcome (verified or not), the date, the provider's name and their reference for your check. We never receive or store copies of your documents, document numbers or selfies.",
    },
    {
      heading: "Why",
      text: "So other members can see an “Identity verified” badge on your profile. The badge shows only that this check was completed and when — never your documents or details.",
    },
    {
      heading: "How long",
      text: "We keep the outcome while your account is open, until it expires, or until you withdraw. The provider keeps what you give them under their own policy, which they show you before you start.",
    },
    {
      heading: "Your choice",
      text: "This is optional. You can stop before finishing, and you can withdraw later: the badge is removed straight away.",
    },
    {
      heading: "What it doesn't mean",
      text: "A verified identity says who someone is. It doesn't guarantee their behaviour or that a room is safe.",
    },
  ],
  agreeLabel: "I understand and want to continue",
};

export const PROPERTY_CONSENT: ConsentText = {
  version: CONSENT_VERSIONS.PROPERTY,
  title: "Ask us to review this listing",
  points: [
    {
      heading: "What we check",
      text: "A member of our team looks at the listing as it is now: that the details, photos, rent and terms are clear and consistent with each other.",
    },
    {
      heading: "What it doesn't check",
      text: "We don't confirm ownership, your legal right to let the room, or the condition of the property. We don't ask for documents or visit.",
    },
    {
      heading: "What members see",
      text: "If the review passes, the listing shows “Listing reviewed” with the date. Notes from the reviewer are only ever shown to you.",
    },
    {
      heading: "If you change the listing",
      text: "Editing a live listing ends the review, because we reviewed the earlier version. You can ask again. A review also expires after 12 months.",
    },
  ],
  agreeLabel: "I confirm I'm allowed to list this room and ask for a review",
};

/** Limits (Proposed, D148). Kept here so the UI can say them. */
export const VERIFICATION_LIMITS = {
  emailTokenTtlMs: 24 * 60 * 60 * 1000,
  phoneCodeTtlMs: 10 * 60 * 1000,
  phoneCodeLength: 6,
  phoneMaxAttempts: 5,
  phoneResendCooldownMs: 60 * 1000,
  /** Codes sent to one number per day, whoever asks (stops using us to spam a number). */
  phoneCodesPerNumberPerDay: 5,
  /** A verified identity result lasts this long unless the provider says otherwise. */
  identityValidityMs: 365 * 24 * 60 * 60 * 1000,
  propertyValidityMs: 365 * 24 * 60 * 60 * 1000,
  decisionNoteMax: 500,
} as const;

/** Plain words for each status, for the person the check is about. Never alarming. */
export const statusLabel: Record<VerificationStatusValue, string> = {
  NOT_STARTED: "Not started",
  PENDING: "In progress",
  IN_REVIEW: "Being reviewed",
  VERIFIED: "Verified",
  REJECTED: "Not verified",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
  FAILED: "Couldn't finish",
};

export const statusTone: Record<
  VerificationStatusValue,
  "neutral" | "info" | "success" | "warning" | "danger"
> = {
  NOT_STARTED: "neutral",
  PENDING: "info",
  IN_REVIEW: "info",
  VERIFIED: "success",
  REJECTED: "warning",
  EXPIRED: "neutral",
  CANCELLED: "neutral",
  FAILED: "warning",
};
