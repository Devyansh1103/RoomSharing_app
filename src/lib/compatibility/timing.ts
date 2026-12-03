import { FIELD_BY_KEY } from "@/lib/housing/catalog";
import { addDays } from "@/lib/housing/values";
import { MOVE_IN_WINDOW_DAYS } from "./constants";
import { buildCategory, labelOf, lower, ordinalScore, weighted, type Comparison } from "./shared";
import type { CategoryResult, CompatibilityContext, CompatibilityProfile } from "./types";

type MoveIn = NonNullable<CompatibilityProfile["moveIn"]>;

const LEASE_ORDER = ["LT_1M", "M1_3", "M3_6", "M6_12", "GT_12M"];

const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const later = (a: string, b: string) => (a > b ? a : b);

/** A move-in answer as a [from, to] date window; past dates start today. */
function windowOf(moveIn: MoveIn, today: string): [string, string] {
  if (moveIn.mode === "IMMEDIATE") return [today, addDays(today, MOVE_IN_WINDOW_DAYS)];
  const from = later(moveIn.earliest ?? today, today);
  const to = moveIn.latest ? later(moveIn.latest, from) : addDays(from, MOVE_IN_WINDOW_DAYS);
  return [from, to];
}

function moveInComparison(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  today: string,
): Comparison {
  const { weight, mustHave } = weighted(viewer, other, "moveIn");
  const mine = viewer.moveIn!;
  const theirs = other.moveIn!;
  if (mine.mode === "FLEXIBLE" || theirs.mode === "FLEXIBLE") {
    const who =
      mine.mode === "FLEXIBLE" && theirs.mode === "FLEXIBLE"
        ? "You're both"
        : mine.mode === "FLEXIBLE"
          ? "You're"
          : `${other.name} is`;
    return { score: 0.85, weight, mustHave, positive: `${who} flexible about when to move in.` };
  }
  const [aFrom, aTo] = windowOf(mine, today);
  const [bFrom, bTo] = windowOf(theirs, today);
  const gapDays =
    Math.max(dayNumber(aFrom), dayNumber(bFrom)) - Math.min(dayNumber(aTo), dayNumber(bTo));
  if (gapDays <= 0) {
    return { score: 1, weight, mustHave, positive: "Your move-in times line up." };
  }
  const weeks = Math.max(1, Math.round(gapDays / 7));
  const score = gapDays <= 30 ? 0.6 : gapDays <= 90 ? 0.3 : 0;
  return {
    score,
    weight,
    mustHave,
    difference: `Your move-in times are about ${weeks} ${weeks === 1 ? "week" : "weeks"} apart.`,
  };
}

function leaseComparison(viewer: CompatibilityProfile, other: CompatibilityProfile): Comparison {
  const { weight, mustHave } = weighted(viewer, other, "leaseDuration");
  const mine = viewer.leaseDuration!;
  const theirs = other.leaseDuration!;
  const label = (v: string) => lower(labelOf(FIELD_BY_KEY.leaseDuration?.options, v));
  if (mine === "FLEXIBLE" || theirs === "FLEXIBLE") {
    const who =
      mine === theirs ? "You're both" : mine === "FLEXIBLE" ? "You're" : `${other.name} is`;
    return { score: 0.85, weight, mustHave, positive: `${who} flexible about how long to stay.` };
  }
  const distance = Math.abs(LEASE_ORDER.indexOf(mine) - LEASE_ORDER.indexOf(theirs));
  const score = ordinalScore(distance);
  if (distance === 0) {
    return { score, weight, mustHave, positive: `You both plan to stay ${label(mine)}.` };
  }
  return {
    score,
    weight,
    mustHave,
    ...(distance >= 2 && {
      difference: `Different stay lengths: you plan ${label(mine)}; ${other.name} plans ${label(theirs)}.`,
    }),
  };
}

/**
 * Move-in timing (KB §10: date overlap against a tolerance), plus how long each plans to stay.
 * - move-in: overlapping windows 1; up to 30 days apart 0.6; up to 90 days 0.3; further 0;
 *   "flexible" on either side 0.85. "Immediately" means the next 30 days.
 * - stay length: same 1, one step apart 0.6, two 0.2, further 0; "flexible" 0.85.
 * Each part is used only when both people shared it.
 */
export function scoreTiming(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  weight: number,
  context: CompatibilityContext,
): CategoryResult {
  const comparisons: Comparison[] = [];
  const missing: string[] = [];
  if (viewer.moveIn && other.moveIn)
    comparisons.push(moveInComparison(viewer, other, context.today));
  else if (!viewer.moveIn) missing.push("You haven't shared when you'd move in.");
  else missing.push(`${other.name} hasn't shared a move-in time with matches.`);

  if (viewer.leaseDuration && other.leaseDuration) comparisons.push(leaseComparison(viewer, other));
  else if (!viewer.leaseDuration) missing.push("You haven't shared how long you plan to stay.");
  else missing.push(`${other.name} hasn't shared how long they plan to stay.`);

  return buildCategory("timing", weight, comparisons, missing);
}
