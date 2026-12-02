import type { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";

/**
 * GET /api/auth/me — the signed-in user's own safe account summary.
 * 401 when there is no valid session. Also renews the session cookie (sliding expiry).
 */
export const GET = apiRoute("auth.me", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  return auth.finalize(jsonOk({ user: auth.user }) as NextResponse);
});
