import { QUESTION_BY_KEY } from "@/lib/lifestyle/catalog";
import { MIN_LIFESTYLE_COMPARISONS } from "./constants";
import { buildCategory, labelOf, ordinalScore, weighted, type Comparison } from "./shared";
import type { CategoryResult, CompatibilityProfile } from "./types";

type Compare = (a: string, b: string) => number | null;

/** An ordered scale: same 1, one step 0.6, two 0.2; "flexible"-type answers 0.8 with anything. */
const scale =
  (order: string[], flexible: string[] = []): Compare =>
  (a, b) => {
    if (a === b) return 1;
    if (flexible.includes(a) || flexible.includes(b)) return 0.8;
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return ia < 0 || ib < 0 ? null : ordinalScore(Math.abs(ia - ib));
  };

/** Unordered choices: same 1, "flexible" 0.8, otherwise `different`. */
const choice =
  (flexible: string[], different: number): Compare =>
  (a, b) => {
    if (a === b) return 1;
    if (flexible.includes(a) || flexible.includes(b)) return 0.8;
    return different;
  };

const sleepSchedule: Compare = (a, b) => {
  if (a === b) return 1;
  if (a === "FLEXIBLE" || b === "FLEXIBLE") return 0.8;
  if (a === "IRREGULAR" || b === "IRREGULAR") return 0.5;
  return 0; // early bird vs night owl
};

/** Shared-space expectations: agreement matters little when either side is flexible. */
const expectation: Compare = (a, b) => {
  if (a === b) return 1;
  if (a === "FLEXIBLE" || b === "FLEXIBLE") return 0.9;
  return 0.7; // must-have vs preferred
};

interface Rule {
  key: string;
  topic: string;
  compare: Compare;
}

/**
 * The lifestyle answers that are compared (KB §7, §10). Deliberately **not** used:
 * diet (D44: never used for ranking), smoking and alcohol (sensitive, private by default),
 * pet allergy (health, always private), and answers that describe a routine rather than a
 * preference to compare (work routine, cooking frequency, schedules). Bedtime/wake-time ranges
 * are left for a later version.
 */
export const LIFESTYLE_RULES: Rule[] = [
  { key: "sleepSchedule", topic: "Sleep schedule", compare: sleepSchedule },
  {
    key: "sleepEnvironment",
    topic: "Noise while sleeping",
    compare: scale(["COMPLETE_QUIET", "MODERATE_NOISE", "HOUSEHOLD_ACTIVITY"]),
  },
  {
    key: "cleaningFrequency",
    topic: "Cleaning",
    compare: scale(["DAILY", "FEW_TIMES_WEEK", "WEEKLY"], ["FLEXIBLE"]),
  },
  {
    key: "commonAreaTidiness",
    topic: "Tidiness of shared spaces",
    compare: scale(["SPOTLESS", "TIDY", "RELAXED"]),
  },
  { key: "choresApproach", topic: "Sharing chores", compare: choice(["FLEXIBLE"], 0.5) },
  {
    key: "clutterComfort",
    topic: "Clutter",
    compare: scale(["PREFER_NONE", "OCCASIONAL_OK", "COMFORTABLE"]),
  },
  {
    key: "noiseTolerance",
    topic: "Noise at home",
    compare: scale(["VERY_QUIET", "MOSTLY_QUIET", "MODERATE", "LIVELY"]),
  },
  {
    key: "socialPreference",
    topic: "Time at home",
    compare: scale(["PERSONAL_SPACE", "BALANCED", "SOCIAL"]),
  },
  {
    key: "sharedActivities",
    topic: "Doing things together",
    compare: scale(["INDEPENDENT", "OCCASIONALLY", "OPEN"]),
  },
  {
    key: "guestFrequency",
    topic: "Guests",
    compare: scale(["RARELY", "OCCASIONALLY", "FREQUENTLY"], ["DEPENDS"]),
  },
  {
    key: "overnightGuests",
    topic: "Overnight guests",
    compare: scale(["NOT_OK", "OCCASIONALLY_OK", "OK"], ["DISCUSS_FIRST"]),
  },
  {
    key: "guestNotice",
    topic: "Notice before guests",
    compare: scale(["IN_ADVANCE", "SAME_DAY", "NOT_NEEDED"]),
  },
  {
    key: "guestsInCommonAreas",
    topic: "Guests in shared spaces",
    compare: scale(["PREFER_NOT", "SOMETIMES", "COMFORTABLE"]),
  },
  { key: "kitchenArrangement", topic: "Cooking", compare: choice(["FLEXIBLE"], 0.3) },
  {
    key: "kitchenSharing",
    topic: "Sharing kitchen supplies",
    compare: scale(["SHARE_ALL", "EQUIPMENT_ONLY", "SEPARATE"], ["FLEXIBLE"]),
  },
  ...[
    "kitchenCleanAfterUse",
    "bathroomCleanliness",
    "commonAreaQuietHours",
    "sharedAppliancesCare",
    "personalBelongings",
    "sharedGroceries",
    "householdCommunication",
  ].map((key) => ({ key, topic: QUESTION_BY_KEY[key]?.question ?? key, compare: expectation })),
];

const PET_COMFORT: Record<string, string> = { DOG: "DOGS", CAT: "CATS", OTHER: "OTHER_PETS" };
const HAS_PET_TEXT: Record<string, string> = { DOG: "a dog", CAT: "a cat", OTHER: "a pet" };

/**
 * Pets: does each person's pet suit the other's comfort with pets? Only applies when at least
 * one of them has a pet and the other said which pets they're comfortable with.
 */
function petComparison(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
): Comparison | null {
  const checks: { owner: CompatibilityProfile; pet: string; okay: boolean }[] = [];
  for (const [owner, peer] of [
    [viewer, other],
    [other, viewer],
  ] as const) {
    const pet = owner.lifestyle.hasPet;
    const comfort = peer.lifestyle.petComfort;
    if (typeof pet !== "string" || !PET_COMFORT[pet] || !Array.isArray(comfort)) continue;
    checks.push({
      owner,
      pet,
      okay: comfort.includes(PET_COMFORT[pet]) && !comfort.includes("NONE"),
    });
  }
  if (checks.length === 0) return null;
  const { weight, mustHave } = weighted(viewer, other, "petComfort");
  const failed = checks.find((c) => !c.okay);
  if (failed) {
    const owner = failed.owner === viewer ? "You have" : `${other.name} has`;
    const peer = failed.owner === viewer ? `${other.name} isn't` : "you aren't";
    return {
      score: 0,
      weight,
      mustHave,
      difference: `Pets: ${owner} ${HAS_PET_TEXT[failed.pet]}, and ${peer} comfortable with that.`,
    };
  }
  return {
    score: 1,
    weight,
    mustHave,
    positive: "Pets: you're both comfortable with each other's pets.",
  };
}

function quote(key: string, value: string) {
  const question = QUESTION_BY_KEY[key];
  const options = question && "options" in question ? question.options : undefined;
  return `“${labelOf(options, value)}”`;
}

/**
 * Lifestyle (KB §10: agreement across habits; conflicts highlighted separately, PRD §9: as
 * conversation topics, not deal-breakers). Each rule is compared only when both people shared
 * that answer; importance (either person's) raises its weight; a must-have that clearly
 * conflicts caps the category. Needs at least MIN_LIFESTYLE_COMPARISONS comparable answers.
 */
export function scoreLifestyle(
  viewer: CompatibilityProfile,
  other: CompatibilityProfile,
  weight: number,
): CategoryResult {
  const comparisons: Comparison[] = [];
  for (const rule of LIFESTYLE_RULES) {
    const mine = viewer.lifestyle[rule.key];
    const theirs = other.lifestyle[rule.key];
    if (typeof mine !== "string" || typeof theirs !== "string") continue;
    const score = rule.compare(mine, theirs);
    if (score === null) continue;
    const { weight: w, mustHave } = weighted(viewer, other, rule.key);
    const comparison: Comparison = { score, weight: w, mustHave };
    if (score === 1) {
      comparison.positive = `${rule.topic}: you both said ${quote(rule.key, mine)}.`;
    } else if (score >= 0.8) {
      comparison.positive = `${rule.topic}: you said ${quote(rule.key, mine)} and ${other.name} said ${quote(rule.key, theirs)} — these usually work together.`;
    } else if (score <= 0.5) {
      comparison.difference = `${rule.topic}: you said ${quote(rule.key, mine)}; ${other.name} said ${quote(rule.key, theirs)}.`;
    }
    comparisons.push(comparison);
  }
  const pets = petComparison(viewer, other);
  if (pets) comparisons.push(pets);

  const missing =
    comparisons.length < MIN_LIFESTYLE_COMPARISONS
      ? [
          comparisons.length === 0
            ? "You haven't both shared lifestyle answers that can be compared."
            : `Only ${comparisons.length} lifestyle ${comparisons.length === 1 ? "answer" : "answers"} shared by both of you — not enough to compare yet.`,
        ]
      : [];
  return buildCategory("lifestyle", weight, comparisons, missing, {
    minComparisons: MIN_LIFESTYLE_COMPARISONS,
  });
}
