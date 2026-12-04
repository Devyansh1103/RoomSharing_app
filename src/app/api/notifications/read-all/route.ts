import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { limitNotificationWrites } from "@/server/notifications/http";
import { markAllNotificationsRead, unreadCount } from "@/server/notifications/service";

/** POST /api/notifications/read-all — marks all of the viewer's notifications read. No body. */
export const POST = apiRoute("notifications.read_all", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitNotificationWrites(auth);
  if (limited) return limited;
  const changed = await markAllNotificationsRead(auth.user.id);
  return auth.finalize(jsonOk({ changed, unread: await unreadCount(auth.user.id) }));
});
