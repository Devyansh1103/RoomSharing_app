import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonError, jsonOk } from "@/server/http/responses";
import { matchNotFound } from "@/server/matching/http";
import { limitConversationStarts } from "@/server/messaging/http";
import { startConversation } from "@/server/messaging/service";

type Ctx = RouteContext<"/api/matches/[matchId]/conversation">;

/**
 * POST /api/matches/:matchId/conversation — open the conversation for one of the viewer's active
 * matches, creating it the first time (201) or returning the existing one (200). Only a mutual
 * match can have a conversation; the participants are the match's two people, never sent by the
 * client. 404 for anyone else or a match that has ended.
 */
export const POST = apiRoute("matches.conversation", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitConversationStarts(auth);
  if (limited) return limited;
  const { matchId } = await ctx.params;
  const result = await startConversation(auth.user.id, matchId);
  if (!result.ok) {
    return result.code === "not-found"
      ? matchNotFound()
      : jsonError(
          409,
          "CONVERSATION_UNAVAILABLE",
          "You can't start a conversation while either of you has a hidden profile or an inactive account.",
        );
  }
  return auth.finalize(
    jsonOk(
      { conversationId: result.conversationId, created: result.created },
      { status: result.created ? 201 : 200 },
    ),
  );
});
