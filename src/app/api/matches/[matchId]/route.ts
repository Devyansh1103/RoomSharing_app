import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { limitMatchReads, matchNotFound } from "@/server/matching/http";
import { getMatch } from "@/server/matching/service";

type Ctx = RouteContext<"/api/matches/[matchId]">;

/**
 * GET /api/matches/:matchId — one of the viewer's active matches: the other person as a match
 * sees them and the compatibility breakdown. 404 for anyone who isn't one of the two people.
 */
export const GET = apiRoute("matches.detail", async (request: NextRequest, ctx: Ctx) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitMatchReads(auth);
  if (limited) return limited;
  const { matchId } = await ctx.params;
  const match = await getMatch(auth.user.id, matchId);
  if (!match) return matchNotFound();
  return auth.finalize(jsonOk({ match }));
});
