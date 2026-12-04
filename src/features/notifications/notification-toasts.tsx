"use client";

import { usePathname } from "next/navigation";
import { useToast } from "@/components/ui/toast";
import { useRealtimeEvents } from "@/features/messages/realtime-provider";

/**
 * Live pop-ups for new notifications (Phase 11), anywhere in the signed-in app. Quiet where they'd
 * only repeat what's already on screen: on the notifications page, and for messages while the
 * person is in Messages. Only brand-new, unread ones pop up — a "new messages" notification that
 * just counts one more message doesn't. Pop-ups are announced politely and also listed in the
 * notification center, so nothing depends on seeing one.
 */
export function NotificationToasts() {
  const pathname = usePathname() ?? "";
  const toast = useToast();
  useRealtimeEvents((event) => {
    if (event.type !== "notification") return;
    const { notification } = event;
    if (notification.read || notification.count > 1) return;
    if (pathname === "/notifications" || pathname.startsWith("/notifications/")) return;
    if (notification.type === "NEW_MESSAGE" && pathname.startsWith("/messages")) return;
    toast({
      tone: "notification",
      title: notification.title,
      description: notification.body,
      action: { label: "View", href: `/notifications/${notification.id}` },
    });
  });
  return null;
}
