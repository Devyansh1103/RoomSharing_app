import type { NextRequest } from "next/server";
import { pushEndpointSchema, pushSubscriptionSchema } from "@/lib/notifications/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { validationError } from "@/server/messaging/http";
import { limitPushChanges, pushUnavailable } from "@/server/notifications/http";
import {
  pushDeviceCount,
  registerPushSubscription,
  removePushSubscriptions,
} from "@/server/notifications/push";

/**
 * POST /api/notifications/push-subscriptions — this browser's `PushSubscription.toJSON()`
 * ({ endpoint, keys: { p256dh, auth }, expirationTime? }). Registers it for the signed-in account
 * and this session (signing out removes it). Only known push services are accepted as endpoints.
 * 201 when new, 200 when refreshed; `{ devices }`. 409 PUSH_UNAVAILABLE without VAPID keys.
 */
export const POST = apiRoute("notifications.push.register", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) return body.response;
  const parsed = pushSubscriptionSchema.safeParse(body.body);
  if (!parsed.success) {
    return validationError(parsed.error, "subscription", "This browser subscription isn't valid.");
  }
  const limited = limitPushChanges(auth);
  if (limited) return limited;
  const result = await registerPushSubscription(
    { userId: auth.user.id, sessionId: auth.sessionId },
    parsed.data,
  );
  if (!result.ok) return pushUnavailable();
  return auth.finalize(
    jsonOk(
      { devices: await pushDeviceCount(auth.user.id) },
      { status: result.created ? 201 : 200 },
    ),
  );
});

/**
 * DELETE /api/notifications/push-subscriptions { endpoint } | { all: true } — stops push to this
 * browser, or to every browser. Only the viewer's own registrations are ever removed; an endpoint
 * that isn't theirs removes nothing. `{ removed, devices }`.
 */
export const DELETE = apiRoute("notifications.push.remove", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request, 4 * 1024);
  if (!body.ok) return body.response;
  const parsed = pushEndpointSchema.safeParse(body.body);
  if (!parsed.success) {
    return validationError(parsed.error, "endpoint", "Say which browser to turn off.");
  }
  const limited = limitPushChanges(auth);
  if (limited) return limited;
  const removed = await removePushSubscriptions(auth.user.id, parsed.data);
  return auth.finalize(jsonOk({ removed, devices: await pushDeviceCount(auth.user.id) }));
});
