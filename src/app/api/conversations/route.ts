import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";
import { parseLimit } from "@/server/matching/http";
import { badMessagingCursor, limitConversationReads } from "@/server/messaging/http";
import { listConversations } from "@/server/messaging/service";

/**
 * GET /api/conversations?cursor=&limit= — the viewer's conversations, most recent activity first,
 * each with the other person (or "unavailable"), a short preview of the last message, its state
 * (open / ended / unavailable) and the viewer's unread count.
 */
export const GET = apiRoute("conversations.list", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitConversationReads(auth);
  if (limited) return limited;
  const params = request.nextUrl.searchParams;
  const limit = parseLimit(params.get("limit"));
  if (limit === "invalid") {
    return jsonError(400, "VALIDATION_ERROR", "Choose between 1 and 50 conversations per page.", {
      fieldErrors: { limit: "Must be a whole number from 1 to 50." },
    });
  }
  const result = await listConversations(auth.user.id, {
    cursor: params.get("cursor"),
    limit: limit ?? undefined,
  });
  if (!result.ok) return badMessagingCursor("conversations");
  return auth.finalize(jsonOk(result.page));
});
