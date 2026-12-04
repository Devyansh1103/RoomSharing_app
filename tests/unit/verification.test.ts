import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verificationMeta } from "@/lib/labels";
import {
  NOTIFICATION_CATALOG,
  topicEnabled,
  DEFAULT_PREFERENCES,
} from "@/lib/notifications/catalog";
import { destinationFor, inAppCopy } from "@/lib/notifications/copy";
import type { NotificationType } from "@/lib/notifications/types";
import { listingChecks, personChecks } from "@/lib/verification/badges";
import {
  IDENTITY_CONSENT,
  PROPERTY_CONSENT,
  statusLabel,
  CONSENT_VERSIONS,
} from "@/lib/verification/catalog";
import { maskPhone, normalizeIndianMobile } from "@/lib/verification/phone";
import {
  canTransition,
  effectiveStatus,
  VERIFICATION_STATUSES,
  type VerificationActorValue,
  type VerificationTypeValue,
} from "@/lib/verification/states";
import {
  consentSchema,
  emailConfirmSchema,
  phoneConfirmSchema,
  phoneRequestSchema,
  reviewDecisionSchema,
} from "@/lib/verification/validation";
import { getServerEnv, resetServerEnvForTests } from "@/server/env";
import {
  isSafeProviderRedirect,
  setIdentityProviderForTests,
  signHmac,
  verifyHmacSignature,
} from "@/server/verification/providers";
import { getSmsTransport, setSmsTransportForTests } from "@/server/verification/sms";

afterEach(() => {
  vi.unstubAllEnvs();
  resetServerEnvForTests();
  setSmsTransportForTests(undefined);
});

const TYPES: VerificationTypeValue[] = ["PHONE", "IDENTITY", "PROPERTY"];
const ACTORS: VerificationActorValue[] = ["USER", "SYSTEM", "PROVIDER", "REVIEWER"];

/* ───────────────────────────── State machine ───────────────────────────── */

describe("verification transitions", () => {
  it("never lets the person a check is about make it VERIFIED, REJECTED or IN_REVIEW", () => {
    for (const type of TYPES)
      for (const from of VERIFICATION_STATUSES)
        for (const to of ["VERIFIED", "REJECTED", "IN_REVIEW"] as const)
          expect(canTransition(type, "USER", from, to), `${type} ${from}→${to}`).toBe(false);
  });

  it("lets the person start, retry and cancel", () => {
    for (const type of TYPES) {
      for (const from of ["NOT_STARTED", "REJECTED", "FAILED", "EXPIRED", "CANCELLED"] as const)
        expect(canTransition(type, "USER", from, "PENDING")).toBe(true);
      for (const from of ["PENDING", "IN_REVIEW", "VERIFIED"] as const)
        expect(canTransition(type, "USER", from, "CANCELLED")).toBe(true);
      // Starting again while one is under way isn't a transition (the services handle it).
      expect(canTransition(type, "USER", "PENDING", "PENDING")).toBe(false);
    }
  });

  it("only the right confirmer can verify each check", () => {
    const verifiers = (type: VerificationTypeValue) =>
      ACTORS.filter((actor) =>
        VERIFICATION_STATUSES.some((from) => canTransition(type, actor, from, "VERIFIED")),
      );
    expect(verifiers("PHONE")).toEqual(["SYSTEM"]);
    expect(verifiers("IDENTITY")).toEqual(["PROVIDER"]);
    expect(verifiers("PROPERTY")).toEqual(["REVIEWER"]);
  });

  it("reviewers act only on listing reviews, providers only on identity", () => {
    expect(canTransition("PROPERTY", "REVIEWER", "PENDING", "IN_REVIEW")).toBe(true);
    expect(canTransition("PROPERTY", "REVIEWER", "IN_REVIEW", "REJECTED")).toBe(true);
    expect(canTransition("IDENTITY", "REVIEWER", "PENDING", "VERIFIED")).toBe(false);
    expect(canTransition("PHONE", "REVIEWER", "PENDING", "VERIFIED")).toBe(false);
    expect(canTransition("PROPERTY", "PROVIDER", "PENDING", "VERIFIED")).toBe(false);
    expect(canTransition("IDENTITY", "PROVIDER", "VERIFIED", "REJECTED")).toBe(true);
    // A decided review isn't re-decided; a cancelled check isn't revived by a late provider event.
    expect(canTransition("PROPERTY", "REVIEWER", "REJECTED", "VERIFIED")).toBe(false);
    expect(canTransition("IDENTITY", "PROVIDER", "CANCELLED", "VERIFIED")).toBe(false);
  });

  it("the system expires and fails checks but never verifies identity or listings", () => {
    expect(canTransition("IDENTITY", "SYSTEM", "VERIFIED", "EXPIRED")).toBe(true);
    expect(canTransition("PROPERTY", "SYSTEM", "IN_REVIEW", "CANCELLED")).toBe(true);
    expect(canTransition("PHONE", "SYSTEM", "PENDING", "FAILED")).toBe(true);
    expect(canTransition("IDENTITY", "SYSTEM", "PENDING", "VERIFIED")).toBe(false);
    expect(canTransition("PROPERTY", "SYSTEM", "PENDING", "VERIFIED")).toBe(false);
  });

  it("an expired VERIFIED check shows as EXPIRED at once", () => {
    const now = new Date("2027-01-10T00:00:00Z");
    expect(
      effectiveStatus({ status: "VERIFIED", expiresAt: new Date("2027-01-09T00:00:00Z") }, now),
    ).toBe("EXPIRED");
    expect(
      effectiveStatus({ status: "VERIFIED", expiresAt: new Date("2027-01-11T00:00:00Z") }, now),
    ).toBe("VERIFIED");
    expect(effectiveStatus({ status: "VERIFIED", expiresAt: null }, now)).toBe("VERIFIED");
    expect(effectiveStatus({ status: "PENDING", expiresAt: new Date(0) }, now)).toBe("PENDING");
  });

  it("every status has plain wording", () => {
    for (const status of VERIFICATION_STATUSES) expect(statusLabel[status]).toBeTruthy();
  });
});

/* ───────────────────────────── Phone numbers ───────────────────────────── */

describe("Indian mobile numbers", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["+91 98765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["(+91) 6000000000", "+916000000000"],
  ])("accepts %s", (input, e164) => expect(normalizeIndianMobile(input)).toBe(e164));

  it.each([
    "5876543210", // not a mobile prefix
    "987654321",
    "98765432100",
    "+1 4155550100",
    "+44 7700900123",
    "98765abc10",
    "",
    "9".repeat(40),
  ])("rejects %s", (input) => expect(normalizeIndianMobile(input)).toBeNull());

  it("rejects non-strings", () => expect(normalizeIndianMobile(9876543210)).toBeNull());

  it("masks all but the last four digits", () => {
    expect(maskPhone("+919876543210")).toBe("+91 ••••••3210");
    expect(maskPhone("+919876543210")).not.toContain("98765");
  });
});

/* ───────────────────────────── Request validation ───────────────────────────── */

describe("verification request bodies", () => {
  it("phone: normalises, rejects junk and unknown fields", () => {
    expect(phoneRequestSchema.parse({ phone: "98765 43210" })).toEqual({ phone: "+919876543210" });
    expect(phoneRequestSchema.safeParse({ phone: "12345" }).success).toBe(false);
    expect(phoneRequestSchema.safeParse({ phone: "9876543210", userId: "x" }).success).toBe(false);
  });

  it("code: exactly six digits", () => {
    expect(phoneConfirmSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(phoneConfirmSchema.safeParse({ code: " 123456 " }).success).toBe(true);
    for (const code of ["12345", "1234567", "12a456", ""])
      expect(phoneConfirmSchema.safeParse({ code }).success).toBe(false);
  });

  it("email token: 43 base64url characters only", () => {
    expect(emailConfirmSchema.safeParse({ token: "a".repeat(43) }).success).toBe(true);
    expect(emailConfirmSchema.safeParse({ token: "a".repeat(42) }).success).toBe(false);
    expect(emailConfirmSchema.safeParse({ token: `${"a".repeat(42)}=` }).success).toBe(false);
  });

  it("consent: must be true and for the text shown now", () => {
    const schema = consentSchema(CONSENT_VERSIONS.IDENTITY);
    expect(
      schema.safeParse({ consent: true, consentVersion: CONSENT_VERSIONS.IDENTITY }).success,
    ).toBe(true);
    expect(
      schema.safeParse({ consent: false, consentVersion: CONSENT_VERSIONS.IDENTITY }).success,
    ).toBe(false);
    expect(schema.safeParse({ consent: true, consentVersion: "identity-old" }).success).toBe(false);
    expect(schema.safeParse({ consent: true }).success).toBe(false);
  });

  it("a status can't be sent with a request (no client-set status anywhere)", () => {
    expect(
      consentSchema(CONSENT_VERSIONS.PROPERTY).safeParse({
        consent: true,
        consentVersion: CONSENT_VERSIONS.PROPERTY,
        status: "VERIFIED",
      }).success,
    ).toBe(false);
    expect(phoneConfirmSchema.safeParse({ code: "123456", status: "VERIFIED" }).success).toBe(
      false,
    );
  });

  it("review decision: approve or decline only; notes are capped", () => {
    expect(reviewDecisionSchema.safeParse({ decision: "VERIFIED" }).success).toBe(true);
    expect(reviewDecisionSchema.safeParse({ decision: "IN_REVIEW" }).success).toBe(false);
    expect(
      reviewDecisionSchema.safeParse({ decision: "REJECTED", note: "x".repeat(501) }).success,
    ).toBe(false);
  });
});

/* ───────────────────────────── Badges ───────────────────────────── */

describe("public badges", () => {
  const now = new Date("2027-03-01T00:00:00Z");
  const row = (
    type: "PHONE" | "IDENTITY" | "PROPERTY",
    status: "VERIFIED" | "PENDING" | "REJECTED" = "VERIFIED",
    expiresAt: Date | null = null,
  ) => ({ type, status, verifiedAt: new Date("2027-02-14T10:00:00Z"), expiresAt });

  it("shows each completed check separately, with dates only where they mean something", () => {
    expect(
      personChecks(
        { emailVerifiedAt: new Date(), verifications: [row("PHONE"), row("IDENTITY")] },
        now,
      ),
    ).toEqual([
      { type: "email", status: "verified" },
      { type: "phone", status: "verified" },
      { type: "identity", status: "verified", completedOn: "2027-02-14" },
    ]);
  });

  it("shows nothing for checks in progress, declined or expired", () => {
    expect(
      personChecks(
        {
          emailVerifiedAt: null,
          verifications: [
            row("PHONE", "PENDING"),
            row("IDENTITY", "VERIFIED", new Date("2027-02-28T00:00:00Z")),
          ],
        },
        now,
      ),
    ).toEqual([]);
    expect(listingChecks([row("PROPERTY", "REJECTED")], now)).toEqual([]);
    expect(listingChecks([row("PROPERTY")], now)).toEqual([
      { type: "property", status: "verified", completedOn: "2027-02-14" },
    ]);
  });

  it("badge text names the specific check and never over-promises", () => {
    expect(verificationMeta.identity.label).toBe("Identity verified");
    expect(verificationMeta.property.label).toBe("Listing reviewed");
    // Positive claims only ("can't guarantee safety" is the honest opposite and is fine).
    const banned =
      /100%|guaranteed (genuine|safe)|completely (trusted|safe)|background[- ]checked|fully verified|^verified$/i;
    const texts = [
      ...Object.values(verificationMeta).flatMap((m) => [m.label, m.meaning, m.limitation]),
      ...[IDENTITY_CONSENT, PROPERTY_CONSENT].flatMap((c) => [
        c.title,
        ...c.points.map((p) => p.text),
      ]),
    ];
    for (const text of texts) expect(text).not.toMatch(banned);
    expect(verificationMeta.property.limitation).toMatch(/ownership/);
  });

  it("consent texts cover what, why, how long and withdrawal", () => {
    const headings = IDENTITY_CONSENT.points.map((p) => p.heading);
    expect(headings).toEqual(
      expect.arrayContaining(["What happens", "What we keep", "Why", "How long", "Your choice"]),
    );
    expect(IDENTITY_CONSENT.points.map((p) => p.text).join(" ")).toMatch(/never receive or store/);
  });
});

/* ───────────────────────────── Notifications ───────────────────────────── */

describe("verification notifications", () => {
  const ACCOUNT: NotificationType[] = [
    "EMAIL_VERIFIED",
    "PHONE_VERIFIED",
    "IDENTITY_VERIFIED",
    "IDENTITY_NOT_VERIFIED",
    "IDENTITY_EXPIRED",
  ];
  const LISTING: NotificationType[] = [
    "LISTING_VERIFICATION_SUBMITTED",
    "LISTING_VERIFIED",
    "LISTING_VERIFICATION_DECLINED",
    "LISTING_VERIFICATION_EXPIRED",
  ];
  const target = (listingId: string | null = null) => ({
    matchId: null,
    conversationId: null,
    inquiryId: null,
    listingId,
  });
  const LISTING_ID = "2f1c9a52-6a1e-4d8a-9a43-0d5b7b0d2c11";

  it("account notices are always on and open the verification page", () => {
    const allOff = {
      ...DEFAULT_PREFERENCES,
      matches: false,
      messages: false,
      inquiries: false,
      listings: false,
    };
    for (const type of ACCOUNT) {
      expect(NOTIFICATION_CATALOG[type].category).toBe("account");
      expect(topicEnabled(allOff, type)).toBe(true);
      expect(destinationFor(type, target())).toBe("/settings/verification");
    }
  });

  it("listing review notices follow the listings topic and open the listing", () => {
    for (const type of LISTING) {
      expect(topicEnabled({ ...DEFAULT_PREFERENCES, listings: false }, type)).toBe(false);
      expect(destinationFor(type, target(LISTING_ID))).toBe(`/listings/${LISTING_ID}`);
      expect(destinationFor(type, target("not-a-uuid"))).toBeNull();
    }
  });

  it("copy is generic: no reviewer notes, numbers or provider details", () => {
    for (const type of [...ACCOUNT, ...LISTING]) {
      const { title, body } = inAppCopy(type, {
        name: null,
        listingTitle: "Sunny room",
        count: 1,
        active: true,
      });
      const generic = NOTIFICATION_CATALOG[type].generic;
      for (const text of [title, body, generic.title, generic.body]) {
        expect(text).not.toMatch(/\+91|\d{6}|aadhaar|passport|reason:/i);
      }
      // Lock screens and inboxes never get the listing title.
      expect(`${generic.title} ${generic.body}`).not.toContain("Sunny room");
    }
  });

  it("the user's own actions aren't pushed or emailed", () => {
    for (const type of [
      "EMAIL_VERIFIED",
      "PHONE_VERIFIED",
      "LISTING_VERIFICATION_SUBMITTED",
    ] as const) {
      expect(NOTIFICATION_CATALOG[type].email).toBe(false);
      expect(NOTIFICATION_CATALOG[type].push).toBe(false);
    }
  });
});

/* ───────────────────────────── Providers and webhooks ───────────────────────────── */

describe("webhook signatures", () => {
  const SECRET = "whsec_test_only_not_a_real_secret_0123456789";
  const body = JSON.stringify({ id: "evt_1", reference: "ref_1", outcome: "verified" });
  const now = new Date("2027-01-01T12:00:00Z");

  it("accepts a correct, fresh signature", () => {
    expect(verifyHmacSignature(body, signHmac(body, SECRET, now), SECRET, now)).toEqual({
      ok: true,
    });
  });

  it("rejects a changed body, a wrong secret, and a missing or malformed header", () => {
    const header = signHmac(body, SECRET, now);
    expect(verifyHmacSignature(`${body} `, header, SECRET, now)).toEqual({
      ok: false,
      code: "signature-mismatch",
    });
    expect(verifyHmacSignature(body, header, `${SECRET}x`, now)).toEqual({
      ok: false,
      code: "signature-mismatch",
    });
    expect(verifyHmacSignature(body, null, SECRET, now).ok).toBe(false);
    expect(verifyHmacSignature(body, "v1=abc", SECRET, now)).toEqual({
      ok: false,
      code: "signature-malformed",
    });
    expect(verifyHmacSignature(body, "t=1,v1=zz", SECRET, now).ok).toBe(false);
  });

  it("rejects replays of old (or future-dated) signatures", () => {
    const old = signHmac(body, SECRET, new Date(now.getTime() - 6 * 60_000));
    expect(verifyHmacSignature(body, old, SECRET, now)).toEqual({
      ok: false,
      code: "signature-stale",
    });
    const future = signHmac(body, SECRET, new Date(now.getTime() + 6 * 60_000));
    expect(verifyHmacSignature(body, future, SECRET, now)).toEqual({
      ok: false,
      code: "signature-stale",
    });
  });

  it("accepts any one valid signature during secret rotation", () => {
    const good = signHmac(body, SECRET, now);
    const rotated = `${good},v1=${"0".repeat(64)}`;
    expect(verifyHmacSignature(body, rotated, SECRET, now)).toEqual({ ok: true });
  });

  it("follows only https provider redirects (http only on localhost outside production)", () => {
    expect(isSafeProviderRedirect("https://verify.example.com/s/abc")).toBe(true);
    expect(isSafeProviderRedirect("http://localhost:4000/s")).toBe(true);
    expect(isSafeProviderRedirect("http://verify.example.com/s")).toBe(false);
    expect(isSafeProviderRedirect("javascript:alert(1)")).toBe(false);
    expect(isSafeProviderRedirect("https://user:pass@verify.example.com/")).toBe(false);
    expect(isSafeProviderRedirect("/relative")).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(isSafeProviderRedirect("http://localhost:4000/s")).toBe(false);
  });

  it("test providers and test SMS transports can't be installed in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => setIdentityProviderForTests(null)).toThrow(/production/);
    expect(() => setSmsTransportForTests(null)).toThrow(/production/);
  });
});

/* ───────────────────────────── Environment ───────────────────────────── */

describe("Phase 12 environment", () => {
  const load = () => {
    resetServerEnvForTests();
    return getServerEnv();
  };

  it("defaults to no SMS provider", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("SMS_TRANSPORT", "");
    expect(load().SMS_TRANSPORT).toBe("none");
    expect(getSmsTransport()).toBeNull();
  });

  it("refuses the dev SMS transport in production and needs a secret for any SMS there", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("APP_ORIGIN", "https://app.example.com");
    vi.stubEnv("SMS_TRANSPORT", "dev");
    vi.stubEnv("VERIFICATION_SECRET", "");
    expect(() => load()).toThrow(/SMS_TRANSPORT "dev"[\s\S]*VERIFICATION_SECRET/);
  });

  it("rejects a short VERIFICATION_SECRET without echoing it", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("VERIFICATION_SECRET", "too-short-secret");
    expect(() => load()).toThrow(/at least 32/);
    try {
      load();
    } catch (error) {
      expect(String(error)).not.toContain("too-short-secret");
    }
  });

  it("the dev SMS transport writes a file and sends nothing", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "dev-sms-"));
    try {
      vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
      vi.stubEnv("SMS_TRANSPORT", "dev");
      vi.stubEnv("DEV_SMS_DIR", dir);
      resetServerEnvForTests();
      const transport = getSmsTransport()!;
      expect(
        await transport.send({
          to: "+919876543210",
          text: "123456 is your code",
          idempotencyKey: "k1",
        }),
      ).toEqual({ ok: true });
      expect(await readdir(dir)).toEqual(["k1.json"]);
      expect(JSON.parse(await readFile(path.join(dir, "k1.json"), "utf8")).text).toContain(
        "123456",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
