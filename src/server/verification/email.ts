import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { brand } from "@/config/brand";
import { VERIFICATION_LIMITS } from "@/lib/verification/catalog";
import type { EmailCheckView } from "@/lib/verification/types";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";
import { getEmailTransport, isEmailAvailable } from "@/server/notifications/email";
import { announceNotifications, createNotifications } from "@/server/notifications/service";

/**
 * Email verification (Phase 12, D146). Confirms the person can read mail sent to their sign-in
 * address. The source of truth stays `users.email_verified_at`.
 *
 * - The link carries 32 random bytes; only their SHA-256 is stored, so a database leak can't be
 *   used to confirm anyone. A link works once, for 24 hours, and only while the account's email
 *   is still the address it was sent to. Asking again replaces any earlier link.
 * - Sent straight away through the Phase 11 email transport (not the outbox: the raw token is
 *   never stored, so it couldn't be rebuilt later). No transport configured = not available.
 * - Confirming needs the link only (it may be opened on another device), and every failure looks
 *   the same: invalid, expired, already used and unknown all give one answer.
 * - The token is never logged; logs carry the user id and an outcome only.
 */

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export type EmailRequestResult =
  | { ok: true }
  | { ok: false; code: "already-verified" | "unavailable" | "send-failed" | "not-found" };

export async function requestEmailVerification(
  userId: string,
  origin: string,
  now = new Date(),
): Promise<EmailRequestResult> {
  const db = getDb();
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true, status: true },
  });
  if (!user || user.status !== "ACTIVE") return { ok: false, code: "not-found" };
  if (user.emailVerifiedAt) return { ok: false, code: "already-verified" };
  const transport = getEmailTransport();
  if (!transport) return { ok: false, code: "unavailable" };

  const token = randomBytes(32).toString("base64url");
  const id = randomUUID();
  await db.$transaction([
    db.emailVerificationToken.deleteMany({ where: { userId } }),
    db.emailVerificationToken.create({
      data: {
        id,
        userId,
        tokenHash: sha256(token),
        email: user.email,
        createdAt: now,
        expiresAt: new Date(now.getTime() + VERIFICATION_LIMITS.emailTokenTtlMs),
      },
    }),
  ]);

  const link = `${origin}/verify-email?token=${token}`;
  const result = await transport.send({
    to: user.email,
    subject: `Confirm your email for ${brand.name}`,
    text: [
      "Hi,",
      "",
      `To confirm that this email address belongs to your ${brand.name} account, open this link and press “Confirm”:`,
      "",
      link,
      "",
      "The link works once and expires in 24 hours.",
      "",
      "If you didn't ask for this, you can ignore this email. Nothing changes until the link is used.",
    ].join("\n"),
    idempotencyKey: `email-verification-${id}`,
  });
  if (!result.ok) {
    await db.emailVerificationToken.deleteMany({ where: { id } });
    log.warn("verification.email_send_failed", { userId, reason: result.code });
    return { ok: false, code: "send-failed" };
  }
  log.info("verification.email_link_sent", { userId });
  return { ok: true };
}

export type EmailConfirmResult = { ok: true } | { ok: false; code: "invalid" };

export async function confirmEmailVerification(
  token: string,
  now = new Date(),
): Promise<EmailConfirmResult> {
  const db = getDb();
  const tokenHash = sha256(token);
  const row = await db.emailVerificationToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      email: true,
      expiresAt: true,
      user: { select: { email: true, emailVerifiedAt: true, status: true } },
    },
  });
  if (!row) return { ok: false, code: "invalid" };
  if (
    row.expiresAt.getTime() <= now.getTime() ||
    row.user.status !== "ACTIVE" ||
    row.user.email !== row.email
  ) {
    await db.emailVerificationToken.deleteMany({ where: { id: row.id } });
    log.info("verification.email_link_rejected", { userId: row.userId });
    return { ok: false, code: "invalid" };
  }

  const created = await db.$transaction(async (tx) => {
    // Deleting it is the claim: of two simultaneous uses, only one gets count 1.
    const { count } = await tx.emailVerificationToken.deleteMany({ where: { id: row.id } });
    if (count === 0) return null;
    await tx.emailVerificationToken.deleteMany({ where: { userId: row.userId } });
    const updated = await tx.user.updateMany({
      where: { id: row.userId, email: row.email, emailVerifiedAt: null },
      data: { emailVerifiedAt: now },
    });
    if (updated.count === 0) return [];
    return createNotifications(tx, [
      {
        userId: row.userId,
        type: "EMAIL_VERIFIED",
        target: {},
        dedupeKey: `email-verified:${row.id}`,
        at: now,
        // They're looking at the confirmation page: kept in their history, no badge.
        alreadyRead: true,
      },
    ]);
  });
  if (created === null) return { ok: false, code: "invalid" };
  await announceNotifications(created);
  log.info("verification.email_confirmed", { userId: row.userId });
  return { ok: true };
}

export async function emailCheckView(userId: string, now = new Date()): Promise<EmailCheckView> {
  const db = getDb();
  const [user, pending] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } }),
    db.emailVerificationToken.count({ where: { userId, expiresAt: { gt: now } } }),
  ]);
  const verifiedAt = user?.emailVerifiedAt ?? null;
  return {
    status: verifiedAt ? "VERIFIED" : pending > 0 ? "PENDING" : "NOT_STARTED",
    verifiedAt: verifiedAt?.toISOString() ?? null,
    available: isEmailAvailable(),
  };
}
