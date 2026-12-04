import { z } from "zod";

/**
 * Request bodies for the notification API (Phase 11). The recipient is always the signed-in
 * account; no body names a user.
 */

/** PATCH /api/notifications/preferences: any of the switches, at least one. */
export const preferencesPatchSchema = z
  .strictObject({
    matches: z.boolean({ error: "Choose on or off." }).optional(),
    messages: z.boolean({ error: "Choose on or off." }).optional(),
    inquiries: z.boolean({ error: "Choose on or off." }).optional(),
    listings: z.boolean({ error: "Choose on or off." }).optional(),
    email: z.boolean({ error: "Choose on or off." }).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Change at least one setting.",
    path: ["preferences"],
  });

export type PreferencesPatch = z.infer<typeof preferencesPatchSchema>;

/**
 * Push services the server will send to. A subscription's endpoint is a URL the browser gives us,
 * and the server later sends requests to it, so anything else is refused (no requests to internal
 * hosts or arbitrary sites). Covers Chrome/Android (FCM), Firefox (Mozilla autopush), Safari
 * (Apple) and Edge (Windows Push Notification Services).
 */
export const PUSH_SERVICE_HOSTS = {
  exact: ["fcm.googleapis.com", "updates.push.services.mozilla.com"],
  suffixes: [".push.apple.com", ".notify.windows.com"],
} as const;

export function isAllowedPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return (
    (PUSH_SERVICE_HOSTS.exact as readonly string[]).includes(host) ||
    PUSH_SERVICE_HOSTS.suffixes.some(
      (suffix) => host.endsWith(suffix) && host.length > suffix.length,
    )
  );
}

const endpoint = z
  .string({ error: "Missing push endpoint." })
  .max(1024, { error: "This push endpoint isn't supported." })
  .refine(isAllowedPushEndpoint, { error: "This push service isn't supported." });

/** base64url without padding (browsers send this); optional "=" padding tolerated. */
const base64url = (bytes: number, label: string) => {
  const chars = Math.ceil((bytes * 4) / 3);
  return z
    .string({ error: `Missing ${label}.` })
    .regex(new RegExp(`^[A-Za-z0-9_-]{${chars}}={0,2}$`), { error: `Invalid ${label}.` });
};

/**
 * POST /api/notifications/push-subscriptions: `PushSubscription.toJSON()` from the browser.
 * p256dh is an uncompressed P-256 public key (65 bytes); auth is a 16-byte secret.
 */
export const pushSubscriptionSchema = z.strictObject({
  endpoint,
  expirationTime: z.number().nullable().optional(),
  keys: z.strictObject({
    p256dh: base64url(65, "encryption key"),
    auth: base64url(16, "authentication secret"),
  }),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

/** POST /api/notifications/push-subscriptions/check: one browser. */
export const pushEndpointOnlySchema = z.strictObject({ endpoint });

/** DELETE /api/notifications/push-subscriptions: one browser, or all of them. */
export const pushEndpointSchema = z.union([
  pushEndpointOnlySchema,
  z.strictObject({ all: z.literal(true) }),
]);
