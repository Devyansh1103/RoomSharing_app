/**
 * Compatibility scoring configuration (Phase 8, PRD §9, TRD §8, KB §10).
 *
 * The category weights are the documents' **provisional** hypotheses, not approved product
 * values (decision log D90). They live here, in one place, so they can be changed without
 * touching the scorers. Change COMPATIBILITY_VERSION whenever weights, thresholds or rules
 * change, so a score can always be traced to the rules that produced it (TRD §8).
 */

export const COMPATIBILITY_VERSION = "compat-v1";

export const CATEGORY_KEYS = [
  "budget",
  "location",
  "lifestyle",
  "interests",
  "accommodation",
  "timing",
] as const;
export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export type CategoryWeights = Record<CategoryKey, number>;

/** Provisional weights (percent). Must be non-negative; they needn't sum to 100. */
export const DEFAULT_WEIGHTS: CategoryWeights = {
  budget: 25,
  location: 25,
  lifestyle: 20,
  interests: 10,
  accommodation: 10,
  timing: 10,
};

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  budget: "Budget",
  location: "Location",
  lifestyle: "Lifestyle",
  interests: "Shared interests",
  accommodation: "Accommodation",
  timing: "Move-in timing",
};

/** Category status from its 0–1 score. */
export const STATUS_THRESHOLDS = { aligned: 0.75, partial: 0.4 } as const;

/**
 * No overall score unless at least this share of the total weight could be evaluated, and at
 * least MIN_CATEGORIES categories — otherwise the number would rest on too little.
 */
export const MIN_COVERAGE_FOR_SCORE = 0.5;
export const MIN_CATEGORIES_FOR_SCORE = 2;

/** Lifestyle needs this many comparable answers before it says anything. */
export const MIN_LIFESTYLE_COMPARISONS = 3;

/**
 * Displayed scores are rounded to the nearest 5 (existing UI rule) and capped, so a score is
 * never shown as 100% — it is an estimate, not proof of perfect compatibility.
 */
export const DISPLAY_ROUNDING = 5;
export const DISPLAY_MAX = 95;

/** How much a comparison counts when either person said how much it matters (D41). */
export const IMPORTANCE_MULTIPLIER = {
  MUST_HAVE: 3,
  IMPORTANT: 2,
  NICE_TO_HAVE: 1,
  FLEXIBLE: 0.5,
} as const;

/** A comparison scoring at or below this, on something marked must-have, is a hard conflict. */
export const HARD_CONFLICT_MAX = 0.2;
/** A category with a hard conflict scores at most this and is shown as "differs". */
export const HARD_CONFLICT_CATEGORY_CAP = 0.3;

/** Move-in windows: IMMEDIATE and open-ended dates are treated as this many days long. */
export const MOVE_IN_WINDOW_DAYS = 30;
