import type { NextRequest, NextResponse } from "next/server";
import { fieldErrors, loginSchema } from "@/lib/auth/validation";
import { getRequestSessionToken, setSessionCookie } from "@/server/auth/cookies";
import { limiters } from "@/server/auth/rate-limit";
import { loginUser } from "@/server/auth/service";
import { invalidateSessionToken } from "@/server/auth/session";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, clientAddress, readJsonBody } from "@/server/http/request";
import { errors, jsonError, jsonOk } from "@/server/http/responses";

const INVALID_CREDENTIALS = "The email or password is incorrect.";
const TOO_MANY = "Too many sign-in attempts. Please wait a few minutes and try again.";

/** POST /api/auth/login — verify credentials and start a session. See docs/phase-2/api.md. */
export const POST = apiRoute("auth.login", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;

  const ipLimit = limiters.loginAttemptsPerIp.hit(clientAddress(request));
  if (!ipLimit.allowed) return errors.rateLimited(ipLimit.retryAfterSeconds, TOO_MANY);

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = loginSchema.safeParse(body.body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", {
      fieldErrors: fieldErrors(parsed.error),
    });
  }

  // Checked before verifying the password, so a locked-out account costs no hashing work
  // and the attacker learns nothing new. The same response is used for every account.
  const emailKey = parsed.data.email;
  const emailLimit = limiters.loginFailuresPerEmail.check(emailKey);
  if (!emailLimit.allowed) return errors.rateLimited(emailLimit.retryAfterSeconds, TOO_MANY);

  const result = await loginUser(parsed.data);

  if (!result.ok) {
    if (result.reason === "invalid-credentials") {
      limiters.loginFailuresPerEmail.hit(emailKey);
      return jsonError(401, "INVALID_CREDENTIALS", INVALID_CREDENTIALS);
    }
    if (result.reason === "SUSPENDED") {
      return jsonError(
        403,
        "ACCOUNT_SUSPENDED",
        "This account is suspended. Contact support if you think this is a mistake.",
      );
    }
    return jsonError(
      403,
      "ACCOUNT_DEACTIVATED",
      "This account has been deactivated. Contact support to restore it.",
    );
  }

  limiters.loginFailuresPerEmail.reset(emailKey);

  // Rotate: end whatever session this browser had before (e.g. another account).
  await invalidateSessionToken(getRequestSessionToken(request));

  const response = jsonOk({ user: result.user }) as NextResponse;
  setSessionCookie(response, result.session.token, result.session.expiresAt);
  return response;
});
