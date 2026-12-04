"use client";

import { MessageCircle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { EmptyState, Skeleton } from "@/components/feedback/states";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { getJson } from "@/features/auth/api-client";
import { cn } from "@/lib/cn";
import { MESSAGING_LIMITS, STATE_COPY } from "@/lib/messaging/policy";
import type { ConversationListItem, ConversationPage, RealtimeEvent } from "@/lib/messaging/types";
import { useRealtime, useRealtimeEvents } from "./realtime-provider";
import { listTimestamp } from "./time";

/**
 * Two panes from md up (list + conversation). Below md only one pane shows at a time:
 * /messages shows the list, /messages/[id] shows the conversation with a back link.
 *
 * The list is the viewer's real conversations (Phase 10), loaded from the API and kept current by
 * the live stream; every reconnect re-reads it, so it never relies on events alone.
 */
export function MessagesShell({ children }: { children: ReactNode }) {
  const selectedId = useSelectedLayoutSegment();

  return (
    <div className="flex h-app-view md:h-dvh">
      <section
        aria-labelledby="messages-heading"
        className={cn(
          "w-full shrink-0 flex-col border-r border-line bg-surface md:flex md:w-72 lg:w-80",
          selectedId ? "hidden" : "flex",
        )}
      >
        <div className="border-b border-line px-4 pt-5 pb-4">
          <h1 id="messages-heading" className="font-display text-title font-semibold text-ink">
            Messages
          </h1>
          <p className="mt-1 text-caption text-ink-muted">
            Conversations with your roommate matches.
          </p>
          <ConnectionNotice className="mt-3" />
        </div>
        <ConversationList selectedId={selectedId} />
      </section>
      <div className={cn("min-w-0 flex-1 flex-col", selectedId ? "flex" : "hidden md:flex")}>
        {children}
      </div>
    </div>
  );
}

/** Shown only when live updates aren't flowing. Messages still send and load either way. */
export function ConnectionNotice({ className }: { className?: string }) {
  const { status } = useRealtime();
  if (status === "live" || status === "connecting") return null;
  return (
    <p
      role="status"
      className={cn(
        "rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-caption text-warning-700",
        className,
      )}
    >
      {status === "reconnecting"
        ? "Reconnecting… New messages will appear when the connection is back."
        : "Live updates have stopped in this tab. Reload the page to see new messages."}
    </p>
  );
}

type ListState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; items: ConversationListItem[]; cursor: string | null };

const byActivity = (a: ConversationListItem, b: ConversationListItem) =>
  b.lastActivityAt.localeCompare(a.lastActivityAt) || b.id.localeCompare(a.id);

function ConversationList({ selectedId }: { selectedId: string | null }) {
  const { epoch } = useRealtime();
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const shown = useRef<ListState>(state);
  useEffect(() => {
    shown.current = state;
  }, [state]);

  /** Counts live events, so a list read that raced one is read again instead of undoing it. */
  const liveSeq = useRef(0);

  // First page on mount, after every reconnect (events may have been missed) and on "Try again".
  useEffect(() => {
    let cancelled = false;
    const startedAt = liveSeq.current;
    void getJson<ConversationPage>("/api/conversations").then((result) => {
      if (cancelled) return;
      if (result.ok && liveSeq.current !== startedAt) {
        // Something changed while this page was loading; the next read includes it.
        setReloadKey((n) => n + 1);
        // Keep what's shown (it already has the live change) rather than flash the older read.
        if (shown.current.phase === "ready") return;
      }
      setState(
        result.ok
          ? { phase: "ready", items: result.data.conversations, cursor: result.data.nextCursor }
          : { phase: "error", message: result.message },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [epoch, reloadKey]);

  const loadMore = async () => {
    if (state.phase !== "ready" || !state.cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    const result = await getJson<ConversationPage>(
      `/api/conversations?cursor=${encodeURIComponent(state.cursor)}`,
    );
    setLoadingMore(false);
    if (!result.ok) {
      setMoreError(result.message);
      return;
    }
    setState((current) => {
      if (current.phase !== "ready") return current;
      const known = new Set(current.items.map((item) => item.id));
      return {
        phase: "ready",
        items: [...current.items, ...result.data.conversations.filter((c) => !known.has(c.id))],
        cursor: result.data.nextCursor,
      };
    });
  };

  const onEvent = useCallback(
    (event: RealtimeEvent) => {
      // Phase 11 notification events share the stream; this list only follows conversations.
      if (!("conversationId" in event)) return;
      if (event.type !== "typing") liveSeq.current += 1;
      const current = shown.current;
      if (
        event.type === "message" &&
        current.phase === "ready" &&
        !current.items.some((item) => item.id === event.conversationId)
      ) {
        // A conversation this list doesn't show yet (e.g. just started by the other person).
        setReloadKey((n) => n + 1);
        return;
      }
      setState((current) => {
        if (current.phase !== "ready") return current;
        const index = current.items.findIndex((item) => item.id === event.conversationId);
        if (index === -1) return current;
        const item = current.items[index]!;
        let next: ConversationListItem = item;
        if (event.type === "message") {
          const { message } = event;
          if (item.lastMessage && item.lastMessage.createdAt > message.createdAt) return current;
          next = {
            ...item,
            lastMessage: {
              body: message.body.slice(0, MESSAGING_LIMITS.previewMax),
              mine: message.mine,
              createdAt: message.createdAt,
            },
            lastActivityAt:
              message.createdAt > item.lastActivityAt ? message.createdAt : item.lastActivityAt,
            // The open conversation marks itself read; anything else gains an unread message.
            unreadCount:
              message.mine || event.conversationId === selectedId
                ? item.unreadCount
                : item.unreadCount + 1,
          };
        } else if (event.type === "read" && event.reader === "me") {
          next = { ...item, unreadCount: 0 };
        } else if (event.type === "conversation") {
          next = { ...item, state: event.state };
        } else {
          return current;
        }
        const items = [...current.items];
        items[index] = next;
        return { ...current, items: items.sort(byActivity) };
      });
    },
    [selectedId],
  );
  useRealtimeEvents(onEvent);

  if (state.phase === "loading") {
    return (
      <div role="status" aria-label="Loading conversations" className="space-y-1 p-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (state.phase === "error") {
    return (
      <div className="p-4" role="alert">
        <p className="text-body-sm text-ink">We couldn&apos;t load your conversations.</p>
        <p className="mt-1 text-caption text-ink-muted">{state.message}</p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          leadingIcon={<RefreshCw />}
          onClick={() => {
            setState({ phase: "loading" });
            setReloadKey((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (state.items.length === 0) {
    return (
      <div className="p-4">
        <EmptyState
          icon={<MessageCircle />}
          title="No conversations yet"
          description="When you match with someone, open the match and send a message. Only people you've matched with can message you."
          action={<ButtonLink href="/matches">See your matches</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <nav aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto">
      <ul className="py-2">
        {state.items.map((conversation) => (
          <ConversationRow
            key={conversation.id}
            conversation={conversation}
            active={selectedId === conversation.id}
          />
        ))}
      </ul>
      {state.cursor && (
        <div className="px-4 pb-4">
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? "Loading…" : "Show older conversations"}
          </Button>
          {moreError && (
            <p role="alert" className="mt-2 text-caption text-danger-700">
              {moreError}
            </p>
          )}
        </div>
      )}
    </nav>
  );
}

function ConversationRow({
  conversation,
  active,
}: {
  conversation: ConversationListItem;
  active: boolean;
}) {
  const { counterpart, lastMessage, unreadCount, state } = conversation;
  const name = counterpart.displayName ?? "Member unavailable";
  const unread = unreadCount > 0;
  const preview = lastMessage
    ? `${lastMessage.mine ? "You: " : ""}${lastMessage.body}`
    : state === "open"
      ? "New conversation — say hello"
      : "No messages";

  return (
    <li className="px-2">
      <Link
        href={`/messages/${conversation.id}`}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-3 transition-colors",
          active ? "bg-primary-50" : "hover:bg-surface-muted",
        )}
      >
        <Avatar name={counterpart.displayName ?? "?"} src={counterpart.photoUrl} size="md" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={cn(
                "truncate text-body-sm",
                counterpart.available ? "text-ink" : "text-ink-muted italic",
                unread ? "font-bold" : "font-semibold",
              )}
            >
              {name}
            </span>
            <time
              dateTime={conversation.lastActivityAt}
              className="shrink-0 text-micro text-ink-muted"
            >
              {listTimestamp(conversation.lastActivityAt)}
            </time>
          </span>
          <span className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "truncate text-caption",
                unread ? "font-semibold text-ink" : "text-ink-muted",
              )}
            >
              {preview}
            </span>
            {unread && (
              <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-coral-600 px-1 text-micro font-bold text-ink-inverse">
                {unreadCount > 99 ? "99+" : unreadCount}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </span>
          {state !== "open" && (
            <span className="mt-0.5 block text-micro font-medium text-ink-muted">
              {STATE_COPY[state].label}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
