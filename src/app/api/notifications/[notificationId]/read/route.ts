import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { limitNotificationWrites, notificationNotFound } from "@/server/notifications/http";
import { markNotificationRead } from "@/server/notifications/service";

type Ctx = RouteContext<"/api/notifications/[notificationId]/read">;

/**
 * POST /api/notifications/:id/read — marks one of the viewer's notifications read and returns it,
 * including `href`, the app page it opens (built on the server from its own target; null when
 * there's nothing left to open). No body. Idempotent (`changed: false` the second time).
 * 404 for anyone else's notification, an unknown id or a malformed one.
 */
export const POST = apiRoute("notifications.read", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitNotificationWrites(auth);
  if (limited) return limited;
  const { notificationId } = await ctx.params;
  const result = await markNotificationRead(auth.user.id, notificationId);
  if (!result.ok) return notificationNotFound();
  return auth.finalize(
    jsonOk({ notification: result.notification, changed: result.changed, unread: result.unread }),
  );
});
