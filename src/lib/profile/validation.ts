import { z } from "zod";
import {
  OCCUPATION_CATEGORIES,
  PROFILE_LIMITS,
  PROFILE_VISIBILITIES,
  PROMPT_KEYS,
  type PromptKey,
} from "./catalog";

/**
 * Profile input rules, shared by the forms (instant feedback) and the API (authoritative).
 * Text is plain text: rendered escaped by React, never as HTML.
 */

// Control characters are never valid; bio and answers keep \n only.
const CONTROL_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;
const ANY_CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

function cleanMultiline(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_EXCEPT_NEWLINE, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const displayNameSchema = z
  .string({ error: "Enter the name you'd like people to see." })
  .transform((value) => value.trim().replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(1, "Enter the name you'd like people to see.")
      .max(PROFILE_LIMITS.displayName, `Use ${PROFILE_LIMITS.displayName} characters or fewer.`)
      .refine((value) => !ANY_CONTROL.test(value), "This name contains unsupported characters.")
      .refine((value) => /\p{L}/u.test(value), "Your name should include at least one letter."),
  );

export const occupationCategorySchema = z.enum(OCCUPATION_CATEGORIES, {
  error: "Choose what best describes you.",
});

/** Optional single-line text: "", whitespace or null all mean "not provided". */
const occupationTitleSchema = z
  .union([z.string(), z.null()], { error: "Enter text or leave this empty." })
  .transform((value) => (value === null ? null : value.trim().replace(/\s+/g, " ") || null))
  .pipe(
    z
      .string()
      .max(
        PROFILE_LIMITS.occupationTitle,
        `Use ${PROFILE_LIMITS.occupationTitle} characters or fewer.`,
      )
      .refine((value) => !ANY_CONTROL.test(value), "This contains unsupported characters.")
      .nullable(),
  );

function optionalMultiline(max: number) {
  return z
    .union([z.string(), z.null()], { error: "Enter text or leave this empty." })
    .transform((value) => (value === null ? null : cleanMultiline(value) || null))
    .pipe(z.string().max(max, `Use ${max} characters or fewer.`).nullable());
}

export const bioSchema = optionalMultiline(PROFILE_LIMITS.bio);
const promptAnswerSchema = optionalMultiline(PROFILE_LIMITS.promptAnswer);

/** `{ enjoy: "…", looking_for: null }`: null or "" clears an answer. Unknown keys are rejected. */
export const promptsSchema = z
  .partialRecord(z.enum(PROMPT_KEYS as [PromptKey, ...PromptKey[]]), promptAnswerSchema, {
    error: "Unknown about-me prompt.",
  })
  .refine((value) => typeof value === "object" && value !== null, "Invalid prompts.");

export const interestsSchema = z
  .array(
    z
      .string({ error: "Unknown interest." })
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Unknown interest.")
      .max(40, "Unknown interest."),
    { error: "Interests must be a list." },
  )
  .max(PROFILE_LIMITS.interestsMax, `Choose up to ${PROFILE_LIMITS.interestsMax} interests.`)
  .refine((list) => new Set(list).size === list.length, "Each interest can only be chosen once.");

export const visibilitySchema = z.enum(PROFILE_VISIBILITIES, {
  error: "Choose who can see your profile.",
});

const editableFields = {
  displayName: displayNameSchema,
  occupationCategory: occupationCategorySchema,
  occupationTitle: occupationTitleSchema,
  bio: bioSchema,
  prompts: promptsSchema,
  interests: interestsSchema,
  visibility: visibilitySchema,
};

/** POST /api/profile. Name and occupation category are required; the rest optional. */
export const createProfileSchema = z.object({
  displayName: editableFields.displayName,
  occupationCategory: editableFields.occupationCategory,
  occupationTitle: editableFields.occupationTitle.optional(),
  bio: editableFields.bio.optional(),
  prompts: editableFields.prompts.optional(),
  interests: editableFields.interests.optional(),
  visibility: editableFields.visibility.optional(),
});
export type CreateProfileInput = z.input<typeof createProfileSchema>;
export type CreateProfileData = z.output<typeof createProfileSchema>;

/**
 * PATCH /api/profile/me. Partial: omitted fields keep their stored values. `version`
 * (from the last read) is required so a stale tab can't overwrite newer edits.
 */
export const updateProfileSchema = z
  .object({
    version: z.number({ error: "Missing profile version." }).int().min(1),
    displayName: editableFields.displayName.optional(),
    occupationCategory: editableFields.occupationCategory.optional(),
    occupationTitle: editableFields.occupationTitle.optional(),
    bio: editableFields.bio.optional(),
    prompts: editableFields.prompts.optional(),
    interests: editableFields.interests.optional(),
    visibility: editableFields.visibility.optional(),
  })
  .refine((value) => Object.keys(value).some((key) => key !== "version"), {
    message: "Nothing to update.",
    path: ["form"],
  });
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;
export type UpdateProfileData = z.output<typeof updateProfileSchema>;
