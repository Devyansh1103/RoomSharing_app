import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { categoryOf } from "@/lib/notifications/catalog";
import { destinationFor, inAppCopy } from "@/lib/notifications/copy";
import type { NotificationItem } from "@/lib/notifications/types";
import { getDb } from "@/server/db";
import { photoUrl } from "@/server/profile/service";

/**
 * Turns stored notifications (type + target ids) into what the recipient sees (Phase 11).
 *
 * Nothing about the other person is stored on a notification: it is read here, now, with the same
 * rule the rest of the app uses — an active account whose profile isn't Hidden shows its display
 * name and approved photo; anyone else is "a member". A listing title is shown to its owner, and
 * to an inquiry's sender only while the listing is public (as on the inquiry page). Constant
 * number of queries per page.
 */

export const notificationSelect = {
  id: true,
  userId: true,
  type: true,
  matchId: true,
  conversationId: true,
  inquiryId: true,
  listingId: true,
  itemCount: true,
  eventAt: true,
  readAt: true,
} satisfies Prisma.NotificationSelect;

export type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

const personSelect = {
  status: true,
  profile: {
    select: {
      displayName: true,
      visibility: true,
      photos: { where: { position: 0 }, select: { id: true, moderationStatus: true } },
    },
  },
} satisfies Prisma.UserSelect;

type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>;

function personView(person: PersonRow | null | undefined) {
  if (!person || person.status !== "ACTIVE" || !person.profile) return null;
  if (person.profile.visibility === "HIDDEN") return null;
  const photo = person.profile.photos[0];
  return {
    name: person.profile.displayName,
    photoUrl: photo && photo.moderationStatus === "APPROVED" ? photoUrl(photo.id) : null,
  };
}

const ids = (
  rows: NotificationRow[],
  key: "matchId" | "conversationId" | "inquiryId" | "listingId",
) => [...new Set(rows.map((r) => r[key]).filter((v): v is string => v !== null))];

export async function renderNotifications(
  viewerUserId: string,
  rows: NotificationRow[],
): Promise<NotificationItem[]> {
  const db = getDb();
  const [matches, conversations, inquiries, listings] = await Promise.all([
    ids(rows, "matchId").length === 0
      ? []
      : db.match.findMany({
          where: { id: { in: ids(rows, "matchId") } },
          select: {
            id: true,
            status: true,
            userLowId: true,
            userLow: { select: personSelect },
            userHigh: { select: personSelect },
          },
        }),
    ids(rows, "conversationId").length === 0
      ? []
      : db.conversation.findMany({
          where: { id: { in: ids(rows, "conversationId") } },
          select: {
            id: true,
            match: {
              select: {
                userLowId: true,
                userLow: { select: personSelect },
                userHigh: { select: personSelect },
              },
            },
          },
        }),
    ids(rows, "inquiryId").length === 0
      ? []
      : db.listingInquiry.findMany({
          where: { id: { in: ids(rows, "inquiryId") } },
          select: {
            id: true,
            requesterUserId: true,
            requester: { select: personSelect },
            listing: {
              select: {
                title: true,
                status: true,
                ownerUserId: true,
                owner: { select: { status: true } },
              },
            },
          },
        }),
    ids(rows, "listingId").length === 0
      ? []
      : db.listing.findMany({
          where: { id: { in: ids(rows, "listingId") } },
          select: { id: true, title: true, ownerUserId: true },
        }),
  ]);
  const matchBy = new Map(matches.map((m) => [m.id, m]));
  const conversationBy = new Map(conversations.map((c) => [c.id, c]));
  const inquiryBy = new Map(inquiries.map((i) => [i.id, i]));
  const listingBy = new Map(listings.map((l) => [l.id, l]));

  return rows.map((row) => {
    let other: ReturnType<typeof personView> = null;
    let listingTitle: string | null = null;
    let active = true;

    if (row.matchId) {
      const match = matchBy.get(row.matchId);
      if (match) {
        other = personView(match.userLowId === viewerUserId ? match.userHigh : match.userLow);
        active = match.status === "ACTIVE";
      }
    } else if (row.conversationId) {
      const match = conversationBy.get(row.conversationId)?.match;
      if (match)
        other = personView(match.userLowId === viewerUserId ? match.userHigh : match.userLow);
    } else if (row.inquiryId) {
      const inquiry = inquiryBy.get(row.inquiryId);
      if (inquiry) {
        const viewerIsOwner = inquiry.listing.ownerUserId === viewerUserId;
        // The owner sees who asked; the sender is told about the provider's answer, not named.
        if (viewerIsOwner) other = personView(inquiry.requester);
        const listingPublic =
          inquiry.listing.status === "ACTIVE" && inquiry.listing.owner.status === "ACTIVE";
        listingTitle = viewerIsOwner || listingPublic ? inquiry.listing.title : null;
      }
    } else if (row.listingId) {
      const listing = listingBy.get(row.listingId);
      if (listing && listing.ownerUserId === viewerUserId) listingTitle = listing.title;
    }

    const copy = inAppCopy(row.type, {
      name: other?.name ?? null,
      listingTitle,
      count: row.itemCount,
      active,
    });
    return {
      id: row.id,
      type: row.type,
      category: categoryOf(row.type),
      title: copy.title,
      body: copy.body,
      href: row.type === "MATCH_CREATED" && !active ? null : destinationFor(row.type, row),
      createdAt: row.eventAt.toISOString(),
      read: row.readAt !== null,
      count: row.itemCount,
      avatar: other,
    };
  });
}
