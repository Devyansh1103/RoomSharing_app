import "server-only";
import type { PushSubscriptionInput } from "@/lib/notifications/validation";
import { getDb } from "@/server/db";
import { getServerEnv } from "@/server/env";
import { log } from "@/server/logger";
import type { VapidConfig } from "./web-push";

/**
 * Browser push subscriptions (Phase 11). A subscription is registered by a signed-in browser and
 * belongs to that account and session: signing out, or the session ending, deletes it. Endpoints
 * and keys are never returned by the API or written to logs.
 */

/** Browsers per account; registering another removes the least recently registered. */
export const MAX_PUSH_DEVICES = 10;

let vapidOverride: VapidConfig | null | undefined;

/** The server's VAPID keys, or null when Web Push isn't configured here. */
export function getVapidConfig(): VapidConfig | null {
  if (vapidOverride !== undefined) return vapidOverride;
  const env = getServerEnv();
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return null;
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT,
  };
}

export const isPushAvailable = () => getVapidConfig() !== null;

/** Tests only. */
export function setVapidConfigForTests(config: VapidConfig | null | undefined) {
  vapidOverride = config;
}

export type RegisterResult = { ok: true; created: boolean } | { ok: false; code: "unavailable" };

/**
 * Registers (or refreshes) this browser for the signed-in account. The account and session come
 * from the validated session, never from the body. If the same browser was registered before —
 * by this account in another session, or by someone who used it before — the row moves to the
 * current account and session (one browser, one recipient).
 */
export async function registerPushSubscription(
  auth: { userId: string; sessionId: string },
  input: PushSubscriptionInput,
): Promise<RegisterResult> {
  if (!isPushAvailable()) return { ok: false, code: "unavailable" };
  const db = getDb();
  const data = {
    userId: auth.userId,
    sessionId: auth.sessionId,
    p256dh: input.keys.p256dh.replace(/=+$/, ""),
    auth: input.keys.auth.replace(/=+$/, ""),
    failureCount: 0,
  };
  const existing = await db.pushSubscription.findUnique({
    where: { endpoint: input.endpoint },
    select: { userId: true },
  });
  await db.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: { endpoint: input.endpoint, ...data },
    update: data,
  });
  if (existing && existing.userId !== auth.userId) log.info("notifications.push_device_moved", {});
  // Keep the newest few; a forgotten browser stops counting.
  const stale = await db.pushSubscription.findMany({
    where: { userId: auth.userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: MAX_PUSH_DEVICES,
    select: { id: true },
  });
  if (stale.length > 0) {
    await db.pushSubscription.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
  }
  if (!existing) log.info("notifications.push_device_added", {});
  return { ok: true, created: !existing };
}

/** Removes this browser (or every browser) — only ever the signed-in account's own rows. */
export async function removePushSubscriptions(
  userId: string,
  which: { endpoint: string } | { all: true },
): Promise<number> {
  const { count } = await getDb().pushSubscription.deleteMany({
    where: { userId, ...("endpoint" in which && { endpoint: which.endpoint }) },
  });
  if (count > 0) log.info("notifications.push_devices_removed", { count });
  return count;
}

/** Whether this browser is registered for the signed-in account (not someone else's). */
export async function isPushSubscriptionRegistered(userId: string, endpoint: string) {
  const row = await getDb().pushSubscription.findUnique({
    where: { endpoint },
    select: { userId: true },
  });
  return row?.userId === userId;
}

export async function pushDeviceCount(userId: string): Promise<number> {
  return getDb().pushSubscription.count({ where: { userId } });
}
