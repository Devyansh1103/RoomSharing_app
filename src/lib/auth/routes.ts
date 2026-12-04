/**
 * Pages that require a signed-in user. Keep in sync with the routes in src/app/(app).
 * Used by src/proxy.ts (optimistic redirect) and tests. The authoritative check is the
 * (app) layout's server-side session gate.
 */
export const PROTECTED_PREFIXES = [
  "/home",
  "/discover",
  "/matches",
  "/inquiries",
  "/messages",
  "/notifications",
  "/listings",
  "/profile",
  "/settings",
] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Request header the proxy uses to tell the server gate which page was requested. */
export const REQUESTED_PATH_HEADER = "x-rs-requested-path";
