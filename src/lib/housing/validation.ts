import { z } from "zod";
import {
  allowedVisibilities,
  AMENITIES,
  AMENITY_LIMIT,
  FIELDS,
  LOCALITY_LIMIT,
  MONEY_LIMITS,
  MOVE_IN_HORIZON_DAYS,
  REGIONS,
  REQUIRED_KEYS,
  type Field,
  type Importance,
} from "./catalog";
import { addDays, todayInMarket } from "./values";

/**
 * Housing preference input rules, generated from the catalog and shared by the guided
 * flow and the API. All money is integer paise in whole rupees; dates are YYYY-MM-DD.
 */

const IMPORTANCE = ["MUST_HAVE", "IMPORTANT", "NICE_TO_HAVE", "FLEXIBLE"] as [
  Importance,
  ...Importance[],
];
const active = (values: { value: string; retired?: boolean }[]) =>
  values.filter((v) => !v.retired).map((v) => v.value) as [string, ...string[]];

// Letters (any script), marks, digits and simple punctuation used in Indian place names.
const PLACE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,'()&/-]*$/u;
const CITY = /^[\p{L}][\p{L}\p{M} .'-]*$/u;
// Street-address markers: areas are fine, addresses are not (PRD §8.3, KB §6).
const ADDRESS_LIKE =
  /#|\b(flat|house|plot|door|apt|apartment|room)\s*(no\.?|number|#)?\s*\d|\bpin\s*code\b|\b\d{6}\b/i;

const clean = (value: string) => value.trim().replace(/\s+/g, " ");

/** Area or place name (shared with listings): letters, digits, simple punctuation, no address. */
export function placeName(label: string, max: number) {
  return z
    .string({ error: `Enter a ${label}.` })
    .transform(clean)
    .pipe(
      z
        .string()
        .min(2, `Enter a ${label} (at least 2 characters).`)
        .max(max, `Use ${max} characters or fewer.`)
        .refine(
          (v) => PLACE.test(v),
          `Use letters, numbers and simple punctuation for the ${label}.`,
        )
        .refine(
          (v) => !ADDRESS_LIKE.test(v),
          "Use an area name only — no house numbers, PIN codes or addresses.",
        ),
    );
}

export const citySchema = z
  .string({ error: "Enter a city." })
  .transform(clean)
  .pipe(
    z
      .string()
      .min(2, "Enter a city.")
      .max(60, "Use 60 characters or fewer.")
      .refine((v) => CITY.test(v), "Use letters only for the city name."),
  );

const locationSchema = z
  .object(
    {
      region: z.enum(active(REGIONS), { error: "Choose a state or union territory." }),
      city: citySchema,
      localities: z
        .array(placeName("locality", 60), { error: "Localities must be a list." })
        .max(LOCALITY_LIMIT, `Add up to ${LOCALITY_LIMIT} localities.`),
    },
    { error: "Enter a state and city." },
  )
  .strict()
  .refine((v) => new Set(v.localities.map((l) => l.toLowerCase())).size === v.localities.length, {
    message: "Each locality can only be added once.",
    path: ["localities"],
  });

/** Integer paise, whole rupees, 0 … cap (shared with listings). */
export function moneySchema(cap: number) {
  return z
    .number({ error: "Enter an amount in rupees." })
    .int("Enter a whole amount.")
    .min(0, "Amounts can't be negative.")
    .max(cap, "That amount is too large.")
    .refine((v) => v % 100 === 0, "Use whole rupees.");
}

const rentSchema = z
  .object(
    {
      min: moneySchema(MONEY_LIMITS.monthlyMaxMinor).nullable(),
      max: moneySchema(MONEY_LIMITS.monthlyMaxMinor),
      basis: z.enum(["PER_PERSON", "TOTAL"], {
        error: "Say whether this is your share or the total rent.",
      }),
    },
    { error: "Enter at least a maximum monthly amount." },
  )
  .strict()
  .refine((v) => v.min === null || v.min <= v.max, {
    message: "The minimum can't be more than the maximum.",
    path: ["min"],
  });

export const isoDate = z
  .string({ error: "Enter a date." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Enter a valid date.");

const moveInSchema = z
  .object(
    {
      mode: z.enum(["IMMEDIATE", "FROM_DATE", "FLEXIBLE"], {
        error: "Choose when you'd like to move.",
      }),
      earliest: isoDate.nullable(),
      latest: isoDate.nullable(),
    },
    { error: "Choose when you'd like to move." },
  )
  .strict()
  .superRefine((v, ctx) => {
    if (v.mode !== "FROM_DATE") {
      if (v.earliest !== null || v.latest !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["earliest"],
          message: "Dates only apply when you choose “From a date”.",
        });
      }
      return;
    }
    if (!v.earliest) {
      ctx.addIssue({
        code: "custom",
        path: ["earliest"],
        message: "Choose the earliest move-in date.",
      });
      return;
    }
    const today = todayInMarket();
    if (v.earliest < today) {
      ctx.addIssue({
        code: "custom",
        path: ["earliest"],
        message: "The move-in date can't be in the past.",
      });
    }
    if (v.latest && v.latest < v.earliest) {
      ctx.addIssue({
        code: "custom",
        path: ["latest"],
        message: "The latest date can't be before the earliest.",
      });
    }
    const horizon = addDays(today, MOVE_IN_HORIZON_DAYS);
    if ((v.latest ?? v.earliest) > horizon) {
      ctx.addIssue({
        code: "custom",
        path: ["latest"],
        message: "Choose a date within the next two years.",
      });
    }
  });

const amenitiesSchema = z
  .object(
    {
      noPreference: z.boolean({ error: "Choose amenities or “no particular requirements”." }),
      items: z
        .array(
          z
            .object({
              amenity: z.enum(active(AMENITIES), { error: "Choose amenities from the list." }),
              importance: z.enum(IMPORTANCE, { error: "Choose how much this matters." }).nullable(),
            })
            .strict(),
        )
        .max(AMENITY_LIMIT),
    },
    { error: "Choose amenities from the list." },
  )
  .strict()
  .refine((v) => new Set(v.items.map((i) => i.amenity)).size === v.items.length, {
    message: "Each amenity can only be chosen once.",
    path: ["items"],
  })
  .refine((v) => !(v.noPreference && v.items.length > 0), {
    message: "Choose amenities or “no particular requirements”, not both.",
    path: ["items"],
  });

function valueSchema(field: Field) {
  switch (field.kind) {
    case "location":
      return locationSchema;
    case "text":
      return placeName("place", field.maxLength ?? 80);
    case "count":
      return z
        .number({ error: "Enter a number." })
        .int("Enter a whole number.")
        .min(field.min ?? 0, `Enter ${field.min} or more.`)
        .max(field.max ?? 99, `Enter ${field.max} or less.`);
    case "money":
      return moneySchema(
        field.key === "maxDeposit" ? MONEY_LIMITS.depositMaxMinor : MONEY_LIMITS.monthlyMaxMinor,
      );
    case "moneyRange":
      return rentSchema;
    case "moveIn":
      return moveInSchema;
    case "amenities":
      return amenitiesSchema;
    case "multi": {
      const exclusive = new Set(field.options!.filter((o) => o.exclusive).map((o) => o.value));
      return z
        .array(z.enum(active(field.options!), { error: "Choose from the options shown." }), {
          error: "Choose from the options shown.",
        })
        .min(1, "Choose at least one option, or skip this question.")
        .refine((l) => new Set(l).size === l.length, "Each option can only be chosen once.")
        .refine(
          (l) => l.length === 1 || !l.some((v) => exclusive.has(v)),
          "That choice can't be combined with others.",
        );
    }
    default:
      return z.enum(active(field.options!), { error: "Choose from the options shown." });
  }
}

export const housingAnswersSchema = z
  .object(Object.fromEntries(FIELDS.map((f) => [f.key, valueSchema(f).nullable().optional()])))
  .strict();

function settingSchema(field: Field) {
  return z
    .object({
      visibility: z
        .enum(allowedVisibilities(field) as [string, ...string[]], {
          error: "This preference can't be shared that way.",
        })
        .optional(),
      importance: field.importance
        ? z.enum(IMPORTANCE, { error: "Choose how much this matters." }).nullable().optional()
        : z.null({ error: "Importance can't be set for this preference." }).optional(),
    })
    .strict();
}

export const housingSettingsSchema = z
  .object(Object.fromEntries(FIELDS.map((f) => [f.key, settingSchema(f).optional()])))
  .strict();

function requiredCheck(
  answers: Record<string, unknown> | undefined,
  ctx: z.RefinementCtx,
  mustBePresent: boolean,
) {
  for (const key of REQUIRED_KEYS) {
    const value = answers?.[key];
    if (value === null || (mustBePresent && value === undefined)) {
      ctx.addIssue({ code: "custom", path: ["answers", key], message: "This is required." });
    }
  }
}

export const createHousingSchema = z
  .object({ answers: housingAnswersSchema, settings: housingSettingsSchema.optional() })
  .strict()
  .superRefine((v, ctx) => requiredCheck(v.answers, ctx, true));
export type CreateHousingInput = z.input<typeof createHousingSchema>;
export type CreateHousingData = z.output<typeof createHousingSchema>;

export const updateHousingSchema = z
  .object({
    version: z.number({ error: "Missing version." }).int().min(1),
    answers: housingAnswersSchema.optional(),
    settings: housingSettingsSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    requiredCheck(v.answers, ctx, false);
    if (Object.keys(v.answers ?? {}).length === 0 && Object.keys(v.settings ?? {}).length === 0) {
      ctx.addIssue({ code: "custom", path: ["form"], message: "Nothing to update." });
    }
  });
export type UpdateHousingInput = z.input<typeof updateHousingSchema>;
export type UpdateHousingData = z.output<typeof updateHousingSchema>;
