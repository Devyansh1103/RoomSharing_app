import { market } from "@/config/market";
import { AMENITIES, AMENITY_GROUPS, FIELD_BY_KEY, REGIONS } from "@/lib/housing/catalog";
import { addDays, todayInMarket } from "@/lib/housing/values";
import {
  appliesToType,
  FURNISHING,
  LISTING_LIMITS,
  LISTING_TYPES,
  MAINTENANCE_MODES,
  NOTICE_PERIODS,
  PAYMENT_FREQUENCIES,
  PHOTO_CATEGORIES,
  PROPERTY_TYPES,
  PROVIDER_ROLES,
  RENT_BASES,
  RULE_BY_KEY,
  RULES,
  SUITABLE_FOR,
  TYPE_SPECIFIC,
  UTILITY_MODES,
  type ListingType,
  type Option,
} from "./catalog";
import type { DetailKey, ListingDetails, PublicFact, PublicListing } from "./types";
import type { VerificationCheck } from "@/types/domain";

/* ───────────────────────────── Shared vocabularies ───────────────────────────── */

/** Amenities a listing can claim: the shared catalog minus preference-only items. */
export const LISTING_AMENITIES = AMENITIES.filter((a) => !a.notForListings && !a.retired);
export const LISTING_AMENITY_GROUPS = AMENITY_GROUPS.filter((g) =>
  LISTING_AMENITIES.some((a) => a.group === g.id),
);

/** Same stay-length vocabulary as housing preferences, so discovery can compare them. */
export const LEASE_DURATIONS: Option[] = (FIELD_BY_KEY.leaseDuration.options ?? []).filter(
  (o) => !o.retired,
);

/** Longest stay (months) each lease option covers; null = no upper bound. */
export const LEASE_MAX_MONTHS: Record<string, number | null> = {
  LT_1M: 1,
  M1_3: 3,
  M3_6: 6,
  M6_12: 12,
  GT_12M: null,
  FLEXIBLE: null,
};

export const DETAIL_KEYS: DetailKey[] = [
  "listingType",
  "providerRole",
  "title",
  "description",
  "region",
  "city",
  "locality",
  "landmark",
  "rentMinor",
  "rentBasis",
  "paymentFrequency",
  "rentNegotiable",
  "depositMinor",
  "maintenance",
  "maintenanceMinor",
  "utilities",
  "brokerageMinor",
  "oneTimeChargesMinor",
  "propertyType",
  "furnishing",
  "bedrooms",
  "bathrooms",
  "floor",
  "maxOccupants",
  "currentOccupants",
  "availableRooms",
  "roomCapacity",
  "availableBeds",
  "amenities",
  "suitableFor",
  "rules",
  "availability",
  "availableFrom",
  "minimumStayMonths",
  "leaseDuration",
  "noticePeriodDays",
];

export function emptyDetails(listingType: ListingType): ListingDetails {
  return {
    listingType,
    providerRole: null,
    title: null,
    description: null,
    region: null,
    city: null,
    locality: null,
    landmark: null,
    rentMinor: null,
    rentBasis: listingType === "ENTIRE_FLAT" ? null : "PER_PERSON",
    paymentFrequency: "MONTHLY",
    rentNegotiable: false,
    depositMinor: null,
    maintenance: null,
    maintenanceMinor: null,
    utilities: null,
    brokerageMinor: null,
    oneTimeChargesMinor: null,
    propertyType: null,
    furnishing: null,
    bedrooms: null,
    bathrooms: null,
    floor: null,
    maxOccupants: null,
    currentOccupants: null,
    availableRooms: null,
    roomCapacity: null,
    availableBeds: null,
    amenities: [],
    suitableFor: [],
    rules: {},
    availability: null,
    availableFrom: null,
    minimumStayMonths: null,
    leaseDuration: null,
    noticePeriodDays: null,
  };
}

/**
 * Applies a change of listing type: clears occupancy fields that no longer apply, and a
 * room's rent is always per person (the server does the same).
 */
export function withListingType(details: ListingDetails, type: ListingType): ListingDetails {
  const next: ListingDetails = { ...details, listingType: type };
  for (const key of Object.keys(TYPE_SPECIFIC) as DetailKey[]) {
    if (!appliesToType(key, type)) (next as unknown as Record<string, unknown>)[key] = null;
  }
  if (type !== "ENTIRE_FLAT") next.rentBasis = "PER_PERSON";
  return next;
}

/* ───────────────────────────── Labels ───────────────────────────── */

const labelOf = (options: Option[], value: string | null | undefined) =>
  options.find((o) => o.value === value)?.label ?? value ?? "";
const tagOf = (options: Option[], value: string | null | undefined) => {
  const o = options.find((x) => x.value === value);
  return o?.tag ?? o?.label ?? value ?? "";
};

export const typeLabel = (type: ListingType) => labelOf(LISTING_TYPES, type);
export const regionLabel = (slug: string | null) => labelOf(REGIONS, slug);
export const amenityLabel = (code: string) => labelOf(AMENITIES, code);
export const photoCategoryLabel = (code: string) => labelOf(PHOTO_CATEGORIES, code);
export const providerRoleTag = (role: string | null) =>
  role ? tagOf(PROVIDER_ROLES, role) : "Role not stated";
export const rentBasisTag = (basis: string | null) => tagOf(RENT_BASES, basis);

/* ───────────────────────────── Content rules ───────────────────────────── */

// Contact details steer people off-platform, where most rental scams happen (PRD §13).
const PHONE = /(?:\+?\d[\s().-]?){10,}/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const LINK = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|in|net|org|co|io|me|ly|app)\b/i;
const MESSENGER = /\b(?:whats\s?app|telegram|signal\s+me|dm\s+me)\b/i;
const PROFANITY = /\b(?:fuck\w*|shit\w*|bitch\w*|bastard\w*|asshole\w*)\b/i;
// Exclusion by religion, caste or community is discriminatory (PRD §8.3, report reason
// "discrimination"). Conservative pattern; moderation remains the real control (D61).
const IDENTITY =
  "(?:hindus?|muslims?|christians?|sikhs?|jains?|buddhists?|parsis?|brahmins?|dalits?|caste|religion|religious\\s+\\w+|community|north[\\s-]indians?|south[\\s-]indians?)";
const DISCRIMINATION = new RegExp(
  `\\b(?:only|no|not\\s+for|strictly)\\s+(?:for\\s+)?${IDENTITY}\\b|\\b${IDENTITY}\\s+only\\b`,
  "i",
);

/** Which content rule the text breaks, if any. Shared by listings and inquiries (Phase 9). */
export type ContentIssue = "contact" | "discrimination" | "profanity" | "shouting";

export function contentIssue(text: string): ContentIssue | null {
  if (PHONE.test(text) || EMAIL.test(text) || LINK.test(text) || MESSENGER.test(text)) {
    return "contact";
  }
  if (DISCRIMINATION.test(text)) return "discrimination";
  if (PROFANITY.test(text)) return "profanity";
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 12 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) {
    return "shouting";
  }
  return null;
}

const LISTING_CONTENT_MESSAGES: Record<ContentIssue, string> = {
  contact:
    "Keep phone numbers, emails and links out of the listing. People contact you through the app.",
  discrimination: "Listings can't include preferences about religion, caste or community.",
  profanity: "Please remove offensive language.",
  shouting: "Please don't write in capital letters.",
};

/** A reason the text can't be published, or null. Used for the title and description. */
export function contentProblem(text: string): string | null {
  const issue = contentIssue(text);
  return issue ? LISTING_CONTENT_MESSAGES[issue] : null;
}

/* ───────────────────────────── Consistency ───────────────────────────── */

/**
 * Cross-field rules that must hold whenever the values involved are present — on every
 * save, not only on submission. Keys are detail keys. Pure: used by the editor and server.
 */
export function consistencyProblems(d: ListingDetails, today = todayInMarket()) {
  const problems: Record<string, string> = {};
  const set = (key: string, message: string) => {
    problems[key] ??= message;
  };

  for (const key of Object.keys(TYPE_SPECIFIC) as DetailKey[]) {
    if (d[key] !== null && !appliesToType(key, d.listingType)) {
      set(key, `This doesn't apply to a ${typeLabel(d.listingType).toLowerCase()} listing.`);
    }
  }
  if (d.listingType !== "ENTIRE_FLAT" && d.rentBasis === "TOTAL") {
    set("rentBasis", "For a room, give the rent per person.");
  }

  // Money.
  if (d.maintenance !== "SEPARATE" && d.maintenanceMinor !== null) {
    set("maintenanceMinor", "Only enter an amount when maintenance is charged separately.");
  }
  if (d.maintenanceMinor === 0) set("maintenanceMinor", "Enter an amount above zero.");
  if (d.brokerageMinor === 0) set("brokerageMinor", "Leave this empty if there's no brokerage.");
  if (d.oneTimeChargesMinor === 0) {
    set("oneTimeChargesMinor", "Leave this empty if there are no other charges.");
  }
  if (
    d.rentMinor !== null &&
    d.depositMinor !== null &&
    d.depositMinor > d.rentMinor * LISTING_LIMITS.depositMonthsMax
  ) {
    set(
      "depositMinor",
      `That's more than ${LISTING_LIMITS.depositMonthsMax} months' rent. Check the amount.`,
    );
  }

  // Rooms, beds and people (never mix up rooms in the property with beds available).
  if (d.bedrooms !== null && d.availableRooms !== null && d.availableRooms > d.bedrooms) {
    set("availableRooms", "More rooms are available than the place has bedrooms.");
  }
  if (d.roomCapacity !== null && d.availableBeds !== null && d.availableBeds > d.roomCapacity) {
    set("availableBeds", "More beds are available than people the room is shared by.");
  }
  if (d.maxOccupants !== null) {
    if (d.roomCapacity !== null && d.roomCapacity > d.maxOccupants) {
      set("roomCapacity", "The shared room holds more people than the whole place.");
    }
    const open =
      d.listingType === "PRIVATE_ROOM"
        ? d.availableRooms
        : d.listingType === "SHARED_ROOM"
          ? d.availableBeds
          : null;
    if (open !== null && (d.currentOccupants ?? 0) + open > d.maxOccupants) {
      set(
        "currentOccupants",
        "People living there plus the spaces available is more than the place can house.",
      );
    }
    if (d.currentOccupants !== null && d.currentOccupants >= d.maxOccupants) {
      set("currentOccupants", "The place is already full with this many people.");
    }
  }

  // Availability.
  if (d.availability !== "FROM_DATE" && d.availableFrom !== null) {
    set("availableFrom", "A date only applies when you choose “From a date”.");
  }
  if (d.availableFrom !== null) {
    if (d.availableFrom > addDays(today, LISTING_LIMITS.availabilityHorizonDays)) {
      set("availableFrom", "Choose a date within the next year.");
    }
  }
  if (d.minimumStayMonths !== null && d.leaseDuration !== null) {
    const max = LEASE_MAX_MONTHS[d.leaseDuration];
    if (max !== null && max !== undefined && d.minimumStayMonths > max) {
      set("minimumStayMonths", "The minimum stay is longer than the stay length you prefer.");
    }
  }

  // Rules must be known keys with known values.
  for (const [key, value] of Object.entries(d.rules)) {
    const rule = RULE_BY_KEY[key];
    if (!rule || !rule.options.some((o) => o.value === value)) set("rules", "Unknown house rule.");
  }

  for (const key of ["title", "description"] as const) {
    const text = d[key];
    if (text) {
      const problem = contentProblem(text);
      if (problem) set(key, problem);
    }
  }
  return problems;
}

/** Everything that must be filled in before a listing can be submitted for review. */
export function submissionProblems(
  d: ListingDetails,
  photoCount: number,
  today = todayInMarket(),
): Record<string, string> {
  const problems: Record<string, string> = { ...consistencyProblems(d, today) };
  const need = (key: DetailKey, message: string) => {
    const value = d[key];
    if (value === null || value === undefined) problems[key] ??= message;
  };
  need("providerRole", "Say how you're connected to this place.");
  need("title", "Add a title.");
  need("description", "Add a short description.");
  if (d.title && d.title.length < LISTING_LIMITS.titleMin) {
    problems.title ??= `Use at least ${LISTING_LIMITS.titleMin} characters for the title.`;
  }
  if (d.description && d.description.length < LISTING_LIMITS.descriptionMin) {
    problems.description ??= `Write at least ${LISTING_LIMITS.descriptionMin} characters.`;
  }
  need("region", "Choose the state or union territory.");
  need("city", "Enter the city.");
  need("locality", "Enter the locality or neighbourhood.");
  need("rentMinor", "Enter the monthly rent.");
  if (d.rentMinor === 0) problems.rentMinor ??= "The rent must be more than zero.";
  need("rentBasis", "Say whether the rent is per person or for the whole place.");
  need("depositMinor", "Enter the deposit (0 if there's none).");
  need("maintenance", "Say how maintenance is charged.");
  need("utilities", "Say whether utilities are included.");
  need("propertyType", "Choose the type of building.");
  need("furnishing", "Choose the furnishing.");
  need("bedrooms", "Enter the number of bedrooms.");
  need("bathrooms", "Enter the number of bathrooms.");
  need("maxOccupants", "Enter how many people the place can house.");
  if (d.listingType !== "ENTIRE_FLAT") {
    need("currentOccupants", "Enter how many people live there now (0 if nobody).");
  }
  if (d.listingType === "PRIVATE_ROOM") need("availableRooms", "Enter the rooms available.");
  if (d.listingType === "SHARED_ROOM") {
    need("roomCapacity", "Enter how many people share the room.");
    need("availableBeds", "Enter the beds available.");
  }
  need("availability", "Say when it's available.");
  if (d.availability === "FROM_DATE" && d.availableFrom === null) {
    problems.availableFrom ??= "Choose the date it's available from.";
  }
  if (d.maintenance === "SEPARATE" && d.maintenanceMinor === null) {
    problems.maintenanceMinor ??= "Enter the monthly maintenance amount.";
  }
  if (d.availableFrom !== null && d.availableFrom < today) {
    problems.availableFrom ??= "The date has passed. Choose a new date or “Available now”.";
  }
  if (photoCount < 1) problems.photos ??= "Add at least one photo.";
  return problems;
}

/* ───────────────────────────── Public view ───────────────────────────── */

export interface PublicListingInput {
  id: string;
  currency: string;
  details: ListingDetails;
  /** Already filtered to what the viewer may see (APPROVED photos, in order). */
  photos: { id: string; url: string; category: string; width: number; height: number }[];
  provider: { displayName: string | null; profileId: string | null };
  availabilityConfirmedOn: string | null;
  /** Completed listing review (Phase 12, built by listingChecks). Absent in owner previews. */
  verification?: VerificationCheck[];
}

/** Whole-currency amount for display, e.g. ₹12,000. */
export const formatAmount = (amountMinor: number, currency: string) =>
  new Intl.NumberFormat(market.locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amountMinor / 100);

const formatIsoDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));

/**
 * The single rule for what other members see (decision D60). Returns null when the listing
 * is not complete enough to show. Never includes the owner id, account data, lifecycle
 * internals, private notes or an address.
 */
export function buildPublicListing(input: PublicListingInput, today = todayInMarket()) {
  const d = input.details;
  if (
    !d.title ||
    !d.description ||
    !d.locality ||
    !d.city ||
    d.rentMinor === null ||
    !d.rentBasis
  ) {
    return null;
  }
  const c = input.currency;
  const fact = (label: string, value: string | null | undefined): PublicFact[] =>
    value ? [{ label, value }] : [];

  const charges: PublicFact[] = [
    ...fact(
      "Deposit",
      d.depositMinor === null
        ? null
        : d.depositMinor === 0
          ? "No deposit"
          : formatAmount(d.depositMinor, c),
    ),
    ...fact(
      "Maintenance",
      d.maintenance === "SEPARATE" && d.maintenanceMinor !== null
        ? `${formatAmount(d.maintenanceMinor, c)} / month`
        : d.maintenance
          ? (MAINTENANCE_MODES.find((m) => m.value === d.maintenance)?.label ?? null)
          : null,
    ),
    ...fact("Utilities", d.utilities ? labelOf(UTILITY_MODES, d.utilities) : null),
    ...fact(
      "Brokerage",
      d.brokerageMinor !== null ? formatAmount(d.brokerageMinor, c) : "No brokerage",
    ),
    ...fact(
      "Other one-time charges",
      d.oneTimeChargesMinor !== null ? formatAmount(d.oneTimeChargesMinor, c) : null,
    ),
    ...fact(
      "Rent is paid",
      d.paymentFrequency !== "MONTHLY" ? labelOf(PAYMENT_FREQUENCIES, d.paymentFrequency) : null,
    ),
  ];

  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const space: PublicFact[] = [
    ...fact("Building", d.propertyType ? labelOf(PROPERTY_TYPES, d.propertyType) : null),
    ...fact("Furnishing", d.furnishing ? labelOf(FURNISHING, d.furnishing) : null),
    ...fact(
      "Bedrooms and bathrooms",
      d.bedrooms !== null && d.bathrooms !== null
        ? `${plural(d.bedrooms, "bedroom", "bedrooms")}, ${plural(d.bathrooms, "bathroom", "bathrooms")}`
        : null,
    ),
    ...fact(
      "Rooms available",
      d.listingType === "PRIVATE_ROOM" && d.availableRooms !== null
        ? plural(d.availableRooms, "room", "rooms")
        : null,
    ),
    ...fact(
      "Sharing",
      d.listingType === "SHARED_ROOM" && d.roomCapacity !== null
        ? `Room shared by ${d.roomCapacity} people${d.availableBeds !== null ? ` · ${plural(d.availableBeds, "bed", "beds")} available` : ""}`
        : null,
    ),
    ...fact(
      "Living there now",
      d.listingType !== "ENTIRE_FLAT" && d.currentOccupants !== null
        ? d.currentOccupants === 0
          ? "Nobody yet"
          : plural(d.currentOccupants, "person", "people")
        : null,
    ),
    ...fact(
      "Houses up to",
      d.maxOccupants !== null ? plural(d.maxOccupants, "person", "people") : null,
    ),
    ...fact("Floor", d.floor === null ? null : d.floor === 0 ? "Ground floor" : `Floor ${d.floor}`),
  ];

  const rules: PublicFact[] = RULES.filter((r) => d.rules[r.key]).map((r) => ({
    label: r.question,
    value: labelOf(r.options, d.rules[r.key]),
  }));

  const availableLabel =
    d.availability === "IMMEDIATE"
      ? "Now"
      : d.availableFrom
        ? d.availableFrom <= today
          ? "Now"
          : `From ${formatIsoDate(d.availableFrom)}`
        : null;
  const availability: PublicFact[] = [
    ...fact("Available", availableLabel),
    ...fact(
      "Minimum stay",
      d.minimumStayMonths === null
        ? null
        : d.minimumStayMonths === 0
          ? "No minimum"
          : plural(d.minimumStayMonths, "month", "months"),
    ),
    ...fact("Ideal stay", d.leaseDuration ? labelOf(LEASE_DURATIONS, d.leaseDuration) : null),
    ...fact(
      "Notice period",
      d.noticePeriodDays !== null ? labelOf(NOTICE_PERIODS, String(d.noticePeriodDays)) : null,
    ),
  ];

  const listing: PublicListing = {
    id: input.id,
    listingType: d.listingType,
    typeLabel: typeLabel(d.listingType),
    title: d.title,
    description: d.description,
    location: {
      locality: d.locality,
      city: d.city,
      regionLabel: regionLabel(d.region),
      landmark: d.landmark,
    },
    rent: {
      amountMinor: d.rentMinor,
      currency: c,
      basis: d.rentBasis,
      basisLabel: rentBasisTag(d.rentBasis),
      negotiable: d.rentNegotiable,
    },
    charges,
    space,
    amenities: LISTING_AMENITIES.filter((a) => d.amenities.includes(a.value)).map((a) => a.label),
    suitableFor: SUITABLE_FOR.filter((s) => d.suitableFor.includes(s.value)).map((s) => s.label),
    rules,
    availability,
    photos: input.photos.map((p) => ({
      ...p,
      alt: `${photoCategoryLabel(p.category)} photo of this ${typeLabel(d.listingType).toLowerCase()} listing`,
    })),
    provider: {
      displayName: input.provider.displayName,
      profileId: input.provider.profileId,
      roleLabel: providerRoleTag(d.providerRole),
    },
    availabilityConfirmedOn: input.availabilityConfirmedOn,
    verification: input.verification ?? [],
    card: {
      depositMinor: d.depositMinor,
      furnishingLabel: d.furnishing ? labelOf(FURNISHING, d.furnishing) : null,
      availableLabel,
      bedrooms: d.bedrooms,
    },
  };
  return listing;
}
