import { FIELD_BY_KEY } from "@/lib/housing/catalog";
import { buildCategory, joinList, labelOf, lower, weighted, type Comparison } from "./shared";
import type { CategoryResult, CompatibilityProfile } from "./types";

const NO_PREFERENCE = "NO_PREFERENCE";
const labels = (key: string, values: string[]) =>
  values.map((v) => lower(labelOf(FIELD_BY_KEY[key]?.options, v)));

/** Two "any of these" lists: overlap, or either side has no preference. */
function listsMeet(a: string[], b: string[]) {
  if (a.includes(NO_PREFERENCE) || b.includes(NO_PREFERENCE)) return true;
  return a.some((v) => b.includes(v));
}

/**
 * Accommodation (KB §10: room type, occupancy, amenities, furnishing). Compares housing
 * *preferences*, never a listing:
 * - someone looking + someone with a place: is the space offered one of the types the seeker
 *   would consider? (the main fit; a must-have mismatch is a hard conflict)
 * - two people looking: do the accommodation types they'd consider overlap? Building type and
 *   furnishing are compared too when both shared them.
 * - two people with a place: noted as a difference — neither is looking for a home.
 * Amenities aren't compared: only seekers state them, so there's nothing to compare them with.
 */
export function scoreAccommodation(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  weight: number,
): CategoryResult {
  const missing: string[] = [];
  if (!viewer.context || !other.context) {
    return buildCategory(
      "accommodation",
      weight,
      [],
      ["Not compared: housing situations haven't both been shared."],
    );
  }
  const comparisons: Comparison[] = [];

  if (viewer.context === "HAVE_PLACE" && other.context === "HAVE_PLACE") {
    comparisons.push({
      score: 0.25,
      weight: 1,
      mustHave: false,
      difference: "You both have a place to share, so neither of you is looking for a room.",
    });
    return buildCategory("accommodation", weight, comparisons, missing);
  }

  if (viewer.context !== other.context) {
    const seeker = viewer.context === "SEEKING_PLACE" ? viewer : other;
    const host = seeker === viewer ? other : viewer;
    if (seeker.accommodationTypes && host.spaceOffered) {
      const fits = seeker.accommodationTypes.includes(host.spaceOffered);
      const offered = lower(labelOf(FIELD_BY_KEY.spaceOffered?.options, host.spaceOffered));
      const wanted = joinList(labels("accommodationTypes", seeker.accommodationTypes));
      const hostName = host === viewer ? "You offer" : `${host.name} offers`;
      const seekerName = seeker === viewer ? "you're" : `${seeker.name} is`;
      comparisons.push({
        score: fits ? 1 : 0,
        ...weighted(seeker, host, "accommodationTypes"),
        ...(fits
          ? { positive: `${hostName} ${offered}, which ${seekerName} open to.` }
          : { difference: `${hostName} ${offered}; ${seekerName} looking for ${wanted}.` }),
      });
    } else {
      if (!host.spaceOffered) {
        missing.push(
          host === viewer
            ? "You haven't shared what space you're offering."
            : `${host.name} hasn't shared what space is on offer.`,
        );
      }
      if (!seeker.accommodationTypes) {
        missing.push(
          seeker === viewer
            ? "You haven't shared the types of place you'd consider."
            : `${seeker.name} hasn't shared the types of place they'd consider.`,
        );
      }
    }
    return buildCategory("accommodation", weight, comparisons, missing);
  }

  // Both looking for a place (possibly together).
  const pairs: { key: "accommodationTypes" | "propertyTypes" | "furnishing"; topic: string }[] = [
    { key: "accommodationTypes", topic: "types of place" },
    { key: "propertyTypes", topic: "building type" },
    { key: "furnishing", topic: "furnishing" },
  ];
  for (const { key, topic } of pairs) {
    const mine = viewer[key];
    const theirs = other[key];
    if (!mine || !theirs) {
      if (key === "accommodationTypes") {
        missing.push(
          !mine
            ? "You haven't shared the types of place you'd consider."
            : `${other.name} hasn't shared the types of place they'd consider.`,
        );
      }
      continue;
    }
    const meet = listsMeet(mine, theirs);
    const common = mine.filter((v) => theirs.includes(v) && v !== NO_PREFERENCE);
    comparisons.push({
      score: meet ? 1 : 0,
      ...weighted(viewer, other, key),
      ...(meet
        ? {
            positive:
              common.length > 0
                ? `You'd both consider ${joinList(labels(key, common))}.`
                : `Your ${topic} preferences are compatible.`,
          }
        : {
            difference: `Different ${topic}: you'd consider ${joinList(labels(key, mine))}; ${other.name} would consider ${joinList(labels(key, theirs))}.`,
          }),
    });
  }
  return buildCategory("accommodation", weight, comparisons, missing);
}
