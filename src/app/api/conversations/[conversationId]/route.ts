import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { conversationNotFound, limitConversationReads } from "@/server/messaging/http";
import { getConversation } from "@/server/messaging/service";

type Ctx = RouteContext<"/api/conversations/[conversationId]">;

/**
 * GET /api/conversations/:id — the conversation header: the other person, its state and when the
 * other person last read it. 404 for anyone who isn't one of the two participants.
 */
export const GET = apiRoute("conversations.detail", async (request: NextRequest, ctx: Ctx) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitConversationReads(auth);
  if (limited) return limited;
  const { conversationId } = await ctx.params;
  const conversation = await getConversation(auth.user.id, conversationId);
  if (!conversation) return conversationNotFound();
  return auth.finalize(jsonOk({ conversation }));
});
