import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { QUESTIONS, type Question } from "@/lib/lifestyle/catalog";
import type {
  AnswerSetting,
  AnswerValue,
  LifestyleAnswers,
  LifestyleSummary,
  OwnerLifestyle,
} from "@/lib/lifestyle/types";
import type { CreateLifestyleData, UpdateLifestyleData } from "@/lib/lifestyle/validation";
import {
  buildLifestyleSummary,
  computeProgress,
  defaultSetting,
  isAnswered,
  minutesToTime,
  timeToMinutes,
} from "@/lib/lifestyle/values";
import { getDb } from "@/server/db";
import { isUniqueViolation } from "@/server/http/errors";
import { log } from "@/server/logger";

/**
 * Lifestyle preferences (Phase 4). Like profiles, every "my lifestyle" operation takes
 * the userId from the validated session; the row is found through the user's own profile.
 */

export type LifestyleRow = Record<string, unknown> & {
  id: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  settings: { questionKey: string; visibility: string; importance: string | null }[];
};

type Row = LifestyleRow;

const activeValue = (question: Question, value: string) =>
  question.kind !== "timeRange" &&
  question.options.some((option) => option.value === value && !option.retired);

/**
 * DB row → API answers. Missing data is always `null`. Values of retired options are
 * treated as unanswered (the person is asked again) rather than shown or guessed.
 */
export function rowToAnswers(row: Record<string, unknown>): LifestyleAnswers {
  const answers: LifestyleAnswers = {};
  for (const question of QUESTIONS) {
    if (question.kind === "timeRange") {
      const from = row[`${question.key}From`];
      const to = row[`${question.key}To`];
      answers[question.key] =
        typeof from === "number" && typeof to === "number"
          ? { from: minutesToTime(from), to: minutesToTime(to) }
          : null;
    } else if (question.kind === "multi") {
      const values = ((row[question.key] as string[] | null) ?? []).filter((v) =>
        activeValue(question, v),
      );
      answers[question.key] = values.length > 0 ? values : null;
    } else {
      const value = row[question.key] as string | null;
      answers[question.key] = value && activeValue(question, value) ? value : null;
    }
  }
  return answers;
}

/** API answers (partial) → Prisma column data. `null` clears. */
function answersToData(answers: Partial<Record<string, AnswerValue | null | undefined>>) {
  const data: Record<string, unknown> = {};
  for (const question of QUESTIONS) {
    if (!(question.key in answers) || answers[question.key] === undefined) continue;
    const value = answers[question.key];
    if (question.kind === "timeRange") {
      const range = value as { from: string; to: string } | null;
      data[`${question.key}From`] = range ? timeToMinutes(range.from) : null;
      data[`${question.key}To`] = range ? timeToMinutes(range.to) : null;
    } else if (question.kind === "multi") {
      data[question.key] = value ?? [];
    } else {
      data[question.key] = value ?? null;
    }
  }
  return data;
}

/** Each answer's visibility and importance, with defaults for answers never set. */
export function effectiveSettings(row: Row): Record<string, AnswerSetting> {
  const stored = new Map(row.settings.map((s) => [s.questionKey, s]));
  return Object.fromEntries(
    QUESTIONS.map((question) => {
      const s = stored.get(question.key);
      const setting: AnswerSetting = s
        ? {
            visibility: s.visibility as AnswerSetting["visibility"],
            importance: question.importance
              ? ((s.importance as AnswerSetting["importance"]) ?? null)
              : null,
          }
        : defaultSetting(question);
      return [question.key, setting];
    }),
  );
}

type ProfileVisibility = "DISCOVERABLE" | "LIMITED" | "HIDDEN";

function toOwnerLifestyle(row: Row, profileVisibility: ProfileVisibility): OwnerLifestyle {
  const answers = rowToAnswers(row);
  const settings = effectiveSettings(row);
  return {
    answers,
    settings,
    version: row.version,
    progress: computeProgress(answers),
    publicSummary: buildLifestyleSummary(answers, settings, profileVisibility),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Summary of answers the person marked "On my profile", as if the profile were Discoverable. */
export function sharedLifestyleSummary(row: Row | null): LifestyleSummary {
  if (!row) return { items: [], tags: [] };
  return buildLifestyleSummary(rowToAnswers(row), effectiveSettings(row), "DISCOVERABLE");
}

/** What a mutual match may see (Phase 8): "On my profile" and "Matches only" answers. */
export function matchLifestyleSummary(
  row: Row | null,
  profileVisibility: ProfileVisibility,
): LifestyleSummary {
  if (!row) return { items: [], tags: [] };
  return buildLifestyleSummary(
    rowToAnswers(row),
    effectiveSettings(row),
    profileVisibility,
    "match",
  );
}

export const lifestyleInclude = { settings: true } satisfies Prisma.LifestylePreferencesInclude;

async function findOwn(userId: string) {
  return getDb().profile.findUnique({
    where: { userId },
    select: { id: true, visibility: true, lifestyle: { include: lifestyleInclude } },
  });
}

/* ─────────────────────────────── Reads ─────────────────────────────── */

export type OwnerLifestyleResult =
  { ok: true; lifestyle: OwnerLifestyle } | { ok: false; code: "no-profile" | "not-found" };

export async function getOwnerLifestyle(userId: string): Promise<OwnerLifestyleResult> {
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, code: "no-profile" };
  if (!profile.lifestyle) return { ok: false, code: "not-found" };
  return { ok: true, lifestyle: toOwnerLifestyle(profile.lifestyle as Row, profile.visibility) };
}

/**
 * Another member's lifestyle summary. null (→ 404) for unknown, Hidden or inactive
 * profiles — the same rule and response as the public profile. Limited profiles exist
 * but share no lifestyle details (empty summary). Matches-only and private answers and
 * all importance levels are never included.
 */
export async function getPublicLifestyle(
  viewerUserId: string,
  profileId: string,
): Promise<{ summary: LifestyleSummary; restricted: boolean } | null> {
  void viewerUserId; // reserved for block checks / match-only answers in later phases
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId))
    return null;
  const profile = await getDb().profile.findFirst({
    where: { id: profileId, user: { status: "ACTIVE" } },
    select: { visibility: true, lifestyle: { include: lifestyleInclude } },
  });
  if (!profile || profile.visibility === "HIDDEN") return null;
  if (!profile.lifestyle)
    return { summary: { items: [], tags: [] }, restricted: profile.visibility !== "DISCOVERABLE" };
  const row = profile.lifestyle as Row;
  return {
    summary: buildLifestyleSummary(rowToAnswers(row), effectiveSettings(row), profile.visibility),
    restricted: profile.visibility !== "DISCOVERABLE",
  };
}

/* ─────────────────────────────── Writes ─────────────────────────────── */

export type LifestyleWriteError =
  | { code: "no-profile" }
  | { code: "not-found" }
  | { code: "exists" }
  | { code: "conflict"; current: OwnerLifestyle };

type SettingsInput = NonNullable<CreateLifestyleData["settings"]>;

/**
 * Writes settings rows: answered questions always get a row (default visibility frozen
 * at answer time, so a later change of defaults can never expose an existing answer);
 * cleared answers lose theirs; settings for unanswered questions are ignored.
 */
async function syncSettings(
  tx: Prisma.TransactionClient,
  lifestyleId: string,
  answers: LifestyleAnswers,
  touchedKeys: string[],
  settings: SettingsInput | undefined,
) {
  const cleared = touchedKeys.filter((key) => !isAnswered(answers[key]));
  if (cleared.length > 0) {
    await tx.lifestyleAnswerSetting.deleteMany({
      where: { lifestyleId, questionKey: { in: cleared } },
    });
  }
  const existing = new Set(
    (
      await tx.lifestyleAnswerSetting.findMany({
        where: { lifestyleId },
        select: { questionKey: true },
      })
    ).map((s) => s.questionKey),
  );
  for (const question of QUESTIONS) {
    if (!isAnswered(answers[question.key])) continue;
    const input = settings?.[question.key];
    if (!existing.has(question.key)) {
      await tx.lifestyleAnswerSetting.create({
        data: {
          lifestyleId,
          questionKey: question.key,
          visibility:
            (input?.visibility as AnswerSetting["visibility"]) ?? question.defaultVisibility,
          importance: question.importance ? (input?.importance ?? null) : null,
        },
      });
    } else if (input && (input.visibility !== undefined || input.importance !== undefined)) {
      await tx.lifestyleAnswerSetting.update({
        where: { lifestyleId_questionKey: { lifestyleId, questionKey: question.key } },
        data: {
          ...(input.visibility !== undefined && {
            visibility: input.visibility as AnswerSetting["visibility"],
          }),
          ...(input.importance !== undefined && { importance: input.importance }),
        },
      });
    }
  }
}

export async function createLifestyle(
  userId: string,
  data: CreateLifestyleData,
): Promise<{ ok: true; lifestyle: OwnerLifestyle } | { ok: false; error: LifestyleWriteError }> {
  const db = getDb();
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, error: { code: "no-profile" } };
  if (profile.lifestyle) return { ok: false, error: { code: "exists" } };

  try {
    const id = await db.$transaction(async (tx) => {
      const created = await tx.lifestylePreferences.create({
        data: {
          profileId: profile.id,
          ...answersToData(data.answers),
        } as Prisma.LifestylePreferencesUncheckedCreateInput,
        include: lifestyleInclude,
      });
      await syncSettings(tx, created.id, rowToAnswers(created), [], data.settings);
      return created.id;
    });
    log.info("lifestyle.created", { userId });
    const row = await db.lifestylePreferences.findUniqueOrThrow({
      where: { id },
      include: lifestyleInclude,
    });
    return { ok: true, lifestyle: toOwnerLifestyle(row as Row, profile.visibility) };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: { code: "exists" } };
    throw error;
  }
}

export async function updateLifestyle(
  userId: string,
  data: UpdateLifestyleData,
): Promise<{ ok: true; lifestyle: OwnerLifestyle } | { ok: false; error: LifestyleWriteError }> {
  const db = getDb();
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, error: { code: "no-profile" } };
  if (!profile.lifestyle) return { ok: false, error: { code: "not-found" } };
  const lifestyleId = profile.lifestyle.id;
  const touched = Object.keys(data.answers ?? {});

  const applied = await db.$transaction(async (tx) => {
    // Compare-and-swap on version: a stale tab cannot overwrite newer answers.
    const { count } = await tx.lifestylePreferences.updateMany({
      where: { id: lifestyleId, version: data.version },
      data: { ...answersToData(data.answers ?? {}), version: { increment: 1 } },
    });
    if (count === 0) return false;
    const row = await tx.lifestylePreferences.findUniqueOrThrow({ where: { id: lifestyleId } });
    await syncSettings(tx, lifestyleId, rowToAnswers(row), touched, data.settings);
    return true;
  });

  const row = await db.lifestylePreferences.findUniqueOrThrow({
    where: { id: lifestyleId },
    include: lifestyleInclude,
  });
  const lifestyle = toOwnerLifestyle(row as Row, profile.visibility);
  if (!applied) return { ok: false, error: { code: "conflict", current: lifestyle } };
  log.info("lifestyle.updated", { userId });
  return { ok: true, lifestyle };
}

/** Deletes all lifestyle answers and settings (KB §15: people can remove their data). */
export async function deleteLifestyle(
  userId: string,
): Promise<{ ok: true; deleted: boolean } | { ok: false; code: "no-profile" }> {
  const profile = await findOwn(userId);
  if (!profile) return { ok: false, code: "no-profile" };
  if (!profile.lifestyle) return { ok: true, deleted: false };
  await getDb().lifestylePreferences.deleteMany({ where: { id: profile.lifestyle.id } });
  log.info("lifestyle.deleted", { userId });
  return { ok: true, deleted: true };
}
