import { formatMoney } from "@/lib/format";
import { buildCategory, clamp01, weighted, type Comparison } from "./shared";
import type { CategoryResult, CompatibilityProfile } from "./types";

const money = (amountMinor: number, currency: string) => formatMoney({ amountMinor, currency });

/**
 * Budget (KB §10: interval overlap / affordability). Both people's monthly rent ranges are
 * compared as intervals (no lower bound = from zero):
 * - overlapping: 0.7–1, higher the more of the narrower range is shared;
 * - apart: 0.5 for touching ranges, falling to 0 once the gap is 20% of the higher maximum.
 *
 * For someone with a place, "rent" is the share they expect from a flatmate, so seeker vs host
 * compares budget with asking share. Not compared (insufficient, never a low score) when either
 * budget isn't shared, when both people have a place (neither is paying the other), or when one
 * states a per-person amount and the other a total (they aren't the same quantity).
 */
export function scoreBudget(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  weight: number,
): CategoryResult {
  const missing: string[] = [];
  if (!viewer.rent) missing.push("You haven't shared a budget with matches.");
  if (!other.rent) missing.push(`${other.name} hasn't shared a budget with matches.`);
  if (!viewer.rent || !other.rent) return buildCategory("budget", weight, [], missing);

  if (viewer.context === "HAVE_PLACE" && other.context === "HAVE_PLACE") {
    return buildCategory(
      "budget",
      weight,
      [],
      ["Budgets aren't compared because you both have a place to share."],
    );
  }
  if (viewer.rent.basis !== other.rent.basis) {
    return buildCategory(
      "budget",
      weight,
      [],
      ["Budgets aren't compared: one is a per-person amount and the other a total rent."],
    );
  }

  const lowA = viewer.rent.minMinor ?? 0;
  const highA = viewer.rent.maxMinor;
  const lowB = other.rent.minMinor ?? 0;
  const highB = other.rent.maxMinor;
  const overlap = Math.min(highA, highB) - Math.max(lowA, lowB);
  const currency = viewer.rent.currency;
  const { weight: w, mustHave } = weighted(viewer, other, "rent");

  let comparison: Comparison;
  if (overlap >= 0) {
    const narrower = Math.min(highA - lowA, highB - lowB);
    const shared = narrower <= 0 ? 1 : clamp01(overlap / narrower);
    const host = [viewer, other].find((p) => p.context === "HAVE_PLACE");
    const positive = host
      ? host === other
        ? `The rent share ${other.name} expects fits your budget.`
        : `${other.name}'s budget fits the rent share you expect.`
      : `Your budgets overlap (${money(Math.max(lowA, lowB), currency)}–${money(Math.min(highA, highB), currency)} a month).`;
    comparison = { score: 0.7 + 0.3 * shared, weight: w, mustHave, positive };
  } else {
    const gap = -overlap;
    const relative = gap / Math.max(highA, highB);
    comparison = {
      score: clamp01(0.5 - 2.5 * relative),
      weight: w,
      mustHave,
      difference: `Your budgets don't overlap — they're about ${money(gap, currency)} a month apart.`,
    };
  }
  return buildCategory("budget", weight, [comparison], missing);
}
