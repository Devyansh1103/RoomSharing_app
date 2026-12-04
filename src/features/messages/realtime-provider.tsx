"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getJson } from "@/features/auth/api-client";
import type { RealtimeEvent } from "@/lib/messaging/types";

/**
 * The signed-in user's live connection (Phase 10, D120): one Server-Sent Events stream per tab,
 * shared by the navigation badges, the conversation list, the open chat and (Phase 11) the
 * notification bell, list and pop-ups.
 *
 * Events are hints. Everything they describe is already saved on the server, so after every
 * (re)connect `epoch` changes and views re-read what they show over REST. Nothing here is a
 * source of truth, and nothing is stored in the browser.
 */

export type ConnectionStatus =
  /** First connection attempt. */
  | "connecting"
  /** Receiving live updates. */
  | "live"
  /** The stream dropped; trying again. Sending still works (it's a normal request). */
  | "reconnecting"
  /** Stopped for good in this tab: signed out, session expired, or opened in too many tabs. */
  | "stopped";

type Listener = (event: RealtimeEvent) => void;

interface RealtimeValue {
  status: ConnectionStatus;
  /** Increments on every successful (re)connect: views refetch when it changes. */
  epoch: number;
  /** Unread messages across all conversations (navigation badge). */
  unread: number;
  refreshUnread: () => void;
  /** Phase 11: unread notifications (the bell). */
  notificationsUnread: number;
  /** Sets the bell count from a response that carried it (e.g. after marking read). */
  setNotificationsUnread: (count: number) => void;
  subscribe: (listener: Listener) => () => void;
  /** Feeds an event this tab already knows about (e.g. its own sent message) to the listeners. */
  emitLocal: (event: RealtimeEvent) => void;
}

const RealtimeContext = createContext<RealtimeValue | null>(null);

const EVENT_TYPES: RealtimeEvent["type"][] = [
  "message",
  "read",
  "typing",
  "conversation",
  "notification",
  "notifications-read",
];
const MAX_BACKOFF_MS = 60_000;

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [epoch, setEpoch] = useState(0);
  const [unread, setUnread] = useState(0);
  const [notificationsUnread, setNotificationsUnread] = useState(0);
  const listeners = useRef(new Set<Listener>());
  const unreadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dispatch = useCallback((event: RealtimeEvent) => {
    for (const listener of listeners.current) {
      try {
        listener(event);
      } catch {
        // One broken view must not stop the others.
      }
    }
  }, []);

  const refreshUnread = useCallback(() => {
    // Several events in a burst cost one request.
    if (unreadTimer.current) clearTimeout(unreadTimer.current);
    unreadTimer.current = setTimeout(() => {
      unreadTimer.current = null;
      void getJson<{ unread: number }>("/api/conversations/unread").then((result) => {
        if (result.ok) setUnread(result.data.unread);
      });
      void getJson<{ unread: number }>("/api/notifications/unread-count").then((result) => {
        if (result.ok) setNotificationsUnread(result.data.unread);
      });
    }, 250);
  }, []);

  useEffect(() => {
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let backoff = 2_000;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      source = new EventSource("/api/realtime");
      source.addEventListener("ready", () => {
        backoff = 2_000;
        setStatus("live");
        setEpoch((n) => n + 1);
        refreshUnread();
      });
      for (const type of EVENT_TYPES) {
        source.addEventListener(type, (raw) => {
          let event: RealtimeEvent;
          try {
            event = JSON.parse((raw as MessageEvent<string>).data) as RealtimeEvent;
          } catch {
            return;
          }
          if (event.type !== type) return;
          dispatch(event);
          if (event.type === "message" || event.type === "read") refreshUnread();
          if (event.type === "notification" || event.type === "notifications-read") {
            setNotificationsUnread(event.unread);
          }
        });
      }
      // The session ended (signed out elsewhere, expired, suspended) or this tab was replaced by
      // newer ones: stop, and don't reconnect — a new connection would be refused anyway.
      const stop = () => {
        stopped = true;
        source?.close();
        setStatus("stopped");
      };
      source.addEventListener("session", stop);
      source.addEventListener("replaced", stop);
      source.onerror = () => {
        if (stopped || !source) return;
        if (source.readyState === EventSource.CONNECTING) {
          // The browser retries by itself.
          setStatus("reconnecting");
          return;
        }
        // Closed for good by the browser (e.g. a 401 or 429 answer): retry later ourselves.
        source.close();
        setStatus("reconnecting");
        retryTimer = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
      };
    };

    // Connect once the page is idle: live updates aren't needed for first paint, and the page's
    // own requests and hydration go first. Anything sent meanwhile is read on `ready`.
    const idle =
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback(connect, { timeout: 1500 })
        : null;
    const fallback = idle === null ? setTimeout(connect, 200) : null;
    // Counts can change where this tab can't hear it (another server process, e.g. a moderation
    // script, or while the stream was down): re-read them when the person comes back to the tab.
    const onVisible = () => {
      if (document.visibilityState === "visible" && !stopped) refreshUnread();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      stopped = true;
      if (idle !== null) window.cancelIdleCallback(idle);
      if (fallback) clearTimeout(fallback);
      if (retryTimer) clearTimeout(retryTimer);
      if (unreadTimer.current) clearTimeout(unreadTimer.current);
      source?.close();
    };
  }, [dispatch, refreshUnread]);

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const value = useMemo(
    () => ({
      status,
      epoch,
      unread,
      refreshUnread,
      notificationsUnread,
      setNotificationsUnread,
      subscribe,
      emitLocal: dispatch,
    }),
    [status, epoch, unread, refreshUnread, notificationsUnread, subscribe, dispatch],
  );
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeValue {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error("useRealtime must be used inside <RealtimeProvider>.");
  return context;
}

/** Calls `listener` for every live event while the component is mounted. */
export function useRealtimeEvents(listener: Listener) {
  const { subscribe } = useRealtime();
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => subscribe((event) => latest.current(event)), [subscribe]);
}
