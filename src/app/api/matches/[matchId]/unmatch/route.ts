import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { limitUnmatches, matchNotFound } from "@/server/matching/http";
import { unmatch } from "@/server/matching/service";
import { announceMatchEnded } from "@/server/messaging/service";

type Ctx = RouteContext<"/api/matches/[matchId]/unmatch">;

/**
 * POST /api/matches/:matchId/unmatch — either person ends the match. Nothing is deleted: the
 * match is marked unmatched and the caller's like becomes a pass. Idempotent (`changed: false`
 * when it was already unmatched). 404 for anyone who isn't one of the two people. The match's
 * conversation (if any) becomes read-only; both people's open chats are told it has ended.
 */
export const POST = apiRoute("matches.unmatch", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitUnmatches(auth);
  if (limited) return limited;
  const { matchId } = await ctx.params;
  const result = await unmatch(auth.user.id, matchId);
  if (!result.ok) return matchNotFound();
  if (result.changed) await announceMatchEnded(matchId);
  return auth.finalize(jsonOk({ matchId, status: "UNMATCHED", changed: result.changed }));
});
