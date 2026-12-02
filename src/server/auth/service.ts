import "server-only";
import type { PublicUser } from "@/lib/auth/types";
import { TERMS_VERSION, type LoginData, type RegisterData } from "@/lib/auth/validation";
import { getDb } from "@/server/db";
import { isUniqueViolation } from "@/server/http/errors";
import { log } from "@/server/logger";
import { hashPassword, needsRehash, verifyAgainstDummy, verifyPassword } from "./password";
import { createSession, type CreatedSession } from "./session";
import { toPublicUser, userPublicSelect } from "./user-dto";

/**
 * Account use cases, independent of HTTP and of Next.js so they can be unit/integration
 * tested directly and reused if the API moves to another backend framework (D16).
 */

export type RegisterResult =
  { ok: true; user: PublicUser; session: CreatedSession } | { ok: false; reason: "email-taken" };

/**
 * Creates an account and signs it in.
 *
 * Verification policy (decision D19): email verification is not available yet (no email
 * provider), so a new account gets a session immediately with emailVerified = false.
 * Later phases can require verification before specific actions.
 */
export async function registerUser(input: RegisterData, now = new Date()): Promise<RegisterResult> {
  const db = getDb();
  const existing = await db.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) return { ok: false, reason: "email-taken" };

  const passwordHash = await hashPassword(input.password);
  let user;
  try {
    user = await db.user.create({
      data: {
        email: input.email,
        fullName: input.fullName,
        passwordHash,
        status: "ACTIVE",
        termsAcceptedAt: now,
        termsVersion: TERMS_VERSION,
        ageConfirmedAt: now,
        lastLoginAt: now,
      },
      select: userPublicSelect,
    });
  } catch (error) {
    // Lost a race with a concurrent sign-up for the same email.
    if (isUniqueViolation(error, "email")) return { ok: false, reason: "email-taken" };
    throw error;
  }

  const session = await createSession(user.id, now);
  log.info("auth.registered", { userId: user.id });
  return { ok: true, user: toPublicUser(user), session };
}

export type LoginResult =
  | { ok: true; user: PublicUser; session: CreatedSession }
  | { ok: false; reason: "invalid-credentials" | "SUSPENDED" | "DEACTIVATED" };

/**
 * Verifies credentials and opens a new session. A new random token is issued on every
 * login, so a token planted before sign-in can never become authenticated (no fixation).
 */
export async function loginUser(input: LoginData, now = new Date()): Promise<LoginResult> {
  const db = getDb();
  const record = await db.user.findUnique({
    where: { email: input.email },
    select: { ...userPublicSelect, passwordHash: true },
  });

  if (!record) {
    await verifyAgainstDummy(input.password);
    return { ok: false, reason: "invalid-credentials" };
  }

  const valid = await verifyPassword(record.passwordHash, input.password);
  if (!valid) return { ok: false, reason: "invalid-credentials" };

  // Status is checked only after the password, so it is never revealed to someone who
  // does not know the password.
  if (record.status !== "ACTIVE") {
    log.warn("auth.login_blocked_inactive_account", { userId: record.id, status: record.status });
    return { ok: false, reason: record.status };
  }

  const { passwordHash, ...publicRow } = record;
  const rehash = needsRehash(passwordHash) ? await hashPassword(input.password) : undefined;
  await db.user.update({
    where: { id: record.id },
    data: { lastLoginAt: now, ...(rehash ? { passwordHash: rehash } : {}) },
    select: { id: true },
  });

  const session = await createSession(record.id, now);
  log.info("auth.logged_in", { userId: record.id });
  return { ok: true, user: toPublicUser(publicRow), session };
}
