import "server-only";
import type { z } from "zod";
import { STATE_COPY } from "@/lib/messaging/policy";
import type { ConversationState } from "@/lib/messaging/types";
import type { ApiAuth } from "@/server/auth/guard";
import { limiters, type FixedWindowLimiter } from "@/server/auth/rate-limit";
import { errors, jsonError } from "@/server/http/responses";

type SignedIn = Extract<ApiAuth, { ok: true }>;

/** Same response for "doesn't exist", "not yours" and "not a valid id": ids can't be probed. */
export const conversationNotFound = () =>
  jsonError(404, "CONVERSATION_NOT_FOUND", "This conversation isn't available.");

export const badMessagingCursor = (what: "conversations" | "messages") =>
  jsonError(400, "VALIDATION_ERROR", `This page of ${what} has expired. Reload to start again.`, {
    fieldErrors: { cursor: "Invalid cursor." },
  });

/** 409 with the conversation's state, so the client can show why sending stopped. */
export function notAllowedResponse(state: ConversationState | undefined): Response {
  const copy = state && state !== "open" ? STATE_COPY[state] : STATE_COPY.ended;
  return Response.json(
    {
      error: { code: "MESSAGING_NOT_ALLOWED", message: copy.text },
      state: state ?? "ended",
    },
    { status: 409, headers: { "Cache-Control": "no-store" } },
  );
}

/** First message per field, as the rest of the API reports validation errors. */
export function validationError(error: z.ZodError, fallbackField: string, message: string) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : fallbackField;
    fieldErrors[key] ??=
      issue.code === "unrecognized_keys" ? "This field can't be sent." : issue.message;
  }
  return jsonError(400, "VALIDATION_ERROR", message, { fieldErrors });
}

function limit(limiter: FixedWindowLimiter, auth: SignedIn, message: string): Response | null {
  const result = limiter.hit(auth.user.id);
  return result.allowed ? null : errors.rateLimited(result.retryAfterSeconds, message);
}

export const limitConversationReads = (auth: SignedIn) =>
  limit(
    limiters.conversationReadsPerUser,
    auth,
    "You've opened your messages a lot in a short time. Please try again later.",
  );

export const limitConversationStarts = (auth: SignedIn) =>
  limit(
    limiters.conversationStartsPerUser,
    auth,
    "You've opened a lot of conversations in a short time. Please try again later.",
  );

/** Both the per-minute burst limit and the hourly one. */
export const limitMessageSends = (auth: SignedIn) =>
  limit(
    limiters.messageSendsPerMinute,
    auth,
    "You're sending messages very quickly. Wait a moment, then try again.",
  ) ??
  limit(
    limiters.messageSendsPerHour,
    auth,
    "You've sent a lot of messages in the last hour. Please try again later.",
  );

export const limitMessagingSignals = (auth: SignedIn) =>
  limit(limiters.messagingSignalsPerUser, auth, "Too many updates in a short time.");

export const limitRealtimeConnects = (auth: SignedIn) =>
  limit(
    limiters.realtimeConnectsPerUser,
    auth,
    "Too many live connections in a short time. Please try again later.",
  );
