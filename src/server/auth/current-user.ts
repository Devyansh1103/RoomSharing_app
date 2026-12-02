import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import type { PublicUser } from "@/lib/auth/types";
import { readSessionToken } from "./session-config";
import { validateSessionToken, type SessionValidation } from "./session";
import { toPublicUser } from "./user-dto";

export type CurrentUserResult =
  | { status: "authenticated"; user: PublicUser }
  | { status: "unauthenticated"; reason: Exclude<SessionValidation, { ok: true }>["reason"] };

/**
 * Data Access Layer entry point for Server Components: reads the session cookie and
 * validates it against the database (authoritative — not an optimistic cookie check).
 * Memoised per render pass with React `cache`. Must be called inside a <Suspense>
 * boundary because it reads request data (Cache Components).
 *
 * Server Components cannot set cookies, so sliding renewal of the cookie happens through
 * GET /api/auth/me, which the client session provider calls on load and on focus.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUserResult> => {
  // Session validity depends on the current time and the database: always request-time,
  // never part of a prerender (including runtime prefetch prerenders).
  await connection();
  const store = await cookies();
  const token = readSessionToken((name) => store.get(name)?.value);
  const result = await validateSessionToken(token);
  if (!result.ok) return { status: "unauthenticated", reason: result.reason };
  return { status: "authenticated", user: toPublicUser(result.user) };
});
