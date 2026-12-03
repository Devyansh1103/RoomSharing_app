import type { NextRequest } from "next/server";
import { sendMessageSchema } from "@/lib/messaging/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonError, jsonOk } from "@/server/http/responses";
import { parseLimit } from "@/server/matching/http";
import {
  badMessagingCursor,
  conversationNotFound,
  limitConversationReads,
  limitMessageSends,
  notAllowedResponse,
  validationError,
} from "@/server/messaging/http";
import { listMessages, sendMessage } from "@/server/messaging/service";

type Ctx = RouteContext<"/api/conversations/[conversationId]/messages">;

/**
 * GET /api/conversations/:id/messages?cursor=&limit= — history, newest page first (messages in a
 * page are oldest first); `nextCursor` loads older messages. Readable after the match has ended.
 */
export const GET = apiRoute("conversations.messages", async (request: NextRequest, ctx: Ctx) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitConversationReads(auth);
  if (limited) return limited;
  const params = request.nextUrl.searchParams;
  const limit = parseLimit(params.get("limit"));
  if (limit === "invalid") {
    return jsonError(400, "VALIDATION_ERROR", "Choose between 1 and 50 messages per page.", {
      fieldErrors: { limit: "Must be a whole number from 1 to 50." },
    });
  }
  const { conversationId } = await ctx.params;
  const result = await listMessages(auth.user.id, conversationId, {
    cursor: params.get("cursor"),
    limit: limit ?? undefined,
  });
  if (!result.ok) {
    return result.code === "not-found" ? conversationNotFound() : badMessagingCursor("messages");
  }
  return auth.finalize(jsonOk(result.page));
});

/**
 * POST /api/conversations/:id/messages { clientId, body } — send a text message. The sender is
 * the session user; the recipient is the other participant, read from the database. 201 when
 * saved, 200 with the same message when `clientId` was already used (a retry). 409 when the
 * match has ended or either person is unavailable. The message is saved before it is delivered.
 */
export const POST = apiRoute("conversations.send", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = sendMessageSchema.safeParse(body.body ?? {});
  if (!parsed.success) {
    return validationError(parsed.error, "body", "Check your message and try again.");
  }
  const limited = limitMessageSends(auth);
  if (limited) return limited;
  const { conversationId } = await ctx.params;
  const result = await sendMessage(auth.user.id, conversationId, parsed.data);
  if (!result.ok) {
    return result.code === "not-found" ? conversationNotFound() : notAllowedResponse(result.state);
  }
  return auth.finalize(
    jsonOk(
      { message: result.message, created: result.created },
      { status: result.created ? 201 : 200 },
    ),
  );
});
