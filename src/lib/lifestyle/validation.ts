import { z } from "zod";
import {
  allowedVisibilities,
  IMPORTANCE_LEVELS,
  QUESTIONS,
  REQUIRED_KEYS,
  type Importance,
  type Question,
} from "./catalog";
import { isValidTime } from "./values";

/**
 * Lifestyle input rules, generated from the catalog and shared by the questionnaire and
 * the API. Unknown question keys, unknown or retired option values, malformed times and
 * disallowed visibility/importance are all rejected.
 */

function activeValues(question: Question): [string, ...string[]] {
  if (question.kind === "timeRange") throw new Error("no options");
  const values = question.options.filter((option) => !option.retired).map((option) => option.value);
  return values as [string, ...string[]];
}

const time = z
  .string({ error: "Enter a time like 22:30." })
  .refine(isValidTime, "Enter a time like 22:30.");

function answerSchema(question: Question) {
  switch (question.kind) {
    case "timeRange":
      return z
        .object({ from: time, to: time }, { error: "Enter both times, like 22:30 and 23:30." })
        .strict();
    case "multi": {
      const exclusive = new Set(question.options.filter((o) => o.exclusive).map((o) => o.value));
      return z
        .array(z.enum(activeValues(question), { error: "Choose from the options shown." }), {
          error: "Choose from the options shown.",
        })
        .min(1, "Choose at least one option, or skip this question.")
        .refine(
          (list) => new Set(list).size === list.length,
          "Each option can only be chosen once.",
        )
        .refine(
          (list) => list.length === 1 || !list.some((value) => exclusive.has(value)),
          "That choice can't be combined with others.",
        );
    }
    default:
      return z.enum(activeValues(question), { error: "Choose from the options shown." });
  }
}

/** `{ key: value | null }` for any subset of questions. null clears an answer. */
export const answersSchema = z
  .object(Object.fromEntries(QUESTIONS.map((q) => [q.key, answerSchema(q).nullable().optional()])))
  .strict();

const importanceSchema = z.enum(IMPORTANCE_LEVELS as [Importance, ...Importance[]], {
  error: "Choose how much this matters.",
});

function settingSchema(question: Question) {
  const visibilities = allowedVisibilities(question) as [string, ...string[]];
  return z
    .object({
      visibility: z
        .enum(visibilities, { error: "This answer can't be shared that way." })
        .optional(),
      importance: question.importance
        ? importanceSchema.nullable().optional()
        : z.null({ error: "Importance can't be set for this question." }).optional(),
    })
    .strict();
}

/** `{ key: { visibility?, importance? } }` for any subset of questions. */
export const settingsSchema = z
  .object(Object.fromEntries(QUESTIONS.map((q) => [q.key, settingSchema(q).optional()])))
  .strict();

function requiredNotCleared(
  answers: Record<string, unknown> | undefined,
  ctx: z.RefinementCtx,
  mustBePresent: boolean,
) {
  for (const key of REQUIRED_KEYS) {
    const value = answers?.[key];
    if (value === null || (mustBePresent && value === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: ["answers", key],
        message: "This question is required.",
      });
    }
  }
}

/** POST /api/lifestyle — required questions must be answered; everything else optional. */
export const createLifestyleSchema = z
  .object({ answers: answersSchema, settings: settingsSchema.optional() })
  .strict()
  .superRefine((value, ctx) => requiredNotCleared(value.answers, ctx, true));
export type CreateLifestyleInput = z.input<typeof createLifestyleSchema>;
export type CreateLifestyleData = z.output<typeof createLifestyleSchema>;

/** PATCH /api/lifestyle/me — partial; required answers can be changed but not cleared. */
export const updateLifestyleSchema = z
  .object({
    version: z.number({ error: "Missing version." }).int().min(1),
    answers: answersSchema.optional(),
    settings: settingsSchema.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    requiredNotCleared(value.answers, ctx, false);
    const empty =
      Object.keys(value.answers ?? {}).length === 0 &&
      Object.keys(value.settings ?? {}).length === 0;
    if (empty) ctx.addIssue({ code: "custom", path: ["form"], message: "Nothing to update." });
  });
export type UpdateLifestyleInput = z.input<typeof updateLifestyleSchema>;
export type UpdateLifestyleData = z.output<typeof updateLifestyleSchema>;

/** Flattens Zod issues to { "answers.sleepSchedule": msg } — keyed per question. */
export function lifestyleFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.map(String);
    const key =
      path[0] === "answers" || path[0] === "settings"
        ? path.length > 1
          ? `${path[0]}.${path[1]}`
          : path[0]
        : (path[0] ?? "form");
    if (issue.code === "unrecognized_keys") {
      out[key] ??= `Unknown question: ${(issue as { keys?: string[] }).keys?.join(", ")}`;
      continue;
    }
    out[key] ??= issue.message;
  }
  return out;
}
