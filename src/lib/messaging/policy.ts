import type { ConversationState } from "./types";

/** Messaging rules (Phase 10, D114–D126). Pure; shared by the server and the UI. */
export const MESSAGING_LIMITS = {
  /** Characters per message (also a database CHECK). */
  bodyMax: 2000,
  /** Messages per page of history. */
  pageSize: 30,
  pageMax: 50,
  /** Characters of the last message shown in the conversation list. */
  previewMax: 120,
  /** The browser sends "typing" at most this often while the person types. */
  typingIntervalMs: 3000,
  /** The other side hides "typing…" this long after the last signal. */
  typingTimeoutMs: 6000,
} as const;

/**
 * What happens to a conversation when its match ends (D117). "read-only": both people can still
 * read the history and nobody can send. "hidden": it disappears for both (kept in the database).
 */
export const UNMATCHED_CONVERSATIONS: "read-only" | "hidden" = "read-only";

export interface StateInputs {
  matchActive: boolean;
  /** Both people's accounts are active and their profiles exist and aren't Hidden. */
  otherAvailable: boolean;
}

export function conversationState({ matchActive, otherAvailable }: StateInputs): ConversationState {
  if (!matchActive) return "ended";
  return otherAvailable ? "open" : "unavailable";
}

export const canSend = (state: ConversationState) => state === "open";

export const STATE_COPY: Record<
  Exclude<ConversationState, "open">,
  { label: string; text: string }
> = {
  ended: {
    label: "Conversation ended",
    text: "This match has ended, so no new messages can be sent. The history stays here for both of you.",
  },
  unavailable: {
    label: "Messaging paused",
    text: "Messages are paused while one of you has a hidden profile or an inactive account. The history stays here.",
  },
};
