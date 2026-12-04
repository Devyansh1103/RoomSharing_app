import { z } from "zod";
import { VERIFICATION_LIMITS } from "./catalog";
import { normalizeIndianMobile } from "./phone";

/** Request bodies for the verification API (Phase 12). Unknown fields are rejected. */

export const emailConfirmSchema = z.strictObject({
  // 32 random bytes, base64url: 43 characters.
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "This link isn't valid."),
});

export const phoneRequestSchema = z.strictObject({
  phone: z
    .string()
    .max(32)
    .transform((value, ctx) => {
      const e164 = normalizeIndianMobile(value);
      if (!e164) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a 10-digit Indian mobile number, for example 98765 43210.",
        });
        return z.NEVER;
      }
      return e164;
    }),
});

export const phoneConfirmSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_LIMITS.phoneCodeLength}}$`),
      `Enter the ${VERIFICATION_LIMITS.phoneCodeLength}-digit code.`,
    ),
});

/** Agreeing to the current consent text: the version must be the one shown. */
export const consentSchema = (version: string) =>
  z.strictObject({
    consent: z.literal(true, "Please confirm to continue."),
    consentVersion: z.literal(version, "This page is out of date. Reload and try again."),
  });

export const reviewDecisionSchema = z.strictObject({
  decision: z.enum(["VERIFIED", "REJECTED"]),
  /** Required when declining: tells the owner what to fix. Shown to the owner only. */
  note: z.string().trim().max(VERIFICATION_LIMITS.decisionNoteMax).optional(),
});
