import { createECDH, createPublicKey, verify } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PREFERENCES,
  NOTIFICATION_CATALOG,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TYPES,
} from "@/lib/notifications/catalog";
import { destinationFor, inAppCopy, isSafeAppPath } from "@/lib/notifications/copy";
import {
  isAllowedPushEndpoint,
  preferencesPatchSchema,
  pushEndpointSchema,
  pushSubscriptionSchema,
} from "@/lib/notifications/validation";
import { EnvConfigError, getServerEnv, resetServerEnvForTests } from "@/server/env";
import { composeEmail, getEmailTransport, isEmailAvailable } from "@/server/notifications/email";
import {
  encryptPayload,
  MAX_PAYLOAD_BYTES,
  sendPush,
  vapidAuthorization,
  type VapidConfig,
} from "@/server/notifications/web-push";

const ID = "3f2a9c1e-7b4d-4e8f-9a6b-1c2d3e4f5a6b";
const NO_TARGET = { matchId: null, conversationId: null, inquiryId: null, listingId: null };

describe("notification catalog", () => {
  it("gives every type a category and generic copy with no placeholders", () => {
    for (const type of NOTIFICATION_TYPES) {
      const spec = NOTIFICATION_CATALOG[type];
      // A settings topic, or "account" (Phase 12: always on, so no switch).
      expect([...NOTIFICATION_CATEGORIES.map((c) => c.key), "account"]).toContain(spec.category);
      expect(spec.generic.title.length).toBeGreaterThan(5);
      expect(`${spec.generic.title} ${spec.generic.body}`).not.toMatch(/[{}$]/);
    }
  });

  it("documents defaults: every topic on, email off", () => {
    expect(DEFAULT_PREFERENCES).toEqual({
      matches: true,
      messages: true,
      inquiries: true,
      listings: true,
      email: false,
    });
  });

  it("delays message copies so a reply in the app comes first", () => {
    expect(NOTIFICATION_CATALOG.NEW_MESSAGE.emailDelayMs).toBe(15 * 60_000);
    expect(NOTIFICATION_CATALOG.NEW_MESSAGE.pushDelayMs).toBeGreaterThan(0);
    expect(NOTIFICATION_CATALOG.INQUIRY_WITHDRAWN).toMatchObject({ email: false, push: false });
  });
});

describe("in-app copy and destinations", () => {
  it("names people only when allowed, and counts messages", () => {
    const base = { name: null, listingTitle: null, count: 1, active: true };
    expect(inAppCopy("MATCH_CREATED", { ...base, name: "Asha" }).title).toBe(
      "You matched with Asha",
    );
    expect(inAppCopy("MATCH_CREATED", base).title).toBe("You have a new roommate match");
    expect(inAppCopy("MATCH_CREATED", { ...base, active: false }).body).toBe(
      "This match has ended.",
    );
    expect(inAppCopy("NEW_MESSAGE", { ...base, name: "Asha", count: 4 }).title).toBe(
      "4 new messages from Asha",
    );
    expect(inAppCopy("NEW_MESSAGE", { ...base, count: 2 }).title).toBe("2 new messages");
    expect(inAppCopy("INQUIRY_RECEIVED", base).title).toBe("New inquiry about your listing");
  });

  it("builds each destination from a fixed route and a UUID only", () => {
    expect(destinationFor("MATCH_CREATED", { ...NO_TARGET, matchId: ID })).toBe(`/matches/${ID}`);
    expect(destinationFor("NEW_MESSAGE", { ...NO_TARGET, conversationId: ID })).toBe(
      `/messages/${ID}`,
    );
    expect(destinationFor("INQUIRY_DECLINED", { ...NO_TARGET, inquiryId: ID })).toBe(
      `/inquiries/${ID}`,
    );
    expect(destinationFor("LISTING_REJECTED", { ...NO_TARGET, listingId: ID })).toBe(
      `/listings/${ID}`,
    );
    expect(destinationFor("MATCH_CREATED", NO_TARGET)).toBeNull();
    expect(destinationFor("MATCH_CREATED", { ...NO_TARGET, matchId: "../admin" })).toBeNull();
    expect(destinationFor("NEW_MESSAGE", { ...NO_TARGET, conversationId: `${ID}/x` })).toBeNull();
  });

  it.each([
    ["/notifications", true],
    [`/messages/${ID}`, true],
    ["/settings#notifications", true],
    ["//evil.example/x", false],
    ["https://evil.example", false],
    ["javascript:alert(1)", false],
    ["/\\evil.example", false],
    ["/a/../admin", false],
    ["/./x", false],
    ["/x\u0000", false],
    ["/x\n", false],
    ["relative", false],
    ["", false],
    ["/" + "a".repeat(400), false],
    [null, false],
  ])("isSafeAppPath(%j) is %s", (path, safe) => {
    expect(isSafeAppPath(path)).toBe(safe);
  });
});

describe("notification input validation", () => {
  it("accepts partial preference changes and nothing else", () => {
    expect(preferencesPatchSchema.safeParse({ matches: false }).success).toBe(true);
    expect(preferencesPatchSchema.safeParse({}).success).toBe(false);
    expect(preferencesPatchSchema.safeParse({ matches: "false" }).success).toBe(false);
    expect(preferencesPatchSchema.safeParse({ matches: true, userId: ID }).success).toBe(false);
  });

  it.each([
    ["https://fcm.googleapis.com/fcm/send/abc", true],
    ["https://updates.push.services.mozilla.com/wpush/v2/abc", true],
    ["https://web.push.apple.com/QGq", true],
    ["https://wns2-par02p.notify.windows.com/w/?token=abc", true],
    ["http://fcm.googleapis.com/fcm/send/abc", false],
    ["https://fcm.googleapis.com:8443/fcm/send/abc", false],
    ["https://user:pw@fcm.googleapis.com/fcm/send/abc", false],
    ["https://fcm.googleapis.com.evil.example/x", false],
    ["https://evilpush.apple.com/x", false],
    ["https://push.apple.com/x", false],
    ["https://localhost/x", false],
    ["https://127.0.0.1/x", false],
    ["https://169.254.169.254/latest/meta-data", false],
    ["not a url", false],
  ])("push endpoint %s allowed: %s", (endpoint, allowed) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(allowed);
  });

  it("checks the browser keys' shape", () => {
    const keys = {
      p256dh: "B".repeat(87),
      auth: "A".repeat(22),
    };
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    expect(pushSubscriptionSchema.safeParse({ endpoint, keys }).success).toBe(true);
    expect(pushSubscriptionSchema.safeParse({ endpoint, keys, expirationTime: null }).success).toBe(
      true,
    );
    expect(
      pushSubscriptionSchema.safeParse({ endpoint, keys: { ...keys, auth: "A" } }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint,
        keys: { ...keys, p256dh: "B".repeat(86) + "!" },
      }).success,
    ).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint, keys, extra: 1 }).success).toBe(false);
    expect(pushEndpointSchema.safeParse({ all: true }).success).toBe(true);
    expect(pushEndpointSchema.safeParse({ all: false }).success).toBe(false);
  });
});

describe("email content", () => {
  it("is generic and links back into the app", () => {
    const { subject, text } = composeEmail("INQUIRY_RECEIVED", ID, "https://app.example.com");
    expect(subject).toBe("You received a new inquiry for your listing");
    expect(text).toContain(`https://app.example.com/notifications/${ID}`);
    expect(text).toContain("https://app.example.com/settings#notifications");
    expect(text.startsWith("Hi,\n")).toBe(true);
  });
});

/* ───────────────────────────── Web Push ───────────────────────────── */

function newVapid(): VapidConfig {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString("base64url"),
    // Left-pad to 32 bytes: the scalar can have leading zero bytes.
    privateKey: Buffer.concat([
      Buffer.alloc(32 - ecdh.getPrivateKey().length),
      ecdh.getPrivateKey(),
    ]).toString("base64url"),
    subject: "mailto:ops@example.com",
  };
}

function newBrowser() {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  return {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    p256dh: ua.getPublicKey().toString("base64url"),
    auth: Buffer.alloc(16, 7).toString("base64url"),
  };
}

describe("web push encryption (RFC 8291)", () => {
  it("matches the RFC 8291 Appendix A test vector byte for byte", () => {
    const out = encryptPayload(
      Buffer.from("When I grow up, I want to be a watermelon"),
      {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      {
        ephemeralPrivateKey: Buffer.from(
          "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
          "base64url",
        ),
        salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
      },
    );
    expect(out.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("refuses bad keys and oversized payloads", () => {
    const browser = newBrowser();
    expect(() => encryptPayload(Buffer.from("x"), { ...browser, auth: "AAAA" })).toThrow();
    expect(() => encryptPayload(Buffer.from("x"), { ...browser, p256dh: "AAAA" })).toThrow();
    expect(() => encryptPayload(Buffer.alloc(MAX_PAYLOAD_BYTES + 1), browser)).toThrow(/too large/);
  });
});

describe("VAPID (RFC 8292)", () => {
  it("signs an ES256 JWT for the push service's origin that verifies with the public key", () => {
    const vapid = newVapid();
    const now = Date.UTC(2026, 11, 4, 12);
    const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", vapid, now);
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, h, c, s, k] = m!;
    expect(k).toBe(vapid.publicKey);
    expect(JSON.parse(Buffer.from(h!, "base64url").toString())).toEqual({
      typ: "JWT",
      alg: "ES256",
    });
    expect(JSON.parse(Buffer.from(c!, "base64url").toString())).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: now / 1000 + 12 * 3600,
      sub: "mailto:ops@example.com",
    });
    const pub = Buffer.from(vapid.publicKey, "base64url");
    const key = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: pub.subarray(1, 33).toString("base64url"),
        y: pub.subarray(33).toString("base64url"),
      },
    });
    const valid = verify(
      "sha256",
      Buffer.from(`${h}.${c}`),
      { key, dsaEncoding: "ieee-p1363" },
      Buffer.from(s!, "base64url"),
    );
    expect(valid).toBe(true);
    // The private key never appears in what is sent.
    expect(header).not.toContain(vapid.privateKey);
  });
});

describe("sendPush result handling", () => {
  const vapid = newVapid();
  const browser = newBrowser();
  const send = (fetchImpl: typeof fetch) =>
    sendPush(browser, { title: "t" }, vapid, { ttlSeconds: 60, fetchImpl });
  const status = (code: number) =>
    vi.fn(async () => new Response(null, { status: code })) as unknown as typeof fetch;

  it.each([
    [201, { ok: true, status: 201 }],
    [404, { ok: false, gone: true, retry: false, code: "subscription-gone" }],
    [410, { ok: false, gone: true, retry: false, code: "subscription-gone" }],
    [429, { ok: false, gone: false, retry: true, code: "push-service-429" }],
    [503, { ok: false, gone: false, retry: true, code: "push-service-503" }],
    [400, { ok: false, gone: false, retry: false, code: "push-service-400" }],
    [403, { ok: false, gone: false, retry: false, code: "push-service-403" }],
    [413, { ok: false, gone: false, retry: false, code: "push-service-413" }],
  ])("status %i", async (code, expected) => {
    expect(await send(status(code))).toEqual(expected);
  });

  it("retries network errors, and drops subscriptions whose keys can't work", async () => {
    const failing = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await send(failing)).toEqual({
      ok: false,
      gone: false,
      retry: true,
      code: "network-error",
    });
    const never = vi.fn() as unknown as typeof fetch;
    const result = await sendPush({ ...browser, auth: "AAAA" }, {}, vapid, {
      ttlSeconds: 60,
      fetchImpl: never,
    });
    expect(result).toMatchObject({ ok: false, gone: true, code: "invalid-subscription" });
    expect(never).not.toHaveBeenCalled();
  });
});

/* ───────────────────────────── Environment ───────────────────────────── */

describe("notification environment", () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
    resetServerEnvForTests();
    vi.unstubAllEnvs();
  });

  const vapid = newVapid();
  const load = () => {
    resetServerEnvForTests();
    return getServerEnv();
  };

  it("defaults to no email provider and no push", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("EMAIL_TRANSPORT", "");
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    vi.stubEnv("VAPID_SUBJECT", "");
    const env = load();
    expect(env.EMAIL_TRANSPORT).toBe("none");
    expect(env.VAPID_PUBLIC_KEY).toBeUndefined();
  });

  it("needs all three VAPID settings or none, and never echoes the private key", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("VAPID_PUBLIC_KEY", vapid.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "");
    try {
      load();
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvConfigError);
      expect(String(error)).toMatch(/together/);
      expect(String(error)).not.toContain(vapid.privateKey);
    }
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@example.com");
    expect(load().VAPID_PUBLIC_KEY).toBe(vapid.publicKey);
    vi.stubEnv("VAPID_SUBJECT", "ops@example.com");
    expect(() => load()).toThrow(/VAPID_SUBJECT/);
  });

  it("the dev email transport writes one file per delivery and sends nothing", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "dev-mail-"));
    try {
      vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
      vi.stubEnv("EMAIL_TRANSPORT", "dev");
      vi.stubEnv("DEV_MAIL_DIR", dir);
      resetServerEnvForTests();
      expect(isEmailAvailable()).toBe(true);
      const transport = getEmailTransport()!;
      const message = { to: "a@example.com", subject: "s", text: "t", idempotencyKey: ID };
      expect(await transport.send(message)).toEqual({ ok: true, providerMessageId: `dev:${ID}` });
      // A retry overwrites the same file instead of writing a second one.
      await transport.send(message);
      expect(await readdir(dir)).toEqual([`${ID}.json`]);
      const written = JSON.parse(await readFile(path.join(dir, `${ID}.json`), "utf8"));
      expect(written).toMatchObject({ to: "a@example.com", subject: "s", idempotencyKey: ID });

      vi.stubEnv("EMAIL_TRANSPORT", "none");
      resetServerEnvForTests();
      expect(getEmailTransport()).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("refuses the file-writing dev email transport in production", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("APP_ORIGIN", "https://app.example.com");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EMAIL_TRANSPORT", "dev");
    expect(() => load()).toThrow(/EMAIL_TRANSPORT/);
    vi.stubEnv("NODE_ENV", "development");
    expect(load().EMAIL_TRANSPORT).toBe("dev");
  });
});
