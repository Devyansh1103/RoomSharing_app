import {
  PROMPT_KEYS,
  promptQuestion,
  type OccupationCategoryValue,
  type ProfileVisibilityValue,
  type PromptKey,
} from "./catalog";
import type { HousingSummary } from "@/lib/housing/types";
import type { VerificationCheck } from "@/types/domain";
import type { InterestOption, PhotoModeration, PublicPhoto, PublicProfile } from "./types";

/**
 * The single rule for what other members may see of a profile (decision D32). Used by
 * the public API, the owner's preview API and the in-form preview of unsaved edits, so
 * all three always agree.
 */
export interface PublicViewSource {
  id: string;
  displayName: string;
  occupationCategory: OccupationCategoryValue;
  occupationTitle: string | null;
  bio: string | null;
  prompts: Partial<Record<PromptKey, string | null>>;
  interests: InterestOption[];
  photo: (PublicPhoto & { moderationStatus: PhotoModeration }) | null;
  visibility: ProfileVisibilityValue;
  /** Tags of lifestyle answers marked "On my profile" (Phase 4). */
  lifestyleTags?: string[];
  /** Housing fields marked "On my profile" (Phase 5). */
  housing?: HousingSummary | null;
  /** Completed checks (Phase 12, built by personChecks). Absent in unsaved previews. */
  verification?: VerificationCheck[];
}

/** Returns null when nobody else may see the profile (Hidden). */
export function buildPublicProfile(source: PublicViewSource): PublicProfile | null {
  if (source.visibility === "HIDDEN") return null;
  const limited = source.visibility === "LIMITED";
  const photo =
    source.photo && source.photo.moderationStatus === "APPROVED"
      ? { url: source.photo.url, width: source.photo.width, height: source.photo.height }
      : null;
  return {
    id: source.id,
    displayName: source.displayName,
    occupationCategory: source.occupationCategory,
    occupationTitle: limited ? null : source.occupationTitle,
    bio: limited ? null : source.bio,
    prompts: limited
      ? []
      : PROMPT_KEYS.filter((key) => source.prompts[key]).map((key) => ({
          key,
          question: promptQuestion[key],
          answer: source.prompts[key] as string,
        })),
    interests: source.interests,
    photo,
    // Lifestyle details follow the most restrictive rule: Limited shares none (D40).
    lifestyleTags: limited ? [] : (source.lifestyleTags ?? []),
    // Housing follows the same rule: nothing for Limited profiles, and nothing if no
    // field is shared (D49).
    housing:
      limited || !source.housing || source.housing.items.length === 0 ? null : source.housing,
    detailsRestricted: limited,
    // Badges say only that a check is complete, so they show at every visibility (D153).
    verification: source.verification ?? [],
  };
}

/** Why the owner's photo is or isn't visible to others. */
export function photoNotice(
  photo: { moderationStatus: PhotoModeration } | null,
): "none" | "visible" | "pending-review" | "rejected" {
  if (!photo) return "none";
  if (photo.moderationStatus === "APPROVED") return "visible";
  return photo.moderationStatus === "REJECTED" ? "rejected" : "pending-review";
}
