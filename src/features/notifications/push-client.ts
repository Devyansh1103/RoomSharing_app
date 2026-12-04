"use client";

import { deleteJson, postJson } from "@/features/auth/api-client";

/**
 * Browser side of Web Push (Phase 11). Nothing here runs on page load except reading the current
 * state: the permission prompt and the service worker registration happen only inside
 * `enablePush`, which the Settings page calls from a click on "Turn on".
 */

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function pushPermission(): NotificationPermission | "unsupported" {
  return pushSupported() ? Notification.permission : "unsupported";
}

/** This browser's current subscription for this site, if it has one. Never prompts. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration ? registration.pushManager.getSubscription() : null;
}

/** Whether this browser's subscription is registered for the signed-in account. */
export async function isRegisteredHere(): Promise<boolean> {
  const subscription = await currentSubscription();
  if (!subscription) return false;
  const result = await postJson<{ registered: boolean }>(
    "/api/notifications/push-subscriptions/check",
    { endpoint: subscription.endpoint },
  );
  return result.ok && result.data.registered;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const view = new Uint8Array(a);
  return view.every((value, i) => value === b[i]);
}

export type EnableResult =
  | { ok: true; devices: number }
  | { ok: false; reason: "denied" | "dismissed" | "unsupported" | "failed"; message: string };

/**
 * Asks for permission (the browser's own prompt — only ever from a click), registers the service
 * worker, subscribes with the server's public key and registers the subscription for this account.
 */
export async function enablePush(publicKey: string): Promise<EnableResult> {
  if (!pushSupported()) {
    return {
      ok: false,
      reason: "unsupported",
      message: "This browser doesn't support notifications.",
    };
  }
  const permission = await Notification.requestPermission();
  if (permission === "denied") {
    return {
      ok: false,
      reason: "denied",
      message:
        "Notifications are blocked for this site. You can allow them in your browser's site settings.",
    };
  }
  if (permission !== "granted") {
    return { ok: false, reason: "dismissed", message: "Notifications weren't turned on." };
  }
  try {
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const key = keyBytes(publicKey);
    let subscription = await registration.pushManager.getSubscription();
    // Subscribed with an older server key: start again with the current one.
    if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    const result = await postJson<{ devices: number }>(
      "/api/notifications/push-subscriptions",
      subscription.toJSON(),
    );
    if (!result.ok) return { ok: false, reason: "failed", message: result.message };
    return { ok: true, devices: result.data.devices };
  } catch {
    return {
      ok: false,
      reason: "failed",
      message: "This browser couldn't turn notifications on. Try again, or use another browser.",
    };
  }
}

/** Stops push here: removes the registration for this account, then unsubscribes the browser. */
export async function disablePush(): Promise<{ ok: boolean; devices?: number; message?: string }> {
  const subscription = await currentSubscription();
  if (!subscription) return { ok: true };
  const result = await deleteJson<{ devices: number }>("/api/notifications/push-subscriptions", {
    endpoint: subscription.endpoint,
  });
  if (!result.ok) return { ok: false, message: result.message };
  await subscription.unsubscribe().catch(() => {});
  return { ok: true, devices: result.data.devices };
}

/** Stops push in every browser this account turned it on in. */
export async function disablePushEverywhere(): Promise<{
  ok: boolean;
  devices?: number;
  message?: string;
}> {
  const result = await deleteJson<{ devices: number }>("/api/notifications/push-subscriptions", {
    all: true,
  });
  if (!result.ok) return { ok: false, message: result.message };
  const subscription = await currentSubscription();
  await subscription?.unsubscribe().catch(() => {});
  return { ok: true, devices: 0 };
}
