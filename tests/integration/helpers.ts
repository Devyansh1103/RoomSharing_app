import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";
import { resetAllLimitersForTests } from "@/server/auth/rate-limit";
import { getDb, resetDbForTests } from "@/server/db";
import { resetServerEnvForTests } from "@/server/env";

export const ORIGIN = "http://localhost:3000";
export const COOKIE = "rs_session"; // APP_ORIGIN unset + NODE_ENV=test → non-Secure name

export const VALID = {
  fullName: "Test Person",
  email: "test.person@example.com",
  password: "correct horse battery",
  acceptTerms: true,
  confirmAge: true,
} as const;

/** Wires every integration test file to the shared embedded PostgreSQL. */
export function setupTestDatabase() {
  beforeAll(async () => {
    process.env.DATABASE_URL = inject("databaseUrl");
    delete process.env.APP_ORIGIN;
    resetServerEnvForTests();
    await resetDbForTests();
  });
  beforeEach(async () => {
    resetAllLimitersForTests();
    // Cascades to profiles and their children. media_objects has no FK (storage driver)
    // and TRUNCATE skips the delete trigger, so it is cleared explicitly.
    await getDb().$executeRawUnsafe('TRUNCATE TABLE "sessions", "users", "media_objects" CASCADE');
    await getDb().interest.updateMany({ data: { isActive: true } });
  });
  afterAll(async () => {
    await resetDbForTests();
  });
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  rawBody?: string | Uint8Array;
  cookie?: string;
  headers?: Record<string, string>;
  ip?: string;
}

export function apiRequest(path: string, options: RequestOptions = {}): NextRequest {
  const headers = new Headers(options.headers);
  if (options.body !== undefined || options.rawBody !== undefined) {
    if (!headers.has("content-type")) headers.set("content-type", "application/json");
  }
  if (options.cookie) headers.set("cookie", `${COOKIE}=${options.cookie}`);
  headers.set("x-forwarded-for", options.ip ?? "203.0.113.10");
  return new NextRequest(new URL(path, ORIGIN), {
    method:
      options.method ??
      (options.body !== undefined || options.rawBody !== undefined ? "POST" : "GET"),
    headers,
    body:
      (options.rawBody as BodyInit | undefined) ??
      (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
}

export interface ParsedCookie {
  name: string;
  value: string;
  attributes: Record<string, string | true>;
}

export function setCookies(response: Response): ParsedCookie[] {
  return response.headers.getSetCookie().map((line) => {
    const [pair, ...attrs] = line.split(";").map((part) => part.trim());
    const index = pair.indexOf("=");
    const attributes: Record<string, string | true> = {};
    for (const attr of attrs) {
      const eq = attr.indexOf("=");
      if (eq === -1) attributes[attr.toLowerCase()] = true;
      else attributes[attr.slice(0, eq).toLowerCase()] = attr.slice(eq + 1);
    }
    return { name: pair.slice(0, index), value: pair.slice(index + 1), attributes };
  });
}

export function sessionCookie(response: Response): ParsedCookie | undefined {
  return setCookies(response).find((cookie) => cookie.name === COOKIE);
}

export async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

/** Registers a fresh account and returns its session cookie value and user id. */
export async function newSignedInUser(tag: string): Promise<{ cookie: string; userId: string }> {
  const { POST: register } = await import("@/app/api/auth/register/route");
  const response = await register(
    apiRequest("/api/auth/register", {
      body: { ...VALID, fullName: `Person ${tag}`, email: `${tag}@example.com` },
      ip: `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    }),
    undefined,
  );
  if (response.status !== 201) throw new Error(`register failed: ${response.status}`);
  const body = (await response.json()) as { user: { id: string } };
  return { cookie: sessionCookie(response)!.value, userId: body.user.id };
}
