import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { ListingSort } from "@/lib/discovery/catalog";
import type { DiscoveryQuery } from "@/lib/discovery/query";
import type {
  DiscoveryListing,
  ListingDetailResponse,
  ListingPage,
  SavedListingPage,
} from "@/lib/discovery/types";
import type { PublicListing } from "@/lib/listings/types";
import { getDb } from "@/server/db";
import { localityKey } from "@/server/housing/service";
import { isUuid, listingInclude, toPublic } from "@/server/listings/service";
import { log } from "@/server/logger";
import { decodeCursor, encodeCursor, keysetAfter } from "./cursor";

/**
 * Room discovery and saved listings (Phase 7). Listings are shown through toPublic /
 * buildPublicListing (D60) — area-level location only, approved photos only, no owner id.
 * Saving is a bookmark: it creates no match and no inquiry (KB §11; inquiries are Phase 9).
 */

/** Saved listings kept per person (anti-abuse; generous for real use). */
export const SAVED_LISTINGS_MAX = 500;

/**
 * Which listings members can discover: ACTIVE, from an active account, not the viewer's own.
 * The single place for eligibility — block relationships (Phase 13) are added here.
 */
export function listingEligibility(viewerUserId: string): Prisma.ListingWhereInput {
  return { status: "ACTIVE", owner: { status: "ACTIVE" }, ownerUserId: { not: viewerUserId } };
}

/** Filters → conditions. Every listing field used here is part of the public view. */
export function listingFilterConditions(filters: DiscoveryQuery<string>["filters"]) {
  const and: Prisma.ListingWhereInput[] = [];
  const text = (key: string) => filters[key] as string | undefined;
  const list = (key: string) => filters[key] as string[] | undefined;
  const amount = (key: string) => filters[key] as number | undefined;

  if (text("city")) and.push({ city: { equals: text("city"), mode: "insensitive" } });
  if (text("locality")) and.push({ localityKey: localityKey(text("locality")!) });
  if (amount("minRent") !== undefined) and.push({ rentMinor: { gte: amount("minRent")! * 100 } });
  if (amount("maxRent") !== undefined) and.push({ rentMinor: { lte: amount("maxRent")! * 100 } });
  if (amount("maxDeposit") !== undefined) {
    and.push({ depositMinor: { lte: amount("maxDeposit")! * 100 } });
  }
  if (list("type")) and.push({ listingType: { in: list("type") } });
  if (list("property")) and.push({ propertyType: { in: list("property") } });
  if (list("furnishing")) and.push({ furnishing: { in: list("furnishing") } });
  if (amount("minBedrooms") !== undefined) and.push({ bedrooms: { gte: amount("minBedrooms") } });
  for (const amenity of list("amenities") ?? []) and.push({ amenities: { some: { amenity } } });
  if (text("availableBy")) {
    and.push({
      OR: [
        { availability: "IMMEDIATE" },
        { availableFrom: { lte: new Date(`${text("availableBy")}T00:00:00Z`) } },
      ],
    });
  }
  if (list("stay")) and.push({ leaseDuration: { in: list("stay") } });
  return and;
}

const SORTS: Record<
  ListingSort,
  {
    field: "publishedAt" | "updatedAt" | "rentMinor";
    direction: "asc" | "desc";
    kind: "date" | "number";
  }
> = {
  newest: { field: "publishedAt", direction: "desc", kind: "date" },
  recent: { field: "updatedAt", direction: "desc", kind: "date" },
  rent_asc: { field: "rentMinor", direction: "asc", kind: "number" },
  rent_desc: { field: "rentMinor", direction: "desc", kind: "number" },
};

async function savedIds(viewerUserId: string, listingIds: string[]) {
  if (listingIds.length === 0) return new Set<string>();
  const rows = await getDb().savedListing.findMany({
    where: { userId: viewerUserId, listingId: { in: listingIds } },
    select: { listingId: true },
  });
  return new Set(rows.map((r) => r.listingId));
}

export type ListingListResult = { ok: true; page: ListingPage } | { ok: false; code: "bad-cursor" };

export async function listDiscoveryListings(
  viewerUserId: string,
  query: DiscoveryQuery<ListingSort>,
): Promise<ListingListResult> {
  const sort = SORTS[query.sort];
  const after = query.cursor ? decodeCursor(query.cursor, query.sort, sort.kind) : null;
  if (query.cursor && !after) return { ok: false, code: "bad-cursor" };

  const rows = await getDb().listing.findMany({
    where: {
      AND: [
        listingEligibility(viewerUserId),
        // Always set for active listings; keeps the keyset columns non-null.
        { [sort.field]: { not: null } },
        ...listingFilterConditions(query.filters),
        ...(after ? [keysetAfter(sort.field, after, sort.direction, sort.kind)] : []),
      ],
    },
    include: listingInclude,
    orderBy: [{ [sort.field]: sort.direction }, { id: sort.direction }],
    take: query.limit + 1,
  });
  const pageRows = rows.slice(0, query.limit);
  const saved = await savedIds(
    viewerUserId,
    pageRows.map((r) => r.id),
  );
  const listings: DiscoveryListing[] = [];
  for (const row of pageRows) {
    const listing = toPublic(row);
    if (listing) listings.push({ ...listing, saved: saved.has(row.id) });
  }
  const last = pageRows.at(-1);
  const lastValue = last?.[sort.field];
  return {
    ok: true,
    page: {
      listings,
      nextCursor:
        rows.length > query.limit && last && lastValue !== null && lastValue !== undefined
          ? encodeCursor({
              sort: query.sort,
              value: lastValue instanceof Date ? lastValue.toISOString() : lastValue,
              id: last.id,
            })
          : null,
    },
  };
}

/**
 * One listing for the discovery detail page: the public view of an ACTIVE listing of an
 * active account (anything else is 404). The owner gets the same public view with `own`.
 */
export async function getDiscoveryListing(
  viewerUserId: string,
  listingId: string,
): Promise<ListingDetailResponse | null> {
  if (!isUuid(listingId)) return null;
  const row = await getDb().listing.findUnique({
    where: { id: listingId },
    include: listingInclude,
  });
  if (!row) return null;
  const listing = toPublic(row);
  if (!listing) return null;
  const own = row.ownerUserId === viewerUserId;
  const saved = own ? false : (await savedIds(viewerUserId, [row.id])).has(row.id);
  return { listing: { ...listing, saved }, own };
}

export type SaveError = { code: "not-found" } | { code: "own-listing" } | { code: "limit" };
export type SaveResult =
  { ok: true; saved: boolean; changed: boolean } | { ok: false; error: SaveError };

/** Saves a listing the viewer can see. Idempotent (primary key on user + listing). */
export async function saveListing(viewerUserId: string, listingId: string): Promise<SaveResult> {
  if (!isUuid(listingId)) return { ok: false, error: { code: "not-found" } };
  const db = getDb();
  const row = await db.listing.findUnique({
    where: { id: listingId },
    select: { ownerUserId: true, status: true, owner: { select: { status: true } } },
  });
  if (!row || row.status !== "ACTIVE" || row.owner.status !== "ACTIVE") {
    return { ok: false, error: { code: "not-found" } };
  }
  if (row.ownerUserId === viewerUserId) return { ok: false, error: { code: "own-listing" } };
  const exists = await db.savedListing.findUnique({
    where: { userId_listingId: { userId: viewerUserId, listingId } },
    select: { listingId: true },
  });
  if (exists) return { ok: true, saved: true, changed: false };
  if ((await db.savedListing.count({ where: { userId: viewerUserId } })) >= SAVED_LISTINGS_MAX) {
    return { ok: false, error: { code: "limit" } };
  }
  // ON CONFLICT DO NOTHING: a concurrent duplicate save is a no-op, not an error.
  const { count } = await db.savedListing.createMany({
    data: [{ userId: viewerUserId, listingId }],
    skipDuplicates: true,
  });
  if (count > 0) log.info("discovery.listing_saved", { listingId });
  return { ok: true, saved: true, changed: count > 0 };
}

/** Removes a saved listing. Idempotent, and works for listings that are no longer live. */
export async function unsaveListing(viewerUserId: string, listingId: string): Promise<SaveResult> {
  if (!isUuid(listingId)) return { ok: false, error: { code: "not-found" } };
  const { count } = await getDb().savedListing.deleteMany({
    where: { userId: viewerUserId, listingId },
  });
  return { ok: true, saved: false, changed: count > 0 };
}

export type SavedListResult =
  { ok: true; page: SavedListingPage } | { ok: false; code: "bad-cursor" };

/**
 * The viewer's saved listings, most recently saved first. A listing that is no longer visible
 * to members (paused, archived, rejected, back in review, owner suspended) is returned
 * without details, so nothing non-public leaks; it comes back if the listing goes live again.
 */
export async function listSavedListings(
  viewerUserId: string,
  options: { cursor: string | null; limit: number },
): Promise<SavedListResult> {
  const after = options.cursor ? decodeCursor(options.cursor, "saved", "date") : null;
  if (options.cursor && !after) return { ok: false, code: "bad-cursor" };
  const rows = await getDb().savedListing.findMany({
    where: {
      userId: viewerUserId,
      ...(after && {
        OR: [
          { createdAt: { lt: new Date(after.value as string) } },
          { createdAt: new Date(after.value as string), listingId: { lt: after.id } },
        ],
      }),
    },
    include: { listing: { include: listingInclude } },
    orderBy: [{ createdAt: "desc" }, { listingId: "desc" }],
    take: options.limit + 1,
  });
  const page = rows.slice(0, options.limit);
  const last = page.at(-1);
  return {
    ok: true,
    page: {
      saved: page.map((r) => ({
        listingId: r.listingId,
        savedAt: r.createdAt.toISOString(),
        listing: (r.listing.ownerUserId === viewerUserId
          ? null
          : toPublic(r.listing)) satisfies PublicListing | null,
      })),
      nextCursor:
        rows.length > options.limit && last
          ? encodeCursor({ sort: "saved", value: last.createdAt.toISOString(), id: last.listingId })
          : null,
    },
  };
}
