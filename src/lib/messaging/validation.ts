import { z } from "zod";
import { MESSAGING_LIMITS } from "./policy";

/** Trims the message and normalises line breaks; runs of blank lines are kept to one. */
export function normaliseBody(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Why a message can't be sent, or null. Used by the composer and the server. */
export function bodyProblem(body: string): string | null {
  if (body.length === 0) return "Write a message first.";
  if (body.length > MESSAGING_LIMITS.bodyMax) {
    return `Keep messages to ${MESSAGING_LIMITS.bodyMax} characters or fewer.`;
  }
  // Control characters other than line breaks and tabs have no place in a chat message.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(body)) {
    return "Remove the unusual characters from your message.";
  }
  return null;
}

/**
 * POST /api/conversations/:id/messages body. The sender and the conversation's participants come
 * from the session and the database; only the text and the browser's idempotency key are sent.
 */
export const sendMessageSchema = z.strictObject({
  clientId: z.uuid({ error: "Missing message id." }),
  body: z
    .string({ error: "Write your message as text." })
    .transform(normaliseBody)
    .superRefine((value, ctx) => {
      const problem = bodyProblem(value);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    }),
});

export const markReadSchema = z.strictObject({
  messageId: z.uuid({ error: "Missing message id." }),
});

export const typingSchema = z.strictObject({
  typing: z.boolean({ error: "Say whether you're typing." }),
});
