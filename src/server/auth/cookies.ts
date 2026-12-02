import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/server/env";
import {
  INSECURE_COOKIE_NAME,
  SECURE_COOKIE_NAME,
  readSessionToken,
  sessionCookieName,
} from "./session-config";

/**
 * Secure cookies whenever the app is served over https (APP_ORIGIN). Production refuses
 * to start with a non-https APP_ORIGIN other than localhost (see env.ts).
 */
export function cookiesAreSecure(): boolean {
  const { APP_ORIGIN, NODE_ENV } = getServerEnv();
  if (APP_ORIGIN) return APP_ORIGIN.startsWith("https://");
  return NODE_ENV === "production";
}

/** True when the request carries any session cookie, even a malformed one. */
export function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies.has(SECURE_COOKIE_NAME) || request.cookies.has(INSECURE_COOKIE_NAME);
}

export function getRequestSessionToken(request: NextRequest): string | null {
  return readSessionToken((name) => request.cookies.get(name)?.value);
}

/**
 * HttpOnly: not readable by page JavaScript. SameSite=Lax: not sent on cross-site POSTs.
 * Path=/ and no Domain: host-only. Expires mirrors the server-side session expiry.
 */
export function setSessionCookie(response: NextResponse, token: string, expiresAt: Date) {
  const secure = cookiesAreSecure();
  response.cookies.set(sessionCookieName(secure), token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    priority: "high",
  });
}

/** Clears both possible cookie names (covers an http→https switch). */
export function clearSessionCookie(response: NextResponse) {
  const secure = cookiesAreSecure();
  for (const name of [SECURE_COOKIE_NAME, INSECURE_COOKIE_NAME]) {
    if (name === SECURE_COOKIE_NAME && !secure) {
      // A __Host- cookie can only be (over)written by a Secure response; skip on http.
      continue;
    }
    response.cookies.set(name, "", {
      httpOnly: true,
      secure: name === SECURE_COOKIE_NAME ? true : secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
}
