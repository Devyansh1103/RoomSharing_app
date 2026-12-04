import "server-only";
import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { brand } from "@/config/brand";
import { VERIFICATION_LIMITS } from "@/lib/verification/catalog";
import { maskPhone } from "@/lib/verification/phone";
import type { PhoneCheckView } from "@/lib/verification/types";
import { getDb } from "@/server/db";
import { getServerEnv } from "@/server/env";
import { isUniqueViolation } from "@/server/http/errors";
import { log } from "@/server/logger";
import { announceNotifications, createNotifications } from "@/server/notifications/service";
import {
  auditDedupeKey,
  auditOnly,
  createCheck,
  transition,
  TransitionError,
  verificationRowSelect,
} from "./records";
import { getSmsTransport, isSmsAvailable } from "./sms";

/**
 * Phone verification by one-time code (Phase 12, D147).
 *
 * - Codes: 6 digits from a CSPRNG. Stored only as HMAC-SHA256(VERIFICATION_SECRET, "<challenge
 *   id>:<code>"), compared in constant time. A code works once, for 10 minutes, and allows 5
 *   wrong guesses; then the attempt fails and a new code is needed. Asking again replaces the
 *   old code (after a 60 s cooldown). A number gets at most 5 codes a day, whoever asks.
 * - No enumeration: asking for a code never reveals whether the number is used elsewhere. Only
 *   after the right code is entered, if the number is already verified on another account, is
 *   the person told it can't be used (one verified account per number, enforced by a unique
 *   index).
 * - Only the person themselves sees their number, masked. Logs never contain it or the code.
 * - With no SMS provider configured, nothing here runs: requesting returns "unavailable". There
 *   is no "accept any code" mode.
 */

const globalKey = globalThis as unknown as { __roomsharingOtpKey?: Buffer };

function otpKey(): Buffer {
  const secret = getServerEnv().VERIFICATION_SECRET;
  if (secret) return Buffer.from(secret, "utf8");
  if (process.env.NODE_ENV === "production") {
    throw new Error("VERIFICATION_SECRET is required to issue phone codes in production.");
  }
  // Development and tests: a random key per process (codes don't survive a restart).
  return (globalKey.__roomsharingOtpKey ??= randomBytes(32));
}

const codeHash = (challengeId: string, code: string) =>
  createHmac("sha256", otpKey()).update(`${challengeId}:${code}`).digest("hex");

function sameHash(a: string, b: string) {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

const newCode = () =>
  String(randomInt(0, 10 ** VERIFICATION_LIMITS.phoneCodeLength)).padStart(
    VERIFICATION_LIMITS.phoneCodeLength,
    "0",
  );

async function phoneRow(userId: string) {
  return getDb().verification.findFirst({
    where: { userId, type: "PHONE" },
    select: verificationRowSelect,
  });
}

/* ───────────────────────────── Request a code ───────────────────────────── */

export type PhoneRequestResult =
  | { ok: true }
  | {
      ok: false;
      code: "unavailable" | "already-verified" | "too-soon" | "number-limit" | "send-failed";
      retryAfterSeconds?: number;
    };

export async function requestPhoneCode(
  userId: string,
  phoneE164: string,
  now = new Date(),
): Promise<PhoneRequestResult> {
  const transport = getSmsTransport();
  if (!transport) return { ok: false, code: "unavailable" };
  const db = getDb();
  const row = await phoneRow(userId);
  if (row?.status === "VERIFIED") return { ok: false, code: "already-verified" };

  const last = await db.phoneOtpChallenge.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const wait = last
    ? last.createdAt.getTime() + VERIFICATION_LIMITS.phoneResendCooldownMs - now.getTime()
    : 0;
  if (wait > 0) {
    return { ok: false, code: "too-soon", retryAfterSeconds: Math.ceil(wait / 1000) };
  }
  const sentToNumber = await db.phoneOtpChallenge.count({
    where: { phoneE164, createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
  });
  if (sentToNumber >= VERIFICATION_LIMITS.phoneCodesPerNumberPerDay) {
    log.info("verification.phone_number_limit", { userId });
    return { ok: false, code: "number-limit" };
  }

  const code = newCode();
  const challengeId = randomUUID();
  await db.$transaction(async (tx) => {
    await tx.phoneOtpChallenge.updateMany({
      where: { userId, closedAt: null },
      data: { closedAt: now },
    });
    await tx.phoneOtpChallenge.create({
      data: {
        id: challengeId,
        userId,
        phoneE164,
        codeHash: codeHash(challengeId, code),
        createdAt: now,
        expiresAt: new Date(now.getTime() + VERIFICATION_LIMITS.phoneCodeTtlMs),
      },
    });
    const data = { phoneE164, submittedAt: now, failureCode: null };
    if (!row) {
      await createCheck(tx, {
        type: "PHONE",
        userId,
        status: "PENDING",
        actor: "USER",
        actorUserId: userId,
        action: "code-sent",
        data,
      });
    } else if (row.status === "PENDING") {
      await tx.verification.updateMany({ where: { id: row.id, status: "PENDING" }, data });
      await auditOnly(tx, { row, actor: "USER", actorUserId: userId, action: "code-resent" });
    } else {
      await transition(tx, {
        row,
        to: "PENDING",
        actor: "USER",
        actorUserId: userId,
        action: "code-sent",
        data: { ...data, verifiedAt: null },
      });
    }
  });

  const result = await transport.send({
    to: phoneE164,
    text: `${code} is your ${brand.name} verification code. It expires in 10 minutes. Never share it with anyone — we will never ask for it.`,
    idempotencyKey: `phone-code-${challengeId}`,
  });
  if (!result.ok) {
    await db.phoneOtpChallenge.updateMany({
      where: { id: challengeId, closedAt: null },
      data: { closedAt: now },
    });
    log.warn("verification.phone_send_failed", { userId, reason: result.code });
    return { ok: false, code: "send-failed" };
  }
  log.info("verification.phone_code_sent", { userId });
  return { ok: true };
}

/* ───────────────────────────── Confirm a code ───────────────────────────── */

export type PhoneConfirmResult =
  | { ok: true }
  | {
      ok: false;
      code: "no-code" | "expired" | "wrong-code" | "locked" | "in-use";
      attemptsLeft?: number;
    };

export async function confirmPhoneCode(
  userId: string,
  code: string,
  now = new Date(),
): Promise<PhoneConfirmResult> {
  const db = getDb();
  const challenge = await db.phoneOtpChallenge.findFirst({
    where: { userId, closedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, phoneE164: true, codeHash: true, expiresAt: true },
  });
  const row = await phoneRow(userId);
  if (!challenge || !row || row.status !== "PENDING") return { ok: false, code: "no-code" };

  if (challenge.expiresAt.getTime() <= now.getTime()) {
    await db.$transaction(async (tx) => {
      await tx.phoneOtpChallenge.updateMany({
        where: { id: challenge.id, closedAt: null },
        data: { closedAt: now },
      });
      await transition(tx, {
        row,
        to: "EXPIRED",
        actor: "SYSTEM",
        action: "code-expired",
        code: "code-expired",
        data: { failureCode: "code-expired" },
      }).catch(ignoreConflict);
    });
    return { ok: false, code: "expired" };
  }

  // Count the guess first, atomically, so parallel guesses can't exceed the limit.
  const counted = await db.$queryRaw<{ attempts: number }[]>`
    UPDATE phone_otp_challenges SET attempts = attempts + 1
    WHERE id = ${challenge.id}::uuid AND closed_at IS NULL AND attempts < ${VERIFICATION_LIMITS.phoneMaxAttempts}
    RETURNING attempts`;
  const attempts = counted[0]?.attempts;
  if (attempts === undefined) return { ok: false, code: "locked" };

  if (!sameHash(codeHash(challenge.id, code), challenge.codeHash)) {
    const attemptsLeft = VERIFICATION_LIMITS.phoneMaxAttempts - attempts;
    if (attemptsLeft <= 0) {
      await db.$transaction(async (tx) => {
        await tx.phoneOtpChallenge.updateMany({
          where: { id: challenge.id, closedAt: null },
          data: { closedAt: now },
        });
        await transition(tx, {
          row,
          to: "FAILED",
          actor: "SYSTEM",
          action: "too-many-attempts",
          code: "too-many-attempts",
          data: { failureCode: "too-many-attempts" },
        }).catch(ignoreConflict);
      });
      log.info("verification.phone_locked", { userId });
      return { ok: false, code: "locked" };
    }
    return { ok: false, code: "wrong-code", attemptsLeft };
  }

  // Right code. Close it first (single use), then record the result.
  try {
    const created = await db.$transaction(async (tx) => {
      const closed = await tx.phoneOtpChallenge.updateMany({
        where: { id: challenge.id, closedAt: null },
        data: { closedAt: now },
      });
      if (closed.count === 0) return null;
      const taken = await tx.verification.count({
        where: {
          type: "PHONE",
          status: "VERIFIED",
          phoneE164: challenge.phoneE164,
          userId: { not: userId },
        },
      });
      if (taken > 0) {
        await transition(tx, {
          row,
          to: "FAILED",
          actor: "SYSTEM",
          action: "number-in-use",
          code: "number-in-use",
          data: { failureCode: "number-in-use", phoneE164: null },
        });
        return "in-use" as const;
      }
      const auditId = await transition(tx, {
        row,
        to: "VERIFIED",
        actor: "SYSTEM",
        action: "code-confirmed",
        data: { phoneE164: challenge.phoneE164, verifiedAt: now, failureCode: null },
      });
      return createNotifications(tx, [
        {
          userId,
          type: "PHONE_VERIFIED",
          target: {},
          dedupeKey: auditDedupeKey(auditId),
          at: now,
          alreadyRead: true,
        },
      ]);
    });
    if (created === null) return { ok: false, code: "no-code" };
    if (created === "in-use") {
      log.info("verification.phone_in_use", { userId });
      return { ok: false, code: "in-use" };
    }
    await announceNotifications(created);
    log.info("verification.phone_verified", { userId });
    return { ok: true };
  } catch (error) {
    // Another account verified the same number at the same moment.
    if (isUniqueViolation(error)) return { ok: false, code: "in-use" };
    if (error instanceof TransitionError) return { ok: false, code: "no-code" };
    throw error;
  }
}

function ignoreConflict(error: unknown) {
  if (error instanceof TransitionError) return;
  throw error;
}

/* ───────────────────────────── Remove / cancel ───────────────────────────── */

/** Stops a check in progress or removes a verified number. The number is forgotten. */
export async function cancelPhone(
  userId: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; code: "nothing-to-cancel" }> {
  const row = await phoneRow(userId);
  if (!row || !["PENDING", "IN_REVIEW", "VERIFIED"].includes(row.status)) {
    return { ok: false, code: "nothing-to-cancel" };
  }
  try {
    await getDb().$transaction(async (tx) => {
      await tx.phoneOtpChallenge.updateMany({
        where: { userId, closedAt: null },
        data: { closedAt: now },
      });
      await transition(tx, {
        row,
        to: "CANCELLED",
        actor: "USER",
        actorUserId: userId,
        action: row.status === "VERIFIED" ? "removed" : "cancelled",
        data: { phoneE164: null, verifiedAt: null, failureCode: null },
      });
    });
  } catch (error) {
    if (error instanceof TransitionError) return { ok: false, code: "nothing-to-cancel" };
    throw error;
  }
  return { ok: true };
}

/* ───────────────────────────── View ───────────────────────────── */

export async function phoneCheckView(userId: string, now = new Date()): Promise<PhoneCheckView> {
  const db = getDb();
  const [row, challenge, last] = await Promise.all([
    phoneRow(userId),
    db.phoneOtpChallenge.findFirst({
      where: { userId, closedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
      select: { expiresAt: true, attempts: true, phoneE164: true },
    }),
    db.phoneOtpChallenge.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);
  const pending = row?.status === "PENDING";
  const number = row?.phoneE164 ?? (pending ? challenge?.phoneE164 : null) ?? null;
  const resendAt = last
    ? new Date(last.createdAt.getTime() + VERIFICATION_LIMITS.phoneResendCooldownMs)
    : null;
  return {
    status: row?.status ?? "NOT_STARTED",
    maskedNumber: number ? maskPhone(number) : null,
    verifiedAt: row?.status === "VERIFIED" ? (row.verifiedAt?.toISOString() ?? null) : null,
    available: isSmsAvailable(),
    codeExpiresAt: pending && challenge ? challenge.expiresAt.toISOString() : null,
    resendAvailableAt:
      pending && resendAt && resendAt.getTime() > now.getTime() ? resendAt.toISOString() : null,
    attemptsLeft:
      pending && challenge ? VERIFICATION_LIMITS.phoneMaxAttempts - challenge.attempts : null,
    reason: row && ["FAILED", "EXPIRED"].includes(row.status) ? row.failureCode : null,
  };
}
