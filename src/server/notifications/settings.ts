import "server-only";
import type { NotificationSettingsView } from "@/lib/notifications/types";
import { getDb } from "@/server/db";
import { isEmailAvailable } from "./email";
import { getPreferences } from "./preferences";
import { getVapidConfig, pushDeviceCount } from "./push";

/** Everything the Settings page needs about notifications (GET /api/notifications/preferences). */
export async function getNotificationSettings(userId: string): Promise<NotificationSettingsView> {
  const vapid = getVapidConfig();
  const [preferences, devices, user] = await Promise.all([
    getPreferences(userId),
    pushDeviceCount(userId),
    getDb().user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } }),
  ]);
  return {
    preferences,
    email: { available: isEmailAvailable(), verified: Boolean(user?.emailVerifiedAt) },
    push: { available: vapid !== null, publicKey: vapid?.publicKey ?? null, devices },
  };
}
