import { CONTEXTS, FIELD_BY_KEY } from "@/lib/housing/catalog";
import { QUESTION_BY_KEY, type Question } from "@/lib/lifestyle/catalog";
import { FURNISHING, LISTING_TYPES, PROPERTY_TYPES } from "@/lib/listings/catalog";
import { LEASE_DURATIONS, LISTING_AMENITIES } from "@/lib/listings/values";
import { OCCUPATION_CATEGORIES, occupationCategoryText } from "@/lib/profile/catalog";

/**
 * Discovery filters (Phase 7). One definition per filter drives the query-string parser
 * (server), the filter panel, the active-filter chips and the URL — so what the page offers,
 * what the API accepts and what the chips describe can't drift apart.
 *
 * Query strings use whole currency units (₹12000, not paise) because the same string is the
 * page URL people see and share; the server converts to paise (TRD §6) before querying.
 * Lists are comma-separated. Unknown parameters are ignored.
 */

export interface FilterOption {
  value: string;
  label: string;
}

interface FilterBase {
  /** Query-string parameter name. */
  key: string;
  label: string;
  /** Shown under the control in the filter panel. */
  help?: string;
}

export type FilterDef = FilterBase &
  (
    | { kind: "choice"; options: FilterOption[] }
    | { kind: "multi"; options: FilterOption[]; match: "any" | "all" }
    | { kind: "text"; max: number }
    | { kind: "money" }
    | { kind: "count"; min: number; max: number }
    | { kind: "date" }
  );

const active = <T extends { retired?: boolean }>(options: T[]) => options.filter((o) => !o.retired);
const pick = (options: { value: string; label: string; retired?: boolean }[]): FilterOption[] =>
  active(options).map(({ value, label }) => ({ value, label }));

/** Highest amount (whole units) a money filter accepts; matches the stored limits. */
export const MONEY_FILTER_MAX = 1_000_000;
export const FILTER_TEXT_MAX = 60;

/* ───────────────────────────── Roommates ───────────────────────────── */

/**
 * Lifestyle answers that can be filtered on. Only answers a person chose to show ("On my
 * profile") ever match — see src/server/discovery/roommates.ts. Diet, alcohol and
 * health-related answers are deliberately not offered (KB §7, D52).
 */
export const LIFESTYLE_FILTER_KEYS = [
  "sleepSchedule",
  "cleaningFrequency",
  "socialPreference",
  "guestFrequency",
  "smoking",
] as const;

const lifestyleLabels: Record<(typeof LIFESTYLE_FILTER_KEYS)[number], string> = {
  sleepSchedule: "Sleep schedule",
  cleaningFrequency: "Cleaning routine",
  socialPreference: "At home",
  guestFrequency: "Guests",
  smoking: "Smoking",
};

/** "Prefer not to say" is never a filter value: choosing not to answer isn't a trait. */
function lifestyleOptions(question: Question): FilterOption[] {
  return "options" in question
    ? pick(question.options).filter((o) => o.value !== "PREFER_NOT_TO_SAY")
    : [];
}

export const ROOMMATE_FILTERS: FilterDef[] = [
  {
    key: "situation",
    label: "Situation",
    kind: "choice",
    options: CONTEXTS.map((c) => ({ value: c.value, label: c.label })),
  },
  { key: "city", label: "City", kind: "text", max: FILTER_TEXT_MAX },
  { key: "locality", label: "Area", kind: "text", max: FILTER_TEXT_MAX },
  {
    key: "minBudget",
    label: "Budget from",
    kind: "money",
    help: "Monthly rent, per person or total as each person states it.",
  },
  { key: "maxBudget", label: "Budget up to", kind: "money" },
  {
    key: "occupation",
    label: "Occupation",
    kind: "multi",
    match: "any",
    options: OCCUPATION_CATEGORIES.map((value) => ({
      value,
      label: occupationCategoryText[value],
    })),
  },
  {
    key: "accommodation",
    label: "Accommodation",
    kind: "multi",
    match: "any",
    options: pick(FIELD_BY_KEY.accommodationTypes.options ?? []),
    help: "What they'd consider, or the room they offer.",
  },
  {
    key: "moveInBy",
    label: "Can move in by",
    kind: "date",
    help: "Includes people moving now or with flexible dates.",
  },
  { key: "interests", label: "Interests", kind: "multi", match: "any", options: [] },
  ...LIFESTYLE_FILTER_KEYS.map((key): FilterDef => ({
    key,
    label: lifestyleLabels[key],
    kind: "multi",
    match: "any",
    options: lifestyleOptions(QUESTION_BY_KEY[key]),
  })),
];

export const ROOMMATE_SORTS = [
  { value: "recent", label: "Recently updated" },
  { value: "newest", label: "Newest members" },
] as const;
export type RoommateSort = (typeof ROOMMATE_SORTS)[number]["value"];

/* ───────────────────────────── Rooms ───────────────────────────── */

export const LISTING_FILTERS: FilterDef[] = [
  { key: "city", label: "City", kind: "text", max: FILTER_TEXT_MAX },
  { key: "locality", label: "Area", kind: "text", max: FILTER_TEXT_MAX },
  {
    key: "minRent",
    label: "Rent from",
    kind: "money",
    help: "Rent as listed — per person or for the whole place; each card says which.",
  },
  { key: "maxRent", label: "Rent up to", kind: "money" },
  { key: "maxDeposit", label: "Deposit up to", kind: "money" },
  { key: "type", label: "Room type", kind: "multi", match: "any", options: pick(LISTING_TYPES) },
  {
    key: "property",
    label: "Building",
    kind: "multi",
    match: "any",
    options: pick(PROPERTY_TYPES),
  },
  {
    key: "furnishing",
    label: "Furnishing",
    kind: "multi",
    match: "any",
    options: pick(FURNISHING),
  },
  { key: "minBedrooms", label: "Bedrooms (at least)", kind: "count", min: 1, max: 10 },
  {
    key: "amenities",
    label: "Amenities",
    kind: "multi",
    match: "all",
    options: pick(LISTING_AMENITIES),
    help: "Shows places that have all of the selected amenities.",
  },
  { key: "availableBy", label: "Available by", kind: "date" },
  { key: "stay", label: "Ideal stay", kind: "multi", match: "any", options: pick(LEASE_DURATIONS) },
];

export const LISTING_SORTS = [
  { value: "newest", label: "Newest listings" },
  { value: "recent", label: "Recently updated" },
  { value: "rent_asc", label: "Rent: low to high" },
  { value: "rent_desc", label: "Rent: high to low" },
] as const;
export type ListingSort = (typeof LISTING_SORTS)[number]["value"];

/* ───────────────────────────── Paging and limits ───────────────────────────── */

export const DISCOVERY_PAGE = { defaultSize: 12, maxSize: 30, cursorMax: 300 } as const;

/** Ranges whose ends must be in order: [lower key, upper key]. */
export const RANGE_PAIRS: [string, string][] = [
  ["minBudget", "maxBudget"],
  ["minRent", "maxRent"],
];
