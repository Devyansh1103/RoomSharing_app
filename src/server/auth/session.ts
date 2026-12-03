import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { AccountStatus } from "@/generated/prisma/client";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";
import {
  SESSION_ABSOLUTE_TTL_MS,
  SESSION_IDLE_TTL_MS,
  SESSION_RENEW_THRESHOLD_MS,
  SESSION_TOKEN_PATTERN,
} from "./session-config";
import { toPublicUser, userPublicSelect, type PublicUserRow } from "./user-dto";

/**
 * Database-backed sessions.
 *
 * - The token is 256 bits from the OS CSPRNG and is only ever sent to the browser in an
 *   HttpOnly cookie. It is not a JWT and carries no data.
 * - The database stores SHA-256(token). Lookup is by that hash (unique index), so a read
 *   of the sessions table does not reveal usable cookies.
 * - Expiry is sliding (idle TTL) with an absolute cap. Expired rows are deleted on access.
 */

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export interface CreatedSession {
  token: string;
  expiresAt: Date;
}

export async function createSession(userId: string, now = new Date()): Promise<CreatedSession> {
  const token = generateSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_IDLE_TTL_MS);
  await getDb().session.create({
    data: {
      tokenHash: hashSessionToken(token),
      userId,
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
    },
  });
  return { token, expiresAt };
}

export type SessionValidation =
  | { ok: true; user: PublicUserRow; sessionId: string; expiresAt: Date; renewed: boolean }
  | { ok: false; reason: "missing" | "malformed" | "not-found" | "expired" | AccountStatus };

/**
 * Validates a raw session token against the database. This is the authoritative check
 * used by every protected API route and by the server-side page gate.
 */
export async function validateSessionToken(
  token: string | null | undefined,
  now = new Date(),
): Promise<SessionValidation> {
  if (!token) return { ok: false, reason: "missing" };
  if (!SESSION_TOKEN_PATTERN.test(token)) return { ok: false, reason: "malformed" };

  const db = getDb();
  const session = await db.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
      user: { select: { ...userPublicSelect, id: true } },
    },
  });
  if (!session) return { ok: false, reason: "not-found" };

  const absoluteEnd = session.createdAt.getTime() + SESSION_ABSOLUTE_TTL_MS;
  if (session.expiresAt.getTime() <= now.getTime() || absoluteEnd <= now.getTime()) {
    await db.session.deleteMany({ where: { id: session.id } });
    return { ok: false, reason: "expired" };
  }

  if (session.user.status !== "ACTIVE") {
    // Account was suspended/deactivated while signed in: end every session it has.
    await db.session.deleteMany({ where: { userId: session.user.id } });
    log.warn("auth.session_rejected_inactive_account", {
      userId: session.user.id,
      status: session.user.status,
    });
    return { ok: false, reason: session.user.status };
  }

  let expiresAt = session.expiresAt;
  let renewed = false;
  if (expiresAt.getTime() - now.getTime() < SESSION_RENEW_THRESHOLD_MS) {
    expiresAt = new Date(Math.min(now.getTime() + SESSION_IDLE_TTL_MS, absoluteEnd));
    if (expiresAt.getTime() > session.expiresAt.getTime()) {
      await db.session.update({
        where: { id: session.id },
        data: { expiresAt, lastUsedAt: now },
      });
      renewed = true;
    }
  }

  return { ok: true, user: session.user, sessionId: session.id, expiresAt, renewed };
}

/**
 * Whether a session validated earlier is still good: it exists (not signed out), hasn't passed
 * its idle or absolute expiry, and its account is still active. Used by long-lived connections
 * (the realtime stream) to re-check periodically. Read-only: it never renews the session, so an
 * open tab doesn't keep a session alive by itself.
 */
export async function isSessionStillValid(sessionId: string, now = new Date()): Promise<boolean> {
  const session = await getDb().session.findUnique({
    where: { id: sessionId },
    select: { createdAt: true, expiresAt: true, user: { select: { status: true } } },
  });
  if (!session) return false;
  const absoluteEnd = session.createdAt.getTime() + SESSION_ABSOLUTE_TTL_MS;
  return (
    session.expiresAt.getTime() > now.getTime() &&
    absoluteEnd > now.getTime() &&
    session.user.status === "ACTIVE"
  );
}

/** Deletes the session behind a token. Idempotent: unknown tokens are ignored. */
export async function invalidateSessionToken(token: string | null | undefined): Promise<void> {
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return;
  await getDb().session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
}

/** Ends every session for a user (status changes; future "sign out everywhere"). */
export async function invalidateAllSessionsForUser(userId: string): Promise<number> {
  const { count } = await getDb().session.deleteMany({ where: { userId } });
  return count;
}

/** Housekeeping: removes expired rows. Safe to call from a scheduled job later. */
export async function deleteExpiredSessions(now = new Date()): Promise<number> {
  const { count } = await getDb().session.deleteMany({ where: { expiresAt: { lte: now } } });
  return count;
}

export { toPublicUser };
