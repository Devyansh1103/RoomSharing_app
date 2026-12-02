import { z } from "zod";

/**
 * Validation rules shared by the sign-up/login forms (instant feedback) and the API
 * (authoritative). The server never trusts the client copy of these checks.
 *
 * Password policy (Proposed, decision D20): follows NIST SP 800-63B guidance —
 * length and a blocklist instead of composition rules (no forced symbols/digits).
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const FULL_NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 254;

/** Version identifier stored with each consent record. Bump when the terms change. */
export const TERMS_VERSION = "draft-2026-12";

/**
 * Very common passwords that satisfy the length rule. Short ones are already rejected by
 * length. A breached-password service (e.g. k-anonymity range API) is a later hardening step.
 */
const COMMON_PASSWORDS = new Set([
  "1234567890",
  "12345678910",
  "123456789012",
  "0987654321",
  "1111111111",
  "0000000000",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "qwertyuiop",
  "qwerty1234",
  "qwerty12345",
  "qwerty123456",
  "asdfghjkl1",
  "zxcvbnm123",
  "password12",
  "password123",
  "password1234",
  "password@123",
  "passw0rd123",
  "iloveyou12",
  "iloveyou123",
  "abcdefghij",
  "abcd123456",
  "abc1234567",
  "letmein123",
  "welcome123",
  "welcome@123",
  "admin12345",
  "administrator",
  "princess123",
  "sunshine123",
  "football123",
  "baseball123",
  "superman123",
  "india12345",
  "india@123",
  "changeme123",
  "roomsharing",
  "roomsharing1",
  "roomsharing123",
  "roommate123",
]);

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

// Control characters (including newlines) are never valid in a display name.
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

export const emailSchema = z
  .string({ error: "Enter your email address." })
  .trim()
  .min(1, "Enter your email address.")
  .max(EMAIL_MAX_LENGTH, "That email address is too long.")
  .pipe(z.email({ error: "Enter a valid email address, like name@example.com." }))
  .transform(normalizeEmail);

export const fullNameSchema = z
  .string({ error: "Enter your full name." })
  .transform((value) => value.trim().replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(1, "Enter your full name.")
      .max(FULL_NAME_MAX_LENGTH, `Use ${FULL_NAME_MAX_LENGTH} characters or fewer.`)
      .refine((value) => !CONTROL_CHARS.test(value), "Your name contains unsupported characters.")
      .refine((value) => /\p{L}/u.test(value), "Your name should include at least one letter."),
  );

/** Returns a user-facing problem with a new password, or null if it is acceptable. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  }
  if (password.trim().length === 0) return "Your password can't be only spaces.";
  if (new Set(password).size < 4) return "Use more variety — this password is too repetitive.";
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return "This password is too common. Try a longer phrase that's unique to you.";
  }
  const local = email ? normalizeEmail(email).split("@")[0] : "";
  if (local.length >= 4 && password.toLowerCase().includes(local)) {
    return "Don't include your email address in your password.";
  }
  return null;
}

/**
 * Field-level rules run even when other fields are invalid, so every problem is reported
 * at once. Only the "contains your email" rule needs the email and runs at object level.
 */
const newPasswordSchema = z.string({ error: "Create a password." }).superRefine((value, ctx) => {
  const problem = passwordProblem(value);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

/** Body of POST /api/auth/register. */
export const registerSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    password: newPasswordSchema,
    acceptTerms: z.literal(true, {
      error: "You need to agree to the Terms and Privacy Policy to create an account.",
    }),
    confirmAge: z.literal(true, { error: "You must be 18 or older to use this service." }),
  })
  .superRefine((data, ctx) => {
    const problem = passwordProblem(data.password, data.email);
    if (problem) ctx.addIssue({ code: "custom", path: ["password"], message: problem });
  });

export type RegisterInput = z.input<typeof registerSchema>;
export type RegisterData = z.output<typeof registerSchema>;

/** Body of POST /api/auth/login. No strength rules here: they would leak policy changes. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string({ error: "Enter your password." })
    .min(1, "Enter your password.")
    .max(1024, "Enter your password."),
});

export type LoginInput = z.input<typeof loginSchema>;
export type LoginData = z.output<typeof loginSchema>;

/** Flattens Zod issues into { field: firstMessage } for forms and API responses. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
