import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {
  canSend,
  conversationState,
  MESSAGING_LIMITS,
  UNMATCHED_CONVERSATIONS,
} from "@/lib/messaging/policy";
import type {
  ChatMessage,
  ConversationCounterpart,
  ConversationDetail,
  ConversationListItem,
  ConversationPage,
  ConversationState,
  MessagePage,
} from "@/lib/messaging/types";
import { getDb } from "@/server/db";
import { decodeCursor, encodeCursor, keysetAfter } from "@/server/discovery/cursor";
import { isUniqueViolation } from "@/server/http/errors";
import { log } from "@/server/logger";
import {
  announceConversationRead,
  announceNotifications,
  markConversationNotificationsRead,
  noteNewMessage,
  type CreatedNotification,
} from "@/server/notifications/service";
import { photoUrl } from "@/server/profile/service";
import { publish } from "@/server/realtime/bus";

/**
 * Match-based messaging (Phase 10). Rules that hold everywhere in this file:
 * - A conversation belongs to exactly one roommate match; its two participants are the match's
 *   two people, read from `matches` in the same query. Nobody else can read or write it, and an
 *   id that isn't yours is the same "not found" as one that doesn't exist.
 * - The sender is always the session user. The client never names a participant.
 * - A message is saved before it is published to anyone, and only the two participants receive it.
 * - Sending re-checks, inside the write transaction (with the match row locked), that the match
 *   is still active, so an unmatch can't race a message through.
 * - Likes, passes, saved listings and inquiries never create a conversation.
 * Message bodies are never logged.
 */

type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: string) => UUID.test(value);

/* ───────────────────────────── Shapes ───────────────────────────── */

const personSelect = {
  status: true,
  profile: {
    select: {
      displayName: true,
      occupationTitle: true,
      visibility: true,
      photos: { where: { position: 0 }, select: { id: true, moderationStatus: true } },
    },
  },
} satisfies Prisma.UserSelect;

const conversationSelect = {
  id: true,
  matchId: true,
  createdAt: true,
  lastActivityAt: true,
  match: {
    select: {
      status: true,
      userLowId: true,
      userHighId: true,
      userLow: { select: personSelect },
      userHigh: { select: personSelect },
    },
  },
} satisfies Prisma.ConversationSelect;

type ConversationRow = Prisma.ConversationGetPayload<{ select: typeof conversationSelect }>;
type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>;

/** Conversations the viewer takes part in (and, by policy, may still see). */
function visibleTo(viewerUserId: string): Prisma.ConversationWhereInput {
  return {
    match: {
      OR: [{ userLowId: viewerUserId }, { userHighId: viewerUserId }],
      ...(UNMATCHED_CONVERSATIONS === "hidden" && { status: "ACTIVE" }),
    },
  };
}

/** Active account with a profile that isn't Hidden: someone who can take part in a chat. */
const isAvailable = (person: PersonRow) =>
  person.status === "ACTIVE" && person.profile !== null && person.profile.visibility !== "HIDDEN";

/** The other person as a match sees them (D89), trimmed to what a chat header needs. */
function counterpartOf(person: PersonRow): ConversationCounterpart {
  if (!isAvailable(person) || !person.profile) {
    return { available: false, displayName: null, photoUrl: null, occupationTitle: null };
  }
  const photo = person.profile.photos[0];
  return {
    available: true,
    displayName: person.profile.displayName,
    photoUrl: photo && photo.moderationStatus === "APPROVED" ? photoUrl(photo.id) : null,
    occupationTitle: person.profile.occupationTitle,
  };
}

function sides(row: ConversationRow, viewerUserId: string) {
  const viewerIsLow = row.match.userLowId === viewerUserId;
  return {
    me: viewerIsLow ? row.match.userLow : row.match.userHigh,
    other: viewerIsLow ? row.match.userHigh : row.match.userLow,
    otherUserId: viewerIsLow ? row.match.userHighId : row.match.userLowId,
  };
}

function stateOf(row: ConversationRow, viewerUserId: string): ConversationState {
  const { me, other } = sides(row, viewerUserId);
  return conversationState({
    matchActive: row.match.status === "ACTIVE",
    // Either person being unavailable pauses the conversation for both (D118).
    otherAvailable: isAvailable(other) && isAvailable(me),
  });
}

function toMessage(
  row: {
    id: string;
    conversationId: string;
    body: string;
    createdAt: Date;
    senderUserId: string;
    clientId: string;
  },
  viewerUserId: string,
): ChatMessage {
  const mine = row.senderUserId === viewerUserId;
  return {
    id: row.id,
    conversationId: row.conversationId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    mine,
    clientId: mine ? row.clientId : null,
  };
}

async function findConversation(viewerUserId: string, conversationId: string) {
  if (!isUuid(conversationId)) return null;
  return getDb().conversation.findFirst({
    where: { AND: [{ id: conversationId }, visibleTo(viewerUserId)] },
    select: conversationSelect,
  });
}

/* ───────────────────────────── Starting ───────────────────────────── */

export type StartResult =
  | { ok: true; conversationId: string; created: boolean }
  | { ok: false; code: "not-found" | "unavailable" };

/**
 * The conversation for a match the viewer is in, created on first use (D115). Idempotent and
 * safe under concurrent calls: the unique `match_id` means there is only ever one.
 */
export async function startConversation(
  viewerUserId: string,
  matchId: string,
): Promise<StartResult> {
  if (!isUuid(matchId)) return { ok: false, code: "not-found" };
  const db = getDb();
  const match = await db.match.findFirst({
    where: {
      id: matchId,
      status: "ACTIVE",
      OR: [{ userLowId: viewerUserId }, { userHighId: viewerUserId }],
    },
    select: {
      userLow: { select: personSelect },
      userHigh: { select: personSelect },
      conversation: { select: { id: true } },
    },
  });
  if (!match) return { ok: false, code: "not-found" };
  if (match.conversation)
    return { ok: true, conversationId: match.conversation.id, created: false };
  if (!isAvailable(match.userLow) || !isAvailable(match.userHigh)) {
    return { ok: false, code: "unavailable" };
  }
  const { count } = await db.conversation.createMany({ data: [{ matchId }], skipDuplicates: true });
  const conversation = await db.conversation.findUniqueOrThrow({
    where: { matchId },
    select: { id: true },
  });
  if (count > 0) log.info("messaging.conversation_created", { conversationId: conversation.id });
  return { ok: true, conversationId: conversation.id, created: count > 0 };
}

/* ───────────────────────────── Reads ───────────────────────────── */

export type PageResult<P> = { ok: true; page: P } | { ok: false; code: "bad-cursor" };

/**
 * The viewer's conversations, most recent activity first. Three queries per page whatever its
 * size: conversations (with both people), the last message of each, and the unread counts.
 */
export async function listConversations(
  viewerUserId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<PageResult<ConversationPage>> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), MESSAGING_LIMITS.pageMax);
  const after = options.cursor ? decodeCursor(options.cursor, "conv", "date") : null;
  if (options.cursor && !after) return { ok: false, code: "bad-cursor" };
  const db = getDb();
  const rows = await db.conversation.findMany({
    where: {
      AND: [
        visibleTo(viewerUserId),
        ...(after ? [keysetAfter("lastActivityAt", after, "desc", "date")] : []),
      ],
    },
    select: conversationSelect,
    orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const ids = page.map((r) => r.id);
  const [lastMessages, unread] =
    ids.length === 0
      ? [[], []]
      : await Promise.all([
          db.$queryRaw<
            { conversation_id: string; body: string; sender_user_id: string; created_at: Date }[]
          >`
            SELECT DISTINCT ON (conversation_id) conversation_id, left(body, ${MESSAGING_LIMITS.previewMax}) AS body,
                   sender_user_id, created_at
            FROM messages WHERE conversation_id = ANY(${ids}::uuid[])
            ORDER BY conversation_id, created_at DESC, id DESC`,
          unreadCounts(db, viewerUserId, ids),
        ]);
  const lastBy = new Map(lastMessages.map((m) => [m.conversation_id, m]));
  const unreadBy = new Map(unread.map((u) => [u.conversation_id, u.unread]));

  const conversations: ConversationListItem[] = page.map((row) => {
    const last = lastBy.get(row.id);
    return {
      id: row.id,
      state: stateOf(row, viewerUserId),
      counterpart: counterpartOf(sides(row, viewerUserId).other),
      lastMessage: last
        ? {
            body: last.body,
            mine: last.sender_user_id === viewerUserId,
            createdAt: last.created_at.toISOString(),
          }
        : null,
      lastActivityAt: row.lastActivityAt.toISOString(),
      unreadCount: unreadBy.get(row.id) ?? 0,
    };
  });
  const lastRow = rows[limit - 1];
  return {
    ok: true,
    page: {
      conversations,
      nextCursor:
        rows.length > limit && lastRow
          ? encodeCursor({
              sort: "conv",
              value: lastRow.lastActivityAt.toISOString(),
              id: lastRow.id,
            })
          : null,
    },
  };
}

/** Messages from the other person newer than the viewer's read position, per conversation. */
function unreadCounts(db: Tx | ReturnType<typeof getDb>, viewerUserId: string, ids: string[]) {
  return db.$queryRaw<{ conversation_id: string; unread: number }[]>`
    SELECT m.conversation_id, count(*)::int AS unread
    FROM messages m
    LEFT JOIN conversation_reads r ON r.conversation_id = m.conversation_id AND r.user_id = ${viewerUserId}::uuid
    WHERE m.conversation_id = ANY(${ids}::uuid[])
      AND m.sender_user_id <> ${viewerUserId}::uuid
      AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at)
    GROUP BY m.conversation_id`;
}

/** Total unread messages across the viewer's conversations (for the navigation badge). */
export async function unreadTotal(viewerUserId: string): Promise<number> {
  const [row] = await getDb().$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS total
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    JOIN matches x ON x.id = c.match_id
    LEFT JOIN conversation_reads r ON r.conversation_id = m.conversation_id AND r.user_id = ${viewerUserId}::uuid
    WHERE ${viewerUserId}::uuid IN (x.user_low_id, x.user_high_id)
      AND (${UNMATCHED_CONVERSATIONS} = 'read-only' OR x.status = 'ACTIVE')
      AND m.sender_user_id <> ${viewerUserId}::uuid
      AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at)`;
  return row?.total ?? 0;
}

export async function getConversation(
  viewerUserId: string,
  conversationId: string,
): Promise<ConversationDetail | null> {
  const row = await findConversation(viewerUserId, conversationId);
  if (!row) return null;
  const { other, otherUserId } = sides(row, viewerUserId);
  const read = await getDb().conversationRead.findUnique({
    where: { conversationId_userId: { conversationId: row.id, userId: otherUserId } },
    select: { lastReadAt: true },
  });
  const state = stateOf(row, viewerUserId);
  return {
    id: row.id,
    matchId: row.match.status === "ACTIVE" ? row.matchId : null,
    state,
    counterpart: counterpartOf(other),
    createdAt: row.createdAt.toISOString(),
    otherLastReadAt: read ? read.lastReadAt.toISOString() : null,
  };
}

/** A page of history, newest page first; messages within it oldest first for display. */
export async function listMessages(
  viewerUserId: string,
  conversationId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<PageResult<MessagePage> | { ok: false; code: "not-found" }> {
  const row = await findConversation(viewerUserId, conversationId);
  if (!row) return { ok: false, code: "not-found" };
  const limit = Math.min(
    Math.max(options.limit ?? MESSAGING_LIMITS.pageSize, 1),
    MESSAGING_LIMITS.pageMax,
  );
  const after = options.cursor ? decodeCursor(options.cursor, "msg", "date") : null;
  if (options.cursor && !after) return { ok: false, code: "bad-cursor" };
  const rows = await getDb().message.findMany({
    where: {
      AND: [
        { conversationId: row.id },
        ...(after ? [keysetAfter("createdAt", after, "desc", "date")] : []),
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const oldest = page.at(-1);
  return {
    ok: true,
    page: {
      messages: page.reverse().map((m) => toMessage(m, viewerUserId)),
      nextCursor:
        rows.length > limit && oldest
          ? encodeCursor({ sort: "msg", value: oldest.createdAt.toISOString(), id: oldest.id })
          : null,
    },
  };
}

/* ───────────────────────────── Writes ───────────────────────────── */

export type SendResult =
  | { ok: true; message: ChatMessage; created: boolean }
  | { ok: false; code: "not-found" | "not-allowed"; state?: ConversationState };

/**
 * Save a message, then deliver it to both participants' live streams. A retry with the same
 * `clientId` returns the saved message instead of a second copy.
 */
export async function sendMessage(
  viewerUserId: string,
  conversationId: string,
  input: { clientId: string; body: string },
): Promise<SendResult> {
  const row = await findConversation(viewerUserId, conversationId);
  if (!row) return { ok: false, code: "not-found" };
  const state = stateOf(row, viewerUserId);
  if (!canSend(state)) return { ok: false, code: "not-allowed", state };
  const db = getDb();

  const recipientUserId = sides(row, viewerUserId).otherUserId;
  let saved:
    | {
        message: Prisma.MessageGetPayload<object>;
        created: boolean;
        notified?: CreatedNotification | null;
        caughtUp?: number;
      }
    | "ended";
  try {
    saved = await db.$transaction(async (tx) => {
      // Lock the match row: an unmatch (which updates it) waits for this send, or this send sees it.
      const [match] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status::text FROM matches WHERE id = ${row.matchId}::uuid FOR SHARE`;
      if (match?.status !== "ACTIVE") return "ended" as const;
      const existing = await tx.message.findUnique({
        where: {
          conversationId_senderUserId_clientId: {
            conversationId: row.id,
            senderUserId: viewerUserId,
            clientId: input.clientId,
          },
        },
      });
      if (existing) return { message: existing, created: false };
      const message = await tx.message.create({
        data: {
          conversationId: row.id,
          senderUserId: viewerUserId,
          clientId: input.clientId,
          body: input.body,
        },
      });
      await tx.conversation.updateMany({
        where: { id: row.id, lastActivityAt: { lt: message.createdAt } },
        data: { lastActivityAt: message.createdAt },
      });
      // Your own message counts as read by you.
      await advanceRead(tx, row.id, viewerUserId, message.createdAt);
      // Phase 11: the other person's "new message" notification (one unread per conversation),
      // and replying clears the sender's own, in the same transaction as the message.
      const notified = await noteNewMessage(tx, {
        recipientUserId,
        conversationId: row.id,
        messageId: message.id,
        at: message.createdAt,
      });
      const caughtUp = await markConversationNotificationsRead(
        tx,
        viewerUserId,
        row.id,
        message.createdAt,
      );
      return { message, created: true, notified, caughtUp };
    });
  } catch (error) {
    // Two identical retries at the same instant: the unique key kept one; return it.
    if (!isUniqueViolation(error)) throw error;
    const message = await db.message.findUniqueOrThrow({
      where: {
        conversationId_senderUserId_clientId: {
          conversationId: row.id,
          senderUserId: viewerUserId,
          clientId: input.clientId,
        },
      },
    });
    saved = { message, created: false };
  }
  if (saved === "ended") return { ok: false, code: "not-allowed", state: "ended" };

  if (saved.created) {
    log.info("messaging.message_sent", { conversationId: row.id, messageId: saved.message.id });
    for (const userId of [row.match.userLowId, row.match.userHighId]) {
      publish(userId, {
        type: "message",
        conversationId: row.id,
        message: toMessage(saved.message, userId),
      });
    }
    if (saved.notified) await announceNotifications([saved.notified]);
    if (saved.caughtUp) await announceConversationRead(viewerUserId);
  }
  return { ok: true, message: toMessage(saved.message, viewerUserId), created: saved.created };
}

/** Moves a read position forward only. Returns the new time when it moved, else null. */
async function advanceRead(
  tx: Tx | ReturnType<typeof getDb>,
  conversationId: string,
  userId: string,
  to: Date,
) {
  const rows = await tx.$queryRaw<{ last_read_at: Date }[]>`
    INSERT INTO conversation_reads (conversation_id, user_id, last_read_at)
    VALUES (${conversationId}::uuid, ${userId}::uuid, ${to})
    ON CONFLICT (conversation_id, user_id) DO UPDATE SET last_read_at = EXCLUDED.last_read_at
    WHERE conversation_reads.last_read_at < EXCLUDED.last_read_at
    RETURNING last_read_at`;
  return rows[0]?.last_read_at ?? null;
}

export type ReadResult =
  | { ok: true; lastReadAt: string | null; changed: boolean }
  | { ok: false; code: "not-found" | "unknown-message" };

/**
 * The viewer has read up to `messageId` (a message in this conversation). Moves forward only, so
 * repeated or out-of-order calls write nothing; the other participant learns the new position.
 */
export async function markRead(
  viewerUserId: string,
  conversationId: string,
  messageId: string,
): Promise<ReadResult> {
  const row = await findConversation(viewerUserId, conversationId);
  if (!row) return { ok: false, code: "not-found" };
  const db = getDb();
  const message = await db.message.findFirst({
    where: { id: messageId, conversationId: row.id },
    select: { createdAt: true },
  });
  if (!message) return { ok: false, code: "unknown-message" };
  const moved = await advanceRead(db, row.id, viewerUserId, message.createdAt);
  if (moved) {
    const { otherUserId } = sides(row, viewerUserId);
    const readAt = moved.toISOString();
    publish(otherUserId, { type: "read", conversationId: row.id, readAt, reader: "other" });
    // The viewer's other tabs update their unread counts too.
    publish(viewerUserId, { type: "read", conversationId: row.id, readAt, reader: "me" });
  }
  const current = await db.conversationRead.findUnique({
    where: { conversationId_userId: { conversationId: row.id, userId: viewerUserId } },
    select: { lastReadAt: true },
  });
  // Phase 11: reading the conversation reads its "new message" notification too — up to the read
  // position, so a message that arrived since keeps it unread. Checked even when the position
  // didn't move, in case the notification was written just after an earlier read.
  const upTo = current?.lastReadAt ?? message.createdAt;
  if ((await markConversationNotificationsRead(db, viewerUserId, row.id, upTo)) > 0) {
    await announceConversationRead(viewerUserId);
  }
  return {
    ok: true,
    lastReadAt: current ? current.lastReadAt.toISOString() : null,
    changed: moved !== null,
  };
}

export type TypingResult = { ok: true } | { ok: false; code: "not-found" | "not-allowed" };

/** "Typing…" for the other participant only. Never stored. */
export async function setTyping(
  viewerUserId: string,
  conversationId: string,
  typing: boolean,
): Promise<TypingResult> {
  const row = await findConversation(viewerUserId, conversationId);
  if (!row) return { ok: false, code: "not-found" };
  if (!canSend(stateOf(row, viewerUserId))) return { ok: false, code: "not-allowed" };
  publish(sides(row, viewerUserId).otherUserId, { type: "typing", conversationId: row.id, typing });
  return { ok: true };
}

/** After an unmatch: tell both people's open streams that the conversation has ended. */
export async function announceMatchEnded(matchId: string): Promise<void> {
  const conversation = await getDb().conversation.findUnique({
    where: { matchId },
    select: { id: true, match: { select: { userLowId: true, userHighId: true, status: true } } },
  });
  if (!conversation || conversation.match.status === "ACTIVE") return;
  for (const userId of [conversation.match.userLowId, conversation.match.userHighId]) {
    publish(userId, { type: "conversation", conversationId: conversation.id, state: "ended" });
  }
}
