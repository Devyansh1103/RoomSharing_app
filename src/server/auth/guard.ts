import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { PublicUser } from "@/lib/auth/types";
import { errors } from "@/server/http/responses";
import {
  clearSessionCookie,
  getRequestSessionToken,
  hasSessionCookie,
  setSessionCookie,
} from "./cookies";
import { validateSessionToken } from "./session";
import { toPublicUser } from "./user-dto";

export type ApiAuth =
  | {
      ok: true;
      user: PublicUser;
      sessionId: string;
      finalize: (response: NextResponse) => NextResponse;
    }
  | { ok: false; response: NextResponse };

/**
 * Server-side authentication for API routes. Every protected endpoint must call this;
 * frontend route protection is never relied on.
 *
 * `finalize` re-sets the cookie when the session was renewed (sliding expiry).
 */
export async function requireApiUser(request: NextRequest): Promise<ApiAuth> {
  const token = getRequestSessionToken(request);
  const result = await validateSessionToken(token);

  if (!result.ok) {
    const message =
      result.reason === "SUSPENDED"
        ? "This account is suspended."
        : result.reason === "DEACTIVATED"
          ? "This account has been deactivated."
          : result.reason === "expired"
            ? "Your session has expired. Please sign in again."
            : "Please sign in to continue.";
    const response = errors.unauthenticated(message) as NextResponse;
    // A cookie that no longer maps to a valid session is removed from the browser.
    if (result.reason !== "missing" || hasSessionCookie(request)) clearSessionCookie(response);
    return { ok: false, response };
  }

  return {
    ok: true,
    user: toPublicUser(result.user),
    sessionId: result.sessionId,
    finalize: (response) => {
      if (result.renewed && token) setSessionCookie(response, token, result.expiresAt);
      return response;
    },
  };
}
