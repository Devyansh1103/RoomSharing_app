import "server-only";
import { ACTION_LABELS } from "@/lib/inquiries/lifecycle";
import { INQUIRY_LIMITS } from "@/lib/inquiries/validation";
import type { ApiAuth } from "@/server/auth/guard";
import { limiters } from "@/server/auth/rate-limit";
import { errors, jsonError } from "@/server/http/responses";
import type { ActionError, CreateError } from "./service";

type SignedIn = Extract<ApiAuth, { ok: true }>;

/** Same response for "doesn't exist", "not yours" and "not a valid id": ids can't be probed. */
export const inquiryNotFound = () =>
  jsonError(404, "INQUIRY_NOT_FOUND", "This inquiry isn't available.");

export const badInquiryCursor = () =>
  jsonError(400, "VALIDATION_ERROR", "This page of inquiries has expired. Reload to start again.", {
    fieldErrors: { cursor: "Invalid cursor." },
  });

export function limitInquiryCreates(auth: SignedIn): Response | null {
  const limit = limiters.inquiryCreatesPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've sent a lot of inquiries in a short time. Please try again later.",
      );
}

export function limitInquiryActions(auth: SignedIn): Response | null {
  const limit = limiters.inquiryActionsPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've made a lot of changes in a short time. Please try again later.",
      );
}

export function limitInquiryReads(auth: SignedIn): Response | null {
  const limit = limiters.inquiryReadsPerUser.hit(auth.user.id);
  return limit.allowed
    ? null
    : errors.rateLimited(
        limit.retryAfterSeconds,
        "You've opened your inquiries a lot in a short time. Please try again later.",
      );
}

export function createErrorResponse(error: CreateError): Response {
  switch (error.code) {
    case "no-profile":
      return jsonError(
        404,
        "PROFILE_NOT_FOUND",
        "Create your profile first, so the provider can see who's asking.",
      );
    case "profile-hidden":
      return jsonError(
        422,
        "PROFILE_HIDDEN",
        "Your profile is hidden, so the provider couldn't see who's asking. Set it to Limited or Discoverable first.",
      );
    case "listing-not-found":
      return jsonError(404, "LISTING_NOT_FOUND", "This listing isn't taking inquiries.");
    case "own-listing":
      return jsonError(422, "CANNOT_INQUIRE_OWN_LISTING", "This is your own listing.");
    case "exists":
      // The id is the caller's own inquiry, so returning it reveals nothing new.
      return Response.json(
        {
          error: {
            code: "INQUIRY_EXISTS",
            message: "You've already asked about this room. You can follow it in Sent inquiries.",
          },
          inquiryId: error.inquiryId,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    case "declined":
      return jsonError(
        409,
        "INQUIRY_NOT_ALLOWED",
        "The provider declined your earlier inquiry, so you can't send another about this listing.",
      );
    case "listing-limit":
      return jsonError(
        409,
        "INQUIRY_NOT_ALLOWED",
        `You've sent ${INQUIRY_LIMITS.perListingTotal} inquiries about this listing, which is the most allowed.`,
      );
    case "daily-limit":
      return errors.rateLimited(
        60 * 60,
        `You can send up to ${INQUIRY_LIMITS.perDay} inquiries a day. Please try again later.`,
      );
  }
}

export function actionErrorResponse(error: ActionError): Response {
  switch (error.code) {
    case "not-found":
      return inquiryNotFound();
    case "forbidden":
      return jsonError(
        403,
        "INQUIRY_ACTION_FORBIDDEN",
        error.action === "withdraw"
          ? "Only the person who sent an inquiry can withdraw it."
          : `Only the listing's provider can ${ACTION_LABELS[error.action].toLowerCase()} an inquiry.`,
      );
    case "invalid":
      return jsonError(
        409,
        "INQUIRY_INVALID_TRANSITION",
        "This inquiry can't be changed that way any more. Reload to see where it stands.",
      );
    case "listing-unavailable":
      return jsonError(
        409,
        "INQUIRY_INVALID_TRANSITION",
        "This listing isn't active, so the inquiry can't be accepted. You can still decline it.",
      );
    case "requester-unavailable":
      return jsonError(
        409,
        "INQUIRY_INVALID_TRANSITION",
        "This member's account isn't active, so the inquiry can't be accepted.",
      );
    case "conflict":
      return jsonError(
        409,
        "INQUIRY_INVALID_TRANSITION",
        "This inquiry was just changed. Reload to see where it stands.",
      );
  }
}
