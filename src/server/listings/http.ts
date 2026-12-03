import "server-only";
import type { NextRequest } from "next/server";
import type { z } from "zod";
import { LISTING_LIMITS, LISTING_PHOTO_LIMITS, type OwnerAction } from "@/lib/listings/catalog";
import type { OwnerListing } from "@/lib/listings/types";
import { listingFieldErrors, submitListingSchema } from "@/lib/listings/validation";
import { requireApiUser } from "@/server/auth/guard";
import { limiters } from "@/server/auth/rate-limit";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { errors, jsonError, jsonOk } from "@/server/http/responses";
import type { PhotoError } from "./photos";
import { applyOwnerAction, type ListingWriteError } from "./service";

/** Error body that also carries the current listing, so the client can refresh its state. */
function withListing(status: number, code: string, message: string, current: OwnerListing) {
  return Response.json(
    { error: { code, message }, listing: current },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export function listingNotFound() {
  return jsonError(404, "LISTING_NOT_FOUND", "We couldn't find that listing.");
}

export function noProfileForListing() {
  return jsonError(404, "PROFILE_NOT_FOUND", "Create your profile first, then add a listing.");
}

export function listingValidationError(error: z.ZodError) {
  return jsonError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", {
    fieldErrors: listingFieldErrors(error),
  });
}

export function listingErrorResponse(error: ListingWriteError | PhotoError) {
  switch (error.code) {
    case "no-profile":
      return noProfileForListing();
    case "not-found":
      return listingNotFound();
    case "photo-not-found":
      return jsonError(404, "NOT_FOUND", "We couldn't find that photo.");
    case "limit":
      return jsonError(
        409,
        "LISTING_LIMIT_REACHED",
        `You can have up to ${LISTING_LIMITS.openListingsMax} listings that aren't archived. Archive one first.`,
      );
    case "invalid":
      return jsonError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", {
        fieldErrors: error.fieldErrors,
      });
    case "incomplete":
      return jsonError(
        422,
        "LISTING_INCOMPLETE",
        "A few things need finishing before this listing can be reviewed.",
        { fieldErrors: error.fieldErrors },
      );
    case "not-editable":
      return withListing(
        409,
        "LISTING_NOT_EDITABLE",
        error.current.status === "PENDING_REVIEW"
          ? "This listing is being reviewed. Withdraw it from review to make changes."
          : "Archived listings can't be changed. Move it back to drafts first.",
        error.current,
      );
    case "review-ack-required":
      return withListing(
        409,
        "LISTING_REVIEW_ACK_REQUIRED",
        "Saving changes to a live listing sends it back for review, and it's hidden until it's approved. Confirm to continue.",
        error.current,
      );
    case "conflict":
      return withListing(
        409,
        "LISTING_VERSION_CONFLICT",
        "This listing was changed somewhere else (another tab or device). Review the latest version and try again.",
        error.current,
      );
    case "invalid-transition":
      return withListing(
        409,
        "LISTING_INVALID_TRANSITION",
        "That isn't possible for this listing right now. Its status may have changed.",
        error.current,
      );
    case "not-deletable":
      return withListing(
        409,
        "LISTING_NOT_DELETABLE",
        "Only drafts that were never submitted can be deleted. Archive this listing instead.",
        error.current,
      );
    case "last-photo":
      return jsonError(
        409,
        "LISTING_NOT_EDITABLE",
        "A live listing needs at least one photo. Add another before removing this one.",
      );
    case "bad-order":
      return jsonError(
        400,
        "VALIDATION_ERROR",
        "The photo order didn't match this listing's photos.",
      );
    case "upload-race":
      return jsonError(
        409,
        "LISTING_VERSION_CONFLICT",
        "Another change finished first. Try again.",
      );
  }
}

/** Shared handler for the lifecycle action endpoints (POST /api/listings/:id/<action>). */
export function lifecycleRoute(action: OwnerAction) {
  return apiRoute(
    `listing.${action}`,
    async (request: NextRequest, ctx: { params: Promise<{ listingId: string }> }) => {
      const blocked = checkSameOrigin(request);
      if (blocked) return blocked;
      const auth = await requireApiUser(request);
      if (!auth.ok) return auth.response;
      if (action === "submit") {
        // KB §8: the provider confirms they may list this place (timestamped on submit).
        const body = await readJsonBody(request);
        if (!body.ok) return body.response;
        const parsed = submitListingSchema.safeParse(body.body);
        if (!parsed.success) return listingValidationError(parsed.error);
        const limit = limiters.listingSubmissionsPerUser.hit(auth.user.id);
        if (!limit.allowed) {
          return errors.rateLimited(
            limit.retryAfterSeconds,
            "You've submitted a lot of listings recently. Please try again later.",
          );
        }
      }
      const { listingId } = await ctx.params;
      const result = await applyOwnerAction(auth.user.id, listingId, action);
      if (!result.ok) return listingErrorResponse(result.error);
      return auth.finalize(jsonOk({ listing: result.listing }));
    },
  );
}

export const PHOTO_MAX_MB = LISTING_PHOTO_LIMITS.maxUploadBytes / (1024 * 1024);
