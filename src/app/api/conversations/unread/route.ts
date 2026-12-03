import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { limitConversationReads } from "@/server/messaging/http";
import { unreadTotal } from "@/server/messaging/service";

/** GET /api/conversations/unread — `{ unread }`: messages from others the viewer hasn't read. */
export const GET = apiRoute("conversations.unread", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitConversationReads(auth);
  if (limited) return limited;
  return auth.finalize(jsonOk({ unread: await unreadTotal(auth.user.id) }));
});
