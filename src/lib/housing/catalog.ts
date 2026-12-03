/**
 * Housing preferences catalog (Phase 5): the single source of truth for every housing
 * preference field, the regions list and the amenity catalog. Drives validation (client +
 * server), the guided flow, the review, public summaries, the generated DB CHECK
 * constraints (scripts/generate-housing-sql.mts) and docs/phase-5/data-dictionary.md.
 *
 * Import-free so Node can run the generator directly. Visibility and importance values are
 * the same as Phase 4 lifestyle (shared DB enums).
 *
 * Preferences describe what a person WANTS. They are never property facts — listings
 * (Phase 6) describe what is actually available.
 */

export type Visibility = "DISCOVERY" | "MATCHES" | "PRIVATE";
export type Importance = "MUST_HAVE" | "IMPORTANT" | "NICE_TO_HAVE" | "FLEXIBLE";
export const VISIBILITIES: Visibility[] = ["DISCOVERY", "MATCHES", "PRIVATE"];

/** Whose preferences these are (PRD §5 roles). Providers' property details are Phase 6 listings. */
export type HousingContext = "SEEKING_PLACE" | "HAVE_PLACE";
export const CONTEXTS: { value: HousingContext; label: string; description: string }[] = [
  {
    value: "SEEKING_PLACE",
    label: "I'm looking for a place",
    description: "A room, shared flat, PG or whole flat — alone or with others.",
  },
  {
    value: "HAVE_PLACE",
    label: "I have a place and I'm looking for a flatmate",
    description: "You already live somewhere and want someone to share it with.",
  },
];

export interface Option {
  value: string;
  label: string;
  /** Short tag for public summaries. */
  tag?: string;
  exclusive?: boolean;
  retired?: boolean;
}

/** States and union territories of India (app-defined slugs, not ISO codes). */
export const REGIONS: Option[] = [
  ["andaman-nicobar", "Andaman and Nicobar Islands"],
  ["andhra-pradesh", "Andhra Pradesh"],
  ["arunachal-pradesh", "Arunachal Pradesh"],
  ["assam", "Assam"],
  ["bihar", "Bihar"],
  ["chandigarh", "Chandigarh"],
  ["chhattisgarh", "Chhattisgarh"],
  ["dadra-nagar-haveli-daman-diu", "Dadra and Nagar Haveli and Daman and Diu"],
  ["delhi", "Delhi"],
  ["goa", "Goa"],
  ["gujarat", "Gujarat"],
  ["haryana", "Haryana"],
  ["himachal-pradesh", "Himachal Pradesh"],
  ["jammu-kashmir", "Jammu and Kashmir"],
  ["jharkhand", "Jharkhand"],
  ["karnataka", "Karnataka"],
  ["kerala", "Kerala"],
  ["ladakh", "Ladakh"],
  ["lakshadweep", "Lakshadweep"],
  ["madhya-pradesh", "Madhya Pradesh"],
  ["maharashtra", "Maharashtra"],
  ["manipur", "Manipur"],
  ["meghalaya", "Meghalaya"],
  ["mizoram", "Mizoram"],
  ["nagaland", "Nagaland"],
  ["odisha", "Odisha"],
  ["puducherry", "Puducherry"],
  ["punjab", "Punjab"],
  ["rajasthan", "Rajasthan"],
  ["sikkim", "Sikkim"],
  ["tamil-nadu", "Tamil Nadu"],
  ["telangana", "Telangana"],
  ["tripura", "Tripura"],
  ["uttar-pradesh", "Uttar Pradesh"],
  ["uttarakhand", "Uttarakhand"],
  ["west-bengal", "West Bengal"],
].map(([value, label]) => ({ value, label }));

/**
 * Amenity catalog — reusable by Phase 6 listings (which will state what a property HAS).
 * Here, choosing one means "I would like this", never "this property has it".
 */
export const AMENITY_GROUPS = [
  { id: "essentials", title: "Essentials" },
  { id: "room", title: "In the room" },
  { id: "building", title: "Building" },
  { id: "around", title: "House rules and surroundings" },
] as const;
export type AmenityGroup = (typeof AMENITY_GROUPS)[number]["id"];

export const AMENITIES: (Option & {
  group: AmenityGroup;
  /** A preference only: listings state this through a house rule instead (Phase 6). */
  notForListings?: boolean;
})[] = [
  { group: "essentials", value: "WIFI", label: "Wi-Fi" },
  { group: "essentials", value: "WATER_SUPPLY", label: "Reliable water supply" },
  { group: "essentials", value: "POWER_BACKUP", label: "Power backup" },
  { group: "essentials", value: "GEYSER", label: "Geyser / hot water" },
  { group: "essentials", value: "KITCHEN", label: "Kitchen access" },
  { group: "essentials", value: "WASHING_MACHINE", label: "Washing machine" },
  { group: "essentials", value: "REFRIGERATOR", label: "Refrigerator" },
  { group: "essentials", value: "WATER_PURIFIER", label: "Water purifier" },
  { group: "room", value: "BED", label: "Bed" },
  { group: "room", value: "WARDROBE", label: "Wardrobe" },
  { group: "room", value: "STUDY_TABLE", label: "Study table" },
  { group: "room", value: "AIR_CONDITIONING", label: "Air conditioning" },
  { group: "room", value: "ATTACHED_BATHROOM", label: "Attached bathroom" },
  { group: "room", value: "BALCONY", label: "Balcony" },
  { group: "building", value: "LIFT", label: "Lift" },
  { group: "building", value: "PARKING", label: "Parking" },
  { group: "building", value: "SECURITY", label: "Security staff" },
  { group: "building", value: "CCTV", label: "CCTV in common areas" },
  { group: "building", value: "GYM", label: "Gym" },
  { group: "building", value: "HOUSEKEEPING", label: "Housekeeping" },
  { group: "building", value: "COMMON_LOUNGE", label: "Common lounge" },
  { group: "around", value: "PETS_ALLOWED", label: "Pets allowed", notForListings: true },
  { group: "around", value: "NEAR_PUBLIC_TRANSPORT", label: "Near public transport" },
];
export const AMENITY_LIMIT = AMENITIES.length;

export const SECTIONS = [
  {
    id: "situation",
    title: "Your situation",
    intro: "Tell us whether you're looking for a place or for someone to share yours.",
  },
  {
    id: "location",
    title: "Location",
    intro: "Areas only — never your address. You can add several localities.",
  },
  {
    id: "budget",
    title: "Budget and rent",
    intro: "Amounts are monthly unless stated. Say whether it's your share or the whole rent.",
  },
  { id: "accommodation", title: "Accommodation type", intro: "What kind of place you're open to." },
  {
    id: "room",
    title: "Room and property",
    intro: "Leave anything you don't mind about unanswered — that's never read as a “no”.",
  },
  {
    id: "amenities",
    title: "Amenities and facilities",
    intro: "Things you'd like. You can mark how much each one matters.",
  },
  {
    id: "timing",
    title: "Move-in and lease",
    intro: "When you'd like to move and for how long. Preferences, not promises.",
  },
  { id: "additional", title: "Additional requirements", intro: "Optional and private." },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

type Kind =
  | "single"
  | "multi"
  | "location"
  | "text"
  | "count"
  | "money"
  | "moneyRange"
  | "moveIn"
  | "amenities";

export interface Field {
  key: string;
  section: SectionId;
  kind: Kind;
  /** Contexts this field applies to. Answers for other contexts are cleared on save. */
  contexts: HousingContext[];
  question: string;
  /** Context-specific wording. */
  questionFor?: Partial<Record<HousingContext, string>>;
  help?: string;
  helpFor?: Partial<Record<HousingContext, string>>;
  required?: boolean;
  sensitive?: boolean;
  health?: boolean;
  defaultVisibility: Visibility;
  allowedVisibilities?: Visibility[];
  importance?: boolean;
  options?: Option[];
  /** count: inclusive bounds. text: max length. */
  min?: number;
  max?: number;
  maxLength?: number;
}

const BOTH: HousingContext[] = ["SEEKING_PLACE", "HAVE_PLACE"];
const SEEKER: HousingContext[] = ["SEEKING_PLACE"];
const HOST: HousingContext[] = ["HAVE_PLACE"];

export const FIELDS: Field[] = [
  {
    key: "context",
    section: "situation",
    kind: "single",
    contexts: BOTH,
    required: true,
    question: "Which describes you best?",
    defaultVisibility: "DISCOVERY",
    options: CONTEXTS.map((c) => ({
      value: c.value,
      label: c.label,
      tag: c.value === "SEEKING_PLACE" ? "Looking for a place" : "Has a place to share",
    })),
  },
  {
    key: "location",
    section: "location",
    kind: "location",
    contexts: BOTH,
    required: true,
    question: "Where do you want to live?",
    questionFor: { HAVE_PLACE: "Where is your place? (area only)" },
    help: "Add up to 8 localities in one city. Neighbourhood names only — no street or building.",
    helpFor: {
      HAVE_PLACE: "Give the locality only. Your exact address is never asked for or shown.",
    },
    defaultVisibility: "DISCOVERY",
    importance: true,
  },
  {
    key: "landmark",
    section: "location",
    kind: "text",
    contexts: SEEKER,
    maxLength: 80,
    question: "Somewhere you'd like to be near",
    help: "Optional, e.g. a college, office park or metro line. Private by default.",
    defaultVisibility: "PRIVATE",
  },
  {
    key: "maxCommuteKm",
    section: "location",
    kind: "count",
    contexts: SEEKER,
    min: 1,
    max: 50,
    question: "Maximum distance from that place (km)",
    help: "Optional. Used later to suggest nearby areas — no map search yet.",
    defaultVisibility: "PRIVATE",
    importance: true,
  },
  {
    key: "rent",
    section: "budget",
    kind: "moneyRange",
    contexts: BOTH,
    question: "Monthly rent budget",
    questionFor: { HAVE_PLACE: "Rent share you'd expect from a flatmate (per month)" },
    defaultVisibility: "MATCHES",
    importance: true,
  },
  {
    key: "maxDeposit",
    section: "budget",
    kind: "money",
    contexts: BOTH,
    question: "Maximum security deposit you can pay",
    questionFor: { HAVE_PLACE: "Deposit you'd ask a flatmate for" },
    defaultVisibility: "MATCHES",
    importance: true,
  },
  {
    key: "maintenanceBudget",
    section: "budget",
    kind: "money",
    contexts: SEEKER,
    question: "Monthly maintenance you can pay",
    help: "Optional. Leave empty if you don't know.",
    defaultVisibility: "PRIVATE",
  },
  {
    key: "utilityBudget",
    section: "budget",
    kind: "money",
    contexts: SEEKER,
    question: "Monthly utilities budget (electricity, water, internet)",
    help: "Optional.",
    defaultVisibility: "PRIVATE",
  },
  {
    key: "accommodationTypes",
    section: "accommodation",
    kind: "multi",
    contexts: SEEKER,
    question: "Which types of accommodation would you consider?",
    help: "Choose all that apply.",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "PRIVATE_ROOM", label: "Private room in a shared flat", tag: "Private room" },
      { value: "SHARED_ROOM", label: "Shared room", tag: "Shared room" },
      { value: "ENTIRE_FLAT", label: "Entire flat or apartment", tag: "Entire flat" },
      { value: "STUDIO", label: "Studio apartment", tag: "Studio" },
      { value: "PG", label: "Paying guest (PG)", tag: "PG" },
    ],
  },
  {
    key: "spaceOffered",
    section: "accommodation",
    kind: "single",
    contexts: HOST,
    question: "What would your flatmate get?",
    help: "Just the arrangement. Property details go in a listing later.",
    defaultVisibility: "DISCOVERY",
    options: [
      { value: "PRIVATE_ROOM", label: "Their own room", tag: "Offers a private room" },
      { value: "SHARED_ROOM", label: "A shared room", tag: "Offers a shared room" },
    ],
  },
  {
    key: "propertyTypes",
    section: "room",
    kind: "multi",
    contexts: SEEKER,
    question: "Type of building",
    defaultVisibility: "MATCHES",
    importance: true,
    options: [
      { value: "APARTMENT", label: "Apartment or flat" },
      { value: "INDEPENDENT_HOUSE", label: "Independent house" },
      { value: "NO_PREFERENCE", label: "No preference", exclusive: true },
    ],
  },
  {
    key: "occupancy",
    section: "room",
    kind: "single",
    contexts: SEEKER,
    question: "Sharing your room",
    defaultVisibility: "MATCHES",
    importance: true,
    options: [
      { value: "SINGLE", label: "Just me in the room" },
      { value: "SHARING_OK", label: "Happy to share a room" },
      { value: "NO_PREFERENCE", label: "No preference" },
    ],
  },
  {
    key: "minBedrooms",
    section: "room",
    kind: "count",
    contexts: SEEKER,
    min: 1,
    max: 6,
    question: "Bedrooms (at least)",
    help: "Mainly for entire flats. Leave empty if it doesn't matter.",
    defaultVisibility: "MATCHES",
  },
  {
    key: "minBathrooms",
    section: "room",
    kind: "count",
    contexts: SEEKER,
    min: 1,
    max: 5,
    question: "Bathrooms (at least)",
    defaultVisibility: "MATCHES",
  },
  {
    key: "furnishing",
    section: "room",
    kind: "multi",
    contexts: SEEKER,
    question: "Furnishing",
    help: "Choose all you'd accept.",
    defaultVisibility: "MATCHES",
    importance: true,
    options: [
      { value: "FURNISHED", label: "Furnished" },
      { value: "SEMI_FURNISHED", label: "Semi-furnished" },
      { value: "UNFURNISHED", label: "Unfurnished" },
      { value: "NO_PREFERENCE", label: "No preference", exclusive: true },
    ],
  },
  {
    key: "amenities",
    section: "amenities",
    kind: "amenities",
    contexts: SEEKER,
    question: "Amenities you'd like",
    help: "Your wishes — not facts about any property.",
    defaultVisibility: "MATCHES",
  },
  {
    key: "moveIn",
    section: "timing",
    kind: "moveIn",
    contexts: BOTH,
    question: "When would you like to move in?",
    questionFor: { HAVE_PLACE: "When should your flatmate move in?" },
    defaultVisibility: "DISCOVERY",
    importance: true,
  },
  {
    key: "leaseDuration",
    section: "timing",
    kind: "single",
    contexts: BOTH,
    question: "How long do you plan to stay?",
    questionFor: { HAVE_PLACE: "How long should your flatmate plan to stay?" },
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "LT_1M", label: "Less than 1 month", tag: "Under a month" },
      { value: "M1_3", label: "1–3 months", tag: "1–3 months" },
      { value: "M3_6", label: "3–6 months", tag: "3–6 months" },
      { value: "M6_12", label: "6–12 months", tag: "6–12 months" },
      { value: "GT_12M", label: "More than 12 months", tag: "12+ months" },
      { value: "FLEXIBLE", label: "Flexible / no preference", tag: "Flexible stay" },
    ],
  },
  {
    key: "accessibilityNeeds",
    section: "additional",
    kind: "multi",
    contexts: BOTH,
    sensitive: true,
    health: true,
    question: "Accessibility needs",
    help: "Only if you'd like to share. Always private — never shown to anyone.",
    defaultVisibility: "PRIVATE",
    allowedVisibilities: ["PRIVATE"],
    options: [
      { value: "STEP_FREE", label: "Step-free entrance" },
      { value: "LIFT_ACCESS", label: "Lift access" },
      { value: "GROUND_FLOOR", label: "Ground-floor room" },
      { value: "ACCESSIBLE_BATHROOM", label: "Accessible bathroom" },
      { value: "DISCUSS", label: "Something else — I'll discuss it" },
    ],
  },
];

export const FIELD_BY_KEY: Record<string, Field> = Object.fromEntries(
  FIELDS.map((f) => [f.key, f]),
);
export const REQUIRED_KEYS = FIELDS.filter((f) => f.required).map((f) => f.key);

export const RENT_BASES: Option[] = [
  { value: "PER_PERSON", label: "My share per month" },
  { value: "TOTAL", label: "Total rent per month" },
];

export const MOVE_IN_MODES: Option[] = [
  { value: "IMMEDIATE", label: "As soon as possible" },
  { value: "FROM_DATE", label: "From a date" },
  { value: "FLEXIBLE", label: "I'm flexible" },
];

export const LOCALITY_LIMIT = 8;
/** Money caps, in paise (minor units, TRD §6): ₹10,00,000 per month / ₹50,00,000 deposit. */
export const MONEY_LIMITS = { monthlyMaxMinor: 100_000_000, depositMaxMinor: 500_000_000 };
/** Move-in dates may be at most this many days ahead. */
export const MOVE_IN_HORIZON_DAYS = 730;

export function allowedVisibilities(field: Field): Visibility[] {
  return field.allowedVisibilities ?? VISIBILITIES;
}

export function appliesTo(field: Field, context: HousingContext | null | undefined): boolean {
  return context ? field.contexts.includes(context) : field.key === "context";
}

export function questionText(field: Field, context: HousingContext | null | undefined): string {
  return (context && field.questionFor?.[context]) || field.question;
}

export function helpText(
  field: Field,
  context: HousingContext | null | undefined,
): string | undefined {
  return (context && field.helpFor?.[context]) || field.help;
}
