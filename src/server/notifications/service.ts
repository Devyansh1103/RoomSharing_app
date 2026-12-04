import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {
  NOTIFICATION_CATALOG,
  NOTIFICATION_LIMITS,
  topicEnabled,
} from "@/lib/notifications/catalog";
import type { NotificationTarget } from "@/lib/notifications/copy";
import type {
  NotificationItem,
  NotificationPage,
  NotificationPreferencesView,
  NotificationType,
} from "@/lib/notifications/types";
import { getDb } from "@/server/db";
import { decodeCursor, encodeCursor, keysetAfter } from "@/server/discovery/cursor";
import { log } from "@/server/logger";
import { publish, streamCount } from "@/server/realtime/bus";
import { kickDeliveryWorker } from "./delivery";
import { preferencesFor } from "./preferences";
import { notificationSelect, renderNotifications } from "./render";

/**
 * The notification service (Phase 11): the one place notifications are created, read and marked.
 *
 * How an event becomes a notification:
 * 1. A business module (matching, inquiries, messaging, listing moderation) calls
 *    `createNotifications` / `noteNewMessage` INSIDE the transaction that makes the change, naming
 *    the recipient (decided by that module from the database, never by a client) and the target.
 * 2. Here: the recipient's topic setting is checked; the notification row is written (a unique
 *    dedupe key makes a repeated event a no-op); email and push copies the person is eligible for
 *    are queued as delivery rows in the same transaction (outbox).
 * 3. After the commit, the module calls `announceNotifications`: the recipient's open tabs get it
 *    live, and the delivery worker is nudged. Both are best-effort — the rows are already saved.
 * Business modules never send email or push themselves.
 */

type Tx = Prisma.TransactionClient;
type Db = Tx | ReturnType<typeof getDb>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NotifyEvent {
  userId: string;
  type: NotificationType;
  target: Partial<NotificationTarget>;
  /** Unique per recipient for this event, e.g. `inquiry:<id>:accepted`. */
  dedupeKey: string;
  at?: Date;
  /**
   * The recipient is looking at it right now (e.g. the person whose like made the match sees the
   * "It's a match" dialog): kept in their history as read, with no badge and no email or push.
   */
  alreadyRead?: boolean;
}

/** A notification written in a transaction, to announce after it commits. */
export interface CreatedNotification {
  id: string;
  userId: string;
}

interface QueuedRow {
  id: string;
  userId: string;
  type: NotificationType;
  eventAt: Date;
}

/** Writes notifications for the recipients whose settings allow them. Call inside the event's transaction. */
export async function createNotifications(
  tx: Tx,
  events: NotifyEvent[],
): Promise<CreatedNotification[]> {
  if (events.length === 0) return [];
  const prefs = await preferencesFor(
    tx,
    events.map((e) => e.userId),
  );
  const wanted = events.filter((e) => {
    const p = prefs.get(e.userId);
    return p ? topicEnabled(p, e.type) : true;
  });
  if (wanted.length === 0) return [];
  const now = new Date();
  const rows = await tx.notification.createManyAndReturn({
    data: wanted.map((e) => {
      const at = e.at ?? now;
      return {
        userId: e.userId,
        type: e.type,
        matchId: e.target.matchId ?? null,
        conversationId: e.target.conversationId ?? null,
        inquiryId: e.target.inquiryId ?? null,
        listingId: e.target.listingId ?? null,
        dedupeKey: e.dedupeKey,
        createdAt: at,
        eventAt: at,
        readAt: e.alreadyRead ? at : null,
      };
    }),
    // The same event twice (a retry) is a no-op, not an error.
    skipDuplicates: true,
    select: { id: true, userId: true, type: true, eventAt: true, readAt: true },
  });
  await queueDeliveries(
    tx,
    rows.filter((r) => r.readAt === null),
    prefs,
  );
  for (const row of rows)
    log.info("notifications.created", { notificationId: row.id, type: row.type });
  return rows.map((r) => ({ id: r.id, userId: r.userId }));
}

/**
 * "New message": at most one unread notification per person per conversation. The first message
 * after the person last caught up creates it (and queues its email/push copy); later ones only
 * bump its count and time. Reading the conversation marks it read (see
 * `markConversationNotificationsRead`), and the next message starts a new one.
 */
export async function noteNewMessage(
  tx: Tx,
  input: { recipientUserId: string; conversationId: string; messageId: string; at: Date },
): Promise<CreatedNotification | null> {
  const prefs = await preferencesFor(tx, [input.recipientUserId]);
  if (!prefs.get(input.recipientUserId)?.messages) return null;
  const [row] = await tx.$queryRaw<{ id: string; inserted: boolean; event_at: Date }[]>`
    INSERT INTO notifications (id, user_id, type, conversation_id, dedupe_key, item_count, created_at, event_at)
    VALUES (gen_random_uuid(), ${input.recipientUserId}::uuid, 'NEW_MESSAGE', ${input.conversationId}::uuid,
            ${`message:${input.messageId}`}, 1, ${input.at}, ${input.at})
    ON CONFLICT (user_id, conversation_id) WHERE type = 'NEW_MESSAGE' AND read_at IS NULL
    DO UPDATE SET item_count = notifications.item_count + 1,
                  event_at = GREATEST(notifications.event_at, EXCLUDED.event_at)
    RETURNING id, (xmax = 0) AS inserted, event_at`;
  if (!row) return null;
  if (row.inserted) {
    await queueDeliveries(
      tx,
      [{ id: row.id, userId: input.recipientUserId, type: "NEW_MESSAGE", eventAt: row.event_at }],
      prefs,
    );
    log.info("notifications.created", { notificationId: row.id, type: "NEW_MESSAGE" });
  }
  return { id: row.id, userId: input.recipientUserId };
}

/**
 * Outbox rows for the external copies each notification is eligible for: email if its type allows
 * email and the person turned email on; push if its type allows push and the person has a browser
 * registered. One per channel per notification (unique), sent after the type's delay.
 */
async function queueDeliveries(
  tx: Tx,
  rows: QueuedRow[],
  prefs: Map<string, NotificationPreferencesView>,
) {
  if (rows.length === 0) return;
  const pushUsers = new Set(
    (
      await tx.pushSubscription.findMany({
        where: { userId: { in: [...new Set(rows.map((r) => r.userId))] } },
        select: { userId: true },
        distinct: ["userId"],
      })
    ).map((s) => s.userId),
  );
  const data: Prisma.NotificationDeliveryCreateManyInput[] = [];
  for (const row of rows) {
    const spec = NOTIFICATION_CATALOG[row.type];
    if (spec.email && prefs.get(row.userId)?.email) {
      data.push({
        notificationId: row.id,
        channel: "EMAIL",
        nextAttemptAt: new Date(row.eventAt.getTime() + spec.emailDelayMs),
      });
    }
    if (spec.push && pushUsers.has(row.userId)) {
      data.push({
        notificationId: row.id,
        channel: "PUSH",
        nextAttemptAt: new Date(row.eventAt.getTime() + spec.pushDelayMs),
      });
    }
  }
  if (data.length > 0) await tx.notificationDelivery.createMany({ data, skipDuplicates: true });
}

/**
 * After the transaction commits: show the new notifications in the recipients' open tabs and
 * nudge the delivery worker. Never throws — the notifications are saved, and every tab re-reads
 * them on reconnect, so a failure here only delays what people see.
 */
export async function announceNotifications(created: CreatedNotification[]): Promise<void> {
  if (created.length === 0) return;
  kickDeliveryWorker();
  try {
    const byUser = new Map<string, string[]>();
    for (const c of created) byUser.set(c.userId, [...(byUser.get(c.userId) ?? []), c.id]);
    for (const [userId, ids] of byUser) {
      if (streamCount(userId) === 0) continue;
      const rows = await getDb().notification.findMany({
        where: { id: { in: ids }, userId },
        select: notificationSelect,
      });
      const [items, unread] = await Promise.all([
        renderNotifications(userId, rows),
        unreadCount(userId),
      ]);
      for (const notification of items)
        publish(userId, { type: "notification", notification, unread });
    }
  } catch {
    log.warn("notifications.announce_failed", {});
  }
}

/** Tells the person's open tabs their unread count changed. Best-effort. */
async function announceUnread(userId: string) {
  if (streamCount(userId) === 0) return;
  try {
    publish(userId, { type: "notifications-read", unread: await unreadCount(userId) });
  } catch {
    log.warn("notifications.announce_failed", {});
  }
}

/* ───────────────────────────── Reads ───────────────────────────── */

export async function unreadCount(userId: string, db: Db = getDb()): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

export type ListResult = { ok: true; page: NotificationPage } | { ok: false; code: "bad-cursor" };

/** The viewer's notifications, newest first, with their unread count. */
export async function listNotifications(
  userId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<ListResult> {
  const limit = Math.min(
    Math.max(options.limit ?? NOTIFICATION_LIMITS.pageSize, 1),
    NOTIFICATION_LIMITS.pageMax,
  );
  const after = options.cursor ? decodeCursor(options.cursor, "notif", "date") : null;
  if (options.cursor && !after) return { ok: false, code: "bad-cursor" };
  const db = getDb();
  const rows = await db.notification.findMany({
    where: { AND: [{ userId }, ...(after ? [keysetAfter("eventAt", after, "desc", "date")] : [])] },
    select: notificationSelect,
    orderBy: [{ eventAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const [notifications, unread] = await Promise.all([
    renderNotifications(userId, page),
    unreadCount(userId),
  ]);
  const last = page.at(-1);
  return {
    ok: true,
    page: {
      notifications,
      unread,
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ sort: "notif", value: last.eventAt.toISOString(), id: last.id })
          : null,
    },
  };
}

/* ───────────────────────────── Marking read ───────────────────────────── */

export type MarkReadResult =
  | { ok: true; notification: NotificationItem; changed: boolean; unread: number }
  | { ok: false; code: "not-found" };

/**
 * Marks one of the viewer's notifications read and returns it — including where it leads, which
 * the app then opens. Another person's id, a made-up id and a malformed id are the same
 * "not found". Repeating it changes nothing.
 */
export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<MarkReadResult> {
  if (!UUID.test(notificationId)) return { ok: false, code: "not-found" };
  const db = getDb();
  const count = await db.$executeRaw`
    UPDATE notifications SET read_at = GREATEST(${new Date()}::timestamptz, created_at)
    WHERE id = ${notificationId}::uuid AND user_id = ${userId}::uuid AND read_at IS NULL`;
  const row = await db.notification.findFirst({
    where: { id: notificationId, userId },
    select: notificationSelect,
  });
  if (!row) return { ok: false, code: "not-found" };
  const [[notification], unread] = await Promise.all([
    renderNotifications(userId, [row]),
    unreadCount(userId),
  ]);
  if (count > 0) await announceUnread(userId);
  return { ok: true, notification: notification!, changed: count > 0, unread };
}

/**
 * Marks a person's unread notifications of one type about one inquiry read (the owner opened or
 * answered it). Call inside the action's transaction.
 */
export async function markNotificationsReadFor(
  db: Db,
  where: { userId: string; inquiryId: string; type: NotificationType; at: Date },
): Promise<number> {
  return db.$executeRaw`
    UPDATE notifications SET read_at = GREATEST(${where.at}::timestamptz, created_at)
    WHERE user_id = ${where.userId}::uuid AND inquiry_id = ${where.inquiryId}::uuid
      AND type = ${where.type}::"NotificationType" AND read_at IS NULL`;
}

/*
 * Every "mark read" sets read_at = GREATEST(now, created_at). created_at can be a moment ahead of
 * this process's clock: it may come from another app instance, from an event time, or from the
 * database's own clock (the development moderation script), and read_at may never be earlier
 * (notifications_read_chk). Read times are always taken from the app, never SQL now().
 */

/** Marks every unread notification the viewer has read. Returns how many changed. */
export async function markAllNotificationsRead(userId: string): Promise<number> {
  const count = await getDb().$executeRaw`
    UPDATE notifications SET read_at = GREATEST(${new Date()}::timestamptz, created_at)
    WHERE user_id = ${userId}::uuid AND read_at IS NULL`;
  if (count > 0) await announceUnread(userId);
  return count;
}

/**
 * The person has read a conversation up to `upTo` (or replied in it): their unread "new message"
 * notification for it is read too, unless newer messages have arrived since. Returns the count.
 */
export async function markConversationNotificationsRead(
  db: Db,
  userId: string,
  conversationId: string,
  upTo: Date,
): Promise<number> {
  return db.$executeRaw`
    UPDATE notifications SET read_at = GREATEST(${new Date()}::timestamptz, created_at)
    WHERE user_id = ${userId}::uuid AND conversation_id = ${conversationId}::uuid
      AND type = 'NEW_MESSAGE' AND read_at IS NULL AND event_at <= ${upTo}`;
}

/** After `markConversationNotificationsRead` committed and changed something. */
export const announceConversationRead = (userId: string) => announceUnread(userId);
