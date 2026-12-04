import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  GET as publicListingGet,
  PATCH as listingPatch,
} from "@/app/api/listings/[listingId]/route";
import { POST as photoPost } from "@/app/api/listings/[listingId]/photos/route";
import { POST as submitPost } from "@/app/api/listings/[listingId]/submit/route";
import { POST as listingCancelPost } from "@/app/api/listings/[listingId]/verification/cancel/route";
import {
  GET as listingCheckGet,
  POST as listingReviewPost,
} from "@/app/api/listings/[listingId]/verification/route";
import { POST as createListingPost } from "@/app/api/listings/route";
import { GET as prefsGet, PATCH as prefsPatch } from "@/app/api/notifications/preferences/route";
import { GET as listGet } from "@/app/api/notifications/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { GET as publicProfileGet } from "@/app/api/profiles/[profileId]/route";
import { POST as decisionPost } from "@/app/api/review/verifications/[verificationId]/decision/route";
import { POST as reviewStartPost } from "@/app/api/review/verifications/[verificationId]/start/route";
import { GET as queueGet } from "@/app/api/review/verifications/route";
import { POST as emailConfirmPost } from "@/app/api/verification/email/confirm/route";
import { POST as emailRequestPost } from "@/app/api/verification/email/request/route";
import { POST as identityCancelPost } from "@/app/api/verification/identity/cancel/route";
import { POST as identityStartPost } from "@/app/api/verification/identity/start/route";
import { GET as identityStatusGet } from "@/app/api/verification/identity/status/route";
import { GET as meGet } from "@/app/api/verification/me/route";
import { POST as phoneCancelPost } from "@/app/api/verification/phone/cancel/route";
import { POST as phoneConfirmPost } from "@/app/api/verification/phone/confirm/route";
import { POST as phoneRequestPost } from "@/app/api/verification/phone/request/route";
import { POST as webhookPost } from "@/app/api/webhooks/verification/[provider]/route";
import { addDays, todayInMarket } from "@/lib/housing/values";
import type { NotificationItem, NotificationSettingsView } from "@/lib/notifications/types";
import { CONSENT_VERSIONS } from "@/lib/verification/catalog";
import type {
  ListingCheckView,
  ReviewQueueItem,
  VerificationOverview,
} from "@/lib/verification/types";
import type { VerificationCheck } from "@/types/domain";
import { getDb } from "@/server/db";
import { approveListing } from "@/server/listings/moderation";
import { processDueDeliveries } from "@/server/notifications/delivery";
import { setEmailTransportForTests } from "@/server/notifications/email";
import { sweepExpiredVerifications } from "@/server/verification/expiry";
import { setIdentityProviderForTests } from "@/server/verification/providers";
import { setSmsTransportForTests } from "@/server/verification/sms";
import { captureEmail, captureSms, fakeIdentityProvider } from "../support/verification-fakes";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();
afterEach(() => {
  setEmailTransportForTests(undefined);
  setSmsTransportForTests(undefined);
  setIdentityProviderForTests(undefined);
});

/* ───────────────────────────── Helpers ───────────────────────────── */

type Person = { cookie: string; userId: string; profileId: string; email: string };

async function person(tag: string): Promise<Person> {
  const user = await newSignedInUser(tag);
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: {
        displayName: `Name ${tag}`,
        occupationCategory: "WORKING_PROFESSIONAL",
        interests: ["reading"],
        visibility: "DISCOVERABLE",
      },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const profileId = ((await json(r)).profile as { id: string }).id;
  return { ...user, profileId, email: `${tag}@example.com` };
}

const ctx = <K extends string>(key: K, value: string) =>
  ({ params: Promise.resolve({ [key]: value }) }) as { params: Promise<Record<K, string>> };

const post = (
  path: string,
  who: { cookie?: string } | null,
  body: unknown = {},
  headers?: Record<string, string>,
) => apiRequest(path, { body, cookie: who?.cookie, headers });

async function overview(who: Person): Promise<VerificationOverview> {
  const r = await meGet(apiRequest("/api/verification/me", { cookie: who.cookie }), undefined);
  expect(r.status).toBe(200);
  return (await r.json()) as VerificationOverview;
}

async function feed(who: Person): Promise<NotificationItem[]> {
  const r = await listGet(
    apiRequest("/api/notifications?limit=50", { cookie: who.cookie }),
    undefined,
  );
  return ((await json(r)).notifications as NotificationItem[]) ?? [];
}

async function publicChecks(
  viewer: Person,
  subject: Person,
): Promise<{ checks: VerificationCheck[]; raw: string }> {
  const r = await publicProfileGet(
    apiRequest(`/api/profiles/${subject.profileId}`, { cookie: viewer.cookie }),
    ctx("profileId", subject.profileId),
  );
  expect(r.status).toBe(200);
  const raw = await r.text();
  return {
    checks: (JSON.parse(raw).profile as { verification: VerificationCheck[] }).verification,
    raw,
  };
}

const confirmEmailDirectly = (who: Person) =>
  getDb().user.update({ where: { id: who.userId }, data: { emailVerifiedAt: new Date() } });

async function auditTrail(verificationId: string) {
  return getDb().verificationAuditEvent.findMany({
    where: { verificationId },
    orderBy: { createdAt: "asc" },
    select: {
      actor: true,
      actorUserId: true,
      action: true,
      fromStatus: true,
      toStatus: true,
      code: true,
    },
  });
}

/* ───────────────────────────── Email ───────────────────────────── */

describe("email verification", () => {
  const requestLink = (who: Person, headers?: Record<string, string>) =>
    emailRequestPost(post("/api/verification/email/request", who, {}, headers), undefined);
  const confirm = (token: unknown, headers?: Record<string, string>, ip?: string) =>
    emailConfirmPost(
      apiRequest("/api/verification/email/confirm", { body: { token }, headers, ip }),
      undefined,
    );

  it("isn't available without an email provider, and records nothing", async () => {
    setEmailTransportForTests(null);
    const a = await person("ev-none");
    const r = await requestLink(a);
    expect(r.status).toBe(409);
    expect((await json(r)).error).toMatchObject({ code: "EMAIL_UNAVAILABLE" });
    expect(await getDb().emailVerificationToken.count()).toBe(0);
    expect((await overview(a)).email).toEqual({
      status: "NOT_STARTED",
      verifiedAt: null,
      available: false,
    });
  });

  it("sends a link to the account's own address and stores only a hash of the token", async () => {
    const mail = captureEmail();
    setEmailTransportForTests(mail.transport);
    const a = await person("ev-send");
    const r = await requestLink(a);
    expect(r.status).toBe(200);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe(a.email);
    const token = mail.lastToken();
    const stored = await getDb().emailVerificationToken.findMany();
    expect(stored).toHaveLength(1);
    expect(stored[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(token);
    expect((await overview(a)).email.status).toBe("PENDING");
  });

  it("confirms once, without a session, and records an EMAIL_VERIFIED notice", async () => {
    const mail = captureEmail();
    setEmailTransportForTests(mail.transport);
    const a = await person("ev-ok");
    await requestLink(a);
    const token = mail.lastToken();

    const r = await confirm(token);
    expect(r.status).toBe(200);
    const me = await overview(a);
    expect(me.email.status).toBe("VERIFIED");
    expect(me.email.verifiedAt).not.toBeNull();
    expect(await getDb().emailVerificationToken.count()).toBe(0);
    const notices = (await feed(a)).filter((n) => n.type === "EMAIL_VERIFIED");
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      read: true,
      href: "/settings/verification",
      category: "account",
    });

    // Single use: a second use is the same generic failure.
    const again = await confirm(token);
    expect(again.status).toBe(400);
    expect((await json(again)).error).toMatchObject({ code: "VERIFICATION_LINK_INVALID" });

    // Already confirmed: nothing more to send.
    const more = await requestLink(a);
    expect(more.status).toBe(409);
    expect((await json(more)).error).toMatchObject({ code: "EMAIL_ALREADY_VERIFIED" });
  });

  it("gives one identical answer for unknown, malformed, replaced, expired and changed-address links", async () => {
    const mail = captureEmail();
    setEmailTransportForTests(mail.transport);
    const a = await person("ev-bad");
    await requestLink(a);
    const first = mail.lastToken();
    // Asking again replaces the earlier link (after a cooldown-free second request).
    await requestLink(a);
    const second = mail.lastToken();
    expect(second).not.toBe(first);

    const bodies: string[] = [];
    for (const token of ["A".repeat(43), "short", 12345, first]) {
      const r = await confirm(token);
      expect(r.status).toBe(400);
      bodies.push(await r.text());
    }
    // Expired.
    await getDb().emailVerificationToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000), createdAt: new Date(Date.now() - 2000) },
    });
    const expired = await confirm(second);
    expect(expired.status).toBe(400);
    bodies.push(await expired.text());
    expect(new Set(bodies).size).toBe(1);

    // Address changed after the link was sent.
    await requestLink(a);
    const third = mail.lastToken();
    await getDb().user.update({
      where: { id: a.userId },
      data: { email: "ev-bad-new@example.com" },
    });
    const changed = await confirm(third);
    expect(changed.status).toBe(400);
    expect(
      (await getDb().user.findUniqueOrThrow({ where: { id: a.userId } })).emailVerifiedAt,
    ).toBeNull();
  });

  it("blocks cross-site confirmation and limits requests and attempts", async () => {
    const mail = captureEmail();
    setEmailTransportForTests(mail.transport);
    const a = await person("ev-limits");
    expect((await confirm("A".repeat(43), { origin: "https://evil.example" })).status).toBe(403);
    expect((await requestLink(a, { origin: "https://evil.example" })).status).toBe(403);

    for (let i = 0; i < 5; i += 1) expect((await requestLink(a)).status).toBe(200);
    expect((await requestLink(a)).status).toBe(429);

    for (let i = 0; i < 30; i += 1) await confirm("B".repeat(43), undefined, "198.51.100.7");
    expect((await confirm("B".repeat(43), undefined, "198.51.100.7")).status).toBe(429);
  });

  it("a failed send leaves no usable link", async () => {
    setEmailTransportForTests(captureEmail({ fail: true }).transport);
    const a = await person("ev-fail");
    expect((await requestLink(a)).status).toBe(503);
    expect(await getDb().emailVerificationToken.count()).toBe(0);
  });

  it("needs sign-in to send a link", async () => {
    expect(
      (await emailRequestPost(post("/api/verification/email/request", null), undefined)).status,
    ).toBe(401);
  });
});

describe("email notifications need a confirmed address", () => {
  const patch = (who: Person, body: unknown) =>
    prefsPatch(
      apiRequest("/api/notifications/preferences", { method: "PATCH", body, cookie: who.cookie }),
      undefined,
    );

  it("can't be turned on until the address is confirmed", async () => {
    setEmailTransportForTests(captureEmail().transport);
    const a = await person("en-gate");
    const r = await patch(a, { email: true });
    expect(r.status).toBe(409);
    expect((await json(r)).error).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    const settings = (await (
      await prefsGet(apiRequest("/api/notifications/preferences", { cookie: a.cookie }), undefined)
    ).json()) as NotificationSettingsView;
    expect(settings.email).toEqual({ available: true, verified: false });

    await confirmEmailDirectly(a);
    expect((await patch(a, { email: true })).status).toBe(200);
  });

  it("queued email copies are skipped if the address is no longer confirmed", async () => {
    const mail = captureEmail();
    setEmailTransportForTests(mail.transport);
    const host = await person("en-skip");
    await confirmEmailDirectly(host);
    expect((await patch(host, { email: true })).status).toBe(200);
    // Something that emails the owner: their listing is approved.
    const listingId = await activeListing(host);
    await getDb().user.update({ where: { id: host.userId }, data: { emailVerifiedAt: null } });
    await processDueDeliveries({ email: mail.transport });
    const delivery = await getDb().notificationDelivery.findFirstOrThrow({
      where: { channel: "EMAIL", notification: { listingId } },
    });
    expect(delivery).toMatchObject({ status: "SKIPPED", failureCode: "email-not-verified" });
    expect(mail.sent).toHaveLength(0);
  });
});

/* ───────────────────────────── Phone ───────────────────────────── */

describe("phone verification", () => {
  const requestCode = (who: Person, phone: string) =>
    phoneRequestPost(post("/api/verification/phone/request", who, { phone }), undefined);
  const confirmCode = (who: Person, code: string) =>
    phoneConfirmPost(post("/api/verification/phone/confirm", who, { code }), undefined);
  /** Moves the latest code's send time back, past the resend cooldown. */
  const ageCodes = (who: Person, ms = 61_000) =>
    getDb()
      .$executeRaw`UPDATE phone_otp_challenges SET created_at = created_at - (${ms}::int * interval '1 millisecond'), expires_at = expires_at - (${ms}::int * interval '1 millisecond') WHERE user_id = ${who.userId}::uuid`;
  const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

  it("isn't available without an SMS provider", async () => {
    setSmsTransportForTests(null);
    const a = await person("ph-none");
    const r = await requestCode(a, "9876543210");
    expect(r.status).toBe(409);
    expect((await json(r)).error).toMatchObject({ code: "PHONE_UNAVAILABLE" });
    expect((await overview(a)).phone).toMatchObject({ status: "NOT_STARTED", available: false });
  });

  it("texts a code, keeps only its HMAC, and confirms with the right code once", async () => {
    const sms = captureSms();
    setSmsTransportForTests(sms.transport);
    const a = await person("ph-ok");
    const r = await requestCode(a, "98765 43210");
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).not.toContain("9876543210");
    expect(JSON.parse(body).phone).toMatchObject({
      status: "PENDING",
      maskedNumber: "+91 ••••••3210",
      attemptsLeft: 5,
    });
    expect(sms.sent[0]!.to).toBe("+919876543210");
    const code = sms.lastCode();
    const challenge = await getDb().phoneOtpChallenge.findFirstOrThrow({
      where: { userId: a.userId },
    });
    expect(challenge.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(challenge)).not.toContain(code);

    const bad = await confirmCode(a, wrong(code));
    expect(bad.status).toBe(400);
    expect((await json(bad)).error).toMatchObject({ code: "CODE_INVALID" });

    const ok = await confirmCode(a, code);
    expect(ok.status).toBe(200);
    expect(((await json(ok)).phone as { status: string }).status).toBe("VERIFIED");
    expect((await feed(a)).filter((n) => n.type === "PHONE_VERIFIED")).toHaveLength(1);

    // Single use.
    const reuse = await confirmCode(a, code);
    expect(reuse.status).toBe(409);
    expect((await json(reuse)).error).toMatchObject({ code: "NO_CODE_PENDING" });

    const row = await getDb().verification.findFirstOrThrow({
      where: { userId: a.userId, type: "PHONE" },
    });
    expect(await auditTrail(row.id)).toEqual([
      expect.objectContaining({ actor: "USER", actorUserId: a.userId, toStatus: "PENDING" }),
      expect.objectContaining({
        actor: "SYSTEM",
        actorUserId: null,
        fromStatus: "PENDING",
        toStatus: "VERIFIED",
      }),
    ]);
  });

  it("stops a code after five wrong tries", async () => {
    const sms = captureSms();
    setSmsTransportForTests(sms.transport);
    const a = await person("ph-lock");
    await requestCode(a, "9876500001");
    const code = sms.lastCode();
    for (let i = 4; i >= 1; i -= 1) {
      const r = await confirmCode(a, wrong(code));
      expect((await json(r)).error).toMatchObject({ message: expect.stringContaining(`${i} tr`) });
    }
    const locked = await confirmCode(a, wrong(code));
    expect(locked.status).toBe(409);
    // Even the right code no longer works.
    expect((await confirmCode(a, code)).status).toBe(409);
    expect((await overview(a)).phone).toMatchObject({
      status: "FAILED",
      reason: "too-many-attempts",
    });
  });

  it("expires codes after ten minutes, and a new code replaces the old one after the cooldown", async () => {
    const sms = captureSms();
    setSmsTransportForTests(sms.transport);
    const a = await person("ph-exp");
    await requestCode(a, "9876500002");
    const first = sms.lastCode();
    const soon = await requestCode(a, "9876500002");
    expect(soon.status).toBe(429);
    expect((await json(soon)).error).toMatchObject({ code: "RESEND_TOO_SOON" });

    await ageCodes(a);
    expect((await requestCode(a, "9876500002")).status).toBe(200);
    const second = sms.lastCode();
    if (first !== second) expect((await confirmCode(a, first)).status).toBe(400);

    await ageCodes(a, 11 * 60_000);
    const expired = await confirmCode(a, second);
    expect(expired.status).toBe(410);
    expect((await overview(a)).phone.status).toBe("EXPIRED");
  });

  it("caps codes per number per day, whoever asks", async () => {
    const sms = captureSms();
    setSmsTransportForTests(sms.transport);
    const people = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => person(`ph-cap${i}`)));
    for (const p of people.slice(0, 5))
      expect((await requestCode(p, "9876500003")).status).toBe(200);
    const sixth = await requestCode(people[5]!, "9876500003");
    expect(sixth.status).toBe(429);
    expect(sms.sent).toHaveLength(5);
  });

  it("one verified account per number, revealed only after a correct code", async () => {
    const sms = captureSms();
    setSmsTransportForTests(sms.transport);
    const a = await person("ph-first");
    const b = await person("ph-second");
    await requestCode(a, "9876500004");
    expect((await confirmCode(a, sms.lastCode())).status).toBe(200);

    // Asking for a code looks exactly like it does for any number.
    const asked = await requestCode(b, "9876500004");
    expect(asked.status).toBe(200);
    expect((await confirmCode(b, wrong(sms.lastCode()))).status).toBe(400);
    const taken = await confirmCode(b, sms.lastCode());
    expect(taken.status).toBe(409);
    expect((await json(taken)).error).toMatchObject({ code: "PHONE_IN_USE" });
    expect((await overview(b)).phone).toMatchObject({ status: "FAILED", maskedNumber: null });
    expect((await overview(a)).phone.status).toBe("VERIFIED");
  });

  it("other members see only a 'phone' badge, never the number; removing it removes the badge", async () => {
    const sms = captureSms();
    setSmsTransportForTests(sms.transport);
    const a = await person("ph-badge");
    const viewer = await person("ph-viewer");
    await requestCode(a, "9876500005");
    await confirmCode(a, sms.lastCode());
    const seen = await publicChecks(viewer, a);
    expect(seen.checks).toEqual([{ type: "phone", status: "verified" }]);
    expect(seen.raw).not.toMatch(/9876500005|500005|\+91/);

    expect(
      (await phoneCancelPost(post("/api/verification/phone/cancel", a), undefined)).status,
    ).toBe(200);
    expect((await publicChecks(viewer, a)).checks).toEqual([]);
    const row = await getDb().verification.findFirstOrThrow({
      where: { userId: a.userId, type: "PHONE" },
    });
    expect(row).toMatchObject({ status: "CANCELLED", phoneE164: null, verifiedAt: null });
  });

  it("rejects a client-sent status and anything but six digits", async () => {
    setSmsTransportForTests(captureSms().transport);
    const a = await person("ph-strict");
    const r = await phoneConfirmPost(
      post("/api/verification/phone/confirm", a, { code: "123456", status: "VERIFIED" }),
      undefined,
    );
    expect(r.status).toBe(400);
    expect((await requestCode(a, "+1 415 555 0100")).status).toBe(400);
  });
});

/* ───────────────────────────── Identity ───────────────────────────── */

describe("identity verification", () => {
  const consent = { consent: true, consentVersion: CONSENT_VERSIONS.IDENTITY };
  const start = (who: Person, body: unknown = consent) =>
    identityStartPost(post("/api/verification/identity/start", who, body), undefined);
  const deliver = (provider: string, hook: { body: string; headers: Record<string, string> }) =>
    webhookPost(
      apiRequest(`/api/webhooks/verification/${provider}`, {
        rawBody: hook.body,
        headers: hook.headers,
      }),
      ctx("provider", provider),
    );

  it("isn't available without a provider, and no consent is recorded", async () => {
    const a = await person("id-none");
    const r = await start(a);
    expect(r.status).toBe(409);
    expect((await json(r)).error).toMatchObject({ code: "IDENTITY_UNAVAILABLE" });
    expect(await getDb().verificationConsent.count()).toBe(0);
    expect((await overview(a)).identity).toMatchObject({ status: "NOT_STARTED", available: false });
    // A webhook for a provider that isn't configured goes nowhere.
    const fake = fakeIdentityProvider();
    expect((await deliver("testid", fake.webhook("ref", "verified"))).status).toBe(404);
  });

  it("needs consent to the current text, and sends the provider no personal details", async () => {
    const fake = fakeIdentityProvider();
    setIdentityProviderForTests(fake.provider);
    const a = await person("id-consent");
    expect((await start(a, {})).status).toBe(400);
    expect((await start(a, { consent: true, consentVersion: "identity-old" })).status).toBe(400);
    expect(fake.sessions).toHaveLength(0);

    const r = await start(a);
    expect(r.status).toBe(200);
    expect((await json(r)).redirectUrl).toMatch(/^https:\/\/verify\.example\.test\//);
    expect(JSON.stringify(fake.sessions)).not.toMatch(/id-consent|Name |@example\.com/);
    const consents = await getDb().verificationConsent.findMany({ where: { userId: a.userId } });
    expect(consents).toEqual([
      expect.objectContaining({
        type: "IDENTITY",
        consentVersion: CONSENT_VERSIONS.IDENTITY,
        withdrawnAt: null,
      }),
    ]);
    expect((await overview(a)).identity).toMatchObject({ status: "PENDING", consented: true });
  });

  it("only a correctly signed, fresh webhook changes the result; replays are ignored", async () => {
    const fake = fakeIdentityProvider();
    setIdentityProviderForTests(fake.provider);
    const a = await person("id-hook");
    const viewer = await person("id-viewer");
    await start(a);
    const ref = fake.sessions[0]!.reference;

    expect(
      (
        await deliver(
          "testid",
          fake.webhook(ref, "verified", { secret: "wrong-secret-0123456789" }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await deliver(
          "testid",
          fake.webhook(ref, "verified", { at: new Date(Date.now() - 10 * 60_000) }),
        )
      ).status,
    ).toBe(401);
    const tampered = fake.webhook(ref, "rejected");
    expect(
      (
        await deliver("testid", {
          ...tampered,
          body: tampered.body.replace("rejected", "verified"),
        })
      ).status,
    ).toBe(401);
    expect((await overview(a)).identity.status).toBe("PENDING");

    expect((await deliver("testid", fake.webhook(ref, "processing"))).status).toBe(200);
    expect((await overview(a)).identity.status).toBe("IN_REVIEW");

    const hook = fake.webhook(ref, "verified", { id: "evt_same" });
    expect((await deliver("testid", hook)).status).toBe(200);
    expect((await deliver("testid", hook)).status).toBe(200);
    const row = await getDb().verification.findFirstOrThrow({
      where: { userId: a.userId, type: "IDENTITY" },
    });
    expect(row.status).toBe("VERIFIED");
    expect(row.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 300 * 24 * 60 * 60 * 1000);
    expect((await auditTrail(row.id)).filter((e) => e.toStatus === "VERIFIED")).toHaveLength(1);
    expect((await feed(a)).filter((n) => n.type === "IDENTITY_VERIFIED")).toHaveLength(1);

    const seen = await publicChecks(viewer, a);
    expect(seen.checks).toEqual([
      {
        type: "identity",
        status: "verified",
        completedOn: row.verifiedAt!.toISOString().slice(0, 10),
      },
    ]);
    expect(seen.raw).not.toContain(ref);
    expect(seen.raw).not.toContain("testid");
  });

  it("a declined check says so generically; a late webhook can't revive a cancelled one", async () => {
    const fake = fakeIdentityProvider();
    setIdentityProviderForTests(fake.provider);
    const a = await person("id-reject");
    await start(a);
    const ref = fake.sessions[0]!.reference;
    await deliver("testid", fake.webhook(ref, "rejected"));
    expect((await overview(a)).identity).toMatchObject({
      status: "REJECTED",
      reason: "provider-rejected",
    });
    const notice = (await feed(a)).find((n) => n.type === "IDENTITY_NOT_VERIFIED");
    expect(notice?.body).not.toMatch(/reject|document|reason/i);

    // Try again, then cancel; a later "verified" from the provider changes nothing.
    await start(a);
    const ref2 = fake.sessions[1]!.reference;
    expect(
      (await identityCancelPost(post("/api/verification/identity/cancel", a), undefined)).status,
    ).toBe(200);
    expect(fake.cancelled).toContain(ref2);
    expect((await deliver("testid", fake.webhook(ref2, "verified"))).status).toBe(200);
    expect((await overview(a)).identity.status).toBe("CANCELLED");
  });

  it("withdrawing a verified result removes the badge and records the withdrawal", async () => {
    const fake = fakeIdentityProvider();
    setIdentityProviderForTests(fake.provider);
    const a = await person("id-withdraw");
    const viewer = await person("id-viewer2");
    await start(a);
    await deliver("testid", fake.webhook(fake.sessions[0]!.reference, "verified"));
    expect((await publicChecks(viewer, a)).checks).toHaveLength(1);
    expect(
      (await identityCancelPost(post("/api/verification/identity/cancel", a), undefined)).status,
    ).toBe(200);
    expect((await publicChecks(viewer, a)).checks).toEqual([]);
    const consentRows = await getDb().verificationConsent.findMany({ where: { userId: a.userId } });
    expect(consentRows.every((c) => c.withdrawnAt !== null)).toBe(true);
    expect((await overview(a)).identity.consented).toBe(false);
  });

  it("asks the provider (not the browser) for the status when the person comes back", async () => {
    const fake = fakeIdentityProvider();
    setIdentityProviderForTests(fake.provider);
    const a = await person("id-poll");
    await start(a);
    fake.statuses.set(fake.sessions[0]!.reference, "verified");
    const r = await identityStatusGet(
      apiRequest("/api/verification/identity/status", { cookie: a.cookie }),
      undefined,
    );
    expect(((await json(r)).identity as { status: string }).status).toBe("VERIFIED");
  });

  it("an expired result loses its badge at once, then the sweep records it and tells the person", async () => {
    const fake = fakeIdentityProvider();
    setIdentityProviderForTests(fake.provider);
    const a = await person("id-expire");
    const viewer = await person("id-viewer3");
    await start(a);
    await deliver("testid", fake.webhook(fake.sessions[0]!.reference, "verified"));
    await getDb().verification.updateMany({
      where: { userId: a.userId, type: "IDENTITY" },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await publicChecks(viewer, a)).checks).toEqual([]);
    expect((await overview(a)).identity.status).toBe("EXPIRED");
    expect(await sweepExpiredVerifications()).toBe(1);
    expect(await sweepExpiredVerifications()).toBe(0);
    expect((await feed(a)).filter((n) => n.type === "IDENTITY_EXPIRED")).toHaveLength(1);
  });
});

/* ───────────────────────────── Listing review ───────────────────────────── */

const LISTING = {
  providerRole: "OWNER",
  title: "Sunny room by the lake",
  description:
    "A quiet, sunny room with a wardrobe and a desk. Calm flatmates, good light, five minutes to the bus stop.",
  region: "karnataka",
  city: "Bengaluru",
  locality: "Koramangala",
  rentMinor: 1_500_000,
  rentBasis: "PER_PERSON",
  depositMinor: 3_000_000,
  maintenance: "INCLUDED",
  utilities: "SEPARATE",
  propertyType: "APARTMENT",
  furnishing: "FURNISHED",
  bedrooms: 3,
  bathrooms: 2,
  floor: 2,
  maxOccupants: 3,
  currentOccupants: 2,
  availableRooms: 1,
  amenities: ["WIFI"],
  suitableFor: ["WORKING_PROFESSIONALS"],
  rules: { smoking: "OUTSIDE_ONLY" },
  availability: "FROM_DATE",
  availableFrom: addDays(todayInMarket(), 20),
  minimumStayMonths: 6,
  leaseDuration: "M6_12",
  noticePeriodDays: 30,
};
let image: Buffer | undefined;

async function draftListing(host: Person) {
  const r = await createListingPost(
    apiRequest("/api/listings", {
      body: { details: { listingType: "PRIVATE_ROOM", ...LISTING } },
      cookie: host.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  return ((await json(r)).listing as { id: string }).id;
}

async function activeListing(host: Person) {
  const id = await draftListing(host);
  image ??= await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 90, g: 140, b: 120 } },
  })
    .jpeg()
    .toBuffer();
  const up = await photoPost(
    apiRequest(`/api/listings/${id}/photos?category=BEDROOM`, {
      method: "POST",
      rawBody: image,
      cookie: host.cookie,
      headers: { "content-type": "image/jpeg" },
    }),
    ctx("listingId", id),
  );
  expect(up.status).toBe(201);
  expect(
    (
      await submitPost(
        post(`/api/listings/${id}/submit`, host, { confirmAuthority: true }),
        ctx("listingId", id),
      )
    ).status,
  ).toBe(200);
  expect(await approveListing(id)).toEqual({ ok: true });
  return id;
}

const grantReviewer = (who: Person) =>
  getDb().userRoleGrant.create({ data: { userId: who.userId, role: "VERIFICATION_REVIEWER" } });

describe("listing review", () => {
  const ask = (
    who: Person,
    listingId: string,
    body: unknown = { consent: true, consentVersion: CONSENT_VERSIONS.PROPERTY },
  ) =>
    listingReviewPost(
      post(`/api/listings/${listingId}/verification`, who, body),
      ctx("listingId", listingId),
    );
  const queue = async (who: Person) => {
    const r = await queueGet(
      apiRequest("/api/review/verifications", { cookie: who.cookie }),
      undefined,
    );
    return {
      status: r.status,
      queue: r.status === 200 ? ((await json(r)).queue as ReviewQueueItem[]) : [],
    };
  };
  const startReview = (who: Person, id: string) =>
    reviewStartPost(post(`/api/review/verifications/${id}/start`, who), ctx("verificationId", id));
  const decide = (who: Person, id: string, body: unknown) =>
    decisionPost(
      post(`/api/review/verifications/${id}/decision`, who, body),
      ctx("verificationId", id),
    );
  const ownerView = async (who: Person, listingId: string) => {
    const r = await listingCheckGet(
      apiRequest(`/api/listings/${listingId}/verification`, { cookie: who.cookie }),
      ctx("listingId", listingId),
    );
    return {
      status: r.status,
      check: r.status === 200 ? ((await json(r)).check as ListingCheckView) : null,
    };
  };
  const publicListing = async (viewer: Person, listingId: string) => {
    const r = await publicListingGet(
      apiRequest(`/api/listings/${listingId}`, { cookie: viewer.cookie }),
      ctx("listingId", listingId),
    );
    const raw = await r.text();
    return {
      raw,
      checks: (JSON.parse(raw).listing as { verification: VerificationCheck[] }).verification,
    };
  };

  it("is only for the owner's live listing, with a confirmed email and consent", async () => {
    const owner = await person("lr-owner");
    const other = await person("lr-other");
    const draft = await draftListing(owner);
    const draftAsk = await ask(owner, draft);
    expect(draftAsk.status).toBe(409);
    expect((await json(draftAsk)).error).toMatchObject({ code: "VERIFICATION_NOT_ELIGIBLE" });

    const live = await activeListing(owner);
    expect((await ask(other, live)).status).toBe(404);
    expect((await ownerView(other, live)).status).toBe(404);
    const unconfirmed = await ask(owner, live);
    expect(unconfirmed.status).toBe(409);
    expect((await ownerView(owner, live)).check?.blockedBy).toBe("email-not-verified");

    await confirmEmailDirectly(owner);
    expect((await ask(owner, live, {})).status).toBe(400);
    const r = await ask(owner, live);
    expect(r.status).toBe(200);
    expect(((await json(r)).check as ListingCheckView).status).toBe("PENDING");
    expect((await ask(owner, live)).status).toBe(409);
    expect((await feed(owner)).filter((n) => n.type === "LISTING_VERIFICATION_SUBMITTED")).toEqual([
      expect.objectContaining({ read: true, href: `/listings/${live}` }),
    ]);
  });

  it("the review queue and actions exist only for reviewers, never on their own listing", async () => {
    const owner = await person("lr-own2");
    const reviewer = await person("lr-rev");
    await confirmEmailDirectly(owner);
    await confirmEmailDirectly(reviewer);
    const listingId = await activeListing(owner);
    await ask(owner, listingId);
    const check = await getDb().verification.findFirstOrThrow({ where: { listingId } });

    expect((await queue(owner)).status).toBe(404);
    expect((await startReview(owner, check.id)).status).toBe(404);
    expect((await decide(owner, check.id, { decision: "VERIFIED" })).status).toBe(404);

    await grantReviewer(reviewer);
    expect((await queue(reviewer)).queue.map((q) => q.id)).toEqual([check.id]);

    // A reviewer's own listing isn't in their queue and can't be reviewed by them.
    const ownListing = await activeListing(reviewer);
    await ask(reviewer, ownListing);
    const own = await getDb().verification.findFirstOrThrow({ where: { listingId: ownListing } });
    expect((await queue(reviewer)).queue.map((q) => q.id)).not.toContain(own.id);
    expect((await startReview(reviewer, own.id)).status).toBe(403);
    expect((await decide(reviewer, own.id, { decision: "VERIFIED" })).status).toBe(403);

    // A suspended reviewer has no powers.
    await getDb().user.update({ where: { id: reviewer.userId }, data: { status: "SUSPENDED" } });
    expect((await queue(reviewer)).status).toBe(401);
  });

  it("decline with a private note, then approve: badge, notices and audit trail", async () => {
    const owner = await person("lr-own3");
    const reviewer = await person("lr-rev3");
    const second = await person("lr-rev3b");
    const viewer = await person("lr-view3");
    await confirmEmailDirectly(owner);
    await grantReviewer(reviewer);
    await grantReviewer(second);
    const listingId = await activeListing(owner);
    await ask(owner, listingId);
    const { id } = await getDb().verification.findFirstOrThrow({ where: { listingId } });

    expect((await startReview(reviewer, id)).status).toBe(200);
    expect((await startReview(second, id)).status).toBe(409);
    expect((await decide(second, id, { decision: "VERIFIED" })).status).toBe(409);
    expect((await decide(reviewer, id, { decision: "REJECTED" })).status).toBe(400);
    expect(
      (
        await decide(reviewer, id, {
          decision: "REJECTED",
          note: "Please add a photo of the kitchen.",
        })
      ).status,
    ).toBe(200);

    expect((await ownerView(owner, listingId)).check).toMatchObject({
      status: "REJECTED",
      decisionNote: "Please add a photo of the kitchen.",
      canRequest: true,
    });
    const declined = (await feed(owner)).find((n) => n.type === "LISTING_VERIFICATION_DECLINED");
    expect(declined).toBeDefined();
    expect(JSON.stringify(declined)).not.toContain("kitchen");
    const seen = await publicListing(viewer, listingId);
    expect(seen.checks).toEqual([]);
    expect(seen.raw).not.toContain("kitchen");

    expect((await ask(owner, listingId)).status).toBe(200);
    expect((await ownerView(owner, listingId)).check?.decisionNote).toBeNull();
    expect((await decide(reviewer, id, { decision: "VERIFIED" })).status).toBe(200);
    const after = await publicListing(viewer, listingId);
    const row = await getDb().verification.findUniqueOrThrow({ where: { id } });
    expect(after.checks).toEqual([
      {
        type: "property",
        status: "verified",
        completedOn: row.verifiedAt!.toISOString().slice(0, 10),
      },
    ]);
    expect(after.raw).not.toContain(reviewer.userId);
    expect((await feed(owner)).filter((n) => n.type === "LISTING_VERIFIED")).toHaveLength(1);

    expect(
      (await auditTrail(id)).map((e) => [e.actor, e.action, e.toStatus, e.actorUserId]),
    ).toEqual([
      ["USER", "requested", "PENDING", owner.userId],
      ["REVIEWER", "review-started", "IN_REVIEW", reviewer.userId],
      ["REVIEWER", "declined", "REJECTED", reviewer.userId],
      ["USER", "requested", "PENDING", owner.userId],
      ["REVIEWER", "approved", "VERIFIED", reviewer.userId],
    ]);
  });

  it("editing the live listing ends the review and removes the badge", async () => {
    const owner = await person("lr-edit");
    const reviewer = await person("lr-rev4");
    const viewer = await person("lr-view4");
    await confirmEmailDirectly(owner);
    await grantReviewer(reviewer);
    const listingId = await activeListing(owner);
    await ask(owner, listingId);
    const { id } = await getDb().verification.findFirstOrThrow({ where: { listingId } });
    await decide(reviewer, id, { decision: "VERIFIED" });
    expect((await publicListing(viewer, listingId)).checks).toHaveLength(1);

    const { version } = await getDb().listing.findUniqueOrThrow({ where: { id: listingId } });
    const edited = await listingPatch(
      apiRequest(`/api/listings/${listingId}`, {
        method: "PATCH",
        body: { version, details: { rentMinor: 1_600_000 }, acknowledgeReview: true },
        cookie: owner.cookie,
      }),
      ctx("listingId", listingId),
    );
    expect(edited.status).toBe(200);
    expect((await ownerView(owner, listingId)).check).toMatchObject({
      status: "EXPIRED",
      reason: "listing-edited",
    });
    // Approved again by moderation: still no review badge until a new review passes.
    expect(await approveListing(listingId)).toEqual({ ok: true });
    expect((await publicListing(viewer, listingId)).checks).toEqual([]);
  });

  it("the owner can withdraw a request or remove a completed review", async () => {
    const owner = await person("lr-cancel");
    const reviewer = await person("lr-rev5");
    await confirmEmailDirectly(owner);
    await grantReviewer(reviewer);
    const listingId = await activeListing(owner);
    await ask(owner, listingId);
    const cancel = () =>
      listingCancelPost(
        post(`/api/listings/${listingId}/verification/cancel`, owner),
        ctx("listingId", listingId),
      );
    expect((await cancel()).status).toBe(200);
    expect((await cancel()).status).toBe(409);
    await ask(owner, listingId);
    const { id } = await getDb().verification.findFirstOrThrow({ where: { listingId } });
    await decide(reviewer, id, { decision: "VERIFIED" });
    expect((await cancel()).status).toBe(200);
    expect((await ownerView(owner, listingId)).check?.status).toBe("CANCELLED");
    // A reviewer can't decide on a cancelled review.
    expect((await decide(reviewer, id, { decision: "VERIFIED" })).status).toBe(409);
  });
});

/* ───────────────────────────── Overview ───────────────────────────── */

describe("verification overview", () => {
  it("is private: signed-in only, and shows separate statuses per check", async () => {
    expect((await meGet(apiRequest("/api/verification/me"), undefined)).status).toBe(401);
    const a = await person("ov-a");
    const me = await overview(a);
    expect(me).toEqual({
      email: { status: "NOT_STARTED", verifiedAt: null, available: false },
      phone: expect.objectContaining({ status: "NOT_STARTED", maskedNumber: null }),
      identity: expect.objectContaining({ status: "NOT_STARTED", available: false }),
      listings: [],
      reviewer: false,
    });
  });
});
