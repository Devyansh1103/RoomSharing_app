import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {
  calculateCompatibility,
  toSummary,
  type CompatibilityProfile,
  type CompatibilityResult,
} from "@/lib/compatibility";
import { todayInMarket } from "@/lib/housing/values";
import type {
  MatchDetail,
  MatchedPerson,
  MatchListItem,
  MatchOutcome,
  MatchPage,
} from "@/lib/matching/types";
import { buildPublicProfile } from "@/lib/profile/public-view";
import { getDb } from "@/server/db";
import { decodeCursor, encodeCursor, keysetAfter } from "@/server/discovery/cursor";
import { matchHousingSummary } from "@/server/housing/service";
import { matchLifestyleSummary, type LifestyleRow } from "@/server/lifestyle/service";
import { log } from "@/server/logger";
import { profileSelect, toViewSource, type ProfileRow } from "@/server/profile/service";
import { toCompatibilityProfile } from "./compatibility-input";

/**
 * Matches (Phase 8, KB §9 "mutual like → match"). A match is created only here, on the server,
 * when the second of two likes arrives; the browser is told about it, it never decides it.
 *
 * Every function takes the viewer's userId from the validated session. Membership is checked
 * in the query itself: a match id that isn't the viewer's reads exactly like one that doesn't
 * exist (404), so ids can't be probed.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Tx = Prisma.TransactionClient;

/** The pair in canonical order (the table's CHECK requires low < high; uuid order = hex order). */
export function canonicalPair(a: string, b: string): { userLowId: string; userHighId: string } {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x < y ? { userLowId: x, userHighId: y } : { userLowId: y, userHighId: x };
}

/**
 * Serialises everything that decides whether a pair is matched (like, undo, unmatch) for the
 * rest of the transaction. Two people liking each other at the same moment both take this lock,
 * so the second always sees the first's like: the "both missed each other" race can't happen,
 * and the unique (low, high) constraint backs it up.
 */
export async function lockPair(tx: Tx, a: string, b: string): Promise<void> {
  const { userLowId, userHighId } = canonicalPair(a, b);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`match:${userLowId}:${userHighId}`}, 0))`;
}

/**
 * Who can be matched: the same people who can appear in roommate discovery — an active account
 * with a Discoverable or Limited profile and housing preferences (see roommateEligibility).
 * Block relationships (Phase 13) belong here too.
 */
const MATCHABLE = {
  visibility: { in: ["DISCOVERABLE", "LIMITED"] },
  user: { status: "ACTIVE" },
  housing: { isNot: null },
} satisfies Prisma.ProfileWhereInput;

export async function activeMatchBetween(tx: Tx, a: string, b: string) {
  return tx.match.findFirst({
    where: { ...canonicalPair(a, b), status: "ACTIVE" },
    select: { id: true },
  });
}

/**
 * Called inside the like's transaction, after the pair lock, once the actor's like is stored.
 * Creates the match when the other person already likes the actor and both are still
 * matchable; re-activates an earlier, unmatched match of the same pair. Returns null when the
 * like isn't mutual (the common case) — nothing is created and nobody is told anything.
 */
export async function matchIfMutual(
  tx: Tx,
  actorUserId: string,
  targetUserId: string,
): Promise<MatchOutcome | null> {
  const reverse = await tx.roommateDiscoveryAction.findUnique({
    where: { actorUserId_targetUserId: { actorUserId: targetUserId, targetUserId: actorUserId } },
    select: { action: true },
  });
  if (reverse?.action !== "LIKE") return null;
  const matchable = await tx.profile.count({
    where: { userId: { in: [actorUserId, targetUserId] }, ...MATCHABLE },
  });
  if (matchable !== 2) return null;

  const pair = canonicalPair(actorUserId, targetUserId);
  const existing = await tx.match.findUnique({
    where: { userLowId_userHighId: pair },
    select: { id: true, status: true },
  });
  if (existing?.status === "ACTIVE") return { id: existing.id, isNew: false };
  if (existing) {
    const now = new Date();
    await tx.match.update({
      where: { id: existing.id },
      data: { status: "ACTIVE", matchedAt: now, unmatchedAt: null, unmatchedByUserId: null },
    });
    log.info("matching.match_created", { rematch: true });
    return { id: existing.id, isNew: true };
  }
  const created = await tx.match.create({ data: pair, select: { id: true } });
  log.info("matching.match_created", { rematch: false });
  return { id: created.id, isNew: true };
}

/* ─────────────────────────────── Reads ─────────────────────────────── */

const MATCH_PAGE_MAX = 50;

const matchSelect = {
  id: true,
  userLowId: true,
  userHighId: true,
  matchedAt: true,
} satisfies Prisma.MatchSelect;
type MatchRow = Prisma.MatchGetPayload<{ select: typeof matchSelect }>;

const memberOf = (viewerUserId: string): Prisma.MatchWhereInput => ({
  OR: [{ userLowId: viewerUserId }, { userHighId: viewerUserId }],
});
const otherUserId = (match: MatchRow, viewerUserId: string) =>
  match.userLowId === viewerUserId ? match.userHighId : match.userLowId;

/**
 * Profiles of the given users that are currently visible to their matches: not Hidden, account
 * active. Anyone else comes back missing and is shown as unavailable.
 */
async function availableProfiles(userIds: string[]) {
  if (userIds.length === 0) return new Map<string, ProfileRow>();
  const rows = await getDb().profile.findMany({
    where: { userId: { in: userIds }, visibility: { not: "HIDDEN" }, user: { status: "ACTIVE" } },
    select: { ...profileSelect, userId: true },
  });
  return new Map(rows.map((row) => [row.userId, row as ProfileRow]));
}

async function viewerRow(viewerUserId: string) {
  return getDb().profile.findUnique({ where: { userId: viewerUserId }, select: profileSelect });
}

/**
 * The other person as a match sees them (D89): the whole profile — a Limited profile's details
 * included — plus answers marked "Matches only". "Only me" answers and importance never.
 */
export function toMatchedPerson(row: ProfileRow): MatchedPerson {
  const lifestyle = matchLifestyleSummary(row.lifestyle as LifestyleRow | null, row.visibility);
  const profile = buildPublicProfile({
    ...toViewSource(row),
    // Hidden profiles never get here; Limited is shown in full to a match.
    visibility: "DISCOVERABLE",
    lifestyleTags: lifestyle.tags,
    housing: matchHousingSummary(row.housing, row.visibility),
  })!;
  return { profile, lifestyle };
}

function compatibilityOf(
  viewer: CompatibilityProfile,
  other: ProfileRow,
  today: string,
): CompatibilityResult {
  return calculateCompatibility(viewer, toCompatibilityProfile(other), { today });
}

export type MatchListResult =
  { ok: true; page: MatchPage } | { ok: false; code: "no-profile" | "bad-cursor" };

/**
 * The viewer's active matches, most recent first, keyset-paginated. Three queries per page
 * whatever its size (matches, the other people's profiles, the viewer's own profile).
 */
export async function listMatches(
  viewerUserId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<MatchListResult> {
  const viewer = await viewerRow(viewerUserId);
  if (!viewer) return { ok: false, code: "no-profile" };
  const limit = Math.min(Math.max(options.limit ?? 20, 1), MATCH_PAGE_MAX);
  const after = options.cursor ? decodeCursor(options.cursor, "matched", "date") : null;
  if (options.cursor && !after) return { ok: false, code: "bad-cursor" };

  const rows = await getDb().match.findMany({
    where: {
      AND: [
        memberOf(viewerUserId),
        { status: "ACTIVE" },
        ...(after ? [keysetAfter("matchedAt", after, "desc", "date")] : []),
      ],
    },
    select: matchSelect,
    orderBy: [{ matchedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const profiles = await availableProfiles(page.map((m) => otherUserId(m, viewerUserId)));
  const me = toCompatibilityProfile(viewer);
  const today = todayInMarket();

  const matches: MatchListItem[] = page.map((match) => {
    const other = profiles.get(otherUserId(match, viewerUserId));
    const base = { id: match.id, matchedAt: match.matchedAt.toISOString() };
    if (!other)
      return { ...base, counterpart: { available: false, profile: null, compatibility: null } };
    const result = compatibilityOf(me, other, today);
    return {
      ...base,
      counterpart: {
        available: true,
        profile: toMatchedPerson(other).profile,
        compatibility: { score: result.displayScore, coverage: result.coverage },
      },
    };
  });
  const last = page.at(-1);
  return {
    ok: true,
    page: {
      matches,
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ sort: "matched", value: last.matchedAt.toISOString(), id: last.id })
          : null,
    },
  };
}

/** One of the viewer's active matches, or null (→ 404) for anything else. */
async function findMatch(viewerUserId: string, matchId: string) {
  if (!UUID.test(matchId)) return null;
  return getDb().match.findFirst({
    where: { AND: [{ id: matchId, status: "ACTIVE" }, memberOf(viewerUserId)] },
    select: matchSelect,
  });
}

export async function getMatch(viewerUserId: string, matchId: string): Promise<MatchDetail | null> {
  const match = await findMatch(viewerUserId, matchId);
  if (!match) return null;
  const viewer = await viewerRow(viewerUserId);
  if (!viewer) return null;
  const other = (await availableProfiles([otherUserId(match, viewerUserId)])).values().next()
    .value as ProfileRow | undefined;
  const base = {
    id: match.id,
    status: "ACTIVE" as const,
    matchedAt: match.matchedAt.toISOString(),
  };
  if (!other)
    return { ...base, counterpart: { available: false, person: null }, compatibility: null };
  return {
    ...base,
    counterpart: { available: true, person: toMatchedPerson(other) },
    compatibility: toSummary(
      compatibilityOf(toCompatibilityProfile(viewer), other, todayInMarket()),
    ),
  };
}

export type CompatibilityRead =
  | { ok: true; compatibility: ReturnType<typeof toSummary> | null }
  | { ok: false; code: "not-found" };

/** Just the compatibility of a match (null when the other person is unavailable). */
export async function getMatchCompatibility(
  viewerUserId: string,
  matchId: string,
): Promise<CompatibilityRead> {
  const detail = await getMatch(viewerUserId, matchId);
  return detail
    ? { ok: true, compatibility: detail.compatibility }
    : { ok: false, code: "not-found" };
}

/* ─────────────────────────────── Unmatch ─────────────────────────────── */

export type UnmatchResult = { ok: true; changed: boolean } | { ok: false; code: "not-found" };

/**
 * Either person can unmatch. The row is kept (status UNMATCHED, when and by whom) — nothing is
 * deleted. The unmatching person's like becomes a pass in the same transaction, so neither of
 * them sees the other in discovery again and the match can't silently re-form; it can only come
 * back if that person later undoes the pass and likes again (D90). Repeating it is harmless.
 */
export async function unmatch(viewerUserId: string, matchId: string): Promise<UnmatchResult> {
  if (!UUID.test(matchId)) return { ok: false, code: "not-found" };
  const db = getDb();
  const found = await db.match.findFirst({
    where: { AND: [{ id: matchId }, memberOf(viewerUserId)] },
    select: matchSelect,
  });
  if (!found) return { ok: false, code: "not-found" };
  const other = otherUserId(found, viewerUserId);

  const changed = await db.$transaction(async (tx) => {
    await lockPair(tx, viewerUserId, other);
    const { count } = await tx.match.updateMany({
      where: { id: found.id, status: "ACTIVE" },
      data: { status: "UNMATCHED", unmatchedAt: new Date(), unmatchedByUserId: viewerUserId },
    });
    if (count === 0) return false;
    const key = { actorUserId: viewerUserId, targetUserId: other };
    await tx.roommateDiscoveryAction.upsert({
      where: { actorUserId_targetUserId: key },
      create: { ...key, action: "PASS" },
      update: { action: "PASS" },
    });
    return true;
  });
  if (changed) log.info("matching.unmatched", {});
  return { ok: true, changed };
}
