/**
 * Test doubles for Phase 12 — tests only, never imported by app code.
 *
 * - `captureSms()`: an SMS transport that keeps messages in memory (so a test can read the code).
 * - `fakeIdentityProvider()`: an identity provider that issues sessions and signs webhooks with a
 *   test secret, using the common HMAC scheme. It decides nothing by itself: a test says which
 *   outcome the "provider" reports. `setIdentityProviderForTests` refuses it in production.
 */
import { randomUUID } from "node:crypto";
import type { EmailMessage, EmailTransport } from "@/server/notifications/email";
import {
  signHmac,
  verifyHmacSignature,
  type IdentityProvider,
  type ProviderOutcome,
} from "@/server/verification/providers";
import type { SmsMessage, SmsTransport } from "@/server/verification/sms";

export function captureSms(options: { fail?: boolean } = {}) {
  const sent: SmsMessage[] = [];
  const transport: SmsTransport = {
    name: "test",
    async send(message) {
      if (options.fail) return { ok: false, code: "test-failure" };
      sent.push(message);
      return { ok: true };
    },
  };
  const lastCode = () => {
    const match = /\b(\d{6})\b/.exec(sent.at(-1)?.text ?? "");
    if (!match) throw new Error("no code sent");
    return match[1]!;
  };
  return { transport, sent, lastCode };
}

export function captureEmail(options: { fail?: boolean } = {}) {
  const sent: EmailMessage[] = [];
  const transport: EmailTransport = {
    name: "test",
    async send(message) {
      if (options.fail) return { ok: false, retry: true, code: "test-failure" };
      sent.push(message);
      return { ok: true, providerMessageId: `test:${message.idempotencyKey}` };
    },
  };
  const lastToken = () => {
    const match = /verify-email\?token=([A-Za-z0-9_-]{43})/.exec(sent.at(-1)?.text ?? "");
    if (!match) throw new Error("no link sent");
    return match[1]!;
  };
  return { transport, sent, lastToken };
}

export const TEST_WEBHOOK_SECRET = "whsec_test_only_0123456789abcdef0123456789";

export function fakeIdentityProvider(name = "testid") {
  const sessions: { clientReference: string; returnUrl: string; reference: string }[] = [];
  const cancelled: string[] = [];
  const statuses = new Map<string, ProviderOutcome>();
  const provider: IdentityProvider = {
    name,
    async createSession(input) {
      const reference = `sess_${randomUUID()}`;
      sessions.push({ ...input, reference });
      return { ok: true, reference, redirectUrl: `https://verify.example.test/s/${reference}` };
    },
    async getStatus(reference) {
      const outcome = statuses.get(reference);
      return outcome ? { ok: true, outcome } : { ok: false, code: "unknown" };
    },
    async cancelSession(reference) {
      cancelled.push(reference);
      return { ok: true };
    },
    verifyWebhook(rawBody, headers, now) {
      const signed = verifyHmacSignature(
        rawBody,
        headers.get("x-testid-signature"),
        TEST_WEBHOOK_SECRET,
        now,
      );
      if (!signed.ok) return signed;
      try {
        const body = JSON.parse(rawBody) as {
          id?: unknown;
          reference?: unknown;
          outcome?: unknown;
        };
        const outcomes = ["processing", "verified", "rejected", "failed", "expired", "cancelled"];
        if (
          typeof body.id !== "string" ||
          typeof body.reference !== "string" ||
          typeof body.outcome !== "string" ||
          !outcomes.includes(body.outcome)
        ) {
          return { ok: false, code: "payload-invalid" };
        }
        return {
          ok: true,
          event: {
            eventId: body.id,
            reference: body.reference,
            outcome: body.outcome as ProviderOutcome,
          },
        };
      } catch {
        return { ok: false, code: "payload-invalid" };
      }
    },
  };
  /** A webhook body and headers as the provider would send them. */
  const webhook = (
    reference: string,
    outcome: ProviderOutcome,
    options: { id?: string; at?: Date; secret?: string } = {},
  ) => {
    const body = JSON.stringify({ id: options.id ?? `evt_${randomUUID()}`, reference, outcome });
    return {
      body,
      headers: {
        "content-type": "application/json",
        "x-testid-signature": signHmac(
          body,
          options.secret ?? TEST_WEBHOOK_SECRET,
          options.at ?? new Date(),
        ),
      },
    };
  };
  return { provider, sessions, cancelled, statuses, webhook };
}
