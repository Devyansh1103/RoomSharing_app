import type { NextRequest } from "next/server";
import { PHOTO_LIMITS } from "@/lib/profile/catalog";
import { requireApiUser } from "@/server/auth/guard";
import { limiters } from "@/server/auth/rate-limit";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { errors, jsonError, jsonOk } from "@/server/http/responses";
import { readUpload } from "@/server/http/upload";
import { processProfileImage } from "@/server/media/image";
import { profileNotFound } from "@/server/profile/http";
import { removeMainPhoto, setMainPhoto } from "@/server/profile/photos";

const MAX_MB = PHOTO_LIMITS.maxUploadBytes / (1024 * 1024);

/**
 * PUT /api/profile/me/photo — upload or replace the main profile photo.
 * Body: the raw image bytes with Content-Type image/jpeg, image/png or image/webp
 * (no multipart; PUT plus a non-form content type always needs a CORS preflight).
 */
export const PUT = apiRoute("profile.photo.put", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const limit = limiters.photoUploadsPerUser.hit(auth.user.id);
  if (!limit.allowed) {
    return errors.rateLimited(
      limit.retryAfterSeconds,
      "You've uploaded a lot of photos recently. Please try again later.",
    );
  }

  const upload = await readUpload(request, {
    maxBytes: PHOTO_LIMITS.maxUploadBytes,
    acceptedTypes: PHOTO_LIMITS.acceptedTypes,
  });
  if (!upload.ok) {
    if (upload.reason === "too-large") {
      return jsonError(413, "PAYLOAD_TOO_LARGE", `Choose an image smaller than ${MAX_MB} MB.`);
    }
    if (upload.reason === "unsupported-type") {
      return jsonError(415, "UNSUPPORTED_MEDIA_TYPE", "Use a JPEG, PNG or WebP image.");
    }
    return jsonError(422, "INVALID_IMAGE", "The file was empty. Choose an image to upload.");
  }

  const image = await processProfileImage(upload.data);
  if (!image.ok) {
    if (image.problem.code === "unsupported-type") {
      return jsonError(415, "UNSUPPORTED_MEDIA_TYPE", image.problem.message);
    }
    return jsonError(422, "INVALID_IMAGE", image.problem.message);
  }

  const result = await setMainPhoto(auth.user.id, image);
  if (!result.ok) {
    if (result.code === "no-profile") return profileNotFound();
    return jsonError(409, "PROFILE_VERSION_CONFLICT", "Another upload finished first. Try again.");
  }
  return auth.finalize(jsonOk({ photo: result.photo }));
});

/** DELETE /api/profile/me/photo — remove the main photo. Idempotent. */
export const DELETE = apiRoute("profile.photo.delete", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const result = await removeMainPhoto(auth.user.id);
  if (!result.ok) return profileNotFound();
  return auth.finalize(jsonOk({ removed: result.removed }));
});
