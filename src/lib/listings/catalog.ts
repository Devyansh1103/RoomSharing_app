/**
 * Listing catalog (Phase 6): the single source of truth for listing vocabularies, form
 * sections, house rules, photo categories and limits. Drives validation (client + server),
 * the listing editor, the public view, the generated DB CHECK constraints
 * (scripts/generate-listing-sql.mts) and docs/phase-6/data-dictionary.md.
 *
 * Import-free so Node can run the generator directly. Shared vocabularies (regions,
 * amenities, stay lengths) come from src/lib/housing/catalog.ts and are combined in
 * ./values.ts — a listing states what a place HAS; housing preferences state what a
 * person WANTS.
 */

export interface Option {
  value: string;
  label: string;
  description?: string;
  /** Short wording for the public view. */
  tag?: string;
}

/* ───────────────────────────── Types and roles ───────────────────────────── */

/**
 * Listing types (PRD §8.7). Same values as the seekers' accommodation types in Phase 5, so
 * discovery can compare them directly. Studio and PG are not offered yet (decision D57).
 */
export type ListingType = "PRIVATE_ROOM" | "SHARED_ROOM" | "ENTIRE_FLAT";
export const LISTING_TYPES: (Option & { value: ListingType })[] = [
  {
    value: "PRIVATE_ROOM",
    label: "Private room",
    description: "A room of their own in a shared flat or house.",
    tag: "Private room",
  },
  {
    value: "SHARED_ROOM",
    label: "Shared room",
    description: "A bed in a bedroom shared with others.",
    tag: "Shared room",
  },
  {
    value: "ENTIRE_FLAT",
    label: "Entire flat or house",
    description: "The whole place, for one person or a group.",
    tag: "Entire flat",
  },
];

/** KB §8: the provider states their role honestly; it is not a verification. */
export const PROVIDER_ROLES: Option[] = [
  { value: "OWNER", label: "I own this place", tag: "Owner" },
  {
    value: "AUTHORIZED_REPRESENTATIVE",
    label: "I'm authorised by the owner to list it",
    tag: "Authorised by the owner",
  },
  {
    value: "CURRENT_OCCUPANT",
    label: "I live here and I'm looking for a flatmate",
    description: "Only list a room if the owner or your rental agreement allows it.",
    tag: "Lives here",
  },
];

/* ───────────────────────────── Money ───────────────────────────── */

export const RENT_BASES: Option[] = [
  { value: "PER_PERSON", label: "Per person", tag: "per person / month" },
  { value: "TOTAL", label: "Total for the whole place", tag: "total / month" },
];

export const PAYMENT_FREQUENCIES: Option[] = [
  { value: "MONTHLY", label: "Monthly" },
  { value: "QUARTERLY", label: "Every 3 months" },
];

export const MAINTENANCE_MODES: Option[] = [
  { value: "INCLUDED", label: "Included in the rent" },
  { value: "SEPARATE", label: "Charged separately" },
  { value: "NONE", label: "No maintenance charge" },
];

export const UTILITY_MODES: Option[] = [
  { value: "INCLUDED", label: "Included in the rent", tag: "Utilities included" },
  { value: "PARTLY_INCLUDED", label: "Some are included", tag: "Some utilities included" },
  { value: "SEPARATE", label: "Paid separately", tag: "Utilities extra" },
];

/* ───────────────────────────── Accommodation ───────────────────────────── */

export const PROPERTY_TYPES: Option[] = [
  { value: "APARTMENT", label: "Apartment or flat" },
  { value: "INDEPENDENT_HOUSE", label: "Independent house" },
];

export const FURNISHING: Option[] = [
  { value: "FURNISHED", label: "Furnished" },
  { value: "SEMI_FURNISHED", label: "Semi-furnished" },
  { value: "UNFURNISHED", label: "Unfurnished" },
];

/* ───────────────────────────── Household ───────────────────────────── */

/** "Good fit for". Occupation only — never gender, religion, caste, diet or marital status. */
export const SUITABLE_FOR: Option[] = [
  { value: "STUDENTS", label: "Students" },
  { value: "WORKING_PROFESSIONALS", label: "Working professionals" },
];

export interface RuleDef {
  key: string;
  question: string;
  options: Option[];
}

/**
 * House rules. Each is optional; only rules the owner sets are published. Neutral wording,
 * about behaviour in the home — never about who someone is (PRD §8.3, KB §7).
 */
export const RULES: RuleDef[] = [
  {
    key: "smoking",
    question: "Smoking",
    options: [
      { value: "NOT_ALLOWED", label: "No smoking" },
      { value: "OUTSIDE_ONLY", label: "Outside or on the balcony only" },
      { value: "ALLOWED", label: "Smoking is fine" },
    ],
  },
  {
    key: "alcohol",
    question: "Alcohol",
    options: [
      { value: "NOT_ALLOWED", label: "No alcohol at home" },
      { value: "OCCASIONAL", label: "Occasional drinks are fine" },
      { value: "ALLOWED", label: "Alcohol is fine" },
    ],
  },
  {
    key: "pets",
    question: "Pets",
    options: [
      { value: "NOT_ALLOWED", label: "No pets" },
      { value: "DISCUSS", label: "Ask first" },
      { value: "ALLOWED", label: "Pets welcome" },
    ],
  },
  {
    key: "guests",
    question: "Guests",
    options: [
      { value: "DAY_ONLY", label: "Day visits only" },
      { value: "OVERNIGHT_WITH_NOTICE", label: "Overnight guests with notice" },
      { value: "WELCOME", label: "Guests are welcome" },
    ],
  },
  {
    key: "cooking",
    question: "Cooking",
    options: [
      { value: "FULL", label: "Cook freely in the kitchen" },
      { value: "LIGHT", label: "Light cooking only" },
      { value: "NONE", label: "No cooking at home" },
    ],
  },
  {
    key: "quietHours",
    question: "Quiet hours",
    options: [
      { value: "FROM_10PM", label: "From 10 pm" },
      { value: "FROM_11PM", label: "From 11 pm" },
      { value: "FROM_MIDNIGHT", label: "From midnight" },
      { value: "NONE", label: "No fixed quiet hours" },
    ],
  },
  {
    key: "sharedSpaces",
    question: "Shared spaces",
    options: [
      { value: "CLEAN_AFTER_USE", label: "Everyone cleans up after themselves" },
      { value: "ROTA", label: "A shared cleaning rota" },
      { value: "HOUSEKEEPING", label: "Housekeeping cleans shared spaces" },
    ],
  },
];
export const RULE_BY_KEY: Record<string, RuleDef> = Object.fromEntries(
  RULES.map((r) => [r.key, r]),
);

/* ───────────────────────────── Availability ───────────────────────────── */

export const AVAILABILITY_MODES: Option[] = [
  { value: "IMMEDIATE", label: "Available now" },
  { value: "FROM_DATE", label: "From a date" },
];

/** Notice period, in days. */
export const NOTICE_PERIODS: Option[] = [
  { value: "0", label: "No notice needed" },
  { value: "15", label: "15 days" },
  { value: "30", label: "1 month" },
  { value: "60", label: "2 months" },
];

/* ───────────────────────────── Photos ───────────────────────────── */

export const PHOTO_CATEGORIES: Option[] = [
  { value: "BEDROOM", label: "Bedroom" },
  { value: "LIVING_ROOM", label: "Living room" },
  { value: "KITCHEN", label: "Kitchen" },
  { value: "BATHROOM", label: "Bathroom" },
  { value: "BALCONY", label: "Balcony" },
  { value: "EXTERIOR", label: "Building" },
  { value: "OTHER", label: "Other" },
];

/** Listing photos. The first photo (position 0) is the cover. */
export const LISTING_PHOTO_LIMITS = {
  maxPhotos: 12,
  maxUploadBytes: 8 * 1024 * 1024,
  minDimension: 320,
  maxStoredDimension: 1600,
  acceptedTypes: ["image/jpeg", "image/png", "image/webp"] as const,
} as const;

/* ───────────────────────────── Limits ───────────────────────────── */

export const LISTING_LIMITS = {
  titleMin: 10,
  titleMax: 80,
  descriptionMin: 30,
  descriptionMax: 1500,
  bedroomsMax: 10,
  bathroomsMax: 10,
  /** People the whole place can house. */
  occupantsMax: 20,
  /** People sharing one bedroom in a shared-room listing. */
  roomCapacityMin: 2,
  roomCapacityMax: 6,
  floorMax: 80,
  minimumStayMonthsMax: 24,
  /** "Available from" may be at most this many days ahead. */
  availabilityHorizonDays: 365,
  /** Deposit sanity check: at most this many months of rent. */
  depositMonthsMax: 24,
  /** Listings a person may have that aren't archived. */
  openListingsMax: 10,
  rejectionReasonMax: 500,
} as const;

/* ───────────────────────────── Sections ───────────────────────────── */

export const SECTIONS = [
  {
    id: "basics",
    title: "Basics",
    intro: "What you're offering and who is listing it.",
  },
  {
    id: "location",
    title: "Location",
    intro: "The area only. Your exact address is never asked for or shown.",
  },
  {
    id: "rent",
    title: "Rent and charges",
    intro: "Monthly amounts. Each charge is listed separately so nothing is a surprise.",
  },
  {
    id: "accommodation",
    title: "Rooms and occupancy",
    intro: "Rooms in the whole place, and the space that's available.",
  },
  {
    id: "amenities",
    title: "Amenities",
    intro: "Only choose what the place actually has.",
  },
  {
    id: "household",
    title: "House rules",
    intro: "Optional. Only the rules you choose are shown.",
  },
  {
    id: "availability",
    title: "Availability",
    intro: "When someone can move in and for how long.",
  },
  {
    id: "photos",
    title: "Photos",
    intro: "Clear photos of the room and shared spaces. The first photo is the cover.",
  },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

/** Which section each detail key is edited in (used to route validation errors). */
export const FIELD_SECTION: Record<string, SectionId> = {
  listingType: "basics",
  providerRole: "basics",
  title: "basics",
  description: "basics",
  region: "location",
  city: "location",
  locality: "location",
  landmark: "location",
  rentMinor: "rent",
  rentBasis: "rent",
  paymentFrequency: "rent",
  rentNegotiable: "rent",
  depositMinor: "rent",
  maintenance: "rent",
  maintenanceMinor: "rent",
  utilities: "rent",
  brokerageMinor: "rent",
  oneTimeChargesMinor: "rent",
  propertyType: "accommodation",
  furnishing: "accommodation",
  bedrooms: "accommodation",
  bathrooms: "accommodation",
  floor: "accommodation",
  maxOccupants: "accommodation",
  currentOccupants: "accommodation",
  availableRooms: "accommodation",
  roomCapacity: "accommodation",
  availableBeds: "accommodation",
  amenities: "amenities",
  suitableFor: "household",
  rules: "household",
  availability: "availability",
  availableFrom: "availability",
  minimumStayMonths: "availability",
  leaseDuration: "availability",
  noticePeriodDays: "availability",
  photos: "photos",
};

/**
 * Occupancy fields that only make sense for some listing types. Values sent for another
 * type are rejected; changing the type clears them (server and client).
 */
export const TYPE_SPECIFIC: Record<string, ListingType[]> = {
  currentOccupants: ["PRIVATE_ROOM", "SHARED_ROOM"],
  availableRooms: ["PRIVATE_ROOM"],
  roomCapacity: ["SHARED_ROOM"],
  availableBeds: ["SHARED_ROOM"],
};

export function appliesToType(key: string, type: ListingType | null | undefined): boolean {
  const types = TYPE_SPECIFIC[key];
  return !types || (type !== null && type !== undefined && types.includes(type));
}

/* ───────────────────────────── Lifecycle ───────────────────────────── */

export type ListingStatus =
  "DRAFT" | "PENDING_REVIEW" | "ACTIVE" | "PAUSED" | "REJECTED" | "ARCHIVED";
export const LISTING_STATUSES: ListingStatus[] = [
  "DRAFT",
  "PENDING_REVIEW",
  "ACTIVE",
  "PAUSED",
  "REJECTED",
  "ARCHIVED",
];

export type OwnerAction =
  "submit" | "withdraw" | "pause" | "resume" | "archive" | "restore" | "confirmAvailability";

/**
 * Owner transitions (KB §12, decision D58). `to: null` keeps the status. The server applies
 * each one as a conditional update on the current status, so stale or forged requests
 * cannot skip a state.
 */
export const OWNER_TRANSITIONS: Record<
  OwnerAction,
  { from: ListingStatus[]; to: ListingStatus | null; label: string }
> = {
  submit: { from: ["DRAFT"], to: "PENDING_REVIEW", label: "Submit for review" },
  withdraw: { from: ["PENDING_REVIEW"], to: "DRAFT", label: "Withdraw from review" },
  pause: { from: ["ACTIVE"], to: "PAUSED", label: "Pause listing" },
  resume: { from: ["PAUSED"], to: "ACTIVE", label: "Resume listing" },
  archive: {
    from: ["DRAFT", "PENDING_REVIEW", "ACTIVE", "PAUSED", "REJECTED"],
    to: "ARCHIVED",
    label: "Archive listing",
  },
  restore: { from: ["ARCHIVED", "REJECTED"], to: "DRAFT", label: "Move back to drafts" },
  confirmAvailability: {
    from: ["ACTIVE", "PAUSED"],
    to: null,
    label: "Confirm it's still available",
  },
};

/** Moderator decisions. Service functions only — no endpoint until the Admin phase. */
export const MODERATOR_TRANSITIONS = {
  approve: { from: ["PENDING_REVIEW"] as ListingStatus[], to: "ACTIVE" as ListingStatus },
  reject: {
    from: ["PENDING_REVIEW", "ACTIVE", "PAUSED"] as ListingStatus[],
    to: "REJECTED" as ListingStatus,
  },
};

/**
 * Details can be edited in these statuses. Editing a REJECTED listing moves it back to
 * DRAFT; editing an ACTIVE or PAUSED one sends it back to review (decision D59).
 */
export const EDITABLE_STATUSES: ListingStatus[] = ["DRAFT", "REJECTED", "ACTIVE", "PAUSED"];
/** Photos can be managed in these statuses (new photos are always moderated on their own). */
export const PHOTO_EDITABLE_STATUSES: ListingStatus[] = ["DRAFT", "REJECTED", "ACTIVE", "PAUSED"];

export function ownerActions(status: ListingStatus): OwnerAction[] {
  return (Object.keys(OWNER_TRANSITIONS) as OwnerAction[]).filter((a) =>
    OWNER_TRANSITIONS[a].from.includes(status),
  );
}

export const STATUS_META: Record<ListingStatus, { label: string; description: string }> = {
  DRAFT: { label: "Draft", description: "Not published. Only you can see it." },
  PENDING_REVIEW: {
    label: "Pending review",
    description: "Submitted. It's checked before it can appear to other members.",
  },
  ACTIVE: { label: "Active", description: "Approved and visible to signed-in members." },
  PAUSED: { label: "Paused", description: "Hidden from other members until you resume it." },
  REJECTED: {
    label: "Not approved",
    description: "Not approved for publication. Edit it and submit again.",
  },
  ARCHIVED: { label: "Archived", description: "No longer available. Only you can see it." },
};
