import { describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as register } from "@/app/api/auth/register/route";
import { getDb } from "@/server/db";
import { apiRequest, json, sessionCookie, setupTestDatabase, VALID } from "./helpers";

setupTestDatabase();

const signUp = () => register(apiRequest("/api/auth/register", { body: VALID }), undefined);
const call = (body: unknown, opts: { ip?: string; cookie?: string } = {}) =>
  login(apiRequest("/api/auth/login", { body, ...opts }), undefined);

describe("POST /api/auth/login", () => {
  it("signs in with valid credentials (email case-insensitive)", async () => {
    await signUp();
    const response = await call({ email: "TEST.Person@example.com ", password: VALID.password });
    expect(response.status).toBe(200);
    const body = await json(response);
    expect(body.user).toMatchObject({ email: VALID.email, accountStatus: "ACTIVE" });
    expect(JSON.stringify(body)).not.toMatch(/password|hash/i);
    expect(sessionCookie(response)?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const row = await getDb().user.findUniqueOrThrow({ where: { email: VALID.email } });
    expect(row.lastLoginAt).toBeInstanceOf(Date);
  });

  it("issues a new session per login and ends the browser's previous one", async () => {
    const first = sessionCookie(await signUp())!.value;
    const response = await call(
      { email: VALID.email, password: VALID.password },
      { cookie: first },
    );
    const second = sessionCookie(response)!.value;
    expect(second).not.toBe(first);
    expect(await getDb().session.count()).toBe(1);
  });

  it("returns the same generic 401 for a wrong password and an unknown email", async () => {
    await signUp();
    const wrong = await call({ email: VALID.email, password: "not the password" });
    const unknown = await call({ email: "nobody@example.com", password: "not the password" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    const a = await json(wrong);
    const b = await json(unknown);
    expect(a).toEqual(b);
    expect(a.error).toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(sessionCookie(wrong)).toBeUndefined();
  });

  it.each([
    ["SUSPENDED", "ACCOUNT_SUSPENDED"],
    ["DEACTIVATED", "ACCOUNT_DEACTIVATED"],
  ] as const)(
    "refuses a %s account with 403 after verifying the password",
    async (status, code) => {
      await signUp();
      await getDb().user.update({ where: { email: VALID.email }, data: { status } });

      const right = await call({ email: VALID.email, password: VALID.password });
      expect(right.status).toBe(403);
      expect((await json(right)).error).toMatchObject({ code });
      expect(sessionCookie(right)).toBeUndefined();

      // Without the password, the status is not revealed.
      const wrong = await call({ email: VALID.email, password: "not the password" });
      expect(wrong.status).toBe(401);
    },
  );

  it.each([
    ["missing password", { email: VALID.email }],
    ["missing email", { password: "x" }],
    ["invalid email", { email: "nope", password: "x" }],
    ["non-string password", { email: VALID.email, password: 123 }],
    ["array body", [1, 2]],
  ])("rejects %s with 400", async (_label, body) => {
    const response = await call(body);
    expect(response.status).toBe(400);
    expect((await json(response)).error).toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("temporarily blocks an account after 5 failed attempts, even with the right password", async () => {
    await signUp();
    for (let i = 0; i < 5; i++) {
      const r = await call({ email: VALID.email, password: `wrong-${i}` }, { ip: `192.0.2.${i}` });
      expect(r.status).toBe(401);
    }
    const blocked = await call(
      { email: VALID.email, password: VALID.password },
      { ip: "192.0.2.99" },
    );
    expect(blocked.status).toBe(429);
    expect((await json(blocked)).error).toMatchObject({ code: "RATE_LIMITED" });
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);

    // Other accounts are unaffected.
    const other = await call({ email: "someone@example.com", password: "whatever" });
    expect(other.status).toBe(401);
  });

  it("clears the failure count after a successful login", async () => {
    await signUp();
    for (let i = 0; i < 4; i++) await call({ email: VALID.email, password: `wrong-${i}` });
    expect((await call({ email: VALID.email, password: VALID.password })).status).toBe(200);
    for (let i = 0; i < 4; i++) {
      expect((await call({ email: VALID.email, password: `wrong-${i}` })).status).toBe(401);
    }
    expect((await call({ email: VALID.email, password: VALID.password })).status).toBe(200);
  });

  it("limits total attempts per client address", async () => {
    for (let i = 0; i < 30; i++) {
      const r = await call(
        { email: `spray${i}@example.com`, password: "guess" },
        { ip: "198.51.100.50" },
      );
      expect(r.status).toBe(401);
    }
    const limited = await call(
      { email: "spray99@example.com", password: "guess" },
      { ip: "198.51.100.50" },
    );
    expect(limited.status).toBe(429);
  });
});
