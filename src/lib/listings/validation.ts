import { z } from "zod";
import { MONEY_LIMITS, REGIONS } from "@/lib/housing/catalog";
import { citySchema, isoDate, moneySchema, placeName } from "@/lib/housing/validation";
import {
  AVAILABILITY_MODES,
  FURNISHING,
  LISTING_LIMITS,
  LISTING_PHOTO_LIMITS,
  LISTING_TYPES,
  MAINTENANCE_MODES,
  NOTICE_PERIODS,
  PAYMENT_FREQUENCIES,
  PHOTO_CATEGORIES,
  PROPERTY_TYPES,
  PROVIDER_ROLES,
  RENT_BASES,
  RULES,
  SUITABLE_FOR,
  UTILITY_MODES,
  type Option,
} from "./catalog";
import { LEASE_DURATIONS, LISTING_AMENITIES } from "./values";

/**
 * Listing input rules, shared by the editor and the API. Each value is checked on every
 * save (type, range, format, content); cross-field rules live in consistencyProblems() and
 * completeness in submissionProblems() (./values.ts), because a draft may be unfinished.
 */

const values = (options: Option[]) => options.map((o) => o.value) as [string, ...string[]];
const choice = (options: Option[], message = "Choose from the options shown.") =>
  z.enum(values(options), { error: message });
const clean = (value: string) => value.trim().replace(/[ \t]+/g, " ");

const count = (label: string, min: number, max: number) =>
  z
    .number({ error: `Enter the ${label} as a number.` })
    .int("Enter a whole number.")
    .min(min, `Enter ${min} or more.`)
    .max(max, `Enter ${max} or less.`);

const title = z
  .string({ error: "Enter a title." })
  .transform(clean)
  .pipe(
    z
      .string()
      .min(1, "Enter a title.")
      .max(LISTING_LIMITS.titleMax, `Use ${LISTING_LIMITS.titleMax} characters or fewer.`)
      .refine((v) => !/[\r\n]/.test(v), "Keep the title on one line."),
  );

const description = z
  .string({ error: "Enter a description." })
  .transform((v) =>
    v
      .trim()
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n"),
  )
  .pipe(
    z
      .string()
      .min(1, "Enter a description.")
      .max(
        LISTING_LIMITS.descriptionMax,
        `Use ${LISTING_LIMITS.descriptionMax} characters or fewer.`,
      ),
  );

const rent = moneySchema(MONEY_LIMITS.monthlyMaxMinor);
const charge = moneySchema(MONEY_LIMITS.monthlyMaxMinor);
const deposit = moneySchema(MONEY_LIMITS.depositMaxMinor);

const rulesSchema = z
  .object(
    Object.fromEntries(
      RULES.map((r) => [r.key, choice(r.options, `Choose a ${r.question.toLowerCase()} rule.`)]),
    ),
    { error: "House rules must be a list of choices." },
  )
  .partial()
  .strict();

const uniqueList = (options: Option[], message: string, max: number) =>
  z
    .array(choice(options, message), { error: message })
    .max(max)
    .refine((l) => new Set(l).size === l.length, "Each option can only be chosen once.");

/** Every editable detail, each optional (PATCH sends only what changed). */
export const detailsShape = {
  listingType: choice(LISTING_TYPES, "Choose a listing type."),
  providerRole: choice(PROVIDER_ROLES, "Choose how you're connected to this place.").nullable(),
  title: title.nullable(),
  description: description.nullable(),
  region: z.enum(values(REGIONS), { error: "Choose a state or union territory." }).nullable(),
  city: citySchema.nullable(),
  locality: placeName("locality", 60).nullable(),
  landmark: placeName("landmark", 80).nullable(),
  rentMinor: rent.nullable(),
  rentBasis: (choice(RENT_BASES) as unknown as z.ZodType<"PER_PERSON" | "TOTAL">).nullable(),
  paymentFrequency: choice(PAYMENT_FREQUENCIES) as unknown as z.ZodType<"MONTHLY" | "QUARTERLY">,
  rentNegotiable: z.boolean({ error: "Choose yes or no." }),
  depositMinor: deposit.nullable(),
  maintenance: (
    choice(MAINTENANCE_MODES) as unknown as z.ZodType<"INCLUDED" | "SEPARATE" | "NONE">
  ).nullable(),
  maintenanceMinor: charge.nullable(),
  utilities: (
    choice(UTILITY_MODES) as unknown as z.ZodType<"INCLUDED" | "PARTLY_INCLUDED" | "SEPARATE">
  ).nullable(),
  brokerageMinor: deposit.nullable(),
  oneTimeChargesMinor: deposit.nullable(),
  propertyType: choice(PROPERTY_TYPES).nullable(),
  furnishing: choice(FURNISHING).nullable(),
  bedrooms: count("bedrooms", 1, LISTING_LIMITS.bedroomsMax).nullable(),
  bathrooms: count("bathrooms", 1, LISTING_LIMITS.bathroomsMax).nullable(),
  floor: count("floor", 0, LISTING_LIMITS.floorMax).nullable(),
  maxOccupants: count("number of people", 1, LISTING_LIMITS.occupantsMax).nullable(),
  currentOccupants: count("number of people", 0, LISTING_LIMITS.occupantsMax - 1).nullable(),
  availableRooms: count("rooms available", 1, LISTING_LIMITS.bedroomsMax).nullable(),
  roomCapacity: count(
    "people sharing the room",
    LISTING_LIMITS.roomCapacityMin,
    LISTING_LIMITS.roomCapacityMax,
  ).nullable(),
  availableBeds: count("beds available", 1, LISTING_LIMITS.roomCapacityMax).nullable(),
  amenities: uniqueList(
    LISTING_AMENITIES,
    "Choose amenities from the list.",
    LISTING_AMENITIES.length,
  ),
  suitableFor: uniqueList(SUITABLE_FOR, "Choose from the options shown.", SUITABLE_FOR.length),
  rules: rulesSchema,
  availability: (
    choice(AVAILABILITY_MODES, "Say when it's available.") as unknown as z.ZodType<
      "IMMEDIATE" | "FROM_DATE"
    >
  ).nullable(),
  availableFrom: isoDate.nullable(),
  minimumStayMonths: count("minimum stay", 0, LISTING_LIMITS.minimumStayMonthsMax).nullable(),
  leaseDuration: choice(LEASE_DURATIONS).nullable(),
  noticePeriodDays: z
    .number({ error: "Choose a notice period." })
    .refine((v) => NOTICE_PERIODS.some((o) => o.value === String(v)), "Choose a notice period.")
    .nullable(),
};

export const detailsPatchSchema = z
  .object(detailsShape, { error: "Send the listing details as an object." })
  .partial()
  .strict();
export type DetailsPatch = z.output<typeof detailsPatchSchema>;

export const createListingSchema = z
  .object({
    // Not an intersection: in Zod 4 an intersection only reports an unknown key when both
    // sides reject it, which would silently strip e.g. a client-sent ownerUserId.
    details: z
      .object(detailsShape, { error: "Send the listing details as an object." })
      .partial()
      .required({ listingType: true })
      .strict(),
  })
  .strict();
export type CreateListingData = z.output<typeof createListingSchema>;

export const updateListingSchema = z
  .object({
    version: z.number({ error: "Missing version." }).int().min(1),
    details: detailsPatchSchema,
    /** Required to save changes to an ACTIVE or PAUSED listing (they go back to review). */
    acknowledgeReview: z.literal(true).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v.details).length > 0, {
    message: "Nothing to update.",
    path: ["form"],
  });
export type UpdateListingData = z.output<typeof updateListingSchema>;

/** KB §8: the provider confirms they may list the place. Recorded with a timestamp. */
export const submitListingSchema = z
  .object({
    confirmAuthority: z.literal(true, {
      error: "Confirm that you're allowed to list this place.",
    }),
  })
  .strict();

export const photoCategorySchema = choice(PHOTO_CATEGORIES, "Choose what the photo shows.");

export const photoUpdateSchema = z.object({ category: photoCategorySchema }).strict();

export const photoOrderSchema = z
  .object({
    order: z
      .array(z.uuid({ error: "Unknown photo." }), { error: "Send the photo order as a list." })
      .min(1)
      .max(LISTING_PHOTO_LIMITS.maxPhotos)
      .refine((l) => new Set(l).size === l.length, "Each photo can only appear once."),
  })
  .strict();

export const listStatusSchema = z
  .enum(["DRAFT", "PENDING_REVIEW", "ACTIVE", "PAUSED", "REJECTED", "ARCHIVED"])
  .optional();

/** Zod issues → { detailKey | "form" | "confirmAuthority" … : message }. */
export function listingFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.map(String);
    const key = path[0] === "details" ? (path[1] ?? "form") : (path[0] ?? "form");
    if (issue.code === "unrecognized_keys") {
      out[key] ??= `Unknown field: ${(issue as { keys?: string[] }).keys?.join(", ")}`;
      continue;
    }
    out[key] ??= issue.message;
  }
  return out;
}
