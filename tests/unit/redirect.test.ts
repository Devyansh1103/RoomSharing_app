import { describe, expect, it } from "vitest";
import { DEFAULT_AFTER_LOGIN, loginPathFor, safeNextPath } from "@/lib/auth/redirect";

describe("safeNextPath (open-redirect protection)", () => {
  it.each([
    ["/matches", "/matches"],
    ["/messages/c-1?tab=all#end", "/messages/c-1?tab=all#end"],
    ["/discover/rooms?q=near%20lake", "/discover/rooms?q=near%20lake"],
  ])("keeps same-site path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    undefined,
    null,
    "",
    42,
    "https://evil.example/home",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "home",
    "/home\n",
    "/%0d%0aSet-Cookie:x",
    "/api/auth/me",
    "/login",
    "/signup",
    "/" + "a".repeat(600),
  ])("falls back for %j", (input) => {
    const result = safeNextPath(input);
    expect(result.startsWith("/")).toBe(true);
    expect(result.startsWith("//")).toBe(false);
    if (typeof input !== "string" || !input.startsWith("/%0d")) {
      expect(result).toBe(DEFAULT_AFTER_LOGIN);
    }
  });

  it("never produces a cross-origin URL", () => {
    for (const input of ["/%2F%2Fevil.example", "/./\\evil", "/..//evil.example"]) {
      const result = safeNextPath(input);
      expect(new URL(result, "https://app.example").origin).toBe("https://app.example");
    }
  });
});

describe("loginPathFor", () => {
  it("adds next and reason", () => {
    expect(loginPathFor("/matches", "expired")).toBe("/login?next=%2Fmatches&reason=expired");
  });
  it("omits next for the default destination", () => {
    expect(loginPathFor("/home")).toBe("/login");
  });
  it("drops unsafe destinations", () => {
    expect(loginPathFor("//evil.example")).toBe("/login");
  });
});
