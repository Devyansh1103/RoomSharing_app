import type { NextRequest, NextResponse } from "next/server";
import { fieldErrors, registerSchema } from "@/lib/auth/validation";
import { setSessionCookie } from "@/server/auth/cookies";
import { limiters } from "@/server/auth/rate-limit";
import { registerUser } from "@/server/auth/service";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, clientAddress, readJsonBody } from "@/server/http/request";
import { errors, jsonError, jsonOk } from "@/server/http/responses";

/** POST /api/auth/register — create an account and sign it in. See docs/phase-2/api.md. */
export const POST = apiRoute("auth.register", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;

  const ipLimit = limiters.registrationsPerIp.hit(clientAddress(request));
  if (!ipLimit.allowed) {
    return errors.rateLimited(
      ipLimit.retryAfterSeconds,
      "Too many sign-up attempts from your network. Please try again later.",
    );
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = registerSchema.safeParse(body.body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fieldErrors: fieldErrors(parsed.error),
    });
  }

  const result = await registerUser(parsed.data);
  if (!result.ok) {
    // Revealing that an email is registered is unavoidable for immediate sign-up without
    // an email channel; the per-IP limit above bounds enumeration (see security.md).
    return jsonError(
      409,
      "EMAIL_TAKEN",
      "An account with this email already exists. Try signing in instead.",
      {
        fieldErrors: { email: "An account with this email already exists." },
      },
    );
  }

  const response = jsonOk({ user: result.user }, { status: 201 }) as NextResponse;
  setSessionCookie(response, result.session.token, result.session.expiresAt);
  return response;
});
