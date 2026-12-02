import "server-only";
import type { z } from "zod";
import { fieldErrors } from "@/lib/auth/validation";
import { jsonError } from "@/server/http/responses";
import type { ProfileWriteError } from "./service";

/** Maps profile service errors onto the shared API error envelope (docs/phase-3/api.md). */
export function profileErrorResponse(error: ProfileWriteError) {
  switch (error.code) {
    case "not-found":
      return profileNotFound();
    case "exists":
      return jsonError(
        409,
        "PROFILE_EXISTS",
        "You already have a profile. You can edit it from My profile.",
      );
    case "conflict":
      return Response.json(
        {
          error: {
            code: "PROFILE_VERSION_CONFLICT",
            message:
              "Your profile was changed somewhere else (another tab or device). Review the latest version and try again.",
          },
          profile: error.current,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    case "invalid-interests":
      return jsonError(400, "VALIDATION_ERROR", error.message, {
        fieldErrors: { interests: error.message },
      });
  }
}

export function profileNotFound() {
  return jsonError(404, "PROFILE_NOT_FOUND", "You haven't created a profile yet.");
}

export function validationError(error: z.ZodError) {
  return jsonError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", {
    fieldErrors: fieldErrors(error),
  });
}
