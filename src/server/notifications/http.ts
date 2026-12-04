import "server-only";
import type { ApiAuth } from "@/server/auth/guard";
import { limiters, type FixedWindowLimiter } from "@/server/auth/rate-limit";
import { errors, jsonError } from "@/server/http/responses";

type SignedIn = Extract<ApiAuth, { ok: true }>;

/** Same response for "doesn't exist", "not yours" and "not a valid id": ids can't be probed. */
export const notificationNotFound = () =>
  jsonError(404, "NOTIFICATION_NOT_FOUND", "This notification isn't available.");

export const badNotificationCursor = () =>
  jsonError(
    400,
    "VALIDATION_ERROR",
    "This page of notifications has expired. Reload to start again.",
    { fieldErrors: { cursor: "Invalid cursor." } },
  );

export const emailUnavailable = () =>
  jsonError(
    409,
    "EMAIL_UNAVAILABLE",
    "Email notifications aren't available yet. You'll still see everything here in the app.",
  );

export const emailNotVerified = () =>
  jsonError(
    409,
    "EMAIL_NOT_VERIFIED",
    "Confirm your email address first, then you can turn on email notifications.",
  );

export const pushUnavailable = () =>
  jsonError(409, "PUSH_UNAVAILABLE", "Browser notifications aren't available yet.");

function limit(limiter: FixedWindowLimiter, auth: SignedIn, message: string): Response | null {
  const result = limiter.hit(auth.user.id);
  return result.allowed ? null : errors.rateLimited(result.retryAfterSeconds, message);
}

export const limitNotificationReads = (auth: SignedIn) =>
  limit(
    limiters.notificationReadsPerUser,
    auth,
    "You've checked your notifications a lot in a short time. Please try again later.",
  );

export const limitNotificationWrites = (auth: SignedIn) =>
  limit(
    limiters.notificationWritesPerUser,
    auth,
    "You've made a lot of changes in a short time. Please try again later.",
  );

export const limitPushChanges = (auth: SignedIn) =>
  limit(
    limiters.pushSubscriptionChangesPerUser,
    auth,
    "You've changed browser notifications a lot in a short time. Please try again later.",
  );
