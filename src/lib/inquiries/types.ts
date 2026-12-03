import type { PublicProfile } from "@/lib/profile/types";

/**
 * Listing inquiries (Phase 9): a member asks a listing's provider about the room. Separate from
 * roommate likes, matches and saved listings. Shapes shared by the API and the UI.
 */

export type InquiryStatus = "PENDING" | "VIEWED" | "ACCEPTED" | "DECLINED" | "WITHDRAWN" | "CLOSED";

/** Who the viewer is in an inquiry: the person who sent it, or the listing's owner. */
export type InquiryRole = "requester" | "owner";

/** The only ways an inquiry's status changes. Each maps to one POST endpoint. */
export type InquiryAction = "view" | "accept" | "decline" | "withdraw" | "close";

/**
 * The listing an inquiry is about, area level only (as in discovery): no address, no owner id,
 * approved photos only.
 */
export interface InquiryListingSummary {
  id: string;
  title: string;
  typeLabel: string;
  locality: string | null;
  city: string | null;
  rent: { amountMinor: number; currency: string; basisLabel: string } | null;
  coverPhoto: { url: string; alt: string } | null;
  /** The provider's display name, as members see it; null when their profile is hidden. */
  providerName: string | null;
  /** Active and shown in discovery, so it still takes new inquiries. */
  active: boolean;
  /** The owner's view only: a short label for a listing that is no longer active ("Paused"). */
  statusLabel: string | null;
}

/**
 * The person who sent an inquiry, as any member may see them in discovery (D32): their public
 * profile, which respects Limited and Hidden. Unavailable when the profile is hidden or gone or
 * the account isn't active — nothing about them is returned then.
 */
export type InquiryRequester =
  { available: true; profile: PublicProfile } | { available: false; profile: null };

interface InquiryBase {
  id: string;
  status: InquiryStatus;
  /** The optional introduction. Hidden from the owner if the sender's account isn't active. */
  message: string | null;
  createdAt: string;
  viewedAt: string | null;
  respondedAt: string | null;
  withdrawnAt: string | null;
  closedAt: string | null;
  /** What the viewer may do now. The server decides; the UI only shows these. */
  actions: InquiryAction[];
}

/** An inquiry the viewer sent. `listing` is null once the listing is no longer public. */
export interface SentInquiry extends InquiryBase {
  role: "requester";
  listing: InquiryListingSummary | null;
}

/** An inquiry about one of the viewer's own listings. */
export interface ReceivedInquiry extends InquiryBase {
  role: "owner";
  listing: InquiryListingSummary;
  requester: InquiryRequester;
}

export type InquiryView = SentInquiry | ReceivedInquiry;

export interface SentInquiryPage {
  inquiries: SentInquiry[];
  nextCursor: string | null;
}

export interface ReceivedInquiryPage {
  inquiries: ReceivedInquiry[];
  nextCursor: string | null;
}

/** The viewer's current (active) inquiry about a listing, for the room page. */
export interface ActiveInquiryRef {
  id: string;
  status: InquiryStatus;
}

/** What the room page needs: the viewer's current inquiry, or whether they may send one. */
export type ListingInquiryState =
  | { kind: "active"; inquiry: ActiveInquiryRef }
  | { kind: "can-ask" }
  | { kind: "blocked"; reason: "declined" | "listing-limit" };
