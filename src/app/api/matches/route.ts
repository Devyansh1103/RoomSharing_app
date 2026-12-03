import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { badCursor } from "@/server/discovery/http";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";
import { limitMatchReads, noProfileForMatches, parseLimit } from "@/server/matching/http";
import { listMatches } from "@/server/matching/service";

/**
 * GET /api/matches?cursor=&limit= — the viewer's active matches, most recent first, each with
 * the other person (or "unavailable") and a rounded compatibility score with its coverage.
 */
export const GET = apiRoute("matches.list", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitMatchReads(auth);
  if (limited) return limited;
  const params = request.nextUrl.searchParams;
  const limit = parseLimit(params.get("limit"));
  if (limit === "invalid") {
    return jsonError(400, "VALIDATION_ERROR", "Choose between 1 and 50 matches per page.", {
      fieldErrors: { limit: "Must be a whole number from 1 to 50." },
    });
  }
  const result = await listMatches(auth.user.id, {
    cursor: params.get("cursor"),
    limit: limit ?? undefined,
  });
  if (!result.ok) return result.code === "no-profile" ? noProfileForMatches() : badCursor();
  return auth.finalize(jsonOk(result.page));
});
