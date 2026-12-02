/**
 * Session lifetimes and cookie settings. No `server-only` here: `src/proxy.ts` imports
 * the cookie name and token shape. Nothing in this file is secret.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Idle timeout: a session unused for this long expires. */
export const SESSION_IDLE_TTL_MS = 7 * DAY_MS;
/** Sessions are extended (sliding expiry) once less than this much lifetime remains. */
export const SESSION_RENEW_THRESHOLD_MS = SESSION_IDLE_TTL_MS / 2;
/** Absolute cap: however active, a session ends this long after sign-in. */
export const SESSION_ABSOLUTE_TTL_MS = 30 * DAY_MS;

/**
 * Cookie name. With https the `__Host-` prefix makes the browser enforce
 * Secure + Path=/ + no Domain, so subdomains cannot plant or read it.
 */
export const SECURE_COOKIE_NAME = "__Host-rs_session";
export const INSECURE_COOKIE_NAME = "rs_session";

/** 32 random bytes, base64url without padding. */
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function sessionCookieName(secure: boolean): string {
  return secure ? SECURE_COOKIE_NAME : INSECURE_COOKIE_NAME;
}

/** Reads whichever session cookie is present (proxy + server components). */
export function readSessionToken(get: (name: string) => string | undefined): string | null {
  const token = get(SECURE_COOKIE_NAME) ?? get(INSECURE_COOKIE_NAME);
  return token && SESSION_TOKEN_PATTERN.test(token) ? token : null;
}
