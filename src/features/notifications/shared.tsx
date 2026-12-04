"use client";

import {
  BedDouble,
  HeartHandshake,
  MessageCircle,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";
import { formatDate, formatTime } from "@/lib/format";
import { todayInMarket } from "@/lib/housing/values";
import type { NotificationCategory } from "@/lib/notifications/types";

/** One icon per topic, matching the navigation. */
export const CATEGORY_ICONS: Record<NotificationCategory, typeof HeartHandshake> = {
  matches: HeartHandshake,
  messages: MessageCircle,
  inquiries: MessageSquareText,
  listings: BedDouble,
  account: ShieldCheck,
};

/** "Just now", "5 min ago", "3 h ago", "Yesterday, 14:05", "3 Dec". */
export function relativeTime(iso: string, now = new Date()): string {
  const then = new Date(iso);
  const seconds = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  const day = todayInMarket(then);
  if (day === todayInMarket(now)) return `${hours} h ago`;
  const yesterday = todayInMarket(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  if (day === yesterday) return `Yesterday, ${formatTime(iso)}`;
  return formatDate(day);
}

/** Tells the server a notification was opened, without holding up the navigation. */
export function markNotificationReadInBackground(id: string) {
  void fetch(`/api/notifications/${id}/read`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    keepalive: true,
  }).catch(() => {});
}
