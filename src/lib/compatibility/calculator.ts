import { scoreAccommodation } from "./accommodation";
import { scoreBudget } from "./budget";
import {
  CATEGORY_KEYS,
  COMPATIBILITY_VERSION,
  DEFAULT_WEIGHTS,
  DISPLAY_MAX,
  DISPLAY_ROUNDING,
  MIN_CATEGORIES_FOR_SCORE,
  MIN_COVERAGE_FOR_SCORE,
  type CategoryKey,
  type CategoryWeights,
} from "./constants";
import { scoreInterests } from "./interests";
import { scoreLifestyle } from "./lifestyle";
import { scoreLocation } from "./location";
import { scoreTiming } from "./timing";
import type {
  CategoryResult,
  CompatibilityContext,
  CompatibilityProfile,
  CompatibilityResult,
  CompatibilitySummary,
} from "./types";

/** Rounded to the nearest 5 and capped below 100 (never presented as a perfect fit). */
export function displayScore(raw: number): number {
  return Math.min(DISPLAY_MAX, Math.round(raw / DISPLAY_ROUNDING) * DISPLAY_ROUNDING);
}

/**
 * The compatibility estimate between two people, from `viewer`'s point of view.
 *
 *   score = Σ weightᵢ × scoreᵢ ÷ Σ weightᵢ   over the categories that could be evaluated
 *   coverage = Σ weightᵢ (evaluated) ÷ Σ weightᵢ (all)
 *
 * Categories without enough shared information are left out and the remaining weights are
 * renormalised (TRD §8, KB §10), so nobody is marked down for skipping optional questions;
 * coverage says how much of the picture the score rests on. Below MIN_COVERAGE_FOR_SCORE or
 * MIN_CATEGORIES_FOR_SCORE there is no overall score at all.
 *
 * Pure and deterministic: same inputs (including `context.today`) → same output. The numbers
 * are symmetric — swapping viewer and other changes only the wording of the explanations.
 */
export function calculateCompatibility(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  context: CompatibilityContext,
  weights: CategoryWeights = DEFAULT_WEIGHTS,
): CompatibilityResult {
  for (const key of CATEGORY_KEYS) {
    if (!Number.isFinite(weights[key]) || weights[key] < 0) {
      throw new Error(`Invalid compatibility weight for ${key}`);
    }
  }
  const scorers: Record<CategoryKey, () => CategoryResult> = {
    budget: () => scoreBudget(viewer, other, weights.budget),
    location: () => scoreLocation(viewer, other, weights.location),
    lifestyle: () => scoreLifestyle(viewer, other, weights.lifestyle),
    interests: () => scoreInterests(viewer, other, weights.interests),
    accommodation: () => scoreAccommodation(viewer, other, weights.accommodation),
    timing: () => scoreTiming(viewer, other, weights.timing, context),
  };
  const categories = CATEGORY_KEYS.map((key) => scorers[key]());

  const totalWeight = categories.reduce((sum, c) => sum + c.weight, 0);
  const evaluated = categories.filter((c) => c.score !== null && c.weight > 0);
  const evaluatedWeight = evaluated.reduce((sum, c) => sum + c.weight, 0);
  const coverage = totalWeight > 0 ? evaluatedWeight / totalWeight : 0;

  const enough = evaluated.length >= MIN_CATEGORIES_FOR_SCORE && coverage >= MIN_COVERAGE_FOR_SCORE;
  const rawScore = enough
    ? (evaluated.reduce((sum, c) => sum + c.weight * (c.score as number), 0) / evaluatedWeight) *
      100
    : null;

  return {
    version: COMPATIBILITY_VERSION,
    rawScore,
    displayScore: rawScore === null ? null : displayScore(rawScore),
    coverage: Math.round(coverage * 100),
    evaluated: evaluated.map((c) => c.key),
    categories,
  };
}

/** What the browser receives: the rounded score, coverage and explanations; no raw numbers. */
export function toSummary(result: CompatibilityResult): CompatibilitySummary {
  return {
    version: result.version,
    score: result.displayScore,
    coverage: result.coverage,
    categories: result.categories.map((c) => ({
      key: c.key,
      label: c.label,
      weight: c.weight,
      status: c.status,
      positives: c.positives,
      differences: c.differences,
      missing: c.missing,
    })),
  };
}
