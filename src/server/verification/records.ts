import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {
  canTransition,
  type VerificationActorValue,
  type VerificationStatusValue,
  type VerificationTypeValue,
} from "@/lib/verification/states";
import { log } from "@/server/logger";

/**
 * The only way a verification's status changes (Phase 12, D145). Every change:
 * 1. is checked against the transition table for who is making it (states.ts);
 * 2. is a compare-and-swap on the current status, so two racing changes can't both apply;
 * 3. writes an audit event (who, from, to, a short code) in the same transaction.
 * Services never write `status` any other way.
 */

type Tx = Prisma.TransactionClient;

export class TransitionError extends Error {
  constructor(
    readonly reason: "not-allowed" | "conflict",
    readonly from: VerificationStatusValue,
    readonly to: VerificationStatusValue,
  ) {
    super(`verification transition ${from} -> ${to}: ${reason}`);
    this.name = "TransitionError";
  }
}

export interface TransitionInput {
  row: { id: string; type: VerificationTypeValue; status: VerificationStatusValue };
  to: VerificationStatusValue;
  actor: VerificationActorValue;
  actorUserId?: string | null;
  /** What happened, for the audit trail: "started", "code-confirmed", "reviewed", … */
  action: string;
  /** A short machine code ("too-many-attempts", "listing-edited"); never free text. */
  code?: string | null;
  /** Other columns to set with the status (dates, reviewer, phone…). Never `status`. */
  data?: Omit<Prisma.VerificationUncheckedUpdateManyInput, "status">;
  at?: Date;
}

/** Applies one transition. Returns the audit event id (used as a notification dedupe key). */
export async function transition(tx: Tx, input: TransitionInput): Promise<string> {
  const { row, to, actor } = input;
  if (!canTransition(row.type, actor, row.status, to)) {
    throw new TransitionError("not-allowed", row.status, to);
  }
  const { count } = await tx.verification.updateMany({
    where: { id: row.id, status: row.status },
    data: { ...input.data, status: to },
  });
  if (count === 0) throw new TransitionError("conflict", row.status, to);
  const event = await tx.verificationAuditEvent.create({
    data: {
      verificationId: row.id,
      actor,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      fromStatus: row.status,
      toStatus: to,
      code: input.code ?? null,
      ...(input.at && { createdAt: input.at }),
    },
    select: { id: true },
  });
  log.info("verification.transition", {
    verificationId: row.id,
    type: row.type,
    actor,
    from: row.status,
    to,
    action: input.action,
    reason: input.code ?? undefined,
  });
  return event.id;
}

/** Records an event that doesn't change the status (a new code sent, a session restarted). */
export async function auditOnly(
  tx: Tx,
  input: {
    row: { id: string; status: VerificationStatusValue };
    actor: VerificationActorValue;
    actorUserId?: string | null;
    action: string;
    code?: string | null;
  },
): Promise<string> {
  const event = await tx.verificationAuditEvent.create({
    data: {
      verificationId: input.row.id,
      actor: input.actor,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      fromStatus: input.row.status,
      toStatus: input.row.status,
      code: input.code ?? null,
    },
    select: { id: true },
  });
  return event.id;
}

/** Creates a check's row the first time someone starts it, with a "created" audit event. */
export async function createCheck(
  tx: Tx,
  input: {
    id?: string;
    type: VerificationTypeValue;
    userId: string;
    listingId?: string | null;
    status: VerificationStatusValue;
    actor: VerificationActorValue;
    actorUserId?: string | null;
    action: string;
    data?: Omit<
      Prisma.VerificationUncheckedCreateInput,
      "type" | "userId" | "listingId" | "status"
    >;
  },
): Promise<{ id: string; auditEventId: string }> {
  if (!canTransition(input.type, input.actor, "NOT_STARTED", input.status)) {
    throw new TransitionError("not-allowed", "NOT_STARTED", input.status);
  }
  const created = await tx.verification.create({
    data: {
      ...input.data,
      ...(input.id && { id: input.id }),
      type: input.type,
      userId: input.userId,
      listingId: input.listingId ?? null,
      status: input.status,
    },
    select: { id: true },
  });
  const event = await tx.verificationAuditEvent.create({
    data: {
      verificationId: created.id,
      actor: input.actor,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      fromStatus: "NOT_STARTED",
      toStatus: input.status,
    },
    select: { id: true },
  });
  log.info("verification.transition", {
    verificationId: created.id,
    type: input.type,
    actor: input.actor,
    from: "NOT_STARTED",
    to: input.status,
    action: input.action,
  });
  return { id: created.id, auditEventId: event.id };
}

export const verificationRowSelect = {
  id: true,
  type: true,
  userId: true,
  listingId: true,
  status: true,
  provider: true,
  providerReference: true,
  phoneE164: true,
  submittedAt: true,
  reviewedAt: true,
  verifiedAt: true,
  expiresAt: true,
  reviewedByUserId: true,
  decisionNote: true,
  failureCode: true,
} satisfies Prisma.VerificationSelect;

export type VerificationRow = Prisma.VerificationGetPayload<{
  select: typeof verificationRowSelect;
}>;

/** Notification dedupe key for a verification event: one notification per audit event. */
export const auditDedupeKey = (auditEventId: string) => `verification:${auditEventId}`;
