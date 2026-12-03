import "server-only";
import type { CompatibilityProfile, Importance } from "@/lib/compatibility";
import { allowedVisibilities as housingAllowed, appliesTo, FIELDS } from "@/lib/housing/catalog";
import type { HousingAnswers, LocationAnswer, MoveInAnswer, RentAnswer } from "@/lib/housing/types";
import { AUDIENCE_VISIBILITIES, contextOf, isAnswered } from "@/lib/housing/values";
import { allowedVisibilities as lifestyleAllowed, QUESTIONS } from "@/lib/lifestyle/catalog";
import {
  effectiveSettings as housingSettings,
  localityKey,
  rowToAnswers as housingAnswers,
} from "@/server/housing/service";
import {
  effectiveSettings as lifestyleSettings,
  rowToAnswers as lifestyleAnswers,
  type LifestyleRow,
} from "@/server/lifestyle/service";
import type { ProfileRow } from "@/server/profile/service";

/**
 * Builds what the compatibility engine may know about one person (Phase 8, D88).
 *
 * The rule: an answer is used only if its owner shares it with matches — "On my profile" or
 * "Matches only", and only where the question allows that level. So a score and its
 * explanation can only ever reflect what the other person is allowed to see. On top of that,
 * sensitive and health questions (diet, smoking, alcohol, pet allergy, accessibility needs) are
 * never used, whatever their visibility, and "Prefer not to say" counts as unanswered.
 * Importance is taken from the same shared answers and only weights comparisons; it is never
 * returned to anyone.
 */

const SHARED = AUDIENCE_VISIBILITIES.match;

const IMPORTANCE = new Set<Importance>(["MUST_HAVE", "IMPORTANT", "NICE_TO_HAVE", "FLEXIBLE"]);
const asImportance = (value: string | null | undefined): Importance | null =>
  value && IMPORTANCE.has(value as Importance) ? (value as Importance) : null;

/** First word of the display name, for explanations. */
export function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] || displayName;
}

function sharedHousing(row: NonNullable<ProfileRow["housing"]>) {
  const answers = housingAnswers(row);
  const settings = housingSettings(row);
  const context = contextOf(answers);
  const shared: Partial<HousingAnswers> = {};
  const importance: Record<string, Importance> = {};
  if (!context) return { shared, importance, context: null };
  for (const field of FIELDS) {
    if (!appliesTo(field, context) || field.sensitive || field.health) continue;
    const value = answers[field.key];
    if (!isAnswered(field, value)) continue;
    const setting = settings[field.key];
    if (!SHARED.includes(setting.visibility)) continue;
    if (!housingAllowed(field).includes(setting.visibility)) continue;
    shared[field.key] = value;
    const level = field.importance ? asImportance(setting.importance) : null;
    if (level) importance[field.key] = level;
  }
  // The situation itself is only used if it's shared too.
  return { shared, importance, context: shared.context ? context : null };
}

function sharedLifestyle(row: LifestyleRow) {
  const answers = lifestyleAnswers(row);
  const settings = lifestyleSettings(row);
  const shared: Record<string, string | string[]> = {};
  const importance: Record<string, Importance> = {};
  for (const question of QUESTIONS) {
    if (question.sensitive || question.health || question.kind === "timeRange") continue;
    const value = answers[question.key];
    if (value === null || value === undefined || value === "PREFER_NOT_TO_SAY") continue;
    if (typeof value !== "string" && !Array.isArray(value)) continue;
    const setting = settings[question.key];
    if (!SHARED.includes(setting.visibility)) continue;
    if (!lifestyleAllowed(question).includes(setting.visibility)) continue;
    const values = Array.isArray(value) ? value.filter((v) => v !== "PREFER_NOT_TO_SAY") : value;
    if (Array.isArray(values) && values.length === 0) continue;
    shared[question.key] = values;
    const level = question.importance ? asImportance(setting.importance) : null;
    if (level) importance[question.key] = level;
  }
  return { shared, importance };
}

export function toCompatibilityProfile(row: ProfileRow): CompatibilityProfile {
  const housing = row.housing
    ? sharedHousing(row.housing)
    : { shared: {} as Partial<HousingAnswers>, importance: {}, context: null };
  const lifestyle = row.lifestyle
    ? sharedLifestyle(row.lifestyle as LifestyleRow)
    : { shared: {}, importance: {} };
  const h = housing.shared;
  const location = (h.location as LocationAnswer | undefined) ?? null;
  const rent = (h.rent as RentAnswer | undefined) ?? null;
  const moveIn = (h.moveIn as MoveInAnswer | undefined) ?? null;
  const list = (key: string) => (h[key] as string[] | undefined) ?? null;
  const one = (key: string) => (h[key] as string | undefined) ?? null;
  return {
    name: firstName(row.displayName),
    context: housing.context,
    location: location
      ? {
          city: location.city,
          localities: location.localities.map((name) => ({ key: localityKey(name), name })),
        }
      : null,
    rent: rent
      ? {
          minMinor: rent.min,
          maxMinor: rent.max,
          basis: rent.basis,
          currency: row.housing!.currency,
        }
      : null,
    accommodationTypes: list("accommodationTypes"),
    spaceOffered: one("spaceOffered"),
    propertyTypes: list("propertyTypes"),
    furnishing: list("furnishing"),
    moveIn: moveIn ? { mode: moveIn.mode, earliest: moveIn.earliest, latest: moveIn.latest } : null,
    leaseDuration: one("leaseDuration"),
    // Interests are always on the profile (even Limited); retired ones are never used.
    interests: row.interests
      .filter(({ interest }) => interest.isActive)
      .map(({ interest }) => ({ slug: interest.slug, label: interest.label })),
    lifestyle: lifestyle.shared,
    importance: { ...housing.importance, ...lifestyle.importance },
  };
}
