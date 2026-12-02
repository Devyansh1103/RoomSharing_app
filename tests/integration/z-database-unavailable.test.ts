import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as me } from "@/app/api/auth/me/route";
import { POST as register } from "@/app/api/auth/register/route";
import { resetDbForTests } from "@/server/db";
import { resetServerEnvForTests } from "@/server/env";
import { apiRequest, json, VALID } from "./helpers";

/** Runs last (file name) and points the app at a port where nothing listens. */
describe("when the database is unreachable", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
    resetServerEnvForTests();
    await resetDbForTests();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await resetDbForTests();
  });

  it.each([
    ["register", () => register(apiRequest("/api/auth/register", { body: VALID }), undefined)],
    [
      "login",
      () =>
        login(
          apiRequest("/api/auth/login", { body: { email: VALID.email, password: "x" } }),
          undefined,
        ),
    ],
    ["me", () => me(apiRequest("/api/auth/me", { cookie: "a".repeat(43) }), undefined)],
  ])("%s answers 503 without leaking internals", async (_name, run) => {
    const response = await run();
    expect(response.status).toBe(503);
    const body = await json(response);
    expect(body.error).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/prisma|ECONN|127\.0\.0\.1|postgres|stack/i);
  });
});
