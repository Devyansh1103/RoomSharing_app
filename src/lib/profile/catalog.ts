/**
 * Profile vocabulary shared by the client and server: occupation categories, visibility
 * options and the optional "about me" prompts. Changing a key here is a data migration —
 * keys are stored in the database; labels can change freely.
 */

export const OCCUPATION_CATEGORIES = [
  "STUDENT",
  "WORKING_PROFESSIONAL",
  "RELOCATING",
  "OTHER",
] as const;
export type OccupationCategoryValue = (typeof OCCUPATION_CATEGORIES)[number];

export const occupationCategoryText: Record<OccupationCategoryValue, string> = {
  STUDENT: "Student",
  WORKING_PROFESSIONAL: "Working professional",
  RELOCATING: "Relocating for work or study",
  OTHER: "Other",
};

export const PROFILE_VISIBILITIES = ["DISCOVERABLE", "LIMITED", "HIDDEN"] as const;
export type ProfileVisibilityValue = (typeof PROFILE_VISIBILITIES)[number];

/** Plain-language description of each visibility rule (decision D32). */
export const visibilityText: Record<
  ProfileVisibilityValue,
  { label: string; summary: string; detail: string }
> = {
  DISCOVERABLE: {
    label: "Discoverable",
    summary: "People can find you, and see your full public profile.",
    detail:
      "Signed-in members can see your name, photo, what you do, bio, about-me answers and interests, plus any lifestyle answers and housing preferences you set to “On my profile”. People you match with also see answers set to “Matches only”.",
  },
  LIMITED: {
    label: "Limited",
    summary: "People can find you, but see only the basics.",
    detail:
      "Signed-in members see your name, photo, occupation category and interests; your bio, role, about-me answers, lifestyle answers and housing preferences stay hidden from them. People you match with see your full profile, including answers set to “On my profile” or “Matches only”.",
  },
  HIDDEN: {
    label: "Hidden",
    summary: "Nobody else can see your profile.",
    detail:
      "You won't appear to other members, and links to your profile show “not found”. People you've already matched with see you as unavailable. You can change this any time.",
  },
};

export const PROFILE_PROMPTS = [
  { key: "enjoy", question: "What do you enjoy doing?" },
  { key: "ideal_home", question: "What kind of living environment do you prefer?" },
  { key: "looking_for", question: "What are you looking for in a roommate?" },
] as const;
export type PromptKey = (typeof PROFILE_PROMPTS)[number]["key"];
export const PROMPT_KEYS = PROFILE_PROMPTS.map((prompt) => prompt.key) as PromptKey[];

export const promptQuestion = Object.fromEntries(
  PROFILE_PROMPTS.map((prompt) => [prompt.key, prompt.question]),
) as Record<PromptKey, string>;

export const INTEREST_CATEGORIES = [
  "SPORTS",
  "MUSIC_CREATIVE",
  "ENTERTAINMENT",
  "LIFESTYLE",
] as const;
export type InterestCategoryValue = (typeof INTEREST_CATEGORIES)[number];

export const interestCategoryText: Record<InterestCategoryValue, string> = {
  SPORTS: "Sports",
  MUSIC_CREATIVE: "Music and creativity",
  ENTERTAINMENT: "Entertainment",
  LIFESTYLE: "Lifestyle and activities",
};

export const PROFILE_LIMITS = {
  displayName: 40,
  occupationTitle: 60,
  bio: 500,
  promptAnswer: 300,
  interestsMax: 12,
  /** Completion counts interests as done from this many. */
  interestsRecommended: 3,
} as const;

export const PHOTO_LIMITS = {
  /** Upload limit, before processing. */
  maxUploadBytes: 5 * 1024 * 1024,
  minDimension: 200,
  /** Stored images are resized to fit within this box. */
  maxStoredDimension: 1024,
  acceptedTypes: ["image/jpeg", "image/png", "image/webp"] as const,
} as const;
