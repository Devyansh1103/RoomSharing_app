import "server-only";
import type { DeliveryStatus } from "@/generated/prisma/client";
import { NOTIFICATION_CATALOG, topicEnabled } from "@/lib/notifications/catalog";
import { getDb } from "@/server/db";
import { getServerEnv } from "@/server/env";
import { log } from "@/server/logger";
import { composeEmail, getEmailTransport, type EmailTransport } from "./email";
import { getPreferences } from "./preferences";
import { getVapidConfig } from "./push";
import { sendPush, type VapidConfig } from "./web-push";

/**
 * Delivery worker for email and push copies (Phase 11). The project has no job queue, so this is
 * a small in-process worker over the `notification_deliveries` outbox:
 *
 * - Claims due rows with `FOR UPDATE SKIP LOCKED` and leases them (next_attempt_at moves forward)
 *   before sending, so several server instances can run it side by side without sending twice,
 *   and a crash mid-send only means the row is retried after the lease.
 * - Checks again at send time: the notification still unread, the person's account active, the
 *   topic and channel still on, the provider configured. Otherwise the row is SKIPPED (with why).
 * - Retries temporary failures with backoff; gives up (FAILED) after MAX_ATTEMPTS or on a
 *   permanent error. The notification itself is never touched — in-app always has it.
 * - Logs ids, channel, status and a short code only: never an address, endpoint or provider text.
 *
 * Runs every few seconds once the server starts (src/instrumentation.ts) and right after new
 * notifications commit (`kickDeliveryWorker`). NOTIFICATION_WORKER=off disables it in a process.
 */

export const MAX_ATTEMPTS = 5;
/** Wait before attempt n+1 after attempt n failed. */
export const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000];
const LEASE_MS = 2 * 60_000;
const BATCH_SIZE = 20;
/** Push services keep an undelivered push this long while the device is offline. */
const PUSH_TTL_SECONDS = 24 * 60 * 60;
/** A browser that fails this many times in a row (not "gone") is forgotten. */
const MAX_DEVICE_FAILURES = 5;

export interface DeliveryDeps {
  now?: () => Date;
  /** undefined = the configured transport; null = none. */
  email?: EmailTransport | null;
  vapid?: VapidConfig | null;
  fetchImpl?: typeof fetch;
}

export interface DeliveryRunSummary {
  claimed: number;
  sent: number;
  skipped: number;
  failed: number;
  retrying: number;
}

type Outcome =
  | { status: "SENT"; providerMessageId?: string }
  | { status: "SKIPPED" | "FAILED"; code: string }
  | { status: "RETRY"; code: string };

/** One pass: claims up to a batch of due deliveries and attempts each. */
export async function processDueDeliveries(deps: DeliveryDeps = {}): Promise<DeliveryRunSummary> {
  const now = deps.now?.() ?? new Date();
  const db = getDb();
  const claimed = await db.$queryRaw<{ id: string; attempts: number }[]>`
    UPDATE notification_deliveries SET attempts = attempts + 1, last_attempt_at = ${now},
           next_attempt_at = ${new Date(now.getTime() + LEASE_MS)}, updated_at = ${now}
    WHERE id IN (
      SELECT id FROM notification_deliveries
      WHERE status = 'PENDING' AND next_attempt_at <= ${now}
      ORDER BY next_attempt_at
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, attempts`;
  const summary: DeliveryRunSummary = {
    claimed: claimed.length,
    sent: 0,
    skipped: 0,
    failed: 0,
    retrying: 0,
  };
  for (const row of claimed) {
    let outcome: Outcome;
    try {
      outcome = await attempt(row.id, now, deps);
    } catch {
      outcome = { status: "RETRY", code: "internal-error" };
    }
    if (outcome.status === "RETRY" && row.attempts >= MAX_ATTEMPTS) {
      outcome = { status: "FAILED", code: outcome.code };
    }
    await finish(row.id, row.attempts, outcome, now);
    if (outcome.status === "SENT") summary.sent += 1;
    else if (outcome.status === "SKIPPED") summary.skipped += 1;
    else if (outcome.status === "FAILED") summary.failed += 1;
    else summary.retrying += 1;
  }
  return summary;
}

async function finish(id: string, attempts: number, outcome: Outcome, now: Date) {
  const db = getDb();
  if (outcome.status === "RETRY") {
    const wait = BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)]!;
    await db.notificationDelivery.updateMany({
      where: { id, status: "PENDING" },
      data: { nextAttemptAt: new Date(now.getTime() + wait), failureCode: outcome.code },
    });
  } else {
    const status: DeliveryStatus = outcome.status;
    await db.notificationDelivery.updateMany({
      where: { id, status: "PENDING" },
      data: {
        status,
        deliveredAt: status === "SENT" ? now : null,
        failureCode: "code" in outcome ? outcome.code : null,
        providerMessageId:
          "providerMessageId" in outcome ? (outcome.providerMessageId ?? null) : null,
      },
    });
  }
  log.info("notifications.delivery", {
    deliveryId: id,
    status: outcome.status,
    ...("code" in outcome && { code: outcome.code }),
  });
}

async function attempt(id: string, now: Date, deps: DeliveryDeps): Promise<Outcome> {
  const db = getDb();
  const delivery = await db.notificationDelivery.findUnique({
    where: { id },
    select: {
      channel: true,
      notification: {
        select: {
          id: true,
          type: true,
          userId: true,
          readAt: true,
          user: { select: { status: true, email: true, emailVerifiedAt: true } },
        },
      },
    },
  });
  if (!delivery) return { status: "SKIPPED", code: "gone" };
  const n = delivery.notification;
  if (n.readAt) return { status: "SKIPPED", code: "already-read" };
  if (n.user.status !== "ACTIVE") return { status: "SKIPPED", code: "account-inactive" };
  const prefs = await getPreferences(n.userId);
  if (!topicEnabled(prefs, n.type)) return { status: "SKIPPED", code: "preference-off" };

  if (delivery.channel === "EMAIL") {
    if (!prefs.email) return { status: "SKIPPED", code: "preference-off" };
    // Phase 12: email goes only to a confirmed address (it may have changed since it was queued).
    if (!n.user.emailVerifiedAt) return { status: "SKIPPED", code: "email-not-verified" };
    const transport = deps.email !== undefined ? deps.email : getEmailTransport();
    if (!transport) return { status: "SKIPPED", code: "email-not-configured" };
    const origin = getServerEnv().APP_ORIGIN ?? "http://localhost:3000";
    const result = await transport.send({
      to: n.user.email,
      ...composeEmail(n.type, n.id, origin),
      idempotencyKey: id,
    });
    if (result.ok) return { status: "SENT", providerMessageId: result.providerMessageId };
    return result.retry
      ? { status: "RETRY", code: result.code }
      : { status: "FAILED", code: result.code };
  }

  const vapid = deps.vapid !== undefined ? deps.vapid : getVapidConfig();
  if (!vapid) return { status: "SKIPPED", code: "push-not-configured" };
  const devices = await db.pushSubscription.findMany({
    where: { userId: n.userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true, failureCount: true },
  });
  if (devices.length === 0) return { status: "SKIPPED", code: "no-device" };
  const { title, body } = NOTIFICATION_CATALOG[n.type].generic;
  // Minimal and generic: what kind of thing happened and where to open it. No names, no text.
  const payload = { title, body, url: `/notifications/${n.id}`, tag: n.id };
  let sent = 0;
  let retryable = 0;
  for (const device of devices) {
    const result = await sendPush(device, payload, vapid, {
      ttlSeconds: PUSH_TTL_SECONDS,
      // The push service replaces an undelivered copy of the same notification (a retry).
      topic: n.id.replaceAll("-", ""),
      fetchImpl: deps.fetchImpl,
    });
    if (result.ok) {
      sent += 1;
      await db.pushSubscription.updateMany({
        where: { id: device.id },
        data: { lastUsedAt: now, failureCount: 0 },
      });
    } else if (result.gone || device.failureCount + 1 >= MAX_DEVICE_FAILURES) {
      // Expired, unsubscribed or persistently broken: forget this browser.
      await db.pushSubscription.deleteMany({ where: { id: device.id } });
      log.info("notifications.push_device_removed", { code: result.code });
    } else {
      if (result.retry) retryable += 1;
      await db.pushSubscription.updateMany({
        where: { id: device.id },
        data: { failureCount: { increment: 1 } },
      });
    }
  }
  if (sent > 0) return { status: "SENT" };
  if (retryable > 0) return { status: "RETRY", code: "push-service-unavailable" };
  return { status: "FAILED", code: "no-working-device" };
}

/* ───────────────────────────── Scheduling ───────────────────────────── */

const state = ((
  globalThis as unknown as {
    __roomsharingDelivery?: {
      running: boolean;
      again: boolean;
      timer: ReturnType<typeof setInterval> | null;
    };
  }
).__roomsharingDelivery ??= { running: false, again: false, timer: null });

function workerEnabled(): boolean {
  if (process.env.NODE_ENV === "test") return false;
  try {
    return getServerEnv().NOTIFICATION_WORKER === "on";
  } catch {
    return false;
  }
}

/** Runs the worker soon (coalesced: one run at a time, and one more if asked meanwhile). */
export function kickDeliveryWorker(): void {
  if (!workerEnabled()) return;
  if (state.running) {
    state.again = true;
    return;
  }
  state.running = true;
  void (async () => {
    try {
      do {
        state.again = false;
        const summary = await processDueDeliveries();
        // A full batch means more may be due.
        if (summary.claimed >= BATCH_SIZE) state.again = true;
      } while (state.again);
    } catch {
      log.warn("notifications.worker_failed", {});
    } finally {
      state.running = false;
    }
  })();
}

/** Starts the periodic run (once per process). Called from src/instrumentation.ts. */
export function startDeliveryWorker(intervalMs = 10_000): void {
  if (!workerEnabled() || state.timer) return;
  state.timer = setInterval(kickDeliveryWorker, intervalMs);
  state.timer.unref?.();
  kickDeliveryWorker();
  log.info("notifications.worker_started", {});
}
