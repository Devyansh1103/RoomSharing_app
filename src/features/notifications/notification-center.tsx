"use client";

import { Bell, CheckCheck, Settings } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { getJson, postJson } from "@/features/auth/api-client";
import { LoadMore } from "@/features/discovery/load-more";
import { useRealtime, useRealtimeEvents } from "@/features/messages/realtime-provider";
import { cn } from "@/lib/cn";
import type { NotificationItem, NotificationPage } from "@/lib/notifications/types";
import { CATEGORY_ICONS, markNotificationReadInBackground, relativeTime } from "./shared";

/**
 * The notification center (Phase 11). Starts from the server-rendered first page; new ones arrive
 * live over the realtime stream; after a reconnect the first page is read again and merged, so
 * nothing is missed. Opening one marks it read and goes where it points.
 */
export function NotificationCenter({ initial }: { initial: NotificationPage }) {
  const { epoch, setNotificationsUnread } = useRealtime();
  const [items, setItems] = useState(initial.notifications);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);
  const firstEpoch = useRef(epoch);

  useEffect(() => {
    setNotificationsUnread(initial.unread);
  }, [initial.unread, setNotificationsUnread]);

  /** Re-reads the newest page and merges it in (reconnects, reads elsewhere). */
  const refreshTop = useCallback(async () => {
    const result = await getJson<NotificationPage>("/api/notifications");
    if (!result.ok) return;
    setNotificationsUnread(result.data.unread);
    setItems((current) => {
      const fresh = new Map(result.data.notifications.map((n) => [n.id, n]));
      const rest = current.filter((n) => !fresh.has(n.id));
      return [...result.data.notifications, ...rest].sort(
        (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
      );
    });
  }, [setNotificationsUnread]);

  useEffect(() => {
    if (epoch === firstEpoch.current) return;
    void refreshTop();
  }, [epoch, refreshTop]);

  useRealtimeEvents((event) => {
    if (event.type === "notification") {
      // New, or an existing "new messages" one that now stands for more: move it to the top.
      setItems((current) => [
        event.notification,
        ...current.filter((n) => n.id !== event.notification.id),
      ]);
    } else if (event.type === "notifications-read") {
      if (event.unread === 0) setItems((current) => current.map((n) => ({ ...n, read: true })));
      else void refreshTop();
    }
  });

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    setMoreError(null);
    const result = await getJson<NotificationPage>(
      `/api/notifications?cursor=${encodeURIComponent(cursor)}`,
    );
    setLoadingMore(false);
    if (!result.ok) {
      setMoreError(result.message);
      return;
    }
    setItems((current) => {
      const seen = new Set(current.map((n) => n.id));
      return [...current, ...result.data.notifications.filter((n) => !seen.has(n.id))];
    });
    setCursor(result.data.nextCursor);
  };

  const markAll = async () => {
    setMarkingAll(true);
    setMarkError(null);
    const result = await postJson<{ unread: number }>("/api/notifications/read-all");
    setMarkingAll(false);
    if (!result.ok) {
      setMarkError(result.message);
      return;
    }
    setItems((current) => current.map((n) => ({ ...n, read: true })));
    setNotificationsUnread(result.data.unread);
  };

  const open = (item: NotificationItem) => {
    if (item.read) return;
    setItems((current) => current.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    markNotificationReadInBackground(item.id);
  };

  const anyUnread = items.some((n) => !n.read);

  return (
    <PageContainer width="narrow">
      <PageHeader
        title="Notifications"
        description="New matches, messages, room inquiries and listing updates."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void markAll()}
              disabled={!anyUnread || markingAll}
              leadingIcon={<CheckCheck />}
            >
              {markingAll ? "Marking…" : "Mark all as read"}
            </Button>
            <ButtonLink
              href="/settings#notifications"
              variant="ghost"
              size="sm"
              leadingIcon={<Settings />}
            >
              Settings
            </ButtonLink>
          </div>
        }
      />
      {markError && (
        <p role="alert" className="mt-4 text-body-sm font-medium text-danger-700">
          {markError}
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState
          className="mt-8"
          icon={<Bell />}
          title="No notifications yet"
          description="When you get a match, a message, a room inquiry or an update about your listing, it shows up here."
        />
      ) : (
        <>
          <ul
            aria-label="Notifications"
            className="mt-6 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface"
          >
            {items.map((item) => (
              <li key={item.id}>
                <NotificationRow item={item} onOpen={() => open(item)} />
              </li>
            ))}
          </ul>
          <LoadMore
            hasMore={cursor !== null}
            loading={loadingMore}
            error={moreError}
            onLoadMore={() => void loadMore()}
            shown={items.length}
            noun="notification"
          />
        </>
      )}
    </PageContainer>
  );
}

function NotificationRow({ item, onOpen }: { item: NotificationItem; onOpen: () => void }) {
  const Icon = CATEGORY_ICONS[item.category];
  // In-app: straight to the destination (marking read in the background). Nothing to open any
  // more: the notification's own page explains.
  const href = item.href ?? `/notifications/${item.id}`;
  return (
    <Link
      href={href}
      onClick={onOpen}
      className={cn(
        "flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-surface-muted focus-visible:-outline-offset-2",
        !item.read && "bg-primary-50/60",
      )}
    >
      {item.avatar ? (
        <Avatar name={item.avatar.name} src={item.avatar.photoUrl} size="md" />
      ) : (
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
          <Icon aria-hidden="true" className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span
          className={cn("block text-body-sm text-ink", item.read ? "font-medium" : "font-semibold")}
        >
          {item.title}
        </span>
        <span className="mt-0.5 block text-caption text-ink-muted">{item.body}</span>
        <time dateTime={item.createdAt} className="mt-1 block text-micro text-ink-subtle">
          {relativeTime(item.createdAt)}
        </time>
      </span>
      {!item.read && (
        <span className="mt-1.5 flex items-center">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-coral-600" />
          <span className="sr-only">Unread</span>
        </span>
      )}
    </Link>
  );
}
