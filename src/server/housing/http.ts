import "server-only";
import type { z } from "zod";
import { lifestyleFieldErrors } from "@/lib/lifestyle/validation";
import { jsonError } from "@/server/http/responses";
import type { HousingWriteError } from "./service";

/** Same field-error shape as lifestyle: { "answers.<key>": message }. */
export const housingFieldErrors = (error: z.ZodError) => lifestyleFieldErrors(error);

export function housingErrorResponse(error: HousingWriteError) {
  switch (error.code) {
    case "no-profile":
      return noProfile();
    case "not-found":
      return housingNotFound();
    case "exists":
      return jsonError(
        409,
        "HOUSING_EXISTS",
        "You've already set your housing preferences. You can edit them instead.",
      );
    case "invalid":
      return jsonError(400, "VALIDATION_ERROR", "Some answers don't apply to your situation.", {
        fieldErrors: error.fieldErrors,
      });
    case "conflict":
      return Response.json(
        {
          error: {
            code: "HOUSING_VERSION_CONFLICT",
            message:
              "Your preferences were changed somewhere else (another tab or device). Review the latest version and try again.",
          },
          housing: error.current,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
  }
}

export function noProfile() {
  return jsonError(
    404,
    "PROFILE_NOT_FOUND",
    "Create your profile first, then add housing preferences.",
  );
}

export function housingNotFound() {
  return jsonError(404, "HOUSING_NOT_FOUND", "You haven't set your housing preferences yet.");
}

export function housingValidationError(error: z.ZodError) {
  return jsonError(400, "VALIDATION_ERROR", "Please check the highlighted answers.", {
    fieldErrors: housingFieldErrors(error),
  });
}
