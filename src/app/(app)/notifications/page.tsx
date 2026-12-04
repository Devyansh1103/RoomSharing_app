import type { Metadata } from "next";
import { NotificationCenter } from "@/features/notifications/notification-center";
import { listNotifications } from "@/server/notifications/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Notifications" };

export default async function Page() {
  const userId = await requirePageUserId();
  // Same service as GET /api/notifications: only the signed-in person's own.
  const result = await listNotifications(userId);
  const page = result.ok ? result.page : { notifications: [], nextCursor: null, unread: 0 };
  return (
    <NotificationCenter
      // Kept mounted between visits: new server data starts the list afresh.
      key={[...page.notifications.map((n) => `${n.id}:${n.read}`), page.nextCursor].join(",")}
      initial={page}
    />
  );
}
