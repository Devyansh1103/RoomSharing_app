import "server-only";
import type { NextRequest } from "next/server";
import { getServerEnv } from "@/server/env";
import { errors } from "./responses";

/**
 * CSRF defence for cookie-authenticated, state-changing endpoints (decision D21):
 *
 * 1. The session cookie is SameSite=Lax, so cross-site POSTs don't carry it.
 * 2. The Origin header must equal the app's origin (APP_ORIGIN, or the request's own
 *    origin in development). Browsers always send Origin on cross-origin POSTs.
 * 3. Bodies must be application/json, which a cross-site HTML form cannot send without a
 *    CORS preflight — and no CORS headers are ever granted.
 *
 * Returns an error response to send, or null when the request may proceed.
 */
export function checkSameOrigin(request: NextRequest): Response | null {
  const origin = request.headers.get("origin");
  const expected = getServerEnv().APP_ORIGIN ?? request.nextUrl.origin;
  if (origin !== null) {
    return origin === expected ? null : errors.forbiddenOrigin();
  }
  // Some same-origin requests omit Origin; Fetch Metadata is the fallback signal.
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  // Non-browser clients (tests, curl) send neither header. They cannot ride a victim's
  // cookies, so allowing them does not create a CSRF path.
  if (site === null) return null;
  return errors.forbiddenOrigin();
}

export type JsonBody = { ok: true; body: unknown } | { ok: false; response: Response };

/** Reads a JSON body with a size cap. Rejects other content types (see CSRF note above). */
export async function readJsonBody(request: NextRequest, maxBytes = 16 * 1024): Promise<JsonBody> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type)) {
    return { ok: false, response: errors.unsupportedMediaType() };
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    return { ok: false, response: errors.invalidJson() };
  }
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, response: errors.invalidJson() };
  }
}

/**
 * Best-effort client address for rate limiting. Next sets x-forwarded-for to the socket
 * address when absent; behind a proxy, the right-most entry is the one our proxy added.
 * Limitation: without a trusted proxy in front, a client can spoof this header, so
 * per-IP limits are a speed bump while per-account limits remain authoritative.
 */
export function clientAddress(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const last = forwarded
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  return last || request.headers.get("x-real-ip") || "unknown";
}
