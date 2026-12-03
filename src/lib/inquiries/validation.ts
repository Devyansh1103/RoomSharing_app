import { z } from "zod";
import { contentIssue, type ContentIssue } from "@/lib/listings/values";

/** Limits for inquiries (Phase 9, D104). */
export const INQUIRY_LIMITS = {
  /** Characters in the optional introduction (also a database CHECK). */
  messageMax: 500,
  /** Inquiries one person may ever send about one listing (a new one needs the last to end). */
  perListingTotal: 3,
  /** New inquiries per person per rolling 24 hours, counted in the database. */
  perDay: 20,
} as const;

/** The re-inquiry rule in words, for the UI. */
export const INQUIRY_LIMITS_COPY = `up to ${INQUIRY_LIMITS.perListingTotal} inquiries per listing in all, and not after a decline`;

const MESSAGE_PROBLEMS: Record<ContentIssue, string> = {
  contact:
    "Keep phone numbers, emails and links out of your message. Contact details aren't shared through inquiries.",
  discrimination: "Messages can't include preferences about religion, caste or community.",
  profanity: "Please remove offensive language.",
  shouting: "Please don't write in capital letters.",
};

/** Trims, normalises line breaks and collapses blank runs. Empty means "no message". */
export function normaliseMessage(raw: string): string | null {
  const text = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > 0 ? text : null;
}

/** Why the introduction can't be sent, or null. Used by the form and the server. */
export function messageProblem(message: string | null): string | null {
  if (message === null) return null;
  if (message.length > INQUIRY_LIMITS.messageMax) {
    return `Use ${INQUIRY_LIMITS.messageMax} characters or fewer.`;
  }
  // Control characters other than line breaks and tabs have no place in a short note.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(message)) {
    return "Remove the unusual characters from your message.";
  }
  const issue = contentIssue(message);
  return issue ? MESSAGE_PROBLEMS[issue] : null;
}

/**
 * POST /api/listings/:listingId/inquiries body. Only the message can be sent: the listing comes
 * from the URL and the recipient from the database, so any other field is rejected.
 */
export const createInquirySchema = z.strictObject({
  message: z
    .union([z.string(), z.null()], { error: "Write your message as text." })
    .optional()
    .transform((value) => (typeof value === "string" ? normaliseMessage(value) : null))
    .superRefine((value, ctx) => {
      const problem = messageProblem(value);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    }),
});

export type CreateInquiryInput = z.infer<typeof createInquirySchema>;
