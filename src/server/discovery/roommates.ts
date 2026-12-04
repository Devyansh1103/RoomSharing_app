import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { LIFESTYLE_FILTER_KEYS, type RoommateSort } from "@/lib/discovery/catalog";
import type { DiscoveryQuery } from "@/lib/discovery/query";
import type { RoommateActionValue, RoommateDetail, RoommatePage } from "@/lib/discovery/types";
import type { MatchOutcome } from "@/lib/matching/types";
import { buildPublicProfile } from "@/lib/profile/public-view";
import type { PublicProfile } from "@/lib/profile/types";
import { getDb } from "@/server/db";
import { localityKey } from "@/server/housing/service";
import { log } from "@/server/logger";
import { activeMatchBetween, lockPair, matchIfMutual } from "@/server/matching/service";
import {
  announceNotifications,
  createNotifications,
  type CreatedNotification,
} from "@/server/notifications/service";
import { profileSelect, toViewSource, type ProfileRow } from "@/server/profile/service";
import { decodeCursor, encodeCursor, keysetAfter } from "./cursor";

/**
 * Roommate discovery (Phase 7, KB §9). The viewer is always the session user. Every person
 * returned is built by buildPublicProfile (D32), the same rule as the public profile API, so
 * discovery can't show more than a profile shares.
 *
 * Filters only ever match values the person chose to show: housing and lifestyle filters
 * require that field's own visibility to be "On my profile" (DISCOVERY), and they exclude
 * Limited profiles (which share no details). Otherwise narrowing a filter could reveal a
 * private budget or habit.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Who can appear in roommate discovery at all: an active account, a Discoverable or Limited
 * profile, and housing preferences (they told us they're looking for a place or a flatmate).
 * The single place for eligibility — block relationships (Phase 13) are added here.
 */
export function roommateEligibility(viewerUserId: string): Prisma.ProfileWhereInput {
  return {
    userId: { not: viewerUserId },
    visibility: { in: ["DISCOVERABLE", "LIMITED"] },
    user: { status: "ACTIVE" },
    housing: { isNot: null },
  };
}

/** The feed additionally hides people the viewer already liked or passed (KB §9 step 3). */
function notYetDecided(viewerUserId: string): Prisma.ProfileWhereInput {
  return { user: { discoveryActionsReceived: { none: { actorUserId: viewerUserId } } } };
}

const sharedHousing = (fieldKey: string) => ({
  settings: { some: { fieldKey, visibility: "DISCOVERY" as const } },
});

/** Filters → conditions. Exported for unit tests (privacy rules are asserted there). */
export function roommateFilterConditions(filters: DiscoveryQuery<string>["filters"]) {
  const and: Prisma.ProfileWhereInput[] = [];
  let detailFilter = false;
  const housing = (where: Prisma.HousingPreferencesWhereInput) => {
    detailFilter = true;
    and.push({ housing: { is: where } });
  };
  const text = (key: string) => filters[key] as string | undefined;
  const list = (key: string) => filters[key] as string[] | undefined;
  const amount = (key: string) => filters[key] as number | undefined;

  if (text("situation")) housing({ context: text("situation"), ...sharedHousing("context") });
  if (text("city")) {
    housing({ city: { equals: text("city"), mode: "insensitive" }, ...sharedHousing("location") });
  }
  if (text("locality")) {
    housing({
      localities: { some: { nameKey: localityKey(text("locality")!) } },
      ...sharedHousing("location"),
    });
  }
  const minBudget = amount("minBudget");
  const maxBudget = amount("maxBudget");
  if (minBudget !== undefined || maxBudget !== undefined) {
    // Overlap of the person's range [min ?? 0, max] with the requested range.
    housing({
      ...sharedHousing("rent"),
      rentMaxMinor: { not: null, ...(minBudget !== undefined && { gte: minBudget * 100 }) },
      ...(maxBudget !== undefined && {
        OR: [{ rentMinMinor: null }, { rentMinMinor: { lte: maxBudget * 100 } }],
      }),
    });
  }
  if (list("occupation")) {
    and.push({
      occupationCategory: { in: list("occupation") as ProfileRow["occupationCategory"][] },
    });
  }
  if (list("accommodation")) {
    const types = list("accommodation")!;
    housing({
      OR: [
        {
          context: "SEEKING_PLACE",
          accommodationTypes: { hasSome: types },
          ...sharedHousing("accommodationTypes"),
        },
        { context: "HAVE_PLACE", spaceOffered: { in: types }, ...sharedHousing("spaceOffered") },
      ],
    });
  }
  if (text("moveInBy")) {
    housing({
      ...sharedHousing("moveIn"),
      OR: [
        { moveInMode: { in: ["IMMEDIATE", "FLEXIBLE"] } },
        {
          moveInMode: "FROM_DATE",
          moveInEarliest: { lte: new Date(`${text("moveInBy")}T00:00:00Z`) },
        },
      ],
    });
  }
  if (list("interests")) {
    and.push({
      interests: { some: { interest: { slug: { in: list("interests") }, isActive: true } } },
    });
  }
  for (const key of LIFESTYLE_FILTER_KEYS) {
    const values = list(key);
    if (!values) continue;
    detailFilter = true;
    and.push({
      lifestyle: {
        is: {
          [key]: { in: values },
          settings: { some: { questionKey: key, visibility: "DISCOVERY" } },
        },
      },
    });
  }
  // Limited profiles share no housing or lifestyle details, so they can't match such filters.
  if (detailFilter) and.push({ visibility: "DISCOVERABLE" });
  return and;
}

const SORT_FIELD: Record<RoommateSort, "updatedAt" | "createdAt"> = {
  recent: "updatedAt",
  newest: "createdAt",
};

export type RoommateListResult =
  { ok: true; page: RoommatePage } | { ok: false; code: "no-profile" | "bad-cursor" };

/** Does the viewer have a profile? Discovery and actions need one (you must be findable too). */
export async function viewerProfile(viewerUserId: string) {
  return getDb().profile.findUnique({
    where: { userId: viewerUserId },
    select: { id: true, visibility: true },
  });
}

function toPublic(row: ProfileRow): PublicProfile {
  // Eligibility excludes Hidden profiles, so this is never null.
  return buildPublicProfile(toViewSource(row))!;
}

export async function listRoommates(
  viewerUserId: string,
  query: DiscoveryQuery<RoommateSort>,
): Promise<RoommateListResult> {
  if (!(await viewerProfile(viewerUserId))) return { ok: false, code: "no-profile" };
  const field = SORT_FIELD[query.sort];
  const after = query.cursor ? decodeCursor(query.cursor, query.sort, "date") : null;
  if (query.cursor && !after) return { ok: false, code: "bad-cursor" };

  const rows = await getDb().profile.findMany({
    where: {
      AND: [
        roommateEligibility(viewerUserId),
        notYetDecided(viewerUserId),
        ...roommateFilterConditions(query.filters),
        ...(after ? [keysetAfter(field, after, "desc", "date")] : []),
      ],
    },
    select: profileSelect,
    orderBy: [{ [field]: "desc" }, { id: "desc" }],
    take: query.limit + 1,
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    ok: true,
    page: {
      people: page.map(toPublic),
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor({ sort: query.sort, value: last[field].toISOString(), id: last.id })
          : null,
    },
  };
}

/** A discovery candidate by profile id (or the viewer's own profile), with the viewer's action. */
export async function getRoommateDetail(
  viewerUserId: string,
  profileId: string,
): Promise<RoommateDetail | null> {
  if (!UUID.test(profileId)) return null;
  const db = getDb();
  const own = await db.profile.findFirst({
    where: { id: profileId, userId: viewerUserId },
    select: profileSelect,
  });
  if (own) {
    const profile = buildPublicProfile(toViewSource(own));
    return profile ? { profile, action: null, own: true } : null;
  }
  const row = await db.profile.findFirst({
    where: { AND: [{ id: profileId }, roommateEligibility(viewerUserId)] },
    select: { ...profileSelect, userId: true },
  });
  if (!row) return null;
  const action = await db.roommateDiscoveryAction.findUnique({
    where: { actorUserId_targetUserId: { actorUserId: viewerUserId, targetUserId: row.userId } },
    select: { action: true },
  });
  return { profile: toPublic(row), action: action?.action ?? null, own: false };
}

export type ActionError =
  { code: "no-profile" } | { code: "not-found" } | { code: "self" } | { code: "matched" };
export type ActionResult =
  | {
      ok: true;
      action: RoommateActionValue | null;
      changed: boolean;
      /** Set only when the server found this like to be mutual (Phase 8). */
      match: MatchOutcome | null;
    }
  | { ok: false; error: ActionError };

/**
 * Records the viewer's current decision about a person. Idempotent: repeating the same
 * action changes nothing; a different action replaces the previous one (one row per pair,
 * enforced by a unique constraint).
 *
 * Phase 8: a like that meets the other person's like creates the match, in the same
 * transaction and under a lock on the pair (see matchIfMutual). A pass never does. While the
 * pair is matched, the like can't be turned into a pass here — unmatching is the way out.
 */
export async function setRoommateAction(
  viewerUserId: string,
  profileId: string,
  action: RoommateActionValue,
): Promise<ActionResult> {
  const db = getDb();
  if (!(await viewerProfile(viewerUserId))) return { ok: false, error: { code: "no-profile" } };
  if (!UUID.test(profileId)) return { ok: false, error: { code: "not-found" } };
  const target = await db.profile.findUnique({
    where: { id: profileId },
    select: { userId: true },
  });
  if (target?.userId === viewerUserId) return { ok: false, error: { code: "self" } };
  const eligible = await db.profile.count({
    where: { AND: [{ id: profileId }, roommateEligibility(viewerUserId)] },
  });
  if (!target || eligible === 0) return { ok: false, error: { code: "not-found" } };

  const key = { actorUserId: viewerUserId, targetUserId: target.userId };
  let notified: CreatedNotification[] = [];
  const result = await db.$transaction(async (tx): Promise<ActionResult> => {
    await lockPair(tx, viewerUserId, target.userId);
    const existing = await tx.roommateDiscoveryAction.findUnique({
      where: { actorUserId_targetUserId: key },
      select: { action: true },
    });
    if (action === "PASS" && (await activeMatchBetween(tx, viewerUserId, target.userId))) {
      return { ok: false, error: { code: "matched" } };
    }
    const changed = existing?.action !== action;
    if (changed) {
      // The pair lock serialises requests for this pair, so the upsert can't race itself.
      await tx.roommateDiscoveryAction.upsert({
        where: { actorUserId_targetUserId: key },
        create: { ...key, action },
        update: { action },
      });
      log.info("discovery.roommate_action", { action, replaced: existing !== null });
    }
    // A repeated like is checked too, so likes made before matching existed still match.
    const match = action === "LIKE" ? await matchIfMutual(tx, viewerUserId, target.userId) : null;
    if (match?.isNew) notified = await notifyMatch(tx, match.id, viewerUserId, target.userId);
    return { ok: true, action, changed, match };
  });
  // Phase 11: after the commit, so nobody hears about a match that didn't happen.
  await announceNotifications(notified);
  return result;
}

/**
 * Phase 11: a new (or renewed) match notifies both people. The person whose like completed it is
 * looking at the "It's a match" dialog, so theirs is stored as already read (history only, no
 * badge, email or push); the other person gets an unread one. A one-sided like never gets here.
 */
async function notifyMatch(
  tx: Prisma.TransactionClient,
  matchId: string,
  actorUserId: string,
  otherUserId: string,
): Promise<CreatedNotification[]> {
  const { matchedAt } = await tx.match.findUniqueOrThrow({
    where: { id: matchId },
    select: { matchedAt: true },
  });
  // One per activation: a re-match after an unmatch is news again.
  const dedupeKey = `match:${matchId}:${matchedAt.getTime()}`;
  return createNotifications(tx, [
    { userId: otherUserId, type: "MATCH_CREATED", target: { matchId }, dedupeKey },
    {
      userId: actorUserId,
      type: "MATCH_CREATED",
      target: { matchId },
      dedupeKey,
      alreadyRead: true,
    },
  ]);
}

/**
 * Undo: removes the viewer's decision about a person, if any. Idempotent. Refused while the
 * two are matched (unmatch instead), so a match never outlives one of its likes.
 */
export async function clearRoommateAction(
  viewerUserId: string,
  profileId: string,
): Promise<ActionResult> {
  if (!UUID.test(profileId)) return { ok: false, error: { code: "not-found" } };
  const db = getDb();
  // Any existing profile: undoing your own decision reveals nothing, even if they're now hidden.
  const target = await db.profile.findUnique({
    where: { id: profileId },
    select: { userId: true },
  });
  if (!target) return { ok: false, error: { code: "not-found" } };
  if (target.userId === viewerUserId) return { ok: false, error: { code: "self" } };
  return db.$transaction(async (tx): Promise<ActionResult> => {
    await lockPair(tx, viewerUserId, target.userId);
    if (await activeMatchBetween(tx, viewerUserId, target.userId)) {
      return { ok: false, error: { code: "matched" } };
    }
    const { count } = await tx.roommateDiscoveryAction.deleteMany({
      where: { actorUserId: viewerUserId, targetUserId: target.userId },
    });
    if (count > 0) log.info("discovery.roommate_action_undone", {});
    return { ok: true, action: null, changed: count > 0, match: null };
  });
}

/** "Show people I passed again": clears all of the viewer's passes. Likes are kept. */
export async function clearPasses(viewerUserId: string): Promise<number> {
  const { count } = await getDb().roommateDiscoveryAction.deleteMany({
    where: { actorUserId: viewerUserId, action: "PASS" },
  });
  if (count > 0) log.info("discovery.passes_cleared", { count });
  return count;
}
