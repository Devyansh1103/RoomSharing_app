import type { ListingStatus, ListingType, OwnerAction } from "./catalog";
import type { VerificationCheck } from "@/types/domain";

/**
 * Everything the owner edits. One flat object so the editor can diff and PATCH only what
 * changed. `null` = not filled in yet. Money is integer paise (TRD §6), whole rupees only;
 * dates are YYYY-MM-DD calendar dates in the market time zone.
 */
export interface ListingDetails {
  listingType: ListingType;
  providerRole: string | null;
  title: string | null;
  description: string | null;

  /** Region slug (state / UT), city, one locality, optional landmark. Never an address. */
  region: string | null;
  city: string | null;
  locality: string | null;
  landmark: string | null;

  rentMinor: number | null;
  rentBasis: "PER_PERSON" | "TOTAL" | null;
  paymentFrequency: "MONTHLY" | "QUARTERLY";
  rentNegotiable: boolean;
  /** 0 = no deposit. */
  depositMinor: number | null;
  maintenance: "INCLUDED" | "SEPARATE" | "NONE" | null;
  /** Required when maintenance is SEPARATE, otherwise null. */
  maintenanceMinor: number | null;
  utilities: "INCLUDED" | "PARTLY_INCLUDED" | "SEPARATE" | null;
  /** null = no brokerage. */
  brokerageMinor: number | null;
  /** null = no other one-time charges. */
  oneTimeChargesMinor: number | null;

  propertyType: string | null;
  furnishing: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floor: number | null;
  maxOccupants: number | null;
  /** Rooms only: people living there now. */
  currentOccupants: number | null;
  /** Private room only: rooms available. */
  availableRooms: number | null;
  /** Shared room only: people who share that bedroom when full. */
  roomCapacity: number | null;
  /** Shared room only: beds available in it. */
  availableBeds: number | null;

  amenities: string[];
  suitableFor: string[];
  /** Rule key → option value. Absent = not stated (and not shown). */
  rules: Record<string, string>;

  availability: "IMMEDIATE" | "FROM_DATE" | null;
  availableFrom: string | null;
  /** 0 = no minimum. */
  minimumStayMonths: number | null;
  leaseDuration: string | null;
  noticePeriodDays: number | null;
}

export type DetailKey = keyof ListingDetails;

export interface OwnerListingPhoto {
  id: string;
  url: string;
  category: string;
  position: number;
  width: number;
  height: number;
  /** Photos are shown to others only once APPROVED (decision D34, applied to listings). */
  moderationStatus: "PENDING" | "APPROVED" | "REJECTED";
}

/** The owner's full view of their own listing. */
export interface OwnerListing {
  id: string;
  status: ListingStatus;
  version: number;
  currency: string;
  details: ListingDetails;
  photos: OwnerListingPhoto[];
  /** Shown to the owner only. */
  rejectionReason: string | null;
  actions: OwnerAction[];
  editable: boolean;
  deletable: boolean;
  /** What still needs doing before it can be submitted (field key → message). */
  submissionProblems: Record<string, string>;
  /** The provider name members would see (from the profile), or null if hidden. */
  providerName: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  publishedAt: string | null;
  pausedAt: string | null;
  archivedAt: string | null;
  rejectedAt: string | null;
  availabilityConfirmedAt: string | null;
  statusChangedAt: string;
}

/** One row on "My listings". */
export interface ListingSummary {
  id: string;
  status: ListingStatus;
  listingType: ListingType;
  title: string | null;
  city: string | null;
  locality: string | null;
  rentMinor: number | null;
  rentBasis: "PER_PERSON" | "TOTAL" | null;
  currency: string;
  coverPhotoUrl: string | null;
  photoCount: number;
  rejectionReason: string | null;
  actions: OwnerAction[];
  editable: boolean;
  deletable: boolean;
  updatedAt: string;
  availabilityConfirmedAt: string | null;
}

export interface PublicListingPhoto {
  id: string;
  url: string;
  category: string;
  alt: string;
  width: number;
  height: number;
}

export interface PublicFact {
  label: string;
  value: string;
}

/**
 * What another signed-in member may see. Built by one function (buildPublicListing) used by
 * the API and by the owner's preview, so the preview can't drift from reality. Contains no
 * account data, no owner id, no lifecycle internals and no address — area level only.
 */
export interface PublicListing {
  id: string;
  listingType: ListingType;
  typeLabel: string;
  title: string;
  description: string;
  location: {
    locality: string;
    city: string;
    regionLabel: string;
    landmark: string | null;
  };
  rent: {
    amountMinor: number;
    currency: string;
    basis: "PER_PERSON" | "TOTAL";
    basisLabel: string;
    negotiable: boolean;
  };
  charges: PublicFact[];
  space: PublicFact[];
  amenities: string[];
  suitableFor: string[];
  rules: PublicFact[];
  availability: PublicFact[];
  photos: PublicListingPhoto[];
  provider: {
    /** From the provider's profile; null when their profile is hidden. */
    displayName: string | null;
    profileId: string | null;
    roleLabel: string;
  };
  /** YYYY-MM-DD the owner last confirmed availability (KB §8). */
  availabilityConfirmedOn: string | null;
  /** Completed listing review only (Phase 12): "Listing reviewed" and when. */
  verification: VerificationCheck[];
  /**
   * Structured facts for discovery cards (Phase 7). The same public facts as above, not
   * extra data: deposit (0 = none), furnishing, when it's available, bedrooms.
   */
  card: {
    depositMinor: number | null;
    furnishingLabel: string | null;
    /** "Now" or "From 5 Jan 2027". */
    availableLabel: string | null;
    bedrooms: number | null;
  };
}
