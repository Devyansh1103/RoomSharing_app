import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { PROMPT_KEYS, promptQuestion, type PromptKey } from "@/lib/profile/catalog";
import { computeCompletion } from "@/lib/profile/completion";
import { checkRowSelect, completedChecksWhere, personChecks } from "@/lib/verification/badges";
import { buildPublicProfile, photoNotice, type PublicViewSource } from "@/lib/profile/public-view";
import type {
  InterestOption,
  OwnerProfile,
  ProfilePreview,
  ProfileSummary,
  PublicProfile,
} from "@/lib/profile/types";
import type { CreateProfileData, UpdateProfileData } from "@/lib/profile/validation";
import { getDb } from "@/server/db";
import { isUniqueViolation } from "@/server/http/errors";
import { housingInclude, sharedHousingSummary } from "@/server/housing/service";
import { lifestyleInclude, sharedLifestyleSummary } from "@/server/lifestyle/service";
import { log } from "@/server/logger";

/**
 * Profile use cases. Every function that reads or changes "my" profile takes the userId
 * from the server-validated session — never a client-supplied id — so ownership is
 * enforced here, below the HTTP layer (decision D32).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Columns read for any profile response. From the user relation only completed verification
 * checks are read (Phase 12, for badges); never the email, phone or any account field.
 */
export const profileSelect = {
  id: true,
  displayName: true,
  occupationCategory: true,
  occupationTitle: true,
  bio: true,
  visibility: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  interests: {
    select: { interest: { select: { slug: true, label: true, category: true, isActive: true } } },
    orderBy: [{ interest: { category: "asc" } }, { interest: { sortOrder: "asc" } }],
  },
  prompts: { select: { promptKey: true, answer: true } },
  photos: {
    where: { position: 0 },
    select: { id: true, width: true, height: true, moderationStatus: true },
  },
  lifestyle: { include: lifestyleInclude },
  housing: { include: housingInclude },
  user: {
    select: {
      emailVerifiedAt: true,
      verifications: {
        where: { type: { in: ["PHONE", "IDENTITY"] }, ...completedChecksWhere },
        select: checkRowSelect,
      },
    },
  },
} satisfies Prisma.ProfileSelect;

export type ProfileRow = Prisma.ProfileGetPayload<{ select: typeof profileSelect }>;

export function photoUrl(photoId: string): string {
  return `/api/profile-photos/${photoId}`;
}

function activeInterests(row: ProfileRow): InterestOption[] {
  // Retired interests (is_active = false) are kept in the table but never shown.
  return row.interests
    .filter(({ interest }) => interest.isActive)
    .map(({ interest }) => ({
      slug: interest.slug,
      label: interest.label,
      category: interest.category,
    }));
}

function promptMap(row: ProfileRow): Partial<Record<PromptKey, string>> {
  const known = new Set<string>(PROMPT_KEYS);
  return Object.fromEntries(
    row.prompts.filter((p) => known.has(p.promptKey)).map((p) => [p.promptKey, p.answer]),
  );
}

function mainPhoto(row: ProfileRow) {
  return row.photos[0] ?? null;
}

function completionFor(row: ProfileRow) {
  const prompts = promptMap(row);
  return computeCompletion({
    displayName: row.displayName,
    occupationCategory: row.occupationCategory,
    bio: row.bio,
    interestCount: activeInterests(row).length,
    promptAnswerCount: Object.values(prompts).filter(Boolean).length,
    photo: mainPhoto(row),
    lifestyleAnswered: row.lifestyle !== null,
    housingAnswered: row.housing !== null,
  });
}

function lifestyleTagsOf(row: ProfileRow): string[] {
  return sharedLifestyleSummary(row.lifestyle as Parameters<typeof sharedLifestyleSummary>[0]).tags;
}

function toOwnerProfile(row: ProfileRow): OwnerProfile {
  const prompts = promptMap(row);
  const photo = mainPhoto(row);
  return {
    id: row.id,
    displayName: row.displayName,
    occupationCategory: row.occupationCategory,
    occupationTitle: row.occupationTitle,
    bio: row.bio,
    prompts: PROMPT_KEYS.filter((key) => prompts[key]).map((key) => ({
      key,
      question: promptQuestion[key],
      answer: prompts[key] as string,
    })),
    interests: activeInterests(row),
    photo: photo
      ? {
          id: photo.id,
          url: photoUrl(photo.id),
          width: photo.width,
          height: photo.height,
          moderationStatus: photo.moderationStatus,
        }
      : null,
    visibility: row.visibility,
    version: row.version,
    completion: completionFor(row),
    hasLifestyle: row.lifestyle !== null,
    sharedLifestyleTags: lifestyleTagsOf(row),
    hasHousing: row.housing !== null,
    sharedHousing: sharedHousingSummary(row.housing),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toViewSource(row: ProfileRow): PublicViewSource {
  const photo = mainPhoto(row);
  return {
    id: row.id,
    displayName: row.displayName,
    occupationCategory: row.occupationCategory,
    occupationTitle: row.occupationTitle,
    bio: row.bio,
    prompts: promptMap(row),
    interests: activeInterests(row),
    photo: photo
      ? {
          url: photoUrl(photo.id),
          width: photo.width,
          height: photo.height,
          moderationStatus: photo.moderationStatus,
        }
      : null,
    visibility: row.visibility,
    lifestyleTags: lifestyleTagsOf(row),
    housing: sharedHousingSummary(row.housing),
    verification: personChecks(row.user),
  };
}

/* ─────────────────────────────── Reads ─────────────────────────────── */

function findOwnRow(userId: string) {
  return getDb().profile.findUnique({ where: { userId }, select: profileSelect });
}

export async function getOwnerProfile(userId: string): Promise<OwnerProfile | null> {
  const row = await findOwnRow(userId);
  return row ? toOwnerProfile(row) : null;
}

export async function getProfileSummary(userId: string): Promise<ProfileSummary | null> {
  const row = await findOwnRow(userId);
  if (!row) return null;
  const photo = mainPhoto(row);
  return {
    displayName: row.displayName,
    photoUrl: photo && photo.moderationStatus !== "REJECTED" ? photoUrl(photo.id) : null,
    completion: completionFor(row),
  };
}

export async function getProfilePreview(userId: string): Promise<ProfilePreview | null> {
  const row = await findOwnRow(userId);
  if (!row) return null;
  return {
    visibility: row.visibility,
    asSeenByMembers: buildPublicProfile(toViewSource(row)),
    photoNotice: photoNotice(mainPhoto(row)),
  };
}

/**
 * Another member's profile as `viewerUserId` may see it. Returns null — the caller
 * answers 404 — for unknown ids, Hidden profiles and inactive (suspended/deactivated)
 * accounts alike, so a response never reveals that a hidden profile exists.
 * Later phases add block relationships here (KB §9).
 */
export async function getPublicProfile(
  viewerUserId: string,
  profileId: string,
): Promise<PublicProfile | null> {
  void viewerUserId; // reserved for block checks (later phase); viewer is already authenticated
  if (!UUID.test(profileId)) return null;
  const row = await getDb().profile.findFirst({
    where: { id: profileId, user: { status: "ACTIVE" } },
    select: profileSelect,
  });
  if (!row) return null;
  return buildPublicProfile(toViewSource(row));
}

export async function listInterests(): Promise<InterestOption[]> {
  return getDb().interest.findMany({
    where: { isActive: true },
    orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
    select: { slug: true, label: true, category: true },
  });
}

/* ─────────────────────────────── Writes ─────────────────────────────── */

export type ProfileWriteError =
  | { code: "not-found" }
  | { code: "exists" }
  | { code: "conflict"; current: OwnerProfile }
  | { code: "invalid-interests"; message: string };

async function resolveInterestIds(
  slugs: string[],
): Promise<{ ok: true; ids: string[] } | { ok: false; message: string }> {
  if (slugs.length === 0) return { ok: true, ids: [] };
  const found = await getDb().interest.findMany({
    where: { slug: { in: slugs }, isActive: true },
    select: { id: true, slug: true },
  });
  const known = new Set(found.map((interest) => interest.slug));
  const unknown = slugs.filter((slug) => !known.has(slug));
  if (unknown.length > 0) {
    return {
      ok: false,
      message:
        unknown.length === 1
          ? "One of these interests is no longer available. Remove it and try again."
          : "Some of these interests are no longer available. Remove them and try again.",
    };
  }
  const bySlug = new Map(found.map((interest) => [interest.slug, interest.id]));
  return { ok: true, ids: slugs.map((slug) => bySlug.get(slug) as string) };
}

function promptWrites(prompts: Partial<Record<PromptKey, string | null>>) {
  const upserts: { promptKey: PromptKey; answer: string }[] = [];
  const deletes: PromptKey[] = [];
  for (const key of PROMPT_KEYS) {
    if (!(key in prompts)) continue;
    const answer = prompts[key];
    if (answer) upserts.push({ promptKey: key, answer });
    else deletes.push(key);
  }
  return { upserts, deletes };
}

export async function createProfile(
  userId: string,
  data: CreateProfileData,
): Promise<{ ok: true; profile: OwnerProfile } | { ok: false; error: ProfileWriteError }> {
  const db = getDb();
  if (await db.profile.findUnique({ where: { userId }, select: { id: true } })) {
    return { ok: false, error: { code: "exists" } };
  }
  const interests = await resolveInterestIds(data.interests ?? []);
  if (!interests.ok) {
    return { ok: false, error: { code: "invalid-interests", message: interests.message } };
  }
  const { upserts } = promptWrites(data.prompts ?? {});

  try {
    const row = await db.profile.create({
      data: {
        userId,
        displayName: data.displayName,
        occupationCategory: data.occupationCategory,
        occupationTitle: data.occupationTitle ?? null,
        bio: data.bio ?? null,
        visibility: data.visibility ?? "LIMITED",
        interests: { create: interests.ids.map((interestId) => ({ interestId })) },
        prompts: { create: upserts },
      },
      select: profileSelect,
    });
    log.info("profile.created", { userId });
    return { ok: true, profile: toOwnerProfile(row) };
  } catch (error) {
    // Two creates racing for the same user: the unique user_id lets exactly one win.
    if (isUniqueViolation(error, "user_id") || isUniqueViolation(error, "userId")) {
      return { ok: false, error: { code: "exists" } };
    }
    throw error;
  }
}

export async function updateProfile(
  userId: string,
  data: UpdateProfileData,
): Promise<{ ok: true; profile: OwnerProfile } | { ok: false; error: ProfileWriteError }> {
  const db = getDb();
  const existing = await db.profile.findUnique({ where: { userId }, select: { id: true } });
  if (!existing) return { ok: false, error: { code: "not-found" } };

  let interestIds: string[] | undefined;
  if (data.interests) {
    const resolved = await resolveInterestIds(data.interests);
    if (!resolved.ok) {
      return { ok: false, error: { code: "invalid-interests", message: resolved.message } };
    }
    interestIds = resolved.ids;
  }

  const applied = await db.$transaction(async (tx) => {
    // Compare-and-swap on version: only one of two concurrent saves can succeed.
    const { count } = await tx.profile.updateMany({
      where: { id: existing.id, version: data.version },
      data: {
        ...(data.displayName !== undefined && { displayName: data.displayName }),
        ...(data.occupationCategory !== undefined && {
          occupationCategory: data.occupationCategory,
        }),
        ...(data.occupationTitle !== undefined && { occupationTitle: data.occupationTitle }),
        ...(data.bio !== undefined && { bio: data.bio }),
        ...(data.visibility !== undefined && { visibility: data.visibility }),
        version: { increment: 1 },
      },
    });
    if (count === 0) return false;

    if (interestIds) {
      await tx.profileInterest.deleteMany({ where: { profileId: existing.id } });
      if (interestIds.length > 0) {
        await tx.profileInterest.createMany({
          data: interestIds.map((interestId) => ({ profileId: existing.id, interestId })),
        });
      }
    }
    if (data.prompts) {
      const { upserts, deletes } = promptWrites(data.prompts);
      if (deletes.length > 0) {
        await tx.profilePromptAnswer.deleteMany({
          where: { profileId: existing.id, promptKey: { in: deletes } },
        });
      }
      for (const { promptKey, answer } of upserts) {
        await tx.profilePromptAnswer.upsert({
          where: { profileId_promptKey: { profileId: existing.id, promptKey } },
          create: { profileId: existing.id, promptKey, answer },
          update: { answer },
        });
      }
    }
    return true;
  });

  const row = await findOwnRow(userId);
  if (!row) return { ok: false, error: { code: "not-found" } };
  if (!applied) return { ok: false, error: { code: "conflict", current: toOwnerProfile(row) } };
  log.info("profile.updated", { userId });
  return { ok: true, profile: toOwnerProfile(row) };
}
