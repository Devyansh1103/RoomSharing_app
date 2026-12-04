import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";
import { parseLimit } from "@/server/matching/http";
import { badNotificationCursor, limitNotificationReads } from "@/server/notifications/http";
import { listNotifications } from "@/server/notifications/service";

/**
 * GET /api/notifications?cursor=&limit= — the signed-in person's notifications, newest first,
 * with `unread` (their unread total) and `nextCursor` for older ones. Only ever their own: the
 * recipient is the session user, and no parameter names anyone else.
 */
export const GET = apiRoute("notifications.list", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitNotificationReads(auth);
  if (limited) return limited;
  const params = request.nextUrl.searchParams;
  const limit = parseLimit(params.get("limit"));
  if (limit === "invalid") {
    return jsonError(400, "VALIDATION_ERROR", "Choose between 1 and 50 notifications per page.", {
      fieldErrors: { limit: "Must be a whole number from 1 to 50." },
    });
  }
  const result = await listNotifications(auth.user.id, {
    cursor: params.get("cursor"),
    limit: limit ?? undefined,
  });
  if (!result.ok) return badNotificationCursor();
  return auth.finalize(jsonOk(result.page));
});
