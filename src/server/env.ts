import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once. Secrets never reach the client bundle: this module
 * is `server-only`, and nothing here is prefixed NEXT_PUBLIC_.
 * Variables are documented in `.env.example` and docs/phase-2/security.md.
 */
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z
      .string({ error: "DATABASE_URL is required (PostgreSQL connection string)." })
      .min(1, "DATABASE_URL is required (PostgreSQL connection string).")
      .refine((value) => /^postgres(ql)?:\/\//.test(value), {
        message: "DATABASE_URL must be a postgres:// or postgresql:// URL.",
      }),
    /**
     * Public origin of the app, e.g. https://app.example.com. Used for the CSRF Origin
     * check and to decide whether cookies are Secure. Required in production.
     */
    APP_ORIGIN: z
      .url({ message: "APP_ORIGIN must be an absolute URL such as https://app.example.com." })
      .optional()
      .transform((value) => (value ? new URL(value).origin : undefined)),
    /**
     * Phase 11 email channel. "none" (default): email notifications are unavailable and can't be
     * turned on. "dev": nothing is sent — each email is written as a JSON file to DEV_MAIL_DIR
     * for inspection (refused in production). A real provider is added as another transport.
     */
    EMAIL_TRANSPORT: z.enum(["none", "dev"]).default("none"),
    EMAIL_FROM: z.string().max(200).optional(),
    DEV_MAIL_DIR: z.string().default(".data/dev-mail"),
    /**
     * Phase 11 Web Push (VAPID, RFC 8292). All three or none; generate with
     * `node scripts/generate-vapid-keys.mjs`. The private key never leaves the server.
     */
    VAPID_PUBLIC_KEY: z
      .string()
      .regex(/^[A-Za-z0-9_-]{87}$/, {
        message: "VAPID_PUBLIC_KEY must be a base64url P-256 public key (87 characters).",
      })
      .optional(),
    VAPID_PRIVATE_KEY: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/, {
        message: "VAPID_PRIVATE_KEY must be a base64url P-256 private key (43 characters).",
      })
      .optional(),
    VAPID_SUBJECT: z
      .string()
      .regex(/^(mailto:\S+@\S+|https:\/\/\S+)$/, {
        message: "VAPID_SUBJECT must be a mailto: address or an https:// URL.",
      })
      .optional(),
    /** Phase 11: the in-process delivery worker for email and push ("off" to run none here). */
    NOTIFICATION_WORKER: z.enum(["on", "off"]).default("on"),
  })
  .superRefine((env, ctx) => {
    const vapid = [env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT];
    if (vapid.some(Boolean) && !vapid.every(Boolean)) {
      ctx.addIssue({
        code: "custom",
        path: ["VAPID_PUBLIC_KEY"],
        message: "Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT together, or none.",
      });
    }
    if (env.NODE_ENV !== "production") return;
    if (env.EMAIL_TRANSPORT === "dev") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_TRANSPORT"],
        message: 'EMAIL_TRANSPORT "dev" only writes files and is not allowed in production.',
      });
    }
    if (!env.APP_ORIGIN) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_ORIGIN"],
        message: "APP_ORIGIN is required in production.",
      });
      return;
    }
    const { protocol, hostname } = new URL(env.APP_ORIGIN);
    const local = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
    if (protocol !== "https:" && !local) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_ORIGIN"],
        message: "APP_ORIGIN must use https in production (http is allowed only for localhost).",
      });
    }
  });

export type ServerEnv = z.infer<typeof schema>;

export class EnvConfigError extends Error {
  constructor(issues: string[]) {
    super(`Invalid server configuration:\n  - ${issues.join("\n  - ")}`);
    this.name = "EnvConfigError";
  }
}

let cached: ServerEnv | undefined;

/** Parses process.env. Throws EnvConfigError listing every problem (never the values). */
export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  const result = schema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    APP_ORIGIN: process.env.APP_ORIGIN || undefined,
    EMAIL_TRANSPORT: process.env.EMAIL_TRANSPORT || undefined,
    EMAIL_FROM: process.env.EMAIL_FROM || undefined,
    DEV_MAIL_DIR: process.env.DEV_MAIL_DIR || undefined,
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || undefined,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || undefined,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT || undefined,
    NOTIFICATION_WORKER: process.env.NOTIFICATION_WORKER || undefined,
  });
  if (!result.success) {
    throw new EnvConfigError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`),
    );
  }
  cached = result.data;
  return cached;
}

/** Test hook: forget the parsed environment so a test can change process.env. */
export function resetServerEnvForTests() {
  cached = undefined;
}
