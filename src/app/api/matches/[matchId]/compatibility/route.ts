import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { limitMatchReads, matchNotFound } from "@/server/matching/http";
import { getMatchCompatibility } from "@/server/matching/service";

type Ctx = RouteContext<"/api/matches/[matchId]/compatibility">;

/**
 * GET /api/matches/:matchId/compatibility — the explained compatibility estimate for a match,
 * computed now from what both people share with matches. `compatibility` is null when the
 * other person is unavailable. Rounded score only; importance and raw numbers never leave.
 */
export const GET = apiRoute("matches.compatibility", async (request: NextRequest, ctx: Ctx) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitMatchReads(auth);
  if (limited) return limited;
  const { matchId } = await ctx.params;
  const result = await getMatchCompatibility(auth.user.id, matchId);
  if (!result.ok) return matchNotFound();
  return auth.finalize(jsonOk({ compatibility: result.compatibility }));
});
