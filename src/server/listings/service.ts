import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { market } from "@/config/market";
import { todayInMarket } from "@/lib/housing/values";
import {
  EDITABLE_STATUSES,
  LISTING_LIMITS,
  OWNER_TRANSITIONS,
  ownerActions,
  type ListingStatus,
  type ListingType,
  type OwnerAction,
} from "@/lib/listings/catalog";
import type {
  DetailKey,
  ListingDetails,
  ListingSummary,
  OwnerListing,
  PublicListing,
} from "@/lib/listings/types";
import type { CreateListingData, DetailsPatch, UpdateListingData } from "@/lib/listings/validation";
import {
  buildPublicListing,
  consistencyProblems,
  emptyDetails,
  submissionProblems,
  withListingType,
} from "@/lib/listings/values";
import { getDb } from "@/server/db";
import { checkRowSelect, completedChecksWhere, listingChecks } from "@/lib/verification/badges";
import { localityKey } from "@/server/housing/service";
import { log } from "@/server/logger";
import { announceNotifications, type CreatedNotification } from "@/server/notifications/service";
import { endListingReviewOnEdit } from "@/server/verification/property";

/**
 * Listings (Phase 6). Every owner operation takes the userId from the validated session and
 * scopes the query to `owner_user_id = userId`; a listing that belongs to someone else is
 * indistinguishable from one that doesn't exist (404). Client-supplied owner ids are never
 * read: no input schema has such a field and unknown fields are rejected.
 */

export const listingInclude = {
  amenities: true,
  rules: true,
  photos: { orderBy: { position: "asc" } },
  owner: {
    select: {
      status: true,
      profile: { select: { id: true, displayName: true, visibility: true } },
    },
  },
  // Phase 12: a completed listing review, for the "Listing reviewed" badge.
  verifications: {
    where: { type: "PROPERTY", ...completedChecksWhere },
    select: checkRowSelect,
  },
} satisfies Prisma.ListingInclude;

export type ListingRow = Prisma.ListingGetPayload<{ include: typeof listingInclude }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

export const listingPhotoUrl = (photoId: string) => `/api/listing-photos/${photoId}`;
const iso = (date: Date | null) => (date ? date.toISOString() : null);
const toIsoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const fromIsoDate = (value: string | null) => (value ? new Date(`${value}T00:00:00Z`) : null);

/* ───────────────────────────── Mapping ───────────────────────────── */

export function rowToDetails(row: ListingRow): ListingDetails {
  return {
    listingType: row.listingType as ListingType,
    providerRole: row.providerRole,
    title: row.title,
    description: row.description,
    region: row.region,
    city: row.city,
    locality: row.locality,
    landmark: row.landmark,
    rentMinor: row.rentMinor,
    rentBasis: row.rentBasis as ListingDetails["rentBasis"],
    paymentFrequency: row.paymentFrequency as ListingDetails["paymentFrequency"],
    rentNegotiable: row.rentNegotiable,
    depositMinor: row.depositMinor,
    maintenance: row.maintenance as ListingDetails["maintenance"],
    maintenanceMinor: row.maintenanceMinor,
    utilities: row.utilities as ListingDetails["utilities"],
    brokerageMinor: row.brokerageMinor,
    oneTimeChargesMinor: row.oneTimeChargesMinor,
    propertyType: row.propertyType,
    furnishing: row.furnishing,
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    floor: row.floor,
    maxOccupants: row.maxOccupants,
    currentOccupants: row.currentOccupants,
    availableRooms: row.availableRooms,
    roomCapacity: row.roomCapacity,
    availableBeds: row.availableBeds,
    amenities: row.amenities.map((a) => a.amenity).sort(),
    suitableFor: row.suitableFor,
    rules: Object.fromEntries(row.rules.map((r) => [r.ruleKey, r.value])),
    availability: row.availability as ListingDetails["availability"],
    availableFrom: toIsoDate(row.availableFrom),
    minimumStayMonths: row.minimumStayMonths,
    leaseDuration: row.leaseDuration,
    noticePeriodDays: row.noticePeriodDays,
  };
}

/** Scalar columns for the given details. Relations (amenities, rules) are written separately. */
function columns(details: Partial<ListingDetails>) {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (value === undefined || key === "amenities" || key === "rules") continue;
    if (key === "availableFrom") data.availableFrom = fromIsoDate(value as string | null);
    else if (key === "locality") {
      data.locality = value;
      data.localityKey = value ? localityKey(value as string) : null;
    } else data[key] = value;
  }
  return data;
}

function providerOf(row: ListingRow) {
  const profile = row.owner.profile;
  const visible = profile !== null && profile.visibility !== "HIDDEN";
  return {
    displayName: visible ? profile.displayName : null,
    profileId: visible ? profile.id : null,
  };
}

/** True when other members may see this listing at all. */
export function isPubliclyVisible(row: { status: ListingStatus; owner: { status: string } }) {
  return row.status === "ACTIVE" && row.owner.status === "ACTIVE";
}

export function toPublic(row: ListingRow): PublicListing | null {
  if (!isPubliclyVisible(row)) return null;
  return buildPublicListing({
    id: row.id,
    currency: row.currency,
    details: rowToDetails(row),
    photos: row.photos
      .filter((p) => p.moderationStatus === "APPROVED")
      .map((p) => ({
        id: p.id,
        url: listingPhotoUrl(p.id),
        category: p.category,
        width: p.width,
        height: p.height,
      })),
    provider: providerOf(row),
    availabilityConfirmedOn: toIsoDate(row.availabilityConfirmedAt),
    verification: listingChecks(row.verifications),
  });
}

const isDeletable = (row: { status: ListingStatus; submittedAt: Date | null }) =>
  row.status === "DRAFT" && row.submittedAt === null;

export function toOwner(row: ListingRow): OwnerListing {
  const details = rowToDetails(row);
  return {
    id: row.id,
    status: row.status,
    version: row.version,
    currency: row.currency,
    details,
    photos: row.photos.map((p) => ({
      id: p.id,
      url: listingPhotoUrl(p.id),
      category: p.category,
      position: p.position,
      width: p.width,
      height: p.height,
      moderationStatus: p.moderationStatus,
    })),
    rejectionReason: row.rejectionReason,
    actions: ownerActions(row.status),
    editable: EDITABLE_STATUSES.includes(row.status),
    deletable: isDeletable(row),
    submissionProblems: submissionProblems(details, row.photos.length),
    providerName: providerOf(row).displayName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    submittedAt: iso(row.submittedAt),
    publishedAt: iso(row.publishedAt),
    pausedAt: iso(row.pausedAt),
    archivedAt: iso(row.archivedAt),
    rejectedAt: iso(row.rejectedAt),
    availabilityConfirmedAt: iso(row.availabilityConfirmedAt),
    statusChangedAt: row.statusChangedAt.toISOString(),
  };
}

const summaryInclude = {
  photos: { orderBy: { position: "asc" }, take: 1, select: { id: true } },
  _count: { select: { photos: true } },
} satisfies Prisma.ListingInclude;
type SummaryRow = Prisma.ListingGetPayload<{ include: typeof summaryInclude }>;

function toSummary(row: SummaryRow): ListingSummary {
  return {
    id: row.id,
    status: row.status,
    listingType: row.listingType as ListingType,
    title: row.title,
    city: row.city,
    locality: row.locality,
    rentMinor: row.rentMinor,
    rentBasis: row.rentBasis as ListingSummary["rentBasis"],
    currency: row.currency,
    coverPhotoUrl: row.photos[0] ? listingPhotoUrl(row.photos[0].id) : null,
    photoCount: row._count.photos,
    rejectionReason: row.rejectionReason,
    actions: ownerActions(row.status),
    editable: EDITABLE_STATUSES.includes(row.status),
    deletable: isDeletable(row),
    updatedAt: row.updatedAt.toISOString(),
    availabilityConfirmedAt: iso(row.availabilityConfirmedAt),
  };
}

/* ───────────────────────────── Reads ───────────────────────────── */

/** The listing if `userId` owns it, else null. */
export async function findOwnRow(userId: string, listingId: string) {
  if (!isUuid(listingId)) return null;
  return getDb().listing.findFirst({
    where: { id: listingId, ownerUserId: userId },
    include: listingInclude,
  });
}

export async function getOwnerListing(userId: string, listingId: string) {
  const row = await findOwnRow(userId, listingId);
  return row ? toOwner(row) : null;
}

export type ViewerListing =
  { view: "owner"; listing: OwnerListing } | { view: "public"; listing: PublicListing };

/**
 * The owner gets the full view; anyone else gets the public view of an ACTIVE listing of an
 * active account, and null (→ 404) for everything else — drafts, pending, paused, rejected
 * and archived listings don't exist to other people.
 */
export async function getListingForViewer(
  viewerUserId: string,
  listingId: string,
): Promise<ViewerListing | null> {
  if (!isUuid(listingId)) return null;
  const row = await getDb().listing.findUnique({
    where: { id: listingId },
    include: listingInclude,
  });
  if (!row) return null;
  if (row.ownerUserId === viewerUserId) return { view: "owner", listing: toOwner(row) };
  const listing = toPublic(row);
  return listing ? { view: "public", listing } : null;
}

const PAGE_SIZE = 20;

function decodeCursor(cursor: string | undefined) {
  if (!cursor) return null;
  try {
    const { u, i } = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      u: string;
      i: string;
    };
    const date = new Date(u);
    if (Number.isNaN(date.getTime()) || !isUuid(i)) return null;
    return { updatedAt: date, id: i };
  } catch {
    return null;
  }
}

const encodeCursor = (row: { updatedAt: Date; id: string }) =>
  Buffer.from(JSON.stringify({ u: row.updatedAt.toISOString(), i: row.id })).toString("base64url");

/** The owner's listings, most recently changed first, with counts per status. */
export async function listOwnerListings(
  userId: string,
  options: { status?: ListingStatus; cursor?: string; limit?: number } = {},
) {
  const db = getDb();
  const limit = Math.min(Math.max(options.limit ?? PAGE_SIZE, 1), 50);
  const after = decodeCursor(options.cursor);
  const where: Prisma.ListingWhereInput = {
    ownerUserId: userId,
    ...(options.status && { status: options.status }),
    ...(after && {
      OR: [
        { updatedAt: { lt: after.updatedAt } },
        { updatedAt: after.updatedAt, id: { lt: after.id } },
      ],
    }),
  };
  const [rows, grouped] = await Promise.all([
    db.listing.findMany({
      where,
      include: summaryInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    }),
    db.listing.groupBy({ by: ["status"], where: { ownerUserId: userId }, _count: true }),
  ]);
  const page = rows.slice(0, limit);
  const counts = Object.fromEntries(grouped.map((g) => [g.status, g._count])) as Partial<
    Record<ListingStatus, number>
  >;
  return {
    listings: page.map(toSummary),
    counts,
    nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
  };
}

/* ───────────────────────────── Writes ───────────────────────────── */

export type ListingWriteError =
  | { code: "no-profile" }
  | { code: "not-found" }
  | { code: "limit" }
  | { code: "invalid"; fieldErrors: Record<string, string> }
  | { code: "incomplete"; fieldErrors: Record<string, string> }
  | { code: "not-editable"; current: OwnerListing }
  | { code: "review-ack-required"; current: OwnerListing }
  | { code: "conflict"; current: OwnerListing }
  | { code: "invalid-transition"; current: OwnerListing }
  | { code: "not-deletable"; current: OwnerListing };

type WriteResult = { ok: true; listing: OwnerListing } | { ok: false; error: ListingWriteError };

async function openListingCount(userId: string) {
  return getDb().listing.count({ where: { ownerUserId: userId, status: { not: "ARCHIVED" } } });
}

/** Dates entered now can't be in the past (a saved date may age; submission re-checks). */
function pastDate(patch: DetailsPatch, today: string): Record<string, string> {
  return patch.availableFrom && patch.availableFrom < today
    ? { availableFrom: "The date can't be in the past." }
    : {};
}

async function writeRelations(
  tx: Prisma.TransactionClient,
  listingId: string,
  patch: Partial<ListingDetails>,
) {
  if (patch.amenities !== undefined) {
    await tx.listingAmenity.deleteMany({ where: { listingId } });
    if (patch.amenities.length > 0) {
      await tx.listingAmenity.createMany({
        data: patch.amenities.map((amenity) => ({ listingId, amenity })),
      });
    }
  }
  if (patch.rules !== undefined) {
    await tx.listingRule.deleteMany({ where: { listingId } });
    const entries = Object.entries(patch.rules).filter(([, v]) => v !== undefined);
    if (entries.length > 0) {
      await tx.listingRule.createMany({
        data: entries.map(([ruleKey, value]) => ({ listingId, ruleKey, value: value as string })),
      });
    }
  }
}

async function reload(listingId: string) {
  return getDb().listing.findUniqueOrThrow({ where: { id: listingId }, include: listingInclude });
}

/** Creates a DRAFT. Never public, whatever the request says (there is no status input). */
export async function createListing(userId: string, data: CreateListingData): Promise<WriteResult> {
  const db = getDb();
  const profile = await db.profile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) return { ok: false, error: { code: "no-profile" } };
  if ((await openListingCount(userId)) >= LISTING_LIMITS.openListingsMax) {
    return { ok: false, error: { code: "limit" } };
  }

  const patch = data.details as DetailsPatch & { listingType: ListingType };
  const base = withListingType(emptyDetails(patch.listingType), patch.listingType);
  const details: ListingDetails = { ...base, ...(patch as Partial<ListingDetails>) };
  const today = todayInMarket();
  const problems = { ...consistencyProblems(details, today), ...pastDate(patch, today) };
  if (Object.keys(problems).length > 0) {
    return { ok: false, error: { code: "invalid", fieldErrors: problems } };
  }

  const id = await db.$transaction(async (tx) => {
    const created = await tx.listing.create({
      data: {
        ownerUserId: userId,
        countryCode: market.countryCode,
        currency: market.currency,
        ...columns(details),
      } as Prisma.ListingUncheckedCreateInput,
    });
    await writeRelations(tx, created.id, details);
    await tx.listingStatusChange.create({
      data: { listingId: created.id, fromStatus: null, toStatus: "DRAFT", actor: "OWNER" },
    });
    return created.id;
  });
  log.info("listing.created", { userId, listingId: id });
  return { ok: true, listing: toOwner(await reload(id)) };
}

/**
 * Partial, versioned update by the owner. Drafts may be incomplete but never contradictory.
 * Editing a REJECTED listing returns it to DRAFT; editing an ACTIVE or PAUSED listing sends it
 * back to review (decision D59), so it must stay complete and the owner must acknowledge it.
 */
export async function updateListing(
  userId: string,
  listingId: string,
  data: UpdateListingData,
): Promise<WriteResult> {
  const db = getDb();
  const row = await findOwnRow(userId, listingId);
  if (!row) return { ok: false, error: { code: "not-found" } };
  const current = toOwner(row);
  if (!EDITABLE_STATUSES.includes(row.status)) {
    return { ok: false, error: { code: "not-editable", current } };
  }
  const live = row.status === "ACTIVE" || row.status === "PAUSED";
  if (live && !data.acknowledgeReview) {
    return { ok: false, error: { code: "review-ack-required", current } };
  }

  const patch = data.details as Partial<ListingDetails>;
  const stored = rowToDetails(row);
  const typed =
    patch.listingType && patch.listingType !== stored.listingType
      ? withListingType(stored, patch.listingType)
      : stored;
  const merged: ListingDetails = { ...typed, ...patch };
  const today = todayInMarket();
  const problems = {
    ...consistencyProblems(merged, today),
    ...pastDate(data.details, today),
    ...(live ? submissionProblems(merged, row.photos.length, today) : {}),
  };
  if (Object.keys(problems).length > 0) {
    return {
      ok: false,
      error: { code: live ? "incomplete" : "invalid", fieldErrors: problems },
    };
  }

  // Only the keys that changed (incl. fields cleared by a type change) are written.
  const changed: Partial<ListingDetails> = {};
  for (const key of Object.keys(merged) as DetailKey[]) {
    if (JSON.stringify(merged[key]) !== JSON.stringify(stored[key])) {
      (changed as Record<string, unknown>)[key] = merged[key];
    }
  }

  const now = new Date();
  const nextStatus: ListingStatus =
    row.status === "REJECTED" ? "DRAFT" : live ? "PENDING_REVIEW" : row.status;
  let reviewEnded: CreatedNotification[] = [];
  const applied = await db.$transaction(async (tx) => {
    // Compare-and-swap on version AND status: a stale tab can't overwrite newer details, and
    // a status change in between (e.g. moderation) is never silently undone.
    const { count } = await tx.listing.updateMany({
      where: { id: listingId, ownerUserId: userId, version: data.version, status: row.status },
      data: {
        ...columns(changed),
        version: { increment: 1 },
        ...(nextStatus !== row.status && {
          status: nextStatus,
          statusChangedAt: now,
          ...(nextStatus === "PENDING_REVIEW" && { submittedAt: now, pausedAt: null }),
        }),
      },
    });
    if (count === 0) return false;
    await writeRelations(tx, listingId, changed);
    if (nextStatus !== row.status) {
      await tx.listingStatusChange.create({
        data: {
          listingId,
          fromStatus: row.status,
          toStatus: nextStatus,
          actor: "OWNER",
          reason: live ? "Edited while live: sent for review again" : "Edited after review",
        },
      });
    }
    // Phase 12: a listing review was of the version just replaced, so it ends.
    if (live) reviewEnded = await endListingReviewOnEdit(tx, listingId, now);
    return true;
  });
  await announceNotifications(reviewEnded);

  const fresh = toOwner(await reload(listingId));
  if (!applied) return { ok: false, error: { code: "conflict", current: fresh } };
  log.info("listing.updated", { userId, listingId, from: row.status, to: nextStatus });
  return { ok: true, listing: fresh };
}

/**
 * Hard delete is only for drafts that were never submitted (decision D62). Anything that has
 * been in review keeps its record and must be archived instead (retention, appeals).
 */
export async function deleteListing(
  userId: string,
  listingId: string,
): Promise<{ ok: true } | { ok: false; error: ListingWriteError }> {
  const row = await findOwnRow(userId, listingId);
  if (!row) return { ok: false, error: { code: "not-found" } };
  if (!isDeletable(row)) {
    return { ok: false, error: { code: "not-deletable", current: toOwner(row) } };
  }
  const { count } = await getDb().listing.deleteMany({
    where: { id: listingId, ownerUserId: userId, status: "DRAFT", submittedAt: null },
  });
  if (count === 0) {
    const fresh = await findOwnRow(userId, listingId);
    if (!fresh) return { ok: true };
    return { ok: false, error: { code: "not-deletable", current: toOwner(fresh) } };
  }
  log.info("listing.deleted", { userId, listingId });
  return { ok: true };
}

/**
 * Owner lifecycle actions (OWNER_TRANSITIONS). Applied as a conditional update on the status
 * that was checked, so concurrent or replayed requests can't skip a state.
 */
export async function applyOwnerAction(
  userId: string,
  listingId: string,
  action: OwnerAction,
): Promise<WriteResult> {
  const db = getDb();
  const row = await findOwnRow(userId, listingId);
  if (!row) return { ok: false, error: { code: "not-found" } };
  const rule = OWNER_TRANSITIONS[action];
  if (!rule.from.includes(row.status)) {
    return { ok: false, error: { code: "invalid-transition", current: toOwner(row) } };
  }

  const now = new Date();
  const data: Prisma.ListingUpdateManyMutationInput = { version: { increment: 1 } };
  switch (action) {
    case "submit": {
      const problems = submissionProblems(rowToDetails(row), row.photos.length);
      if (Object.keys(problems).length > 0) {
        return { ok: false, error: { code: "incomplete", fieldErrors: problems } };
      }
      Object.assign(data, { submittedAt: now, authorityConfirmedAt: now, rejectionReason: null });
      break;
    }
    case "pause":
      data.pausedAt = now;
      break;
    case "resume":
      data.pausedAt = null;
      break;
    case "archive":
      data.archivedAt = now;
      data.pausedAt = null;
      break;
    case "restore":
      if ((await openListingCount(userId)) >= LISTING_LIMITS.openListingsMax) {
        return { ok: false, error: { code: "limit" } };
      }
      data.archivedAt = null;
      break;
    case "confirmAvailability":
      data.availabilityConfirmedAt = now;
      break;
  }
  if (rule.to) Object.assign(data, { status: rule.to, statusChangedAt: now });

  const applied = await db.$transaction(async (tx) => {
    const { count } = await tx.listing.updateMany({
      where: { id: listingId, ownerUserId: userId, status: row.status },
      data,
    });
    if (count === 0) return false;
    if (rule.to) {
      await tx.listingStatusChange.create({
        data: { listingId, fromStatus: row.status, toStatus: rule.to, actor: "OWNER" },
      });
    }
    return true;
  });
  const fresh = toOwner(await reload(listingId));
  if (!applied) return { ok: false, error: { code: "invalid-transition", current: fresh } };
  log.info("listing.action", { userId, listingId, action, from: row.status, to: fresh.status });
  return { ok: true, listing: fresh };
}
