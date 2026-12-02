import "server-only";
import type { z } from "zod";
import { lifestyleFieldErrors } from "@/lib/lifestyle/validation";
import { jsonError } from "@/server/http/responses";
import type { LifestyleWriteError } from "./service";

export function lifestyleErrorResponse(error: LifestyleWriteError) {
  switch (error.code) {
    case "no-profile":
      return noProfile();
    case "not-found":
      return lifestyleNotFound();
    case "exists":
      return jsonError(
        409,
        "LIFESTYLE_EXISTS",
        "You've already answered the lifestyle questions. You can edit your answers instead.",
      );
    case "conflict":
      return Response.json(
        {
          error: {
            code: "LIFESTYLE_VERSION_CONFLICT",
            message:
              "Your answers were changed somewhere else (another tab or device). Review the latest version and try again.",
          },
          lifestyle: error.current,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
  }
}

export function noProfile() {
  return jsonError(
    404,
    "PROFILE_NOT_FOUND",
    "Create your profile first, then answer the lifestyle questions.",
  );
}

export function lifestyleNotFound() {
  return jsonError(404, "LIFESTYLE_NOT_FOUND", "You haven't answered the lifestyle questions yet.");
}

export function lifestyleValidationError(error: z.ZodError) {
  return jsonError(400, "VALIDATION_ERROR", "Please check the highlighted answers.", {
    fieldErrors: lifestyleFieldErrors(error),
  });
}
