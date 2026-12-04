import type { NextRequest } from "next/server";
import { pushEndpointOnlySchema } from "@/lib/notifications/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { validationError } from "@/server/messaging/http";
import { limitNotificationReads } from "@/server/notifications/http";
import { isPushSubscriptionRegistered } from "@/server/notifications/push";

/**
 * POST /api/notifications/push-subscriptions/check { endpoint } — `{ registered }`: whether this
 * browser gets push for the signed-in account. A POST so the endpoint (a capability URL) never
 * appears in a URL or an access log. A browser registered by someone else reads as false.
 */
export const POST = apiRoute("notifications.push.check", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) return body.response;
  const parsed = pushEndpointOnlySchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error, "endpoint", "Missing push endpoint.");
  const limited = limitNotificationReads(auth);
  if (limited) return limited;
  return auth.finalize(
    jsonOk({ registered: await isPushSubscriptionRegistered(auth.user.id, parsed.data.endpoint) }),
  );
});
