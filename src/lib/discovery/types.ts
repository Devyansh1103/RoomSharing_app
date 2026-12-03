import type { PublicListing } from "@/lib/listings/types";
import type { PublicProfile } from "@/lib/profile/types";

/** A person's current decision about someone in roommate discovery. */
export type RoommateActionValue = "LIKE" | "PASS";

/** GET /api/discovery/roommates. Each person is built by buildPublicProfile (D32). */
export interface RoommatePage {
  people: PublicProfile[];
  nextCursor: string | null;
}

/** GET /api/discovery/roommates/:profileId. */
export interface RoommateDetail {
  profile: PublicProfile;
  /** The viewer's own decision; never the other person's. */
  action: RoommateActionValue | null;
  /** True when the viewer is looking at their own profile (no actions offered). */
  own: boolean;
}

/** A listing in discovery: the public view (D60) plus whether the viewer saved it. */
export interface DiscoveryListing extends PublicListing {
  saved: boolean;
}

/** GET /api/discovery/listings. */
export interface ListingPage {
  listings: DiscoveryListing[];
  nextCursor: string | null;
}

/** GET /api/discovery/listings/:listingId. */
export interface ListingDetailResponse {
  listing: DiscoveryListing;
  /** True when the viewer owns it (discovery shows the public view; manage it elsewhere). */
  own: boolean;
}

/** One entry on the saved-listings page. */
export interface SavedListingEntry {
  listingId: string;
  savedAt: string;
  /** Null when the listing is no longer visible to members (paused, archived, …). */
  listing: PublicListing | null;
}

/** GET /api/saved-listings. */
export interface SavedListingPage {
  saved: SavedListingEntry[];
  nextCursor: string | null;
}
