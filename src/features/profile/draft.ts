import { fieldErrors } from "@/lib/auth/validation";
import {
  PROMPT_KEYS,
  type OccupationCategoryValue,
  type ProfileVisibilityValue,
  type PromptKey,
} from "@/lib/profile/catalog";
import { computeCompletion } from "@/lib/profile/completion";
import type { HousingSummary } from "@/lib/housing/types";
import type { PublicViewSource } from "@/lib/profile/public-view";
import type { InterestOption, OwnerProfile, PhotoModeration } from "@/lib/profile/types";
import { createProfileSchema, type CreateProfileInput } from "@/lib/profile/validation";

/** Form state for creating or editing a profile. Strings are raw input (untrimmed). */
export interface ProfileDraft {
  displayName: string;
  occupationCategory: OccupationCategoryValue | "";
  occupationTitle: string;
  bio: string;
  prompts: Record<PromptKey, string>;
  interests: string[];
  visibility: ProfileVisibilityValue;
}

const emptyPrompts = (): Record<PromptKey, string> =>
  Object.fromEntries(PROMPT_KEYS.map((key) => [key, ""])) as Record<PromptKey, string>;

export function emptyDraft(displayName = ""): ProfileDraft {
  return {
    displayName,
    occupationCategory: "",
    occupationTitle: "",
    bio: "",
    prompts: emptyPrompts(),
    interests: [],
    // Privacy by default (PRD §6): basics only until the person chooses otherwise.
    visibility: "LIMITED",
  };
}

export function draftFromProfile(profile: OwnerProfile): ProfileDraft {
  const prompts = emptyPrompts();
  for (const answer of profile.prompts) prompts[answer.key] = answer.answer;
  return {
    displayName: profile.displayName,
    occupationCategory: profile.occupationCategory,
    occupationTitle: profile.occupationTitle ?? "",
    bio: profile.bio ?? "",
    prompts,
    interests: profile.interests.map((interest) => interest.slug),
    visibility: profile.visibility,
  };
}

export function draftToBody(draft: ProfileDraft, catalog: InterestOption[]): CreateProfileInput {
  const known = new Set(catalog.map((interest) => interest.slug));
  return {
    displayName: draft.displayName,
    occupationCategory: draft.occupationCategory as OccupationCategoryValue,
    occupationTitle: draft.occupationTitle,
    bio: draft.bio,
    prompts: { ...draft.prompts },
    // Retired interests the person still had are dropped rather than failing the save.
    interests: draft.interests.filter((slug) => known.has(slug)),
    visibility: draft.visibility,
  };
}

/** Same schema as the API, so the form reports exactly what the server would reject. */
export function validateDraft(
  draft: ProfileDraft,
  catalog: InterestOption[],
): Partial<Record<string, string>> {
  const parsed = createProfileSchema.safeParse(draftToBody(draft, catalog));
  return parsed.success ? {} : fieldErrors(parsed.error);
}

/** Only the fields that differ from the saved profile (PATCH is partial). */
export function changedFields(
  draft: ProfileDraft,
  saved: ProfileDraft,
  catalog: InterestOption[],
): Record<string, unknown> {
  const body = draftToBody(draft, catalog) as Record<string, unknown>;
  const before = draftToBody(saved, catalog) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(body)) {
    if (JSON.stringify(body[key]) !== JSON.stringify(before[key])) out[key] = body[key];
  }
  return out;
}

export function isDirty(draft: ProfileDraft, saved: ProfileDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(saved);
}

/** Builds the public-view input from unsaved form state, for live previews. */
export function draftToViewSource(
  draft: ProfileDraft,
  catalog: InterestOption[],
  photo: { url: string; width: number; height: number; moderationStatus: PhotoModeration } | null,
  id = "preview",
  lifestyleTags: string[] = [],
  housing: HousingSummary | null = null,
): PublicViewSource {
  const parsed = createProfileSchema.safeParse(draftToBody(draft, catalog));
  const clean = parsed.success ? parsed.data : null;
  const bySlug = new Map(catalog.map((interest) => [interest.slug, interest]));
  return {
    id,
    displayName: clean?.displayName ?? (draft.displayName.trim() || "Your name"),
    occupationCategory: (draft.occupationCategory || "OTHER") as OccupationCategoryValue,
    occupationTitle: clean ? (clean.occupationTitle ?? null) : draft.occupationTitle.trim() || null,
    bio: clean ? (clean.bio ?? null) : draft.bio.trim() || null,
    prompts:
      clean?.prompts ??
      Object.fromEntries(PROMPT_KEYS.map((key) => [key, draft.prompts[key].trim() || null])),
    interests: draft.interests
      .map((slug) => bySlug.get(slug))
      .filter((interest): interest is InterestOption => Boolean(interest)),
    photo,
    visibility: draft.visibility,
    lifestyleTags,
    housing,
  };
}

export function draftCompletion(
  draft: ProfileDraft,
  photo: { moderationStatus: PhotoModeration } | null,
  lifestyleAnswered = false,
  housingAnswered = false,
) {
  return computeCompletion({
    displayName: draft.displayName,
    occupationCategory: draft.occupationCategory || null,
    bio: draft.bio,
    interestCount: draft.interests.length,
    promptAnswerCount: PROMPT_KEYS.filter((key) => draft.prompts[key].trim()).length,
    photo,
    lifestyleAnswered,
    housingAnswered,
  });
}
