import { buildCategory, joinList, weighted } from "./shared";
import type { CategoryResult, CompatibilityProfile } from "./types";

const cityKey = (city: string) => city.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Location (KB §10: preferred-area overlap; never precise location). Uses only the city and
 * named localities people chose (area level). There is no geocoding (D56), so nothing is
 * inferred about distance: "nearby" areas can't be recognised, only the same ones.
 * - same city and at least one shared locality: 1
 * - same city, one of them open to any area of it: 0.8
 * - same city, different localities: 0.55
 * - different cities: 0
 */
export function scoreLocation(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  weight: number,
): CategoryResult {
  const missing: string[] = [];
  if (!viewer.location) missing.push("You haven't shared where you want to live.");
  if (!other.location) missing.push(`${other.name} hasn't shared a location with matches.`);
  if (!viewer.location || !other.location) return buildCategory("location", weight, [], missing);

  const { weight: w, mustHave } = weighted(viewer, other, "location");
  const mine = viewer.location;
  const theirs = other.location;
  const otherPlace =
    other.context === "HAVE_PLACE" ? `${other.name}'s place is` : `${other.name} is looking`;

  if (cityKey(mine.city) !== cityKey(theirs.city)) {
    return buildCategory(
      "location",
      weight,
      [
        {
          score: 0,
          weight: w,
          mustHave,
          difference: `Different cities: you chose ${mine.city}; ${otherPlace} in ${theirs.city}.`,
        },
      ],
      missing,
    );
  }

  const theirKeys = new Set(theirs.localities.map((l) => l.key));
  const shared = mine.localities.filter((l) => theirKeys.has(l.key)).map((l) => l.name);
  if (shared.length > 0) {
    return buildCategory(
      "location",
      weight,
      [
        {
          score: 1,
          weight: w,
          mustHave,
          positive: `You both chose ${joinList(shared)} in ${mine.city}.`,
        },
      ],
      missing,
    );
  }
  if (mine.localities.length === 0 || theirs.localities.length === 0) {
    const open = mine.localities.length === 0 ? "you're" : `${other.name} is`;
    return buildCategory(
      "location",
      weight,
      [
        {
          score: 0.8,
          weight: w,
          mustHave,
          positive: `Same city (${mine.city}), and ${open} open to any area.`,
        },
      ],
      missing,
    );
  }
  return buildCategory(
    "location",
    weight,
    [
      {
        score: 0.55,
        weight: w,
        mustHave,
        positive: `You're both in ${mine.city}.`,
        difference: `Different areas: you chose ${joinList(mine.localities.map((l) => l.name))}; ${otherPlace} in ${joinList(theirs.localities.map((l) => l.name))}.`,
      },
    ],
    missing,
  );
}
