/*
 * Front-end domain types for Phase 1 UI.
 *
 * These mirror the *proposed* data model in TRD §5 and the vocabulary in the Knowledge Base,
 * so that sample data can later be replaced with API responses without redesigning components.
 * They are view models, not a database schema; field names may change when the API is designed.
 */

export type Id = string;
/** Calendar date, `YYYY-MM-DD`. */
export type IsoDate = string;
/** UTC timestamp, ISO 8601. */
export type IsoDateTime = string;

/** Money in minor units (paise) — TRD §6: never floating point rupees. */
export interface Money {
  amountMinor: number;
  currency: "INR";
}

/** KB §8: the UI must clarify whether an amount is a per-person share or total rent. */
export type RentBasis = "per_person" | "total";

export interface BudgetRange {
  min: Money;
  max: Money;
  basis: RentBasis;
}

/** Approximate area only — never an exact address or coordinates (KB §6, §8). */
export interface Locality {
  name: string;
  city: string;
}

/** KB §5 user modes. A user may hold several. */
export type UserMode = "seeking_room" | "seeking_flatmate" | "listing_provider";

export type OccupationCategory = "student" | "working_professional" | "relocating" | "other";

export interface Occupation {
  category: OccupationCategory;
  /** Broad description only, e.g. "Design student" — no employer names in discovery. */
  title: string;
}

/* ---------- Lifestyle (KB §7) ---------- */

export type SleepSchedule = "early" | "regular" | "late" | "flexible";
export type Cleanliness = "very_tidy" | "tidy" | "relaxed";
export type NoiseLevel = "quiet" | "moderate" | "social";
export type GuestFrequency = "rare" | "occasional" | "frequent";
export type SmokingHabit = "no" | "yes" | "outside_only";
export type AlcoholHabit = "never" | "occasionally" | "often";
export type FoodPreference = "vegetarian" | "non_vegetarian" | "mixed" | "flexible";
export type CookingFrequency = "often" | "sometimes" | "rarely";
export type PetsPreference = "has_pets" | "wants_pets" | "allergic" | "no_preference";
export type SocialStyle = "private" | "balanced" | "social";
export type WorkPattern = "wfh" | "office" | "hybrid" | "student";

export interface Lifestyle {
  sleep?: SleepSchedule;
  cleanliness?: Cleanliness;
  noise?: NoiseLevel;
  guests?: GuestFrequency;
  smoking?: SmokingHabit;
  alcohol?: AlcoholHabit;
  food?: FoodPreference;
  cooking?: CookingFrequency;
  pets?: PetsPreference;
  social?: SocialStyle;
  work?: WorkPattern;
}

export type LifestyleKey = keyof Lifestyle;

/** PRD §8.2: answers can be private, match-only, or visible in discovery. */
export type Visibility = "discovery" | "matches" | "private";

/* ---------- Verification (PRD §8.8, KB §13) ---------- */

export type VerificationCheckType = "email" | "phone" | "identity" | "property";
export type VerificationStatus = "not_started" | "pending" | "verified" | "expired";

export interface VerificationCheck {
  type: VerificationCheckType;
  status: VerificationStatus;
  /** Date the check completed — badges should disclose it (KB §13). */
  completedOn?: IsoDate;
}

/* ---------- Compatibility (KB §10) ---------- */

export type CompatibilityFactor =
  "budget" | "location" | "lifestyle" | "interests" | "accommodation" | "timing";

/**
 * An advisory, rounded estimate with explanations. In Phase 1 every value is hand-written
 * sample data — no algorithm computes it. `isSample` makes that explicit in the type.
 */
export interface CompatibilityEstimate {
  score: number;
  highlights: string[];
  differences: string[];
  isSample: true;
}

/* ---------- People ---------- */

export interface RoommateProfile {
  id: Id;
  displayName: string;
  /** Age vs. age band is an open policy decision (PRD §8.2); either may be shown. */
  age?: number;
  occupation: Occupation;
  bio: string;
  modes: UserMode[];
  preferredLocalities: Locality[];
  budget: BudgetRange;
  moveInFrom: IsoDate;
  stayDuration: string;
  lifestyle: Lifestyle;
  interests: string[];
  verification: VerificationCheck[];
  compatibility: CompatibilityEstimate;
  /** Index into the placeholder portrait palette; replaced by moderated photos later. */
  portraitTone: number;
}

/* ---------- Listings (PRD §8.7, KB §12) ---------- */

export type RoomType = "private_room" | "shared_room" | "entire_flat" | "studio";
export type Furnishing = "furnished" | "semi_furnished" | "unfurnished";
export type ProviderRole = "owner" | "authorized_representative" | "flatmate";
export type ListingStatus =
  "draft" | "pending_review" | "active" | "paused" | "rejected" | "archived";

export type Amenity =
  | "wifi"
  | "ac"
  | "washing_machine"
  | "kitchen"
  | "parking"
  | "power_backup"
  | "housekeeping"
  | "balcony"
  | "attached_bath"
  | "lift";

export type RoomIllustrationVariant = "bedroom" | "living" | "studio" | "balcony";

export interface ListingProvider {
  displayName: string;
  role: ProviderRole;
}

export interface Listing {
  id: Id;
  title: string;
  description: string;
  locality: Locality;
  rent: Money;
  rentBasis: RentBasis;
  deposit?: Money;
  maintenance?: Money;
  roomType: RoomType;
  furnishing: Furnishing;
  occupancy: { total: number; available: number };
  availableFrom: IsoDate;
  /** KB §8: availability must be time-stamped and periodically reconfirmed. */
  availabilityConfirmedOn: IsoDate;
  amenities: Amenity[];
  houseRules: string[];
  provider: ListingProvider;
  verification: VerificationCheck[];
  status: ListingStatus;
  illustration: RoomIllustrationVariant;
}

export interface OwnListing extends Listing {
  /** Sample counts only. */
  inquiryCount: number;
  lastEditedOn: IsoDate;
  /** Present when status is "rejected". */
  moderationNote?: string;
}

/* ---------- Matches, inquiries, messages ---------- */

export type MatchStatus = "new" | "chatting";

export interface Match {
  id: Id;
  profileId: Id;
  matchedOn: IsoDate;
  status: MatchStatus;
  conversationId: Id;
}

export type InquiryStatus = "sent" | "responded" | "listing_unavailable";

export interface ListingInquiry {
  id: Id;
  listingId: Id;
  status: InquiryStatus;
  sentOn: IsoDate;
}

export interface ChatMessage {
  id: Id;
  /** "me" denotes the current (demo) user. */
  senderId: "me" | Id;
  body: string;
  sentAt: IsoDateTime;
}

export interface Conversation {
  id: Id;
  matchId: Id;
  participantId: Id;
  unreadCount: number;
  messages: ChatMessage[];
}

/* ---------- Current user ---------- */

export interface ProfileCompletionStep {
  id: string;
  label: string;
  done: boolean;
}

export interface CurrentUserProfile {
  displayName: string;
  age?: number;
  occupation: Occupation;
  bio: string;
  modes: UserMode[];
  preferredLocalities: Locality[];
  budget: BudgetRange;
  moveInFrom: IsoDate;
  stayDuration: string;
  roomTypes: RoomType[];
  lifestyle: Lifestyle;
  lifestyleVisibility: Partial<Record<LifestyleKey, Visibility>>;
  interests: string[];
  verification: VerificationCheck[];
  completion: ProfileCompletionStep[];
  portraitTone: number;
}
