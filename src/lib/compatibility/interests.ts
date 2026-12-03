import { buildCategory, joinList } from "./shared";
import type { CategoryResult, CompatibilityProfile } from "./types";

/**
 * Shared interests (KB §10). Compared by the catalog's stable slugs, never display names.
 * Score = shared ÷ the smaller list (overlap coefficient), so someone who picked few interests
 * isn't penalised for it the way a Jaccard ratio would. No shared interests scores 0 but is
 * described neutrally; an empty list on either side is "not enough information" (no division
 * by zero, no penalty).
 */
export function scoreInterests(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  weight: number,
): CategoryResult {
  const missing: string[] = [];
  if (viewer.interests.length === 0) missing.push("You haven't added any interests.");
  if (other.interests.length === 0) missing.push(`${other.name} hasn't added any interests.`);
  if (missing.length > 0) return buildCategory("interests", weight, [], missing);

  const theirs = new Set(other.interests.map((i) => i.slug));
  const shared = viewer.interests.filter((i) => theirs.has(i.slug));
  const score = shared.length / Math.min(viewer.interests.length, other.interests.length);
  return buildCategory(
    "interests",
    weight,
    [
      shared.length > 0
        ? {
            score,
            weight: 1,
            mustHave: false,
            positive: `You both listed ${joinList(shared.map((i) => i.label))}.`,
          }
        : {
            score: 0,
            weight: 1,
            mustHave: false,
            difference:
              "No interests in common yet — a chance to find out what each of you enjoys.",
          },
    ],
    missing,
  );
}
