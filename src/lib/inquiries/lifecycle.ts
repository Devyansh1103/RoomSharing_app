import type { InquiryAction, InquiryRole, InquiryStatus } from "./types";

/**
 * The inquiry lifecycle (Phase 9) as data. Pure: the server enforces it (every change is a
 * conditional update on the current status) and the UI only renders the actions it returns.
 *
 *   PENDING ──view──▶ VIEWED
 *   PENDING | VIEWED ──accept──▶ ACCEPTED ──close──▶ CLOSED
 *   PENDING | VIEWED ──decline──▶ DECLINED
 *   PENDING | VIEWED ──withdraw──▶ WITHDRAWN
 *
 * DECLINED, WITHDRAWN and CLOSED are final.
 */

export const INQUIRY_STATUSES = [
  "PENDING",
  "VIEWED",
  "ACCEPTED",
  "DECLINED",
  "WITHDRAWN",
  "CLOSED",
] as const satisfies readonly InquiryStatus[];

/** At most one of these per person per listing (a partial unique index enforces it). */
export const ACTIVE_INQUIRY_STATUSES = [
  "PENDING",
  "VIEWED",
  "ACCEPTED",
] as const satisfies readonly InquiryStatus[];

export const isActiveInquiry = (status: InquiryStatus) =>
  (ACTIVE_INQUIRY_STATUSES as readonly InquiryStatus[]).includes(status);

export interface Transition {
  /** Who may take this action. */
  actor: InquiryRole;
  from: readonly InquiryStatus[];
  to: InquiryStatus;
}

export const INQUIRY_TRANSITIONS: Record<InquiryAction, Transition> = {
  view: { actor: "owner", from: ["PENDING"], to: "VIEWED" },
  accept: { actor: "owner", from: ["PENDING", "VIEWED"], to: "ACCEPTED" },
  decline: { actor: "owner", from: ["PENDING", "VIEWED"], to: "DECLINED" },
  withdraw: { actor: "requester", from: ["PENDING", "VIEWED"], to: "WITHDRAWN" },
  close: { actor: "owner", from: ["ACCEPTED"], to: "CLOSED" },
};

export const INQUIRY_ACTIONS = Object.keys(INQUIRY_TRANSITIONS) as InquiryAction[];

export type TransitionCheck =
  | { ok: true; to: InquiryStatus }
  /** Nothing to do: the inquiry is already where this action would take it. */
  | { ok: "noop" }
  | { ok: false; reason: "not-allowed" | "invalid" };

/**
 * Whether `role` may take `action` on an inquiry in `status`.
 * - Repeating an action that already happened is a no-op (idempotent retries).
 * - "Mark viewed" is a no-op once the inquiry has moved past PENDING for any reason.
 */
export function checkTransition(
  action: InquiryAction,
  role: InquiryRole,
  status: InquiryStatus,
): TransitionCheck {
  const transition = INQUIRY_TRANSITIONS[action];
  if (transition.actor !== role) return { ok: false, reason: "not-allowed" };
  if (transition.from.includes(status)) return { ok: true, to: transition.to };
  if (status === transition.to || action === "view") return { ok: "noop" };
  return { ok: false, reason: "invalid" };
}

/** The actions `role` can take now, in display order. */
export function availableActions(role: InquiryRole, status: InquiryStatus): InquiryAction[] {
  return INQUIRY_ACTIONS.filter(
    (action) =>
      INQUIRY_TRANSITIONS[action].actor === role &&
      INQUIRY_TRANSITIONS[action].from.includes(status),
  );
}

/* ──────────────────────────────── Copy ──────────────────────────────── */

export type StatusTone = "info" | "primary" | "success" | "neutral" | "warning";

export interface StatusCopy {
  label: string;
  tone: StatusTone;
  /** One or two sentences: what this status means for this person. */
  explanation: string;
}

/** Said wherever an accepted inquiry is shown, so nobody reads more into it. */
export const ACCEPTED_IS_NOT =
  "Accepting isn't a reservation, booking, tenant selection, lease, payment or roommate match.";

const REQUESTER_COPY: Record<InquiryStatus, StatusCopy> = {
  PENDING: {
    label: "Sent",
    tone: "info",
    explanation: "Your inquiry was sent. The provider hasn't opened it yet.",
  },
  VIEWED: {
    label: "Seen",
    tone: "info",
    explanation: "The provider has seen your inquiry but hasn't responded yet.",
  },
  ACCEPTED: {
    label: "Accepted",
    tone: "success",
    explanation: `The provider is open to talking further about this room. ${ACCEPTED_IS_NOT} Messaging isn't available yet.`,
  },
  DECLINED: {
    label: "Declined",
    tone: "neutral",
    explanation:
      "The provider isn't taking this further. You can't send another inquiry about this listing.",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    tone: "neutral",
    explanation: "You withdrew this inquiry. The provider can still see that you asked.",
  },
  CLOSED: {
    label: "Closed",
    tone: "neutral",
    explanation: "The provider closed this inquiry after accepting it. Nothing more happens here.",
  },
};

const OWNER_COPY: Record<InquiryStatus, StatusCopy> = {
  PENDING: {
    label: "New",
    tone: "primary",
    explanation: "A member is asking about your room. Opening it shows them it was seen.",
  },
  VIEWED: {
    label: "Viewed",
    tone: "info",
    explanation: "You've seen this inquiry. Accept it if you'd like to talk further, or decline.",
  },
  ACCEPTED: {
    label: "Accepted",
    tone: "success",
    explanation: `You said you're open to talking further. ${ACCEPTED_IS_NOT} Close it when you're done.`,
  },
  DECLINED: {
    label: "Declined",
    tone: "neutral",
    explanation: "You declined this inquiry. They can't send another about this listing.",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    tone: "neutral",
    explanation: "They withdrew this inquiry. There's nothing to do.",
  },
  CLOSED: {
    label: "Closed",
    tone: "neutral",
    explanation: "You closed this inquiry. There's nothing more to do.",
  },
};

export function statusCopy(role: InquiryRole, status: InquiryStatus): StatusCopy {
  return (role === "owner" ? OWNER_COPY : REQUESTER_COPY)[status];
}

export const ACTION_LABELS: Record<InquiryAction, string> = {
  view: "Mark as viewed",
  accept: "Accept",
  decline: "Decline",
  withdraw: "Withdraw",
  close: "Close",
};
