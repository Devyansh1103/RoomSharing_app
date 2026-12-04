import "server-only";
import type { NextRequest } from "next/server";
import type { ApiAuth } from "@/server/auth/guard";
import { limiters, type FixedWindowLimiter } from "@/server/auth/rate-limit";
import { getServerEnv } from "@/server/env";
import { errors, jsonError } from "@/server/http/responses";

/** Responses and rate limits shared by the verification routes (Phase 12). */

type SignedIn = Extract<ApiAuth, { ok: true }>;

function limit(limiter: FixedWindowLimiter, key: string, message: string): Response | null {
  const result = limiter.hit(key);
  return result.allowed ? null : errors.rateLimited(result.retryAfterSeconds, message);
}

const TOO_MANY = "You've tried this a lot in a short time. Please wait a little and try again.";

export const limitVerificationReads = (auth: SignedIn) =>
  limit(limiters.verificationReadsPerUser, auth.user.id, TOO_MANY);
export const limitEmailRequests = (auth: SignedIn) =>
  limit(
    limiters.emailVerificationRequestsPerUser,
    auth.user.id,
    "We've sent several emails already. Check your inbox (and spam folder), or try again in an hour.",
  );
export const limitEmailConfirms = (ip: string) =>
  limit(limiters.emailVerificationConfirmsPerIp, ip, TOO_MANY);
export const limitPhoneRequests = (auth: SignedIn) =>
  limit(
    limiters.phoneCodeRequestsPerUser,
    auth.user.id,
    "We've sent several codes already. Please try again in an hour.",
  );
export const limitPhoneChecks = (auth: SignedIn) =>
  limit(limiters.phoneCodeChecksPerUser, auth.user.id, TOO_MANY);
export const limitIdentityActions = (auth: SignedIn) =>
  limit(limiters.identityActionsPerUser, auth.user.id, "Please try again tomorrow.");
export const limitListingVerificationActions = (auth: SignedIn) =>
  limit(limiters.listingVerificationActionsPerUser, auth.user.id, TOO_MANY);
export const limitReviewerActions = (auth: SignedIn) =>
  limit(limiters.reviewerActionsPerUser, auth.user.id, TOO_MANY);
export const limitWebhooks = (ip: string) =>
  limit(limiters.verificationWebhooksPerIp, ip, TOO_MANY);

/** The app's own origin, for links in emails and provider return URLs (never a Host header in production). */
export const appOrigin = (request: NextRequest) =>
  getServerEnv().APP_ORIGIN ?? request.nextUrl.origin;

export const verificationErrors = {
  emailAlreadyVerified: () =>
    jsonError(409, "EMAIL_ALREADY_VERIFIED", "Your email address is already confirmed."),
  emailUnavailable: () =>
    jsonError(
      409,
      "EMAIL_UNAVAILABLE",
      "We can't send emails yet, so email confirmation isn't available. Please check back later.",
    ),
  sendFailed: () =>
    jsonError(
      503,
      "SERVICE_UNAVAILABLE",
      "We couldn't send that just now. Please try again in a few minutes.",
      { headers: { "Retry-After": "60" } },
    ),
  linkInvalid: () =>
    jsonError(
      400,
      "VERIFICATION_LINK_INVALID",
      "This link isn't valid any more. It may have expired or already been used. You can ask for a new one in Settings.",
    ),
  phoneUnavailable: () =>
    jsonError(
      409,
      "PHONE_UNAVAILABLE",
      "We can't send text messages yet, so phone verification isn't available. Please check back later.",
    ),
  phoneAlreadyVerified: () =>
    jsonError(
      409,
      "PHONE_ALREADY_VERIFIED",
      "Your phone number is already confirmed. Remove it first to confirm a different one.",
    ),
  resendTooSoon: (retryAfterSeconds: number) =>
    jsonError(
      429,
      "RESEND_TOO_SOON",
      `Please wait ${retryAfterSeconds} seconds before asking for another code.`,
      { headers: { "Retry-After": String(retryAfterSeconds) } },
    ),
  numberLimit: () =>
    jsonError(
      429,
      "RATE_LIMITED",
      "This number has had several codes today. Please try again tomorrow.",
      { headers: { "Retry-After": "3600" } },
    ),
  noCodePending: () =>
    jsonError(409, "NO_CODE_PENDING", "There's no code waiting. Ask for a new code first."),
  codeExpired: () => jsonError(410, "CODE_EXPIRED", "That code has expired. Ask for a new one."),
  codeInvalid: (attemptsLeft: number) =>
    jsonError(
      400,
      "CODE_INVALID",
      attemptsLeft === 1
        ? "That code isn't right. You have 1 try left."
        : `That code isn't right. You have ${attemptsLeft} tries left.`,
      { fieldErrors: { code: "That code isn't right." } },
    ),
  codeLocked: () =>
    jsonError(409, "CODE_INVALID", "Too many wrong codes. Ask for a new code to try again."),
  phoneInUse: () =>
    jsonError(
      409,
      "PHONE_IN_USE",
      "This number is already confirmed on another account, so it can't be used here.",
    ),
  identityUnavailable: () =>
    jsonError(
      409,
      "IDENTITY_UNAVAILABLE",
      "Identity checks aren't available yet. We'll let you know when they are.",
    ),
  identityProviderError: () =>
    jsonError(
      503,
      "SERVICE_UNAVAILABLE",
      "We couldn't reach the verification provider. Please try again later.",
      { headers: { "Retry-After": "60" } },
    ),
  alreadyVerified: () =>
    jsonError(409, "VERIFICATION_INVALID_TRANSITION", "This check is already complete."),
  inProgress: () =>
    jsonError(
      409,
      "VERIFICATION_INVALID_TRANSITION",
      "This check is being reviewed. You'll be told the result.",
    ),
  nothingToCancel: () =>
    jsonError(409, "VERIFICATION_INVALID_TRANSITION", "There's nothing to cancel."),
  invalidTransition: () =>
    jsonError(
      409,
      "VERIFICATION_INVALID_TRANSITION",
      "This check has changed since you loaded the page. Reload and try again.",
    ),
  notFound: () => jsonError(404, "VERIFICATION_NOT_FOUND", "This isn't available."),
  listingNotFound: () => jsonError(404, "LISTING_NOT_FOUND", "This listing isn't available."),
  notEligible: (reason: string) =>
    jsonError(
      409,
      "VERIFICATION_NOT_ELIGIBLE",
      reason === "listing-not-live"
        ? "Only a live listing can be reviewed. Publish it first."
        : reason === "email-not-verified"
          ? "Confirm your email address first, then ask for a review."
          : reason === "in-progress"
            ? "A review is already in progress."
            : "This listing has already been reviewed.",
    ),
  ownListing: () => jsonError(403, "FORBIDDEN", "You can't review your own listing."),
  claimed: () =>
    jsonError(409, "VERIFICATION_INVALID_TRANSITION", "Another reviewer is working on this one."),
};
