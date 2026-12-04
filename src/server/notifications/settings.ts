import "server-only";
import type { NotificationSettingsView } from "@/lib/notifications/types";
import { isEmailAvailable } from "./email";
import { getPreferences } from "./preferences";
import { getVapidConfig, pushDeviceCount } from "./push";

/** Everything the Settings page needs about notifications (GET /api/notifications/preferences). */
export async function getNotificationSettings(userId: string): Promise<NotificationSettingsView> {
  const vapid = getVapidConfig();
  const [preferences, devices] = await Promise.all([
    getPreferences(userId),
    pushDeviceCount(userId),
  ]);
  return {
    preferences,
    email: { available: isEmailAvailable() },
    push: { available: vapid !== null, publicKey: vapid?.publicKey ?? null, devices },
  };
}
