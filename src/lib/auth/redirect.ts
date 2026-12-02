/** Where people land after signing in when no (safe) destination was requested. */
export const DEFAULT_AFTER_LOGIN = "/home";

const AUTH_PAGES = ["/login", "/signup"];

/**
 * Validates a post-login destination taken from the URL (`?next=`). Only same-site
 * relative paths are allowed, so the parameter cannot be used as an open redirect.
 * Anything doubtful falls back to DEFAULT_AFTER_LOGIN.
 */
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) return DEFAULT_AFTER_LOGIN;
  // Must be a path: "/x", never "//host", "/\host" or a scheme.
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return DEFAULT_AFTER_LOGIN;
  }
  // Reject control characters and backslashes anywhere (browsers normalise "\" to "/").
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return DEFAULT_AFTER_LOGIN;

  let url: URL;
  try {
    url = new URL(raw, "http://placeholder.invalid");
  } catch {
    return DEFAULT_AFTER_LOGIN;
  }
  if (url.origin !== "http://placeholder.invalid") return DEFAULT_AFTER_LOGIN;
  // Dot-segment normalisation can turn "/..//evil.example" into "//evil.example",
  // which a browser would treat as a protocol-relative (cross-origin) URL.
  if (url.pathname.startsWith("//")) return DEFAULT_AFTER_LOGIN;
  if (url.pathname.startsWith("/api/") || url.pathname === "/api") return DEFAULT_AFTER_LOGIN;
  if (AUTH_PAGES.includes(url.pathname)) return DEFAULT_AFTER_LOGIN;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Builds the login URL that returns the person to `path` afterwards. */
export function loginPathFor(path: string, reason?: "expired" | "signed-out"): string {
  const params = new URLSearchParams();
  const next = safeNextPath(path);
  if (next !== DEFAULT_AFTER_LOGIN) params.set("next", next);
  if (reason) params.set("reason", reason);
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}
