import {
  CATEGORY_LABELS,
  HARD_CONFLICT_CATEGORY_CAP,
  HARD_CONFLICT_MAX,
  IMPORTANCE_MULTIPLIER,
  STATUS_THRESHOLDS,
  type CategoryKey,
} from "./constants";
import type { CategoryResult, CategoryStatus, CompatibilityProfile, Importance } from "./types";

/** One comparison inside a category. Scores are 0–1 and symmetric between the two people. */
export interface Comparison {
  score: number;
  /** Relative weight inside the category (importance already applied). */
  weight: number;
  /** Either person marked it must-have. */
  mustHave: boolean;
  /** Shown under "what lines up" (only for scores that are clearly good). */
  positive?: string;
  /** Shown under "worth talking about". */
  difference?: string;
}

const importanceFactor = (importance: Importance | undefined) =>
  importance ? IMPORTANCE_MULTIPLIER[importance] : 1;

/**
 * The weight of a comparison: the higher of the two people's importance, so something that
 * matters a lot to either of them counts for more. Importance itself is never displayed (D41).
 */
export function weighted(
  a: CompatibilityProfile,
  b: CompatibilityProfile,
  key: string,
  base = 1,
): { weight: number; mustHave: boolean } {
  const ia = a.importance[key];
  const ib = b.importance[key];
  return {
    weight: base * Math.max(importanceFactor(ia), importanceFactor(ib)),
    mustHave: ia === "MUST_HAVE" || ib === "MUST_HAVE",
  };
}

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Distance on an ordered scale → score: same 1, next step 0.6, two steps 0.2, further 0. */
export function ordinalScore(distance: number): number {
  return [1, 0.6, 0.2][distance] ?? 0;
}

export function statusOf(score: number | null, hardConflict = false): CategoryStatus {
  if (score === null) return "insufficient";
  if (hardConflict) return "different";
  if (score >= STATUS_THRESHOLDS.aligned) return "aligned";
  if (score >= STATUS_THRESHOLDS.partial) return "partial";
  return "different";
}

/**
 * Builds a category from its comparisons. No comparisons → insufficient (never a low score).
 * A must-have comparison that clearly fails caps the category and marks it as differing, so it
 * can't be averaged away by unrelated agreement.
 */
export function buildCategory(
  key: CategoryKey,
  weight: number,
  comparisons: Comparison[],
  missing: string[],
  options: { minComparisons?: number } = {},
): CategoryResult {
  const enough = comparisons.length >= (options.minComparisons ?? 1);
  if (!enough) {
    return {
      key,
      label: CATEGORY_LABELS[key],
      weight,
      status: "insufficient",
      score: null,
      positives: [],
      differences: [],
      missing,
    };
  }
  const total = comparisons.reduce((sum, c) => sum + c.weight, 0);
  let score = comparisons.reduce((sum, c) => sum + c.score * c.weight, 0) / total;
  const hardConflict = comparisons.some((c) => c.mustHave && c.score <= HARD_CONFLICT_MAX);
  if (hardConflict) score = Math.min(score, HARD_CONFLICT_CATEGORY_CAP);
  // Most important first, so the top of each list is what matters most.
  const byWeight = [...comparisons].sort((x, y) => y.weight - x.weight);
  return {
    key,
    label: CATEGORY_LABELS[key],
    weight,
    status: statusOf(score, hardConflict),
    score,
    positives: byWeight.flatMap((c) => (c.positive ? [c.positive] : [])),
    differences: byWeight.flatMap((c) => (c.difference ? [c.difference] : [])),
    missing,
  };
}

/** "Asha and Kabir" / "A, B and C". */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export function labelOf(options: { value: string; label: string }[] | undefined, value: string) {
  return options?.find((o) => o.value === value)?.label ?? value;
}

/** Lower-case first letter, for labels used mid-sentence ("a private room"). */
export const lower = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
