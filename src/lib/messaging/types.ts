import type { NotificationRealtimeEvent } from "@/lib/notifications/types";

/**
 * Match-based messaging (Phase 10). Shapes shared by the API, the realtime stream and the UI.
 * No account ids, emails or phone numbers appear in any of them.
 */

/**
 * Whether a conversation takes new messages:
 * - "open": the match is active and both people are available;
 * - "ended": the match was ended (unmatched) — the history stays readable, nobody can send;
 * - "unavailable": either person hid their profile or their account isn't active (paused for both).
 */
export type ConversationState = "open" | "ended" | "unavailable";

/** The other person as a conversation shows them (their match-level public profile, trimmed). */
export type ConversationCounterpart =
  | {
      available: true;
      displayName: string;
      photoUrl: string | null;
      occupationTitle: string | null;
    }
  | { available: false; displayName: null; photoUrl: null; occupationTitle: null };

export interface ChatMessage {
  id: string;
  conversationId: string;
  body: string;
  createdAt: string;
  /** Sent by the viewer. */
  mine: boolean;
  /** The sender's own idempotency key; only on the viewer's own messages. */
  clientId: string | null;
}

export interface ConversationListItem {
  id: string;
  state: ConversationState;
  counterpart: ConversationCounterpart;
  /** The newest message (preview-length), or null before the first one. */
  lastMessage: { body: string; mine: boolean; createdAt: string } | null;
  lastActivityAt: string;
  /** Messages from the other person newer than what the viewer has read. */
  unreadCount: number;
}

export interface ConversationPage {
  conversations: ConversationListItem[];
  nextCursor: string | null;
}

export interface ConversationDetail {
  id: string;
  /** The match this conversation belongs to; null once it has ended (its page is gone). */
  matchId: string | null;
  state: ConversationState;
  counterpart: ConversationCounterpart;
  createdAt: string;
  /** When the other person last read it (drives "Seen"); null if never. */
  otherLastReadAt: string | null;
}

/** Messages, oldest first for display; `nextCursor` fetches older ones. */
export interface MessagePage {
  messages: ChatMessage[];
  nextCursor: string | null;
}

/** Events on the realtime stream (`GET /api/realtime`, Server-Sent Events). */
export type RealtimeEvent =
  | { type: "message"; conversationId: string; message: ChatMessage }
  /** `reader`: "other" when the other person read your messages; "me" when you did (another tab). */
  | { type: "read"; conversationId: string; readAt: string; reader: "me" | "other" }
  | { type: "typing"; conversationId: string; typing: boolean }
  | { type: "conversation"; conversationId: string; state: ConversationState }
  /** Phase 11: notifications share the same stream. */
  | NotificationRealtimeEvent;
