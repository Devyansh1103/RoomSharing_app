import type { NextRequest } from "next/server";
import { markReadSchema } from "@/lib/messaging/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonError, jsonOk } from "@/server/http/responses";
import {
  conversationNotFound,
  limitMessagingSignals,
  validationError,
} from "@/server/messaging/http";
import { markRead } from "@/server/messaging/service";

type Ctx = RouteContext<"/api/conversations/[conversationId]/read">;

/**
 * POST /api/conversations/:id/read { messageId } — the viewer has seen the conversation up to this
 * message. Moves forward only (an older id changes nothing). The browser calls it only while the
 * conversation is open and the page is visible. Allowed after the match has ended, so unread
 * counts can still be cleared.
 */
export const POST = apiRoute("conversations.read", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = markReadSchema.safeParse(body.body ?? {});
  if (!parsed.success) {
    return validationError(parsed.error, "messageId", "Say which message you've read.");
  }
  const limited = limitMessagingSignals(auth);
  if (limited) return limited;
  const { conversationId } = await ctx.params;
  const result = await markRead(auth.user.id, conversationId, parsed.data.messageId);
  if (!result.ok) {
    return result.code === "not-found"
      ? conversationNotFound()
      : jsonError(404, "MESSAGE_NOT_FOUND", "That message isn't in this conversation.");
  }
  return auth.finalize(jsonOk({ lastReadAt: result.lastReadAt, changed: result.changed }));
});
