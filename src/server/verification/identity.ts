import "server-only";
import { randomUUID } from "node:crypto";
import type { NotificationType } from "@/lib/notifications/types";
import { CONSENT_VERSIONS, VERIFICATION_LIMITS } from "@/lib/verification/catalog";
import { effectiveStatus, type VerificationStatusValue } from "@/lib/verification/states";
import type { IdentityCheckView } from "@/lib/verification/types";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";
import {
  announceNotifications,
  createNotifications,
  type CreatedNotification,
} from "@/server/notifications/service";
import {
  getIdentityProvider,
  getIdentityProviderByName,
  isSafeProviderRedirect,
  type ProviderEvent,
  type ProviderOutcome,
} from "./providers";
import {
  auditDedupeKey,
  auditOnly,
  createCheck,
  transition,
  TransitionError,
  verificationRowSelect,
  type VerificationRow,
} from "./records";

/**
 * Identity verification through a provider (Phase 12, D149). The app hands the person to the
 * provider and records only the outcome the provider reports — through a signed webhook, or by
 * asking the provider for the status. Never what the person submitted, and never a status sent
 * by the browser: the person can start, cancel or withdraw a check, never complete it.
 *
 * No provider is configured in this codebase (providers.ts), so `startIdentity` returns
 * "unavailable" and no consent is recorded. Aadhaar-based verification is not implemented: it
 * needs legal review and a UIDAI-authorised provider and process (docs/phase-12).
 */

type Tx = Prisma.TransactionClient;

const OUTCOME_STATUS: Record<ProviderOutcome, VerificationStatusValue> = {
  processing: "IN_REVIEW",
  verified: "VERIFIED",
  rejected: "REJECTED",
  failed: "FAILED",
  expired: "EXPIRED",
  cancelled: "CANCELLED",
};

async function identityRow(userId: string) {
  return getDb().verification.findFirst({
    where: { userId, type: "IDENTITY" },
    select: verificationRowSelect,
  });
}

/* ───────────────────────────── Start ───────────────────────────── */

export type StartIdentityResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; code: "unavailable" | "already-verified" | "in-review" | "provider-error" };

export async function startIdentity(
  userId: string,
  returnUrl: string,
  now = new Date(),
): Promise<StartIdentityResult> {
  const provider = getIdentityProvider();
  if (!provider) return { ok: false, code: "unavailable" };
  const row = await identityRow(userId);
  if (row) {
    const status = effectiveStatus(row, now);
    if (status === "VERIFIED") return { ok: false, code: "already-verified" };
    if (status === "IN_REVIEW") return { ok: false, code: "in-review" };
  }

  // Only our own opaque id goes to the provider: no name, email, phone or document detail.
  const id = row?.id ?? randomUUID();
  const session = await provider.createSession({ clientReference: id, returnUrl });
  if (!session.ok || !isSafeProviderRedirect(session.redirectUrl)) {
    log.warn("verification.identity_session_failed", {
      userId,
      provider: provider.name,
      reason: session.ok ? "unsafe-redirect" : session.code,
    });
    return { ok: false, code: "provider-error" };
  }
  const previousReference = row?.status === "PENDING" ? row.providerReference : null;

  await getDb().$transaction(async (tx) => {
    // Consent is recorded with the version of the text the person agreed to.
    await tx.verificationConsent.create({
      data: {
        userId,
        type: "IDENTITY",
        consentVersion: CONSENT_VERSIONS.IDENTITY,
        consentedAt: now,
      },
    });
    const data = {
      provider: provider.name,
      providerReference: session.reference,
      submittedAt: now,
      failureCode: null,
    };
    if (!row) {
      await createCheck(tx, {
        id,
        type: "IDENTITY",
        userId,
        status: "PENDING",
        actor: "USER",
        actorUserId: userId,
        action: "started",
        data,
      });
    } else if (row.status === "PENDING") {
      await tx.verification.updateMany({ where: { id: row.id, status: "PENDING" }, data });
      await auditOnly(tx, { row, actor: "USER", actorUserId: userId, action: "restarted" });
    } else {
      // From NOT_STARTED, REJECTED, FAILED, EXPIRED (incl. a lapsed VERIFIED) or CANCELLED.
      const from = row.status === "VERIFIED" ? await expireNow(tx, row, now) : row;
      await transition(tx, {
        row: from,
        to: "PENDING",
        actor: "USER",
        actorUserId: userId,
        action: "started",
        data: { ...data, verifiedAt: null, expiresAt: null },
      });
    }
  });
  if (previousReference) void provider.cancelSession(previousReference).catch(() => undefined);
  log.info("verification.identity_started", { userId, provider: provider.name });
  return { ok: true, redirectUrl: session.redirectUrl };
}

/** A VERIFIED row whose time is up, written down as EXPIRED before anything else happens. */
async function expireNow(tx: Tx, row: VerificationRow, now: Date) {
  await transition(tx, {
    row,
    to: "EXPIRED",
    actor: "SYSTEM",
    action: "expired",
    code: "validity-ended",
    at: now,
  });
  return { ...row, status: "EXPIRED" as const };
}

/* ───────────────────────────── Cancel / withdraw ───────────────────────────── */

export async function cancelIdentity(
  userId: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; code: "nothing-to-cancel" }> {
  const row = await identityRow(userId);
  if (!row || !["PENDING", "IN_REVIEW", "VERIFIED"].includes(row.status)) {
    return { ok: false, code: "nothing-to-cancel" };
  }
  try {
    await getDb().$transaction(async (tx) => {
      await transition(tx, {
        row,
        to: "CANCELLED",
        actor: "USER",
        actorUserId: userId,
        action: row.status === "VERIFIED" ? "withdrawn" : "cancelled",
        data: { verifiedAt: null, expiresAt: null },
      });
      await tx.verificationConsent.updateMany({
        where: { userId, type: "IDENTITY", withdrawnAt: null },
        data: { withdrawnAt: now },
      });
    });
  } catch (error) {
    if (error instanceof TransitionError) return { ok: false, code: "nothing-to-cancel" };
    throw error;
  }
  const provider = row.provider ? getIdentityProviderByName(row.provider) : null;
  if (provider && row.providerReference && row.status !== "VERIFIED") {
    void provider.cancelSession(row.providerReference).catch(() => undefined);
  }
  log.info("verification.identity_cancelled", { userId, from: row.status });
  return { ok: true };
}

/* ───────────────────────────── Provider results ───────────────────────────── */

const NOTIFY: Partial<Record<VerificationStatusValue, NotificationType>> = {
  VERIFIED: "IDENTITY_VERIFIED",
  REJECTED: "IDENTITY_NOT_VERIFIED",
  FAILED: "IDENTITY_NOT_VERIFIED",
};

/**
 * Applies a provider's outcome to the check it belongs to. Outcomes that don't fit the current
 * status (a late "processing" after a result, anything after the person cancelled) are ignored.
 */
async function applyOutcome(
  tx: Tx,
  row: VerificationRow,
  outcome: ProviderOutcome,
  now: Date,
  validUntil?: Date,
): Promise<CreatedNotification[]> {
  const to = OUTCOME_STATUS[outcome];
  if (to === row.status) return [];
  const verified = to === "VERIFIED";
  const fallbackExpiry = new Date(now.getTime() + VERIFICATION_LIMITS.identityValidityMs);
  const expiresAt =
    validUntil && validUntil.getTime() > now.getTime() && validUntil < fallbackExpiry
      ? validUntil
      : fallbackExpiry;
  let auditId: string;
  try {
    auditId = await transition(tx, {
      row,
      to,
      actor: "PROVIDER",
      action: `provider-${outcome}`,
      code: to === "REJECTED" || to === "FAILED" ? `provider-${outcome}` : null,
      data: {
        reviewedAt: to === "IN_REVIEW" ? null : now,
        ...(verified && { verifiedAt: now, expiresAt, failureCode: null }),
        ...((to === "REJECTED" || to === "FAILED") && { failureCode: `provider-${outcome}` }),
        ...(!verified && row.status === "VERIFIED" && { verifiedAt: null }),
      },
      at: now,
    });
  } catch (error) {
    if (error instanceof TransitionError) {
      log.info("verification.identity_outcome_ignored", {
        verificationId: row.id,
        from: row.status,
        to,
      });
      return [];
    }
    throw error;
  }
  const type = to === "EXPIRED" && row.status === "VERIFIED" ? "IDENTITY_EXPIRED" : NOTIFY[to];
  if (!type) return [];
  return createNotifications(tx, [
    { userId: row.userId, type, target: {}, dedupeKey: auditDedupeKey(auditId), at: now },
  ]);
}

export type WebhookResult =
  | { status: "processed" | "duplicate" | "ignored" }
  | { status: "unknown-provider" }
  | { status: "unauthenticated"; code: string };

/**
 * A provider webhook: authenticated (signature + timestamp) before anything is read, de-duplicated
 * by the provider's event id, then matched to a check by the provider's reference. Everything is
 * one transaction, so a failure rolls back the de-dup record too and the provider's retry works.
 */
export async function handleIdentityWebhook(
  providerName: string,
  rawBody: string,
  headers: Headers,
  now = new Date(),
): Promise<WebhookResult> {
  const provider = getIdentityProviderByName(providerName);
  if (!provider) return { status: "unknown-provider" };
  const verified = provider.verifyWebhook(rawBody, headers, now);
  if (!verified.ok) {
    log.warn("verification.webhook_rejected", { provider: provider.name, reason: verified.code });
    return { status: "unauthenticated", code: verified.code };
  }
  const event: ProviderEvent = verified.event;
  let created: CreatedNotification[] = [];
  const status = await getDb().$transaction(async (tx) => {
    const inserted = await tx.$executeRaw`
      INSERT INTO verification_webhook_events (provider, event_id, received_at)
      VALUES (${provider.name}, ${event.eventId}, ${now})
      ON CONFLICT DO NOTHING`;
    if (inserted === 0) return "duplicate" as const;
    const row = await tx.verification.findFirst({
      where: { type: "IDENTITY", provider: provider.name, providerReference: event.reference },
      select: verificationRowSelect,
    });
    if (!row) return "ignored" as const;
    created = await applyOutcome(tx, row, event.outcome, now, event.validUntil);
    return "processed" as const;
  });
  await announceNotifications(created);
  log.info("verification.webhook_received", { provider: provider.name, result: status });
  return { status };
}

/**
 * Asks the provider for the status of a check in progress (the person came back from the
 * provider, or a webhook is late). The answer comes from the provider over its API, never from
 * the browser.
 */
export async function refreshIdentityStatus(userId: string, now = new Date()): Promise<void> {
  const row = await identityRow(userId);
  if (!row || !["PENDING", "IN_REVIEW"].includes(row.status) || !row.providerReference) return;
  const provider = row.provider ? getIdentityProviderByName(row.provider) : null;
  if (!provider) return;
  const result = await provider.getStatus(row.providerReference);
  if (!result.ok) return;
  let created: CreatedNotification[] = [];
  await getDb().$transaction(async (tx) => {
    created = await applyOutcome(tx, row, result.outcome, now, result.validUntil);
  });
  await announceNotifications(created);
}

/* ───────────────────────────── View ───────────────────────────── */

export async function identityCheckView(
  userId: string,
  now = new Date(),
): Promise<IdentityCheckView> {
  const db = getDb();
  const [row, consent] = await Promise.all([
    identityRow(userId),
    db.verificationConsent.findFirst({
      where: { userId, type: "IDENTITY", withdrawnAt: null },
      orderBy: { consentedAt: "desc" },
      select: { consentVersion: true },
    }),
  ]);
  const status = row ? effectiveStatus(row, now) : "NOT_STARTED";
  return {
    status,
    verifiedAt: status === "VERIFIED" ? (row?.verifiedAt?.toISOString() ?? null) : null,
    expiresAt: status === "VERIFIED" ? (row?.expiresAt?.toISOString() ?? null) : null,
    available: getIdentityProvider() !== null,
    consented: consent?.consentVersion === CONSENT_VERSIONS.IDENTITY,
    reason: status === "REJECTED" || status === "FAILED" ? (row?.failureCode ?? null) : null,
  };
}
