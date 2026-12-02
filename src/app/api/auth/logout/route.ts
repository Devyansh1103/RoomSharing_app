import type { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getRequestSessionToken } from "@/server/auth/cookies";
import { invalidateSessionToken } from "@/server/auth/session";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";

/**
 * POST /api/auth/logout — end the current session.
 * Idempotent: succeeds (and clears the cookie) even when already signed out.
 * POST-only with an Origin check, so a third-party page cannot sign people out.
 */
export const POST = apiRoute("auth.logout", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;

  await invalidateSessionToken(getRequestSessionToken(request));

  const response = jsonOk({ ok: true }) as NextResponse;
  clearSessionCookie(response);
  return response;
});
