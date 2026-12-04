import "server-only";

/**
 * Minimal structured logger (one JSON line per event).
 *
 * PII rule (TRD §9): log event names, opaque ids and reason codes only. Never pass
 * emails, names, passwords, password hashes, session tokens, cookies or request bodies.
 * `safeFields` drops any key on the deny-list as a second line of defence.
 */
type Level = "info" | "warn" | "error";
type Fields = Record<string, string | number | boolean | null | undefined>;

// Phase 12 adds phone numbers, one-time codes and identity document fields.
const DENY =
  /pass|token|secret|cookie|email|hash|authorization|fullname|^name$|phone|otp|aadhaar|document|signature/i;

function safeFields(fields: Fields): Fields {
  const out: Fields = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = DENY.test(key) ? "[redacted]" : value;
  }
  return out;
}

function write(level: Level, event: string, fields: Fields = {}) {
  if (process.env.NODE_ENV === "test" && process.env.LOG_IN_TESTS !== "1") return;
  const line = JSON.stringify({
    level,
    event,
    at: new Date().toISOString(),
    ...safeFields(fields),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

/** Describe an error without its message (messages can echo user input) — class and code only. */
export function errorKind(error: unknown): Fields {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return { errorName: error.name, errorCode: typeof code === "string" ? code : undefined };
  }
  return { errorName: typeof error };
}

export const log = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
