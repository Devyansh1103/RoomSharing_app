import "server-only";
import type { ApiAuth } from "@/server/auth/guard";
import { limiters } from "@/server/auth/rate-limit";
import { errors, jsonError } from "@/server/http/responses";

type SignedIn = Extract<ApiAuth, { ok: true }>;

/** Same response for "doesn't exist", "not yours" and "no longer active": ids can't be probed. */
export const matchNotFound = () =>
  jsonError(404, "MATCH_NOT_FOUND", "This match isn't available any more.");

export const noProfileForMatches = () =>
  jsonError(404, "PROFILE_NOT_FOUND", "Create your profile first to see your matches.");

export function limitMatchReads(auth: SignedIn): Response | null {
  const limit = limiters.matchReadsPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've opened your matches a lot in a short time. Please try again later.",
      );
}

export function limitUnmatches(auth: SignedIn): Response | null {
  const limit = limiters.unmatchesPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've unmatched a lot of people in a short time. Please try again later.",
      );
}

/** `limit` query parameter: an integer 1–50, or absent. */
export function parseLimit(raw: string | null): number | null | "invalid" {
  if (raw === null || raw === "") return null;
  if (!/^\d{1,3}$/.test(raw)) return "invalid";
  const n = Number(raw);
  return n >= 1 && n <= 50 ? n : "invalid";
}
