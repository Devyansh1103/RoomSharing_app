import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { limitVerificationReads } from "@/server/verification/http";
import { getVerificationOverview } from "@/server/verification/overview";

/**
 * GET /api/verification/me — the signed-in person's own checks, each separately: email, phone
 * (masked number), identity, and a review status per listing they own. Never anyone else's.
 */
export const GET = apiRoute("verification.me", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitVerificationReads(auth);
  if (limited) return limited;
  return auth.finalize(jsonOk(await getVerificationOverview(auth.user.id)));
});
