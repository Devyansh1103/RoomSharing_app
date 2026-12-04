import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isProtectedPath, REQUESTED_PATH_HEADER } from "@/lib/auth/routes";
import { generateSessionToken } from "@/server/auth/session";
import { EnvConfigError, getServerEnv, resetServerEnvForTests } from "@/server/env";
import { proxy } from "@/proxy";

const req = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: cookie ? { cookie: `rs_session=${cookie}` } : {},
  });

describe("isProtectedPath", () => {
  it.each([
    "/home",
    "/discover/roommates",
    "/discover/rooms",
    "/matches",
    "/messages",
    "/messages/c-1",
    "/notifications",
    "/notifications/2f1c9a52-6a1e-4d8a-9a43-0d5b7b0d2c11",
    "/listings",
    "/profile",
    "/settings",
  ])("protects %s", (path) => expect(isProtectedPath(path)).toBe(true));
  it.each([
    "/",
    "/login",
    "/signup",
    "/terms",
    "/privacy",
    "/homeowners",
    "/api/auth/me",
    "/sw.js",
  ])("leaves %s public", (path) => expect(isProtectedPath(path)).toBe(false));
});

describe("proxy (optimistic page protection)", () => {
  it("redirects signed-out visitors to /login with the destination preserved", () => {
    const response = proxy(req("/matches?tab=inquiries"));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/matches?tab=inquiries");
  });

  it("treats a malformed cookie as signed out", () => {
    expect(proxy(req("/home", "garbage")).status).toBe(307);
  });

  it("lets requests with a well-formed cookie through to the server-side gate", () => {
    const response = proxy(req("/home", generateSessionToken()));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-request-" + REQUESTED_PATH_HEADER)).toBe("/home");
  });

  it("never redirects public pages (no loops on /login)", () => {
    for (const path of ["/", "/login", "/signup?next=/home", "/terms"]) {
      expect(proxy(req(path)).headers.get("location")).toBeNull();
    }
  });
});

describe("server environment validation", () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
    resetServerEnvForTests();
    vi.unstubAllEnvs();
  });

  it("requires DATABASE_URL and names it without echoing values", () => {
    vi.stubEnv("DATABASE_URL", "");
    resetServerEnvForTests();
    expect(() => getServerEnv()).toThrow(EnvConfigError);
    expect(() => getServerEnv()).toThrow(/DATABASE_URL/);
  });

  it("rejects a non-postgres DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", "mysql://user:secret@host/db");
    resetServerEnvForTests();
    try {
      getServerEnv();
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toMatch(/postgres/);
      expect(String(error)).not.toContain("secret");
    }
  });

  it("requires an https APP_ORIGIN in production", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ORIGIN", "");
    resetServerEnvForTests();
    expect(() => getServerEnv()).toThrow(/APP_ORIGIN is required/);

    vi.stubEnv("APP_ORIGIN", "http://app.example.com");
    resetServerEnvForTests();
    expect(() => getServerEnv()).toThrow(/https/);

    vi.stubEnv("APP_ORIGIN", "https://app.example.com/");
    resetServerEnvForTests();
    expect(getServerEnv().APP_ORIGIN).toBe("https://app.example.com");
  });

  it("allows http://localhost in production for local verification", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db/x");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ORIGIN", "http://localhost:3100");
    resetServerEnvForTests();
    expect(getServerEnv().APP_ORIGIN).toBe("http://localhost:3100");
  });
});
