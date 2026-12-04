import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Identity verification providers (Phase 12, D149).
 *
 * The app never sees identity documents: a provider runs the check on its own pages and tells us
 * only the outcome. This file is the seam a provider plugs into. NO provider is configured: the
 * choice of provider, its contract and the legal basis (DPDP Act consent, and for anything
 * involving Aadhaar, UIDAI authorisation of the provider and the permitted process) are pending
 * decisions — see docs/phase-12/completion-report.md. Until then `getIdentityProvider()` returns
 * null and identity checks report "not available yet".
 *
 * Tests install a fake provider with `setIdentityProviderForTests`, which refuses to run in
 * production, so a test provider can never mark a real account as verified.
 */

/** What a provider may tell us. Mapped to our statuses in identity.ts. */
export type ProviderOutcome =
  "processing" | "verified" | "rejected" | "failed" | "expired" | "cancelled";

export interface ProviderEvent {
  /** The provider's unique id for this event (replay protection). */
  eventId: string;
  /** The provider's reference for the check (what createSession returned). */
  reference: string;
  outcome: ProviderOutcome;
  /** When a verified result stops being valid, if the provider says. */
  validUntil?: Date;
}

export type CreateSessionResult =
  { ok: true; reference: string; redirectUrl: string } | { ok: false; code: string };

export interface IdentityProvider {
  /** Lower-case id used in the webhook URL and stored on the check: [a-z0-9-]{2,40}. */
  name: string;
  /**
   * Starts a check. We pass only our own opaque id and where to send the person back — never
   * their name, email, phone or any document detail.
   */
  createSession(input: {
    clientReference: string;
    returnUrl: string;
  }): Promise<CreateSessionResult>;
  getStatus(
    reference: string,
  ): Promise<
    { ok: true; outcome: ProviderOutcome; validUntil?: Date } | { ok: false; code: string }
  >;
  cancelSession(reference: string): Promise<{ ok: boolean }>;
  /**
   * Authenticates a webhook from the raw body and headers (signature + timestamp) and parses it.
   * Returns ok:false for anything not provably from the provider.
   */
  verifyWebhook(
    rawBody: string,
    headers: Headers,
    now: Date,
  ): { ok: true; event: ProviderEvent } | { ok: false; code: string };
}

let override: IdentityProvider | null | undefined;

/** The configured identity provider, or null (none is configured in this codebase). */
export function getIdentityProvider(): IdentityProvider | null {
  if (override !== undefined) return override;
  // A real provider is added here, configured from environment variables (never in code), once
  // it has been chosen and approved.
  return null;
}

export function getIdentityProviderByName(name: string): IdentityProvider | null {
  const provider = getIdentityProvider();
  return provider && provider.name === name ? provider : null;
}

/** Tests only. Throws in production so a fake provider can't ever be installed there. */
export function setIdentityProviderForTests(provider: IdentityProvider | null | undefined) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Test identity providers are not allowed in production.");
  }
  override = provider;
}

/* ───────────────────── A common webhook signature scheme ───────────────────── */

/**
 * Verifies `<header>: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`, the scheme
 * many providers use. Rejects a missing or malformed header, a timestamp outside the tolerance
 * (replays of old captures) and any signature mismatch (constant-time compare). Event-id replay
 * protection is separate (verification_webhook_events).
 */
export function verifyHmacSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  now: Date,
  toleranceSeconds = 300,
): { ok: true } | { ok: false; code: string } {
  if (!header || header.length > 1024) return { ok: false, code: "signature-missing" };
  const parts = new Map<string, string[]>();
  for (const part of header.split(",")) {
    const [key, value] = part.trim().split("=", 2);
    if (!key || !value) continue;
    parts.set(key, [...(parts.get(key) ?? []), value]);
  }
  const t = parts.get("t")?.[0];
  const signatures = parts.get("v1") ?? [];
  if (!t || !/^\d{1,12}$/.test(t) || signatures.length === 0) {
    return { ok: false, code: "signature-malformed" };
  }
  if (Math.abs(now.getTime() / 1000 - Number(t)) > toleranceSeconds) {
    return { ok: false, code: "signature-stale" };
  }
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  const match = signatures.some((candidate) => {
    if (!/^[0-9a-f]{64}$/i.test(candidate)) return false;
    return timingSafeEqual(Buffer.from(candidate, "hex"), expected);
  });
  return match ? { ok: true } : { ok: false, code: "signature-mismatch" };
}

/** Signs a body the same way (for providers' test tooling and our tests). */
export function signHmac(rawBody: string, secret: string, now: Date): string {
  const t = Math.floor(now.getTime() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

/** A redirect a provider gave us is only followed if it's an https URL (http only on localhost). */
export function isSafeProviderRedirect(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === "https:") return true;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    return parsed.protocol === "http:" && local && process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}
