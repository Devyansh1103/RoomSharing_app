import { PROFILE_LIMITS } from "./catalog";
import type { CompletionItem, PhotoModeration, ProfileCompletionResult } from "./types";

/**
 * Profile completion (decision D35) — one function, used by the API and the forms, so the
 * number is always the same everywhere.
 *
 *   percent = completed items / 5 × 100 (rounded)
 *
 * Items: basics (name + occupation category, required at creation), a bio, at least 3
 * interests, a profile photo (not rejected), at least one about-me answer.
 *
 * It measures how much someone has chosen to share — it is a suggestion list, not a
 * requirement, a ranking input or a trust/safety score. Optional details that are not
 * listed (role/field of study, extra answers, more interests) never lower the number.
 */
export interface CompletionInput {
  displayName: string | null | undefined;
  occupationCategory: string | null | undefined;
  bio: string | null | undefined;
  interestCount: number;
  promptAnswerCount: number;
  photo: { moderationStatus: PhotoModeration } | null | undefined;
}

export function computeCompletion(input: CompletionInput): ProfileCompletionResult {
  const items: CompletionItem[] = [
    {
      id: "basics",
      label: "Add your name and what you do",
      done: Boolean(input.displayName?.trim()) && Boolean(input.occupationCategory),
    },
    { id: "bio", label: "Write a short bio", done: Boolean(input.bio?.trim()) },
    {
      id: "interests",
      label: `Choose at least ${PROFILE_LIMITS.interestsRecommended} interests`,
      done: input.interestCount >= PROFILE_LIMITS.interestsRecommended,
    },
    {
      id: "photo",
      label: "Add a profile photo",
      done: Boolean(input.photo) && input.photo?.moderationStatus !== "REJECTED",
    },
    {
      id: "prompts",
      label: "Answer an about-me question",
      done: input.promptAnswerCount >= 1,
    },
  ];
  const done = items.filter((item) => item.done).length;
  return { items, done, total: items.length, percent: Math.round((done / items.length) * 100) };
}
