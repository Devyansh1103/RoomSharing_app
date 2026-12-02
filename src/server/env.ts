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
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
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
