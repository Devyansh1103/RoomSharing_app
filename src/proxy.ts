import { NextResponse, type NextRequest } from "next/server";
import { loginPathFor } from "@/lib/auth/redirect";
import { isProtectedPath, REQUESTED_PATH_HEADER } from "@/lib/auth/routes";
import { readSessionToken } from "@/server/auth/session-config";

/**
 * Optimistic route protection (Next.js Proxy, formerly Middleware).
 *
 * It only checks that a well-formed session cookie exists — no database access, per the
 * Next.js guidance — and sends visitors without one to /login?next=<path>.
 * The authoritative checks are:
 *   - the (app) layout's server-side session gate (database lookup) for pages, and
 *   - requireApiUser() inside every protected API route.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (!isProtectedPath(pathname)) return NextResponse.next();

  const token = readSessionToken((name) => request.cookies.get(name)?.value);
  if (!token) {
    return NextResponse.redirect(new URL(loginPathFor(`${pathname}${search}`), request.nextUrl));
  }

  // Tell the server gate where the person was going, in case the session turns out to
  // be expired and they need to sign in again. Client-supplied values are overwritten.
  const headers = new Headers(request.headers);
  headers.set(REQUESTED_PATH_HEADER, `${pathname}${search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Pages only: API routes authenticate themselves and must answer 401, not redirect.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
