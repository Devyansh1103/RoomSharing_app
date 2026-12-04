import type { Metadata } from "next";
import { SettingsView } from "@/features/settings/settings-view";
import { getNotificationSettings } from "@/server/notifications/settings";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Settings" };

export default async function Page() {
  const userId = await requirePageUserId();
  // Same as GET /api/notifications/preferences.
  return <SettingsView notificationSettings={await getNotificationSettings(userId)} />;
}
