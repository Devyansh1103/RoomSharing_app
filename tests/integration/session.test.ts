import { describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { POST as register } from "@/app/api/auth/register/route";
import { SESSION_ABSOLUTE_TTL_MS, SESSION_IDLE_TTL_MS } from "@/server/auth/session-config";
import { hashSessionToken, validateSessionToken } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { apiRequest, json, sessionCookie, setupTestDatabase, VALID } from "./helpers";

setupTestDatabase();

async function signedIn(): Promise<string> {
  const response = await register(apiRequest("/api/auth/register", { body: VALID }), undefined);
  return sessionCookie(response)!.value;
}
const getMe = (cookie?: string) => me(apiRequest("/api/auth/me", { cookie }), undefined);
const postLogout = (cookie?: string, headers?: Record<string, string>) =>
  logout(apiRequest("/api/auth/logout", { body: {}, cookie, headers }), undefined);

describe("GET /api/auth/me", () => {
  it("returns the current user for a valid session (state restored after refresh)", async () => {
    const token = await signedIn();
    const response = await getMe(token);
    expect(response.status).toBe(200);
    const body = await json(response);
    expect(body.user).toMatchObject({ email: VALID.email, fullName: VALID.fullName });
    expect(JSON.stringify(body)).not.toMatch(/password|hash|token/i);
    // Fresh session: nothing to renew, so no cookie is re-sent.
    expect(sessionCookie(response)).toBeUndefined();
  });

  it("answers 401 without a session cookie", async () => {
    const response = await getMe();
    expect(response.status).toBe(401);
    expect((await json(response)).error).toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("answers 401 for a forged or malformed cookie and clears it", async () => {
    for (const bad of ["x".repeat(43), "short", "a".repeat(43)]) {
      const response = await getMe(bad);
      expect(response.status).toBe(401);
      const cleared = sessionCookie(response);
      expect(cleared?.value).toBe("");
      expect(cleared?.attributes["max-age"]).toBe("0");
    }
  });

  it("expires an idle session and deletes it", async () => {
    const token = await signedIn();
    await getDb().session.updateMany({
      data: {
        createdAt: new Date(Date.now() - 8 * 86_400_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const response = await getMe(token);
    expect(response.status).toBe(401);
    expect((await json(response)).error).toMatchObject({
      message: expect.stringMatching(/expired/i),
    });
    expect(await getDb().session.count()).toBe(0);
  });

  it("ends a session at the absolute lifetime even if recently used", async () => {
    const token = await signedIn();
    const createdAt = new Date(Date.now() - SESSION_ABSOLUTE_TTL_MS - 1000);
    await getDb().session.updateMany({
      data: { createdAt, expiresAt: new Date(Date.now() + 60_000) },
    });
    expect((await getMe(token)).status).toBe(401);
  });

  it("renews (slides) a session that is past half its idle lifetime", async () => {
    const token = await signedIn();
    const soon = new Date(Date.now() + 60 * 60 * 1000); // 1 hour left
    await getDb().session.updateMany({ data: { expiresAt: soon } });

    const response = await getMe(token);
    expect(response.status).toBe(200);
    const cookie = sessionCookie(response);
    expect(cookie?.value).toBe(token);
    const row = await getDb().session.findUniqueOrThrow({
      where: { tokenHash: hashSessionToken(token) },
    });
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + SESSION_IDLE_TTL_MS - 60_000);
  });

  it("never renews past the absolute lifetime", async () => {
    const token = await signedIn();
    const createdAt = new Date(Date.now() - SESSION_ABSOLUTE_TTL_MS + 60 * 60 * 1000);
    await getDb().session.updateMany({
      data: { createdAt, expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
    });
    await getMe(token);
    const row = await getDb().session.findFirstOrThrow();
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(
      createdAt.getTime() + SESSION_ABSOLUTE_TTL_MS,
    );
  });

  it("invalidates every session when the account is suspended while signed in", async () => {
    const token = await signedIn();
    const second = sessionCookie(
      await login(
        apiRequest("/api/auth/login", { body: { email: VALID.email, password: VALID.password } }),
        undefined,
      ),
    )!.value;
    expect(await getDb().session.count()).toBe(2);

    await getDb().user.update({ where: { email: VALID.email }, data: { status: "SUSPENDED" } });
    const response = await getMe(token);
    expect(response.status).toBe(401);
    expect(await getDb().session.count()).toBe(0);
    expect((await getMe(second)).status).toBe(401);
  });

  it("does not trust a session whose row was deleted (server is authoritative)", async () => {
    const token = await signedIn();
    await getDb().session.deleteMany();
    expect((await validateSessionToken(token)).ok).toBe(false);
  });
});

describe("POST /api/auth/logout", () => {
  it("deletes the session, clears the cookie, and the old cookie stops working", async () => {
    const token = await signedIn();
    const response = await postLogout(token);
    expect(response.status).toBe(200);
    const cleared = sessionCookie(response);
    expect(cleared?.value).toBe("");
    expect(cleared?.attributes["max-age"]).toBe("0");
    expect(await getDb().session.count()).toBe(0);

    expect((await getMe(token)).status).toBe(401);
  });

  it("only ends the current session, not other devices", async () => {
    const token = await signedIn();
    const other = sessionCookie(
      await login(
        apiRequest("/api/auth/login", { body: { email: VALID.email, password: VALID.password } }),
        undefined,
      ),
    )!.value;
    await postLogout(token);
    expect((await getMe(other)).status).toBe(200);
  });

  it("is idempotent when already signed out", async () => {
    expect((await postLogout()).status).toBe(200);
    expect((await postLogout("a".repeat(43))).status).toBe(200);
  });

  it("refuses cross-site logout requests", async () => {
    const token = await signedIn();
    const response = await postLogout(token, { origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect((await getMe(token)).status).toBe(200);
  });
});
