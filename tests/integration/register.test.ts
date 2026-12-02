import { describe, expect, it } from "vitest";
import { POST as register } from "@/app/api/auth/register/route";
import { getDb } from "@/server/db";
import { apiRequest, json, ORIGIN, sessionCookie, setupTestDatabase, VALID } from "./helpers";

setupTestDatabase();

const call = (body: unknown, headers?: Record<string, string>, ip?: string) =>
  register(apiRequest("/api/auth/register", { body, headers, ip }), undefined);

describe("POST /api/auth/register", () => {
  it("creates an account, signs it in, and returns only safe fields", async () => {
    const response = await call({ ...VALID, email: "  Test.Person@Example.COM " });
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const body = await json(response);
    const user = body.user as Record<string, unknown>;
    expect(Object.keys(user).sort()).toEqual(
      ["accountStatus", "createdAt", "email", "emailVerified", "fullName", "id"].sort(),
    );
    expect(user).toMatchObject({
      fullName: "Test Person",
      email: "test.person@example.com",
      emailVerified: false,
      accountStatus: "ACTIVE",
    });
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/password|hash|argon/i);

    const cookie = sessionCookie(response);
    expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(cookie?.attributes).toMatchObject({ httponly: true, samesite: "lax", path: "/" });
    expect(cookie?.attributes.expires).toBeDefined();
  });

  it("stores an argon2id hash, never the password, and records consent", async () => {
    await call(VALID);
    const row = await getDb().user.findUniqueOrThrow({ where: { email: VALID.email } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(row.passwordHash).not.toContain(VALID.password);
    expect(row.termsAcceptedAt).toBeInstanceOf(Date);
    expect(row.ageConfirmedAt).toBeInstanceOf(Date);
    expect(row.termsVersion).toMatch(/^draft-/);
    expect(row.status).toBe("ACTIVE");

    const sessions = await getDb().session.findMany({ where: { userId: row.id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects a duplicate email regardless of case with 409", async () => {
    expect((await call(VALID)).status).toBe(201);
    const response = await call({ ...VALID, email: "TEST.PERSON@example.com" });
    expect(response.status).toBe(409);
    const body = await json(response);
    expect(body.error).toMatchObject({ code: "EMAIL_TAKEN" });
    expect(sessionCookie(response)).toBeUndefined();
    expect(await getDb().user.count()).toBe(1);
  });

  it("handles concurrent duplicate sign-ups without a 500", async () => {
    const results = await Promise.all([call(VALID), call(VALID), call(VALID)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    expect(await getDb().user.count()).toBe(1);
  });

  it.each([
    ["invalid email", { ...VALID, email: "not-an-email" }, "email"],
    ["short password", { ...VALID, password: "short1" }, "password"],
    ["common password", { ...VALID, password: "password123" }, "password"],
    ["password containing email", { ...VALID, password: "test.person-is-me" }, "password"],
    ["blank name", { ...VALID, fullName: "   " }, "fullName"],
    ["terms not accepted", { ...VALID, acceptTerms: false }, "acceptTerms"],
    ["age not confirmed", { ...VALID, confirmAge: false }, "confirmAge"],
    ["missing email", { ...VALID, email: undefined }, "email"],
    ["missing password", { ...VALID, password: undefined }, "password"],
    ["wrong type", { ...VALID, fullName: 42 }, "fullName"],
  ])("rejects %s with 400 and a field error", async (_label, body, field) => {
    const response = await call(body);
    expect(response.status).toBe(400);
    const { error } = (await json(response)) as { error: Record<string, unknown> };
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.fieldErrors).toHaveProperty(field);
    expect(await getDb().user.count()).toBe(0);
  });

  it("rejects an empty body", async () => {
    const response = await call({});
    expect(response.status).toBe(400);
    const { error } = (await json(response)) as { error: { fieldErrors: object } };
    expect(Object.keys(error.fieldErrors)).toEqual(
      expect.arrayContaining(["fullName", "email", "password", "acceptTerms", "confirmAge"]),
    );
  });

  it("rejects malformed JSON with 400 and non-JSON bodies with 415", async () => {
    const bad = await register(
      apiRequest("/api/auth/register", { rawBody: "{not json" }),
      undefined,
    );
    expect(bad.status).toBe(400);
    expect(((await json(bad)).error as { code: string }).code).toBe("INVALID_JSON");

    const form = await register(
      apiRequest("/api/auth/register", {
        rawBody: "email=a@b.co",
        headers: { "content-type": "application/x-www-form-urlencoded" },
      }),
      undefined,
    );
    expect(form.status).toBe(415);
  });

  it("blocks cross-site requests (CSRF Origin check)", async () => {
    const response = await call(VALID, { origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect(((await json(response)).error as { code: string }).code).toBe("FORBIDDEN_ORIGIN");
    expect(await getDb().user.count()).toBe(0);

    const sameSite = await call(VALID, { origin: ORIGIN });
    expect(sameSite.status).toBe(201);
  });

  it("blocks cross-site requests identified only by Fetch Metadata", async () => {
    const response = await call(VALID, { "sec-fetch-site": "cross-site" });
    expect(response.status).toBe(403);
  });

  it("rate-limits sign-ups per client address", async () => {
    for (let i = 0; i < 10; i++) {
      const r = await call({ ...VALID, email: `user${i}@example.com` }, undefined, "198.51.100.7");
      expect(r.status).toBe(201);
    }
    const limited = await call(
      { ...VALID, email: "user11@example.com" },
      undefined,
      "198.51.100.7",
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);

    const otherClient = await call(
      { ...VALID, email: "user12@example.com" },
      undefined,
      "198.51.100.8",
    );
    expect(otherClient.status).toBe(201);
  });
});
