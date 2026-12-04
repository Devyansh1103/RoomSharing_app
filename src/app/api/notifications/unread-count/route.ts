import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { limitNotificationReads } from "@/server/notifications/http";
import { unreadCount } from "@/server/notifications/service";

/** GET /api/notifications/unread-count — `{ unread }` for the navigation bell. */
export const GET = apiRoute("notifications.unread", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitNotificationReads(auth);
  if (limited) return limited;
  return auth.finalize(jsonOk({ unread: await unreadCount(auth.user.id) }));
});
