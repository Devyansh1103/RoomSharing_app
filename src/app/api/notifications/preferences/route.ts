import type { NextRequest } from "next/server";
import { preferencesPatchSchema } from "@/lib/notifications/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { validationError } from "@/server/messaging/http";
import {
  emailNotVerified,
  emailUnavailable,
  limitNotificationReads,
  limitNotificationWrites,
} from "@/server/notifications/http";
import { updatePreferences } from "@/server/notifications/preferences";
import { getNotificationSettings } from "@/server/notifications/settings";

/**
 * GET /api/notifications/preferences — the viewer's topics and email switch, whether email and
 * browser push are set up on this server, the public VAPID key browsers subscribe with, and how
 * many browsers have push on. Never a subscription endpoint or key.
 */
export const GET = apiRoute("notifications.preferences.get", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitNotificationReads(auth);
  if (limited) return limited;
  return auth.finalize(jsonOk(await getNotificationSettings(auth.user.id)));
});

/**
 * PATCH /api/notifications/preferences { matches?, messages?, inquiries?, listings?, email? } —
 * changes only what's sent (at least one). 409 EMAIL_UNAVAILABLE when turning email on while no
 * email provider is configured; 409 EMAIL_NOT_VERIFIED before the address is confirmed (Phase 12).
 * Returns the full settings.
 */
export const PATCH = apiRoute("notifications.preferences.update", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = preferencesPatchSchema.safeParse(body.body);
  if (!parsed.success) {
    return validationError(parsed.error, "preferences", "Check your notification settings.");
  }
  const limited = limitNotificationWrites(auth);
  if (limited) return limited;
  const result = await updatePreferences(auth.user.id, parsed.data);
  if (!result.ok) {
    return result.code === "email-not-verified" ? emailNotVerified() : emailUnavailable();
  }
  return auth.finalize(jsonOk(await getNotificationSettings(auth.user.id)));
});
