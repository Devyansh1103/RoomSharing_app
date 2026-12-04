import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {
  ACTIVE_INQUIRY_STATUSES,
  availableActions,
  checkTransition,
  isActiveInquiry,
} from "@/lib/inquiries/lifecycle";
import type {
  ActiveInquiryRef,
  InquiryAction,
  InquiryListingSummary,
  InquiryRequester,
  InquiryStatus,
  ListingInquiryState,
  ReceivedInquiry,
  ReceivedInquiryPage,
  SentInquiry,
  SentInquiryPage,
} from "@/lib/inquiries/types";
import { INQUIRY_LIMITS } from "@/lib/inquiries/validation";
import type { NotificationType } from "@/lib/notifications/types";
import { STATUS_META, type ListingType } from "@/lib/listings/catalog";
import { rentBasisTag, typeLabel } from "@/lib/listings/values";
import { buildPublicProfile } from "@/lib/profile/public-view";
import { getDb } from "@/server/db";
import { decodeCursor, encodeCursor, keysetAfter } from "@/server/discovery/cursor";
import { isUniqueViolation } from "@/server/http/errors";
import {
  isPubliclyVisible,
  isUuid,
  listingInclude,
  listingPhotoUrl,
  toPublic,
  type ListingRow,
} from "@/server/listings/service";
import { log } from "@/server/logger";
import {
  announceNotifications,
  createNotifications,
  markNotificationsReadFor,
  type CreatedNotification,
} from "@/server/notifications/service";
import { profileSelect, toViewSource } from "@/server/profile/service";

/**
 * Listing inquiries (Phase 9). Rules that hold everywhere in this file:
 * - The recipient is always the listing's owner, read from the database. No request carries an
 *   owner id, and none is ever returned.
 * - Every read and change is scoped in the query to inquiries the viewer sent or received
 *   (through their own listing). Anything else — another person's inquiry, a made-up id, a
 *   malformed id — is the same "not found", so ids can't be probed.
 * - Status changes follow src/lib/inquiries/lifecycle.ts and are conditional updates on the
 *   status that was checked, so a stale or concurrent request can't skip a state.
 * - An inquiry never creates a roommate like, a match, a saved listing or a conversation.
 */

type Tx = Prisma.TransactionClient;

export const INQUIRY_PAGE_MAX = 50;
const DEFAULT_PAGE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

/* ───────────────────────────── Shapes ───────────────────────────── */

const requesterSelect = {
  status: true,
  profile: { select: profileSelect },
} satisfies Prisma.UserSelect;

const inquiryInclude = {
  listing: { include: listingInclude },
  requester: { select: requesterSelect },
} satisfies Prisma.ListingInquiryInclude;

type InquiryRow = Prisma.ListingInquiryGetPayload<{ include: typeof inquiryInclude }>;
type SentRow = Prisma.ListingInquiryGetPayload<{
  include: { listing: { include: typeof listingInclude } };
}>;

/** Inquiries the viewer sent, or received through a listing they own. */
const participantIn = (viewerUserId: string): Prisma.ListingInquiryWhereInput => ({
  OR: [{ requesterUserId: viewerUserId }, { listing: { ownerUserId: viewerUserId } }],
});

const iso = (date: Date | null) => (date ? date.toISOString() : null);

/** The listing as the sender may see it now: the public view, or null once it isn't public. */
function publicSummary(row: ListingRow): InquiryListingSummary | null {
  const listing = toPublic(row);
  if (!listing) return null;
  const cover = listing.photos[0];
  return {
    id: listing.id,
    title: listing.title,
    typeLabel: listing.typeLabel,
    locality: listing.location.locality,
    city: listing.location.city,
    rent: {
      amountMinor: listing.rent.amountMinor,
      currency: listing.rent.currency,
      basisLabel: listing.rent.basisLabel,
    },
    coverPhoto: cover ? { url: cover.url, alt: cover.alt } : null,
    providerName: listing.provider.displayName,
    active: true,
    statusLabel: null,
  };
}

/** The owner's own listing, whatever its status (they can always see it). */
function ownerSummary(row: ListingRow): InquiryListingSummary {
  const active = isPubliclyVisible(row);
  const title = row.title ?? "Untitled listing";
  const cover = row.photos.find((p) => p.moderationStatus === "APPROVED");
  return {
    id: row.id,
    title,
    typeLabel: typeLabel(row.listingType as ListingType),
    locality: row.locality,
    city: row.city,
    rent:
      row.rentMinor !== null && row.rentBasis
        ? {
            amountMinor: row.rentMinor,
            currency: row.currency,
            basisLabel: rentBasisTag(row.rentBasis),
          }
        : null,
    coverPhoto: cover ? { url: listingPhotoUrl(cover.id), alt: `Photo of ${title}` } : null,
    providerName: null,
    active,
    statusLabel: active ? null : STATUS_META[row.status].label,
  };
}

/**
 * The sender as any member may see them in discovery (D32): the public profile, which already
 * respects Limited and Hidden. No account id, email, verification or moderation data.
 */
function toRequester(user: InquiryRow["requester"]): InquiryRequester {
  if (user.status !== "ACTIVE" || !user.profile) return { available: false, profile: null };
  const profile = buildPublicProfile(toViewSource(user.profile));
  return profile ? { available: true, profile } : { available: false, profile: null };
}

function baseOf(row: {
  id: string;
  status: InquiryStatus;
  message: string | null;
  createdAt: Date;
  viewedAt: Date | null;
  respondedAt: Date | null;
  withdrawnAt: Date | null;
  closedAt: Date | null;
}) {
  return {
    id: row.id,
    status: row.status,
    message: row.message,
    createdAt: row.createdAt.toISOString(),
    viewedAt: iso(row.viewedAt),
    respondedAt: iso(row.respondedAt),
    withdrawnAt: iso(row.withdrawnAt),
    closedAt: iso(row.closedAt),
  };
}

function toSent(row: SentRow): SentInquiry {
  return {
    ...baseOf(row),
    role: "requester",
    listing: publicSummary(row.listing),
    actions: availableActions("requester", row.status),
  };
}

function toReceived(row: InquiryRow): ReceivedInquiry {
  const requester = toRequester(row.requester);
  return {
    ...baseOf(row),
    // A suspended or deactivated sender's words aren't shown.
    message: row.requester.status === "ACTIVE" ? row.message : null,
    role: "owner",
    listing: ownerSummary(row.listing),
    requester,
    actions: availableActions("owner", row.status),
  };
}

/* ───────────────────────────── Create ───────────────────────────── */

export type CreateError =
  | { code: "no-profile" }
  | { code: "profile-hidden" }
  | { code: "listing-not-found" }
  | { code: "own-listing" }
  | { code: "exists"; inquiryId: string }
  | { code: "declined" }
  | { code: "listing-limit" }
  | { code: "daily-limit" };

export type CreateResult = { ok: true; inquiryId: string } | { ok: false; error: CreateError };

/**
 * Send an inquiry about an active listing. Who it goes to is the listing's owner, read here.
 * Runs under a per-(person, listing) advisory lock so two simultaneous requests can't both pass
 * the checks; the partial unique index is the backstop.
 *
 * Policy (D104): one active inquiry per person per listing; a new one is allowed after the last
 * was withdrawn or closed, up to INQUIRY_LIMITS.perListingTotal in all; never after a decline.
 */
export async function createInquiry(
  requesterUserId: string,
  listingId: string,
  message: string | null,
  now = new Date(),
): Promise<CreateResult> {
  if (!isUuid(listingId)) return { ok: false, error: { code: "listing-not-found" } };
  const db = getDb();
  const profile = await db.profile.findUnique({
    where: { userId: requesterUserId },
    select: { visibility: true },
  });
  if (!profile) return { ok: false, error: { code: "no-profile" } };
  // The provider must be able to see who is asking.
  if (profile.visibility === "HIDDEN") return { ok: false, error: { code: "profile-hidden" } };

  let notified: CreatedNotification[] = [];
  try {
    const result = await db.$transaction(async (tx) => {
      await lockRequest(tx, requesterUserId, listingId);
      const listing = await tx.listing.findUnique({
        where: { id: listingId },
        select: { ownerUserId: true, status: true, owner: { select: { status: true } } },
      });
      if (!listing || !isPubliclyVisible(listing)) {
        return { ok: false, error: { code: "listing-not-found" } } as const;
      }
      if (listing.ownerUserId === requesterUserId) {
        return { ok: false, error: { code: "own-listing" } } as const;
      }
      const history = await tx.listingInquiry.findMany({
        where: { requesterUserId, listingId },
        select: { id: true, status: true },
        orderBy: { createdAt: "desc" },
      });
      const active = history.find((h) => isActiveInquiry(h.status));
      if (active) return { ok: false, error: { code: "exists", inquiryId: active.id } } as const;
      if (history.some((h) => h.status === "DECLINED")) {
        return { ok: false, error: { code: "declined" } } as const;
      }
      if (history.length >= INQUIRY_LIMITS.perListingTotal) {
        return { ok: false, error: { code: "listing-limit" } } as const;
      }
      const today = await tx.listingInquiry.count({
        where: { requesterUserId, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
      });
      if (today >= INQUIRY_LIMITS.perDay) {
        return { ok: false, error: { code: "daily-limit" } } as const;
      }
      const created = await tx.listingInquiry.create({
        data: { listingId, requesterUserId, message, createdAt: now },
        select: { id: true },
      });
      log.info("inquiry.created", { inquiryId: created.id, listingId });
      // Phase 11: the listing's owner (from the database, never the request) hears about it.
      notified = await createNotifications(tx, [
        {
          userId: listing.ownerUserId,
          type: "INQUIRY_RECEIVED",
          target: { inquiryId: created.id },
          dedupeKey: `inquiry:${created.id}:received`,
          at: now,
        },
      ]);
      return { ok: true, inquiryId: created.id } as const;
    });
    await announceNotifications(notified);
    return result;
  } catch (error) {
    // Only reachable if the lock were bypassed: the partial unique index still holds.
    if (isUniqueViolation(error)) {
      const existing = await activeInquiryFor(requesterUserId, listingId);
      if (existing) return { ok: false, error: { code: "exists", inquiryId: existing.id } };
    }
    throw error;
  }
}

async function lockRequest(tx: Tx, requesterUserId: string, listingId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`inquiry:${requesterUserId}:${listingId}`}, 0))`;
}

/* ───────────────────────────── Reads ───────────────────────────── */

export async function activeInquiryFor(
  requesterUserId: string,
  listingId: string,
): Promise<ActiveInquiryRef | null> {
  if (!isUuid(listingId)) return null;
  return getDb().listingInquiry.findFirst({
    where: { requesterUserId, listingId, status: { in: [...ACTIVE_INQUIRY_STATUSES] } },
    select: { id: true, status: true },
  });
}

export async function inquiryStateFor(
  requesterUserId: string,
  listingId: string,
): Promise<ListingInquiryState> {
  if (!isUuid(listingId)) return { kind: "can-ask" };
  const history = await getDb().listingInquiry.findMany({
    where: { requesterUserId, listingId },
    select: { id: true, status: true },
    orderBy: { createdAt: "desc" },
  });
  const active = history.find((h) => isActiveInquiry(h.status));
  if (active) return { kind: "active", inquiry: active };
  if (history.some((h) => h.status === "DECLINED")) return { kind: "blocked", reason: "declined" };
  if (history.length >= INQUIRY_LIMITS.perListingTotal) {
    return { kind: "blocked", reason: "listing-limit" };
  }
  return { kind: "can-ask" };
}

export type PageResult<P> = { ok: true; page: P } | { ok: false; code: "bad-cursor" };

function pageArgs(sort: string, options: { cursor?: string | null; limit?: number }) {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_PAGE, 1), INQUIRY_PAGE_MAX);
  const after = options.cursor ? decodeCursor(options.cursor, sort, "date") : null;
  return { limit, after, bad: Boolean(options.cursor && !after) };
}

function nextCursor(sort: string, rows: { id: string; createdAt: Date }[], limit: number) {
  const last = rows[limit - 1];
  return rows.length > limit && last
    ? encodeCursor({ sort, value: last.createdAt.toISOString(), id: last.id })
    : null;
}

/**
 * Inquiries the viewer sent, newest first. Two queries per page whatever its size (inquiries,
 * then their listings with photos, amenities and owner profile, loaded together).
 */
export async function listSentInquiries(
  viewerUserId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<PageResult<SentInquiryPage>> {
  const { limit, after, bad } = pageArgs("inq-sent", options);
  if (bad) return { ok: false, code: "bad-cursor" };
  const rows = await getDb().listingInquiry.findMany({
    where: {
      AND: [
        { requesterUserId: viewerUserId },
        ...(after ? [keysetAfter("createdAt", after, "desc", "date")] : []),
      ],
    },
    include: { listing: { include: listingInclude } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  return {
    ok: true,
    page: {
      inquiries: rows.slice(0, limit).map(toSent),
      nextCursor: nextCursor("inq-sent", rows, limit),
    },
  };
}

/** Inquiries about the viewer's own listings, newest first. Batched like the sent list. */
export async function listReceivedInquiries(
  viewerUserId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<PageResult<ReceivedInquiryPage>> {
  const { limit, after, bad } = pageArgs("inq-received", options);
  if (bad) return { ok: false, code: "bad-cursor" };
  const rows = await getDb().listingInquiry.findMany({
    where: {
      AND: [
        { listing: { ownerUserId: viewerUserId } },
        ...(after ? [keysetAfter("createdAt", after, "desc", "date")] : []),
      ],
    },
    include: inquiryInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  return {
    ok: true,
    page: {
      inquiries: rows.slice(0, limit).map(toReceived),
      nextCursor: nextCursor("inq-received", rows, limit),
    },
  };
}

/** One inquiry, from the viewer's side, or null if they aren't part of it (or it's unknown). */
export async function getInquiry(
  viewerUserId: string,
  inquiryId: string,
): Promise<SentInquiry | ReceivedInquiry | null> {
  if (!isUuid(inquiryId)) return null;
  const row = await getDb().listingInquiry.findFirst({
    where: { AND: [{ id: inquiryId }, participantIn(viewerUserId)] },
    include: inquiryInclude,
  });
  if (!row) return null;
  return row.listing.ownerUserId === viewerUserId ? toReceived(row) : toSent(row);
}

/* ───────────────────────────── Changes ───────────────────────────── */

export type ActionError =
  | { code: "not-found" }
  | { code: "forbidden"; action: InquiryAction }
  | { code: "invalid"; status: InquiryStatus }
  | { code: "listing-unavailable" }
  | { code: "requester-unavailable" }
  | { code: "conflict" };

export type ActionResult =
  | { ok: true; inquiryId: string; status: InquiryStatus; changed: boolean }
  | { ok: false; error: ActionError };

/**
 * Apply one lifecycle action for the viewer. The viewer's role comes from the database (sender
 * or listing owner), never from the request. Repeating a completed action is a no-op.
 */
export async function applyInquiryAction(
  viewerUserId: string,
  inquiryId: string,
  action: InquiryAction,
  now = new Date(),
): Promise<ActionResult> {
  if (!isUuid(inquiryId)) return { ok: false, error: { code: "not-found" } };
  const db = getDb();
  const row = await db.listingInquiry.findFirst({
    where: { AND: [{ id: inquiryId }, participantIn(viewerUserId)] },
    select: {
      id: true,
      status: true,
      viewedAt: true,
      requesterUserId: true,
      requester: { select: { status: true } },
      listing: { select: { ownerUserId: true, status: true, owner: { select: { status: true } } } },
    },
  });
  if (!row) return { ok: false, error: { code: "not-found" } };
  const role = row.listing.ownerUserId === viewerUserId ? "owner" : "requester";

  const check = checkTransition(action, role, row.status);
  if (check.ok === false) {
    return {
      ok: false,
      error:
        check.reason === "not-allowed"
          ? { code: "forbidden", action }
          : { code: "invalid", status: row.status },
    };
  }
  if (check.ok === "noop") {
    return { ok: true, inquiryId: row.id, status: row.status, changed: false };
  }
  if (action === "accept") {
    // Only an inquiry about a listing that is still open, from someone still on the platform.
    if (!isPubliclyVisible(row.listing)) {
      return { ok: false, error: { code: "listing-unavailable" } };
    }
    if (row.requester.status !== "ACTIVE") {
      return { ok: false, error: { code: "requester-unavailable" } };
    }
  }

  const to = check.to;
  const data: Prisma.ListingInquiryUpdateManyMutationInput = { status: to };
  if (to === "VIEWED") data.viewedAt = now;
  if (to === "ACCEPTED" || to === "DECLINED") {
    data.respondedAt = now;
    data.viewedAt = row.viewedAt ?? now;
  }
  if (to === "WITHDRAWN") data.withdrawnAt = now;
  if (to === "CLOSED") data.closedAt = now;

  // Conditional on the status we checked: a concurrent change makes this a no-op. The
  // notification is written in the same transaction, so it exists exactly when the change does.
  const notice = INQUIRY_NOTICES[action];
  const notified = await db.$transaction(async (tx) => {
    const { count } = await tx.listingInquiry.updateMany({
      where: { id: row.id, status: row.status },
      data,
    });
    if (count === 0) return null;
    if (role === "owner") {
      // The owner has opened or answered it: their "new inquiry" notification is done with.
      await markNotificationsReadFor(tx, {
        userId: viewerUserId,
        inquiryId: row.id,
        type: "INQUIRY_RECEIVED",
        at: now,
      });
    }
    if (!notice) return [];
    return createNotifications(tx, [
      {
        userId: notice.to === "requester" ? row.requesterUserId : row.listing.ownerUserId,
        type: notice.type,
        target: { inquiryId: row.id },
        dedupeKey: `inquiry:${row.id}:${action}`,
        at: now,
      },
    ]);
  });
  if (notified === null) return { ok: false, error: { code: "conflict" } };
  log.info(`inquiry.${action}`, { inquiryId: row.id });
  await announceNotifications(notified);
  return { ok: true, inquiryId: row.id, status: to, changed: true };
}

/**
 * Phase 11: who hears about each inquiry change — always the other side, never the person who
 * made it. "Mark viewed" tells nobody.
 */
const INQUIRY_NOTICES: Record<
  InquiryAction,
  { to: "requester" | "owner"; type: NotificationType } | null
> = {
  view: null,
  accept: { to: "requester", type: "INQUIRY_ACCEPTED" },
  decline: { to: "requester", type: "INQUIRY_DECLINED" },
  withdraw: { to: "owner", type: "INQUIRY_WITHDRAWN" },
  close: { to: "requester", type: "INQUIRY_CLOSED" },
};
