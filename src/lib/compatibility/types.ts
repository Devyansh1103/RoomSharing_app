import type { CategoryKey } from "./constants";

export type Importance = "MUST_HAVE" | "IMPORTANT" | "NICE_TO_HAVE" | "FLEXIBLE";

/**
 * What the engine may compare about one person. Built on the server from answers that person
 * shares with matches ("On my profile" or "Matches only"); anything private, sensitive,
 * unanswered or "Prefer not to say" is simply absent (null / empty), so it can neither move
 * the score nor appear in an explanation.
 */
export interface CompatibilityProfile {
  /** First name, for explanations ("Asha prefers…"). */
  name: string;
  context: "SEEKING_PLACE" | "HAVE_PLACE" | null;
  location: { city: string; localities: { key: string; name: string }[] } | null;
  /** For a person with a place: the rent share they expect from a flatmate. */
  rent: {
    minMinor: number | null;
    maxMinor: number;
    basis: "PER_PERSON" | "TOTAL";
    currency: string;
  } | null;
  accommodationTypes: string[] | null;
  spaceOffered: string | null;
  propertyTypes: string[] | null;
  furnishing: string[] | null;
  moveIn: {
    mode: "IMMEDIATE" | "FROM_DATE" | "FLEXIBLE";
    earliest: string | null;
    latest: string | null;
  } | null;
  leaseDuration: string | null;
  interests: { slug: string; label: string }[];
  /** Lifestyle answers by question key (single value or a list for multi-choice). */
  lifestyle: Record<string, string | string[]>;
  /** How much a field matters (housing field or lifestyle question key). Never displayed. */
  importance: Record<string, Importance>;
}

export interface CompatibilityContext {
  /** YYYY-MM-DD in the market time zone; makes move-in scoring deterministic. */
  today: string;
}

export type CategoryStatus = "aligned" | "partial" | "different" | "insufficient";

/** One category, from the viewer's point of view (the score itself is symmetric). */
export interface CategoryResult {
  key: CategoryKey;
  label: string;
  weight: number;
  status: CategoryStatus;
  /** 0–1; null when there wasn't enough shared information. */
  score: number | null;
  positives: string[];
  differences: string[];
  /** Why the category (or part of it) couldn't be compared. */
  missing: string[];
}

export interface CompatibilityResult {
  version: string;
  /** Unrounded 0–100 over the evaluated categories; null when coverage is too low. */
  rawScore: number | null;
  /** Rounded to 5 and capped below 100; what people see. */
  displayScore: number | null;
  /** Share of the total weight that could be evaluated, 0–100 (whole number). */
  coverage: number;
  evaluated: CategoryKey[];
  categories: CategoryResult[];
}

/** The part of a result that is sent to the browser (no unrounded number). */
export interface CompatibilitySummary {
  version: string;
  score: number | null;
  coverage: number;
  categories: Omit<CategoryResult, "score">[];
}
