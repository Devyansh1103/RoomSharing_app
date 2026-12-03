import "server-only";
import type { ApiAuth } from "@/server/auth/guard";
import { limiters } from "@/server/auth/rate-limit";
import { errors, jsonError } from "@/server/http/responses";
import type { ActionError } from "./roommates";
import { SAVED_LISTINGS_MAX, type SaveError } from "./listings";

type SignedIn = Extract<ApiAuth, { ok: true }>;

export function queryError(fieldErrors: Record<string, string>) {
  return jsonError(
    400,
    "VALIDATION_ERROR",
    "Some filters aren't valid. Check them and try again.",
    {
      fieldErrors,
    },
  );
}

export const badCursor = () =>
  jsonError(400, "VALIDATION_ERROR", "This page of results has expired. Reload to start again.", {
    fieldErrors: { cursor: "Invalid cursor." },
  });

export const noProfileForDiscovery = () =>
  jsonError(
    404,
    "PROFILE_NOT_FOUND",
    "Create your profile first — people you're interested in need to be able to see you too.",
  );

/** Counts one discovery read; returns a 429 response when over the limit. */
export function limitReads(auth: SignedIn): Response | null {
  const limit = limiters.discoveryReadsPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've browsed a lot in a short time. Please take a break and try again later.",
      );
}

export function limitRoommateActions(auth: SignedIn): Response | null {
  const limit = limiters.roommateActionsPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've made a lot of choices in a short time. Please try again later.",
      );
}

export function limitSavedChanges(auth: SignedIn): Response | null {
  const limit = limiters.savedListingChangesPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've saved and removed a lot of listings recently. Please try again later.",
      );
}

export function actionErrorResponse(error: ActionError) {
  switch (error.code) {
    case "no-profile":
      return noProfileForDiscovery();
    case "not-found":
      return jsonError(404, "NOT_FOUND", "This person isn't available in discovery.");
    case "self":
      return jsonError(422, "CANNOT_ACT_ON_SELF", "You can't like or pass on your own profile.");
    case "matched":
      return jsonError(
        409,
        "MATCH_EXISTS",
        "You're matched with this person. To change that, unmatch from your matches.",
      );
  }
}

export function saveErrorResponse(error: SaveError) {
  switch (error.code) {
    case "not-found":
      return jsonError(404, "LISTING_NOT_FOUND", "This listing isn't available any more.");
    case "own-listing":
      return jsonError(422, "CANNOT_SAVE_OWN_LISTING", "This is your own listing.");
    case "limit":
      return jsonError(
        409,
        "SAVED_LIMIT_REACHED",
        `You can keep up to ${SAVED_LISTINGS_MAX} saved listings. Remove some first.`,
      );
  }
}
