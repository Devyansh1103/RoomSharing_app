import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { market } from "@/config/market";
import {
  AMENITIES,
  appliesTo,
  FIELDS,
  questionText,
  type Field,
  type HousingContext,
} from "@/lib/housing/catalog";
import type {
  AmenitiesAnswer,
  FieldSetting,
  HousingAnswers,
  HousingSummary,
  HousingValue,
  LocationAnswer,
  MoveInAnswer,
  OwnerHousing,
  RentAnswer,
} from "@/lib/housing/types";
import type { CreateHousingData, UpdateHousingData } from "@/lib/housing/validation";
import {
  buildHousingSummary,
  computeHousingProgress,
  contextOf,
  defaultFieldSetting,
  isAnswered,
} from "@/lib/housing/values";
import { getDb } from "@/server/db";
import { isUniqueViolation } from "@/server/http/errors";
import { log } from "@/server/logger";

/**
 * Housing preferences (Phase 5). Every "my preferences" operation takes the userId from the
 * validated session; the record is found through the user's own profile. Preferences are
 * wishes, not listings — nothing here describes an actual property.
 */

export const housingInclude = {
  localities: { orderBy: { position: "asc" } },
  amenities: true,
  settings: true,
} satisfies Prisma.HousingPreferencesInclude;

export type HousingRow = Prisma.HousingPreferencesGetPayload<{ include: typeof housingInclude }>;
type Row = HousingRow;

const field = (key: string) => FIELDS.find((f) => f.key === key)!;
const activeOption = (f: Field, value: string | null) =>
  value !== null && (f.options ?? []).some((o) => o.value === value && !o.retired) ? value : null;
const activeOptions = (f: Field, list: string[]) => {
  const kept = list.filter((v) => activeOption(f, v) !== null);
  return kept.length > 0 ? kept : null;
};
const toIsoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const fromIsoDate = (value: string | null) => (value ? new Date(`${value}T00:00:00Z`) : null);

/** Normalised locality key: case- and spacing-insensitive, so duplicates can't be stored. */
export function localityKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** DB row → API answers. Missing data is always null; retired options read as unanswered. */
export function rowToAnswers(row: Row): HousingAnswers {
  const amenityOrder = AMENITIES.map((a) => a.value);
  const amenities: AmenitiesAnswer | null =
    row.amenitiesNoPreference === true
      ? { noPreference: true, items: [] }
      : row.amenities.length > 0
        ? {
            noPreference: false,
            items: row.amenities
              .filter((a) => AMENITIES.some((x) => x.value === a.amenity && !x.retired))
              .sort((a, b) => amenityOrder.indexOf(a.amenity) - amenityOrder.indexOf(b.amenity))
              .map((a) => ({ amenity: a.amenity, importance: a.importance })),
          }
        : null;
  return {
    context: activeOption(field("context"), row.context),
    location: { region: row.region, city: row.city, localities: row.localities.map((l) => l.name) },
    landmark: row.landmark,
    maxCommuteKm: row.maxCommuteKm,
    rent:
      row.rentMaxMinor !== null
        ? {
            min: row.rentMinMinor,
            max: row.rentMaxMinor,
            basis: row.rentBasis as RentAnswer["basis"],
          }
        : null,
    maxDeposit: row.maxDepositMinor,
    maintenanceBudget: row.maintenanceBudgetMinor,
    utilityBudget: row.utilityBudgetMinor,
    accommodationTypes: activeOptions(field("accommodationTypes"), row.accommodationTypes),
    spaceOffered: activeOption(field("spaceOffered"), row.spaceOffered),
    propertyTypes: activeOptions(field("propertyTypes"), row.propertyTypes),
    occupancy: activeOption(field("occupancy"), row.occupancy),
    minBedrooms: row.minBedrooms,
    minBathrooms: row.minBathrooms,
    furnishing: activeOptions(field("furnishing"), row.furnishing),
    amenities:
      amenities && (amenities.noPreference || amenities.items.length > 0) ? amenities : null,
    moveIn: row.moveInMode
      ? {
          mode: row.moveInMode as MoveInAnswer["mode"],
          earliest: toIsoDate(row.moveInEarliest),
          latest: toIsoDate(row.moveInLatest),
        }
      : null,
    leaseDuration: activeOption(field("leaseDuration"), row.leaseDuration),
    accessibilityNeeds: activeOptions(field("accessibilityNeeds"), row.accessibilityNeeds),
  };
}

/** Scalar column data for the given (partial) answers. Relations are handled separately. */
function scalarData(answers: Partial<Record<string, HousingValue | null | undefined>>) {
  const data: Record<string, unknown> = {};
  const has = (key: string) => key in answers && answers[key] !== undefined;
  if (has("context")) data.context = answers.context;
  if (has("location")) {
    const loc = answers.location as LocationAnswer;
    data.region = loc.region;
    data.city = loc.city;
  }
  if (has("landmark")) data.landmark = answers.landmark ?? null;
  for (const key of ["maxCommuteKm", "minBedrooms", "minBathrooms"])
    if (has(key)) data[key] = answers[key] ?? null;
  if (has("rent")) {
    const rent = answers.rent as RentAnswer | null;
    data.rentMinMinor = rent?.min ?? null;
    data.rentMaxMinor = rent?.max ?? null;
    data.rentBasis = rent?.basis ?? null;
  }
  if (has("maxDeposit")) data.maxDepositMinor = answers.maxDeposit ?? null;
  if (has("maintenanceBudget")) data.maintenanceBudgetMinor = answers.maintenanceBudget ?? null;
  if (has("utilityBudget")) data.utilityBudgetMinor = answers.utilityBudget ?? null;
  for (const key of ["accommodationTypes", "propertyTypes", "furnishing", "accessibilityNeeds"]) {
    if (has(key)) data[key] = answers[key] ?? [];
  }
  for (const key of ["spaceOffered", "occupancy", "leaseDuration"])
    if (has(key)) data[key] = answers[key] ?? null;
  if (has("amenities")) {
    const a = answers.amenities as AmenitiesAnswer | null;
    data.amenitiesNoPreference = a ? a.noPreference : null;
  }
  if (has("moveIn")) {
    const m = answers.moveIn as MoveInAnswer | null;
    data.moveInMode = m?.mode ?? null;
    data.moveInEarliest = fromIsoDate(m?.earliest ?? null);
    data.moveInLatest = fromIsoDate(m?.latest ?? null);
  }
  return data;
}

/** Each field's visibility and importance, with defaults for fields never set. */
export function effectiveSettings(row: Row): Record<string, FieldSetting> {
  const stored = new Map(row.settings.map((s) => [s.fieldKey, s]));
  return Object.fromEntries(
    FIELDS.map((f) => {
      const s = stored.get(f.key);
      return [
        f.key,
        s
          ? { visibility: s.visibility, importance: f.importance ? (s.importance ?? null) : null }
          : defaultFieldSetting(f),
      ];
    }),
  );
}

type ProfileVisibility = "DISCOVERABLE" | "LIMITED" | "HIDDEN";

function toOwner(row: Row, profileVisibility: ProfileVisibility): OwnerHousing {
  const answers = rowToAnswers(row);
  const settings = effectiveSettings(row);
  return {
    answers,
    settings,
    currency: row.currency,
    version: row.version,
    progress: computeHousingProgress(answers),
    publicSummary: buildHousingSummary(answers, settings, profileVisibility),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Summary of fields marked "On my profile", as if Discoverable (the profile rule applies after). */
export function sharedHousingSummary(row: Row | null): HousingSummary | null {
  if (!row) return null;
  return buildHousingSummary(rowToAnswers(row), effectiveSettings(row), "DISCOVERABLE");
}

/** What a mutual match may see (Phase 8): "On my profile" and "Matches only" fields. */
export function matchHousingSummary(
  row: Row | null,
  profileVisibility: ProfileVisibility,
): HousingSummary | null {
  if (!row) return null;
  return buildHousingSummary(rowToAnswers(row), effectiveSettings(row), profileVisibility, "match");
}

async function findOwn(userId: string) {
  return getDb().profile.findUnique({
    where: { userId },
    select: { id: true, visibility: true, housing: { include: housingInclude } },
  });
}

/* ─────────────────────────────── Reads ─────────────────────────────── */

export async function getOwnerHousing(
  userId: string,
): Promise<{ ok: true; housing: OwnerHousing } | { ok: false; code: "no-profile" | "not-found" }> {
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, code: "no-profile" };
  if (!profile.housing) return { ok: false, code: "not-found" };
  return { ok: true, housing: toOwner(profile.housing, profile.visibility) };
}

/* ─────────────────────────────── Writes ─────────────────────────────── */

export type HousingWriteError =
  | { code: "no-profile" }
  | { code: "not-found" }
  | { code: "exists" }
  | { code: "conflict"; current: OwnerHousing }
  | { code: "invalid"; fieldErrors: Record<string, string> };

type Answers = NonNullable<CreateHousingData["answers"]>;
type Settings = CreateHousingData["settings"];

/** Fields that don't apply to a context must not be sent with a value. */
function inapplicable(answers: Answers, context: HousingContext): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of FIELDS) {
    const value = answers[f.key];
    if (value !== undefined && value !== null && !appliesTo(f, context)) {
      errors[`answers.${f.key}`] = `“${questionText(f, context)}” doesn't apply to your situation.`;
    }
  }
  return errors;
}

/** For "I have a place", the rent is always a per-person share. */
function normalise(answers: Answers, context: HousingContext): Answers {
  if (context === "HAVE_PLACE" && answers.rent) {
    return { ...answers, rent: { ...(answers.rent as RentAnswer), basis: "PER_PERSON" } };
  }
  return answers;
}

/** Clears every field that doesn't apply to `context` (used when the context changes). */
function clearInapplicable(context: HousingContext): Answers {
  const cleared: Answers = {};
  for (const f of FIELDS) if (!appliesTo(f, context)) cleared[f.key] = null;
  return cleared;
}

async function writeRelations(
  tx: Prisma.TransactionClient,
  housingId: string,
  answers: Answers,
  settings: Settings,
  touched: string[],
) {
  if (answers.location !== undefined && answers.location !== null) {
    const names = (answers.location as LocationAnswer).localities;
    await tx.housingPreferredLocality.deleteMany({ where: { housingId } });
    if (names.length > 0) {
      await tx.housingPreferredLocality.createMany({
        data: names.map((name, position) => ({
          housingId,
          name,
          nameKey: localityKey(name),
          position,
        })),
      });
    }
  }
  if (answers.amenities !== undefined) {
    await tx.housingAmenityPreference.deleteMany({ where: { housingId } });
    const a = answers.amenities as AmenitiesAnswer | null;
    if (a && !a.noPreference && a.items.length > 0) {
      await tx.housingAmenityPreference.createMany({
        data: a.items.map((item) => ({
          housingId,
          amenity: item.amenity,
          importance: item.importance,
        })),
      });
    }
  }

  // Settings: answered fields always have a row (visibility frozen at answer time); cleared
  // fields lose theirs; settings for unanswered fields are ignored.
  const row = await tx.housingPreferences.findUniqueOrThrow({
    where: { id: housingId },
    include: housingInclude,
  });
  const current = rowToAnswers(row);
  const cleared = touched.filter((key) => !isAnswered(field(key), current[key]));
  if (cleared.length > 0) {
    await tx.housingPreferenceSetting.deleteMany({
      where: { housingId, fieldKey: { in: cleared } },
    });
  }
  const existing = new Set(
    row.settings.filter((s) => !cleared.includes(s.fieldKey)).map((s) => s.fieldKey),
  );
  for (const f of FIELDS) {
    if (!isAnswered(f, current[f.key])) continue;
    const input = settings?.[f.key];
    if (!existing.has(f.key)) {
      await tx.housingPreferenceSetting.create({
        data: {
          housingId,
          fieldKey: f.key,
          visibility: (input?.visibility as FieldSetting["visibility"]) ?? f.defaultVisibility,
          importance: f.importance ? (input?.importance ?? null) : null,
        },
      });
    } else if (input && (input.visibility !== undefined || input.importance !== undefined)) {
      await tx.housingPreferenceSetting.update({
        where: { housingId_fieldKey: { housingId, fieldKey: f.key } },
        data: {
          ...(input.visibility !== undefined && {
            visibility: input.visibility as FieldSetting["visibility"],
          }),
          ...(input.importance !== undefined && { importance: input.importance }),
        },
      });
    }
  }
}

export async function createHousing(
  userId: string,
  data: CreateHousingData,
): Promise<{ ok: true; housing: OwnerHousing } | { ok: false; error: HousingWriteError }> {
  const db = getDb();
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, error: { code: "no-profile" } };
  if (profile.housing) return { ok: false, error: { code: "exists" } };

  const context = data.answers.context as HousingContext;
  const wrong = inapplicable(data.answers, context);
  if (Object.keys(wrong).length > 0)
    return { ok: false, error: { code: "invalid", fieldErrors: wrong } };
  const answers = normalise(data.answers, context);

  try {
    const id = await db.$transaction(async (tx) => {
      const created = await tx.housingPreferences.create({
        data: {
          profileId: profile.id,
          countryCode: market.countryCode,
          currency: market.currency,
          ...scalarData(answers),
        } as Prisma.HousingPreferencesUncheckedCreateInput,
      });
      await writeRelations(tx, created.id, answers, data.settings, []);
      return created.id;
    });
    log.info("housing.created", { userId });
    const row = await db.housingPreferences.findUniqueOrThrow({
      where: { id },
      include: housingInclude,
    });
    return { ok: true, housing: toOwner(row, profile.visibility) };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: { code: "exists" } };
    throw error;
  }
}

export async function updateHousing(
  userId: string,
  data: UpdateHousingData,
): Promise<{ ok: true; housing: OwnerHousing } | { ok: false; error: HousingWriteError }> {
  const db = getDb();
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, error: { code: "no-profile" } };
  if (!profile.housing) return { ok: false, error: { code: "not-found" } };
  const housingId = profile.housing.id;
  const storedContext = contextOf(rowToAnswers(profile.housing)) ?? "SEEKING_PLACE";
  const context = (data.answers?.context as HousingContext | undefined) ?? storedContext;

  const wrong = inapplicable(data.answers ?? {}, context);
  if (Object.keys(wrong).length > 0)
    return { ok: false, error: { code: "invalid", fieldErrors: wrong } };
  let answers = normalise(data.answers ?? {}, context);
  // A change of situation clears what no longer applies (e.g. amenities when you now have a place).
  if (context !== storedContext) answers = { ...clearInapplicable(context), ...answers };
  // Rent basis must follow the context even when only the context changed.
  if (
    context === "HAVE_PLACE" &&
    answers.rent === undefined &&
    profile.housing.rentMaxMinor !== null
  ) {
    answers = {
      ...answers,
      rent: {
        min: profile.housing.rentMinMinor,
        max: profile.housing.rentMaxMinor,
        basis: "PER_PERSON",
      },
    };
  }
  const touched = Object.keys(answers);

  const applied = await db.$transaction(async (tx) => {
    // Compare-and-swap on version: a stale tab cannot overwrite newer preferences.
    const { count } = await tx.housingPreferences.updateMany({
      where: { id: housingId, version: data.version },
      data: { ...scalarData(answers), version: { increment: 1 } },
    });
    if (count === 0) return false;
    await writeRelations(tx, housingId, answers, data.settings, touched);
    return true;
  });

  const row = await db.housingPreferences.findUniqueOrThrow({
    where: { id: housingId },
    include: housingInclude,
  });
  const housing = toOwner(row, profile.visibility);
  if (!applied) return { ok: false, error: { code: "conflict", current: housing } };
  log.info("housing.updated", { userId });
  return { ok: true, housing };
}

/** Deletes all housing preferences (KB §15). Idempotent. */
export async function deleteHousing(
  userId: string,
): Promise<{ ok: true; deleted: boolean } | { ok: false; code: "no-profile" }> {
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, code: "no-profile" };
  if (!profile.housing) return { ok: true, deleted: false };
  await getDb().housingPreferences.deleteMany({ where: { id: profile.housing.id } });
  log.info("housing.deleted", { userId });
  return { ok: true, deleted: true };
}
