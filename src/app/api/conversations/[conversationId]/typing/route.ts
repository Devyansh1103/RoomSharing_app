import type { NextRequest } from "next/server";
import { typingSchema } from "@/lib/messaging/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import {
  conversationNotFound,
  limitMessagingSignals,
  notAllowedResponse,
  validationError,
} from "@/server/messaging/http";
import { setTyping } from "@/server/messaging/service";

type Ctx = RouteContext<"/api/conversations/[conversationId]/typing">;

/**
 * POST /api/conversations/:id/typing { typing } — tell the other participant's open streams that
 * the viewer is (or stopped) typing. Nothing is stored. 204-like `{ ok: true }`.
 */
export const POST = apiRoute("conversations.typing", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = typingSchema.safeParse(body.body ?? {});
  if (!parsed.success)
    return validationError(parsed.error, "typing", "Send typing as true or false.");
  const limited = limitMessagingSignals(auth);
  if (limited) return limited;
  const { conversationId } = await ctx.params;
  const result = await setTyping(auth.user.id, conversationId, parsed.data.typing);
  if (!result.ok) {
    return result.code === "not-found" ? conversationNotFound() : notAllowedResponse(undefined);
  }
  return auth.finalize(jsonOk({ ok: true }));
});
