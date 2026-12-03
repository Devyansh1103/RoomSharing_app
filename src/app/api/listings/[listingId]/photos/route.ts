import type { NextRequest } from "next/server";
import { LISTING_PHOTO_LIMITS } from "@/lib/listings/catalog";
import { photoCategorySchema, photoOrderSchema } from "@/lib/listings/validation";
import { requireApiUser } from "@/server/auth/guard";
import { limiters } from "@/server/auth/rate-limit";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { errors, jsonError, jsonOk } from "@/server/http/responses";
import { readUpload } from "@/server/http/upload";
import { listingErrorResponse, listingValidationError, PHOTO_MAX_MB } from "@/server/listings/http";
import { addListingPhoto, reorderListingPhotos } from "@/server/listings/photos";
import { processImage } from "@/server/media/image";

type Ctx = RouteContext<"/api/listings/[listingId]/photos">;

/**
 * POST /api/listings/:listingId/photos?category=BEDROOM — add a photo.
 * Body: the raw image bytes with Content-Type image/jpeg, image/png or image/webp (no
 * multipart, so cross-site forms can't send it). The real format is checked from the bytes,
 * then the image is re-encoded with all metadata (incl. GPS) removed.
 */
export const POST = apiRoute("listing.photo.add", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const category = photoCategorySchema.safeParse(
    request.nextUrl.searchParams.get("category") ?? "OTHER",
  );
  if (!category.success) {
    return jsonError(400, "VALIDATION_ERROR", "Choose what the photo shows.", {
      fieldErrors: { category: "Choose what the photo shows." },
    });
  }

  const limit = limiters.listingPhotoUploadsPerUser.hit(auth.user.id);
  if (!limit.allowed) {
    return errors.rateLimited(
      limit.retryAfterSeconds,
      "You've uploaded a lot of photos recently. Please try again later.",
    );
  }

  const upload = await readUpload(request, {
    maxBytes: LISTING_PHOTO_LIMITS.maxUploadBytes,
    acceptedTypes: LISTING_PHOTO_LIMITS.acceptedTypes,
  });
  if (!upload.ok) {
    if (upload.reason === "too-large") {
      return jsonError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Choose an image smaller than ${PHOTO_MAX_MB} MB.`,
      );
    }
    if (upload.reason === "unsupported-type") {
      return jsonError(415, "UNSUPPORTED_MEDIA_TYPE", "Use a JPEG, PNG or WebP image.");
    }
    return jsonError(422, "INVALID_IMAGE", "The file was empty. Choose an image to upload.");
  }

  const image = await processImage(upload.data, {
    minDimension: LISTING_PHOTO_LIMITS.minDimension,
    maxStoredDimension: LISTING_PHOTO_LIMITS.maxStoredDimension,
    shapeMessage: "This image is too long and narrow. Use a regular photo of the space.",
  });
  if (!image.ok) {
    if (image.problem.code === "unsupported-type") {
      return jsonError(415, "UNSUPPORTED_MEDIA_TYPE", image.problem.message);
    }
    return jsonError(422, "INVALID_IMAGE", image.problem.message);
  }

  const { listingId } = await ctx.params;
  const result = await addListingPhoto(auth.user.id, listingId, image, category.data);
  if (!result.ok) {
    if (result.error.code === "limit") {
      return jsonError(
        409,
        "PHOTO_LIMIT_REACHED",
        `A listing can have up to ${LISTING_PHOTO_LIMITS.maxPhotos} photos. Remove one first.`,
      );
    }
    return listingErrorResponse(result.error);
  }
  return auth.finalize(
    jsonOk({ listing: result.listing, photoId: result.photoId }, { status: 201 }),
  );
});

/** PATCH /api/listings/:listingId/photos — reorder. Body: { order: [photoId, …] }; first = cover. */
export const PATCH = apiRoute("listing.photo.order", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = photoOrderSchema.safeParse(body.body);
  if (!parsed.success) return listingValidationError(parsed.error);
  const { listingId } = await ctx.params;
  const result = await reorderListingPhotos(auth.user.id, listingId, parsed.data.order);
  if (!result.ok) return listingErrorResponse(result.error);
  return auth.finalize(jsonOk({ listing: result.listing }));
});
