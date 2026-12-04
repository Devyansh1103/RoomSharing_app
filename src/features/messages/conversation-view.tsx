"use client";

import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Flag,
  HeartHandshake,
  MessageCircle,
  MoreVertical,
  SendHorizontal,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { EmptyState } from "@/components/feedback/states";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { getJson, postJson } from "@/features/auth/api-client";
import { cn } from "@/lib/cn";
import { formatDayAndTime, formatTime } from "@/lib/format";
import { canSend, MESSAGING_LIMITS, STATE_COPY } from "@/lib/messaging/policy";
import type {
  ChatMessage,
  ConversationDetail,
  ConversationState,
  MessagePage,
  RealtimeEvent,
} from "@/lib/messaging/types";
import { bodyProblem, normaliseBody } from "@/lib/messaging/validation";
import { ConnectionNotice } from "./messages-shell";
import { useRealtime, useRealtimeEvents } from "./realtime-provider";
import { dayLabel, marketDay } from "./time";

/** A message this tab is sending: shown as "Sending…" until the server confirms it was saved. */
interface PendingMessage {
  clientId: string;
  body: string;
  status: "sending" | "failed";
  error?: string;
}

const byTime = (a: ChatMessage, b: ChatMessage) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** Adds messages, dropping duplicates (the same message can arrive by response and by stream). */
function merge(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(byTime);
}

const latest = (a: string | null, b: string | null) => (a && b ? (a > b ? a : b) : (a ?? b));

/** Idempotency key for a send; reused when the same message is retried. */
function newClientId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * One conversation (Phase 10). The first page of history comes from the server; older pages load
 * on demand; new messages, read receipts, typing and "ended" arrive over the live stream and are
 * re-read over REST after every reconnect. A message shows as sent only once the server has saved
 * it; a failed send keeps the text in the composer and offers a retry with the same id.
 */
export function ConversationView({
  conversation,
  initialPage,
}: {
  conversation: ConversationDetail;
  initialPage: MessagePage;
}) {
  const id = conversation.id;
  const { epoch, emitLocal } = useRealtime();
  const [detail, setDetail] = useState(conversation);
  const [messages, setMessages] = useState(initialPage.messages);
  const [olderCursor, setOlderCursor] = useState(initialPage.nextCursor);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [composerError, setComposerError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const composerId = useId();
  const composerHintId = useId();

  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const prependFrom = useRef<number | null>(null);
  const forceBottom = useRef(true);
  const inFlight = useRef(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingSentAt = useRef(0);
  const typingOn = useRef(false);
  const lastMarked = useRef<string | null>(null);
  const mountEpoch = useRef(epoch);
  /** Counts live events for this conversation, so a slower catch-up read can't undo one. */
  const liveSeq = useRef(0);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const state: ConversationState = detail.state;
  const open = canSend(state);
  const name = detail.counterpart.displayName ?? "Member unavailable";
  const firstName = detail.counterpart.displayName?.split(" ")[0] ?? "them";

  /* ── Read receipts: only while this conversation is on screen and the page is visible. ── */
  const markRead = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    const newestIncoming = messages.findLast((m) => !m.mine);
    if (!newestIncoming || lastMarked.current === newestIncoming.id) return;
    lastMarked.current = newestIncoming.id;
    void postJson(`/api/conversations/${id}/read`, { messageId: newestIncoming.id }).then(
      (result) => {
        if (!result.ok) lastMarked.current = null;
      },
    );
  }, [id, messages]);

  useEffect(() => {
    markRead();
    document.addEventListener("visibilitychange", markRead);
    window.addEventListener("focus", markRead);
    return () => {
      document.removeEventListener("visibilitychange", markRead);
      window.removeEventListener("focus", markRead);
    };
  }, [markRead]);

  /* ── After a reconnect, re-read the newest page and the header (events may have been missed). ── */
  useEffect(() => {
    if (epoch === mountEpoch.current) return;
    let cancelled = false;
    const startedAt = liveSeq.current;
    void Promise.all([
      getJson<MessagePage>(`/api/conversations/${id}/messages`),
      getJson<{ conversation: ConversationDetail }>(`/api/conversations/${id}`),
    ]).then(([page, header]) => {
      if (cancelled) return;
      if (header.ok) {
        const fetched = header.data.conversation;
        // A live event that arrived while this read was in flight is newer than the read.
        const raced = liveSeq.current !== startedAt;
        setDetail((current) => ({
          ...fetched,
          state: raced ? current.state : fetched.state,
          matchId: raced ? current.matchId : fetched.matchId,
          otherLastReadAt: latest(current.otherLastReadAt, fetched.otherLastReadAt),
        }));
      }
      if (!page.ok) return;
      const fresh = page.data.messages;
      const newestKnown = messagesRef.current.at(-1);
      const overlaps =
        !newestKnown || !page.data.nextCursor || fresh.some((m) => m.id === newestKnown.id);
      if (overlaps) {
        setMessages((current) => merge(current, fresh));
      } else {
        // More was missed than one page holds: start again from the newest page.
        setMessages(fresh);
        setOlderCursor(page.data.nextCursor);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [epoch, id]);

  /* ── Live events for this conversation. ── */
  const onEvent = useCallback(
    (event: RealtimeEvent) => {
      if (!("conversationId" in event) || event.conversationId !== id) return;
      liveSeq.current += 1;
      switch (event.type) {
        case "message": {
          const { message } = event;
          setMessages((current) => merge(current, [message]));
          if (message.mine && message.clientId) {
            setPending((list) => list.filter((p) => p.clientId !== message.clientId));
          }
          if (!message.mine) {
            setOtherTyping(false);
            setAnnouncement(`New message from ${firstName}`);
          }
          break;
        }
        case "read":
          if (event.reader === "other") {
            setDetail((current) =>
              current.otherLastReadAt && current.otherLastReadAt >= event.readAt
                ? current
                : { ...current, otherLastReadAt: event.readAt },
            );
          }
          break;
        case "typing":
          if (typingTimer.current) clearTimeout(typingTimer.current);
          setOtherTyping(event.typing);
          if (event.typing) {
            typingTimer.current = setTimeout(
              () => setOtherTyping(false),
              MESSAGING_LIMITS.typingTimeoutMs,
            );
          }
          break;
        case "conversation":
          setDetail((current) => ({
            ...current,
            state: event.state,
            matchId: event.state === "ended" ? null : current.matchId,
          }));
          setOtherTyping(false);
          break;
      }
    },
    [id, firstName],
  );
  useRealtimeEvents(onEvent);

  useEffect(
    () => () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (typingOn.current) void postJson(`/api/conversations/${id}/typing`, { typing: false });
    },
    [id],
  );

  /* ── Scrolling: stay at the bottom for new messages; keep position when older ones load. ── */
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (prependFrom.current !== null) {
      el.scrollTop = el.scrollHeight - prependFrom.current;
      prependFrom.current = null;
      return;
    }
    if (forceBottom.current || nearBottom.current) {
      el.scrollTop = el.scrollHeight;
      forceBottom.current = false;
    }
  }, [messages, pending, otherTyping]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
  };

  const loadOlder = async () => {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(null);
    const result = await getJson<MessagePage>(
      `/api/conversations/${id}/messages?cursor=${encodeURIComponent(olderCursor)}`,
    );
    setLoadingOlder(false);
    if (!result.ok) {
      setOlderError(result.message);
      return;
    }
    const el = scrollRef.current;
    if (el) prependFrom.current = el.scrollHeight - el.scrollTop;
    setMessages((current) => merge(current, result.data.messages));
    setOlderCursor(result.data.nextCursor);
  };

  /* ── Typing signal: at most every few seconds while typing; "stopped" when the box empties. ── */
  const signalTyping = (text: string) => {
    if (!open) return;
    const now = Date.now();
    if (text.trim().length > 0) {
      if (now - typingSentAt.current < MESSAGING_LIMITS.typingIntervalMs) return;
      typingSentAt.current = now;
      typingOn.current = true;
      void postJson(`/api/conversations/${id}/typing`, { typing: true });
    } else if (typingOn.current) {
      typingOn.current = false;
      typingSentAt.current = 0;
      void postJson(`/api/conversations/${id}/typing`, { typing: false });
    }
  };

  /* ── Sending. ── */
  const send = async (retry?: PendingMessage) => {
    if (inFlight.current || !open) return;
    const body = retry ? retry.body : normaliseBody(draft);
    const problem = bodyProblem(body);
    if (problem) {
      setComposerError(problem);
      return;
    }
    // Sending the same text again after a failure is a retry of that message, not a new one.
    const failedTwin = pending.find((p) => p.status === "failed" && p.body === body);
    const clientId = retry?.clientId ?? failedTwin?.clientId ?? newClientId();
    inFlight.current = true;
    setSending(true);
    setComposerError(null);
    forceBottom.current = true;
    setPending((list) => [
      ...list.filter((p) => p.clientId !== clientId),
      { clientId, body, status: "sending" },
    ]);

    const result = await postJson<{ message: ChatMessage; created: boolean }>(
      `/api/conversations/${id}/messages`,
      { clientId, body },
    );
    inFlight.current = false;
    setSending(false);

    if (result.ok) {
      const saved = result.data.message;
      setPending((list) => list.filter((p) => p.clientId !== clientId));
      setMessages((current) => merge(current, [saved]));
      // Clear the box only if it still holds what was sent (the person may have kept typing).
      setDraft((current) => (normaliseBody(current) === body ? "" : current));
      typingOn.current = false;
      typingSentAt.current = 0;
      emitLocal({ type: "message", conversationId: id, message: saved });
      return;
    }
    if (result.code === "MESSAGING_NOT_ALLOWED") {
      const next = (result.body as { state?: ConversationState } | undefined)?.state;
      if (next) setDetail((current) => ({ ...current, state: next }));
    }
    if (result.code === "VALIDATION_ERROR") {
      setComposerError(result.fieldErrors?.body ?? result.message);
    }
    setPending((list) =>
      list.map((p) =>
        p.clientId === clientId ? { ...p, status: "failed", error: result.message } : p,
      ),
    );
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  };

  const lastMine = messages.findLast((m) => m.mine);
  const seen =
    lastMine && detail.otherLastReadAt ? detail.otherLastReadAt >= lastMine.createdAt : false;
  const remaining = MESSAGING_LIMITS.bodyMax - draft.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <h1 className="sr-only">Conversation with {name}</h1>
      <header className="flex items-center gap-2 border-b border-line bg-surface px-2 py-2 sm:px-4">
        <Link
          href="/messages"
          aria-label="Back to all messages"
          className="inline-flex size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted md:hidden"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        <Avatar name={detail.counterpart.displayName ?? "?"} src={detail.counterpart.photoUrl} />
        <div className="min-w-0 flex-1">
          <h2
            className={cn(
              "truncate text-body font-semibold",
              detail.counterpart.available ? "text-ink" : "text-ink-muted italic",
            )}
          >
            {name}
          </h2>
          <p className="truncate text-caption text-ink-muted" aria-live="polite">
            {otherTyping && open
              ? `${firstName} is typing…`
              : state !== "open"
                ? STATE_COPY[state].label
                : (detail.counterpart.occupationTitle ?? "Roommate match")}
          </p>
        </div>
        {detail.matchId && (
          <span className="hidden sm:inline-flex">
            <ButtonLink href={`/matches/${detail.matchId}`} variant="ghost" size="sm">
              View match
            </ButtonLink>
          </span>
        )}
        <DropdownMenu
          label="Conversation options"
          items={[
            ...(detail.matchId
              ? [
                  {
                    kind: "link" as const,
                    label: "View match",
                    icon: <HeartHandshake />,
                    href: `/matches/${detail.matchId}`,
                    hint: "Profile, compatibility and unmatch",
                  },
                  { kind: "separator" as const },
                ]
              : []),
            {
              label: "Report",
              icon: <Flag />,
              hint: "Later phase",
              disabled: true,
              onSelect: () => {},
            },
            {
              label: "Block",
              icon: <Ban />,
              hint: "Later phase",
              disabled: true,
              tone: "danger" as const,
              onSelect: () => {},
            },
          ]}
          trigger={({ ref, ...props }) => (
            <button
              ref={ref}
              type="button"
              aria-label="Conversation options"
              className="inline-flex size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted"
              {...props}
            >
              <MoreVertical aria-hidden="true" className="size-5" />
            </button>
          )}
        />
      </header>

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
      >
        <ConnectionNotice className="mx-auto mb-4 max-w-md" />
        <p className="mx-auto mb-5 flex max-w-md items-start gap-2 rounded-lg border border-sage-200 bg-sage-50 px-3 py-2 text-caption text-sage-700">
          <ShieldCheck aria-hidden="true" className="mt-px size-4 shrink-0" />
          Meet in a public place first and tell someone you trust. Don&apos;t share ID documents or
          payment details here.
        </p>

        {olderCursor && (
          <div className="mb-4 flex flex-col items-center gap-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadOlder()}
              disabled={loadingOlder}
            >
              {loadingOlder ? "Loading…" : "Load earlier messages"}
            </Button>
            {olderError && (
              <p role="alert" className="text-caption text-danger-700">
                {olderError}
              </p>
            )}
          </div>
        )}

        {messages.length === 0 && pending.length === 0 ? (
          <div className="mx-auto max-w-sm py-8 text-center">
            <p className="text-subheading font-semibold text-ink">
              {open ? `You and ${firstName} matched` : "No messages"}
            </p>
            <p className="mt-1 text-body-sm text-ink-muted">
              {open
                ? "Say hello — something you have in common is a good opener."
                : "Nothing was sent in this conversation."}
            </p>
          </div>
        ) : (
          <ol
            aria-label={`Messages with ${name}`}
            className="mx-auto flex max-w-2xl flex-col gap-1.5"
          >
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const newDay =
                !previous || marketDay(previous.createdAt) !== marketDay(message.createdAt);
              const isLastMine = message.id === lastMine?.id && pending.length === 0;
              return (
                <li key={message.id} className="flex flex-col">
                  {newDay && <DaySeparator iso={message.createdAt} />}
                  <Bubble mine={message.mine} senderName={message.mine ? "You" : name}>
                    {message.body}
                  </Bubble>
                  <span
                    className={cn(
                      "mt-0.5 px-1 text-micro text-ink-muted",
                      message.mine ? "self-end" : "self-start",
                    )}
                  >
                    <time dateTime={message.createdAt} title={formatDayAndTime(message.createdAt)}>
                      {formatTime(message.createdAt)}
                    </time>
                    {isLastMine && <> · {seen ? "Seen" : "Sent"}</>}
                  </span>
                </li>
              );
            })}
            {pending.map((item) => (
              <li key={item.clientId} className="flex flex-col">
                <Bubble mine senderName="You" pending={item.status}>
                  {item.body}
                </Bubble>
                {item.status === "sending" ? (
                  <span className="mt-0.5 self-end px-1 text-micro text-ink-muted">Sending…</span>
                ) : (
                  <span
                    role="alert"
                    className="mt-0.5 flex flex-wrap items-center justify-end gap-x-2 self-end px-1 text-micro text-danger-700"
                  >
                    <AlertCircle aria-hidden="true" className="size-3.5" />
                    Not sent{item.error ? ` — ${item.error}` : ""}
                    {open && (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void send(item)}
                        className="font-semibold underline underline-offset-2 disabled:opacity-60"
                      >
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPending((list) => list.filter((p) => p.clientId !== item.clientId))
                      }
                      className="font-semibold underline underline-offset-2"
                    >
                      Discard
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </div>

      {open ? (
        <form onSubmit={onSubmit} className="border-t border-line bg-surface px-3 py-3 sm:px-4">
          <div className="flex items-end gap-2">
            <label htmlFor={composerId} className="sr-only">
              Message {name}
            </label>
            <textarea
              id={composerId}
              rows={1}
              value={draft}
              maxLength={MESSAGING_LIMITS.bodyMax}
              aria-describedby={composerHintId}
              aria-invalid={composerError ? true : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                if (composerError) setComposerError(null);
                signalTyping(event.target.value);
              }}
              onKeyDown={onComposerKeyDown}
              placeholder={`Message ${firstName}…`}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-body-sm text-ink placeholder:text-ink-subtle [field-sizing:content] focus-visible:border-primary-600"
            />
            <IconButton
              type="submit"
              label={sending ? "Sending message" : "Send message"}
              icon={<SendHorizontal />}
              variant="primary"
              disabled={sending || draft.trim().length === 0}
            />
          </div>
          <p id={composerHintId} className="mt-1 flex justify-between gap-2 px-1 text-micro">
            {composerError ? (
              <span role="alert" className="font-medium text-danger-700">
                {composerError}
              </span>
            ) : (
              <span className="text-ink-muted">Enter to send · Shift+Enter for a new line</span>
            )}
            {remaining < 200 && (
              <span className={remaining < 0 ? "text-danger-700" : "text-ink-muted"}>
                {remaining} characters left
              </span>
            )}
          </p>
        </form>
      ) : (
        <div role="status" className="border-t border-line bg-surface-muted px-4 py-4 text-center">
          <p className="text-body-sm font-semibold text-ink">{STATE_COPY[state].label}</p>
          <p className="mx-auto mt-1 max-w-md text-caption text-ink-muted">
            {STATE_COPY[state].text}
          </p>
        </div>
      )}
    </div>
  );
}

function DaySeparator({ iso }: { iso: string }) {
  return (
    <span className="my-3 self-center rounded-full bg-surface-muted px-3 py-0.5 text-micro font-medium text-ink-muted">
      {dayLabel(iso)}
    </span>
  );
}

/** Message text is rendered as text (never HTML), with its line breaks kept. */
function Bubble({
  mine,
  senderName,
  pending,
  children,
}: {
  mine: boolean;
  senderName: string;
  pending?: PendingMessage["status"];
  children: string;
}) {
  return (
    <div
      className={cn(
        "max-w-[85%] rounded-2xl px-3.5 py-2 text-body-sm sm:max-w-[70%]",
        mine ? "self-end rounded-br-md" : "self-start rounded-bl-md",
        pending === "failed"
          ? "border border-danger-200 bg-danger-50 text-ink"
          : pending === "sending"
            ? "bg-primary-600/70 text-ink-inverse"
            : mine
              ? "bg-primary-600 text-ink-inverse"
              : "border border-line bg-surface text-ink",
      )}
    >
      <span className="sr-only">{senderName}: </span>
      <span className="break-words whitespace-pre-wrap">{children}</span>
    </div>
  );
}

export function NoConversationSelected() {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <EmptyState
        size="page"
        headingLevel="h2"
        icon={<MessageCircle />}
        title="Choose a conversation"
        description="Pick someone from the list to read and reply. Only people you've matched with appear here."
      />
    </div>
  );
}

/** Same view for "doesn't exist" and "not yours": conversation ids can't be probed. */
export function ConversationUnavailable() {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <EmptyState
        size="page"
        headingLevel="h2"
        icon={<MessageCircle />}
        title="Conversation not available"
        description="It may have been removed, or it isn't one of yours."
        action={
          <ButtonLink href="/messages" variant="secondary">
            Back to messages
          </ButtonLink>
        }
      />
    </div>
  );
}
