import { describe, expect, it } from "vitest";
import { hashPassword, needsRehash, verifyPassword } from "@/server/auth/password";
import { generateSessionToken, hashSessionToken } from "@/server/auth/session";
import { readSessionToken, SESSION_TOKEN_PATTERN } from "@/server/auth/session-config";

describe("password hashing (argon2id)", () => {
  it("produces a salted argon2id PHC string with OWASP parameters", async () => {
    const a = await hashPassword("tea on the balcony");
    const b = await hashPassword("tea on the balcony");
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[^$]+\$[^$]+$/);
    expect(a).not.toBe(b); // unique salt per hash
    expect(a).not.toContain("tea on the balcony");
  });

  it("verifies the right password and rejects others", async () => {
    const hash = await hashPassword("tea on the balcony");
    expect(await verifyPassword(hash, "tea on the balcony")).toBe(true);
    expect(await verifyPassword(hash, "Tea on the balcony")).toBe(false);
    expect(await verifyPassword(hash, "")).toBe(false);
  });

  it("returns false (not throw) for a malformed stored hash", async () => {
    expect(await verifyPassword("not-a-hash", "anything")).toBe(false);
  });

  it("flags weaker parameters for rehash", () => {
    expect(needsRehash("$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA")).toBe(false);
    expect(needsRehash("$argon2id$v=19$m=4096,t=1,p=1$c2FsdA$aGFzaA")).toBe(true);
    expect(needsRehash("$2b$10$bcrypt")).toBe(true);
  });
});

describe("session tokens", () => {
  it("are 256-bit base64url strings, unique per call", () => {
    const tokens = new Set(Array.from({ length: 200 }, generateSessionToken));
    expect(tokens.size).toBe(200);
    for (const token of tokens) expect(token).toMatch(SESSION_TOKEN_PATTERN);
    expect(Buffer.from([...tokens][0], "base64url")).toHaveLength(32);
  });

  it("are stored only as a SHA-256 hex digest", () => {
    const token = generateSessionToken();
    const digest = hashSessionToken(token);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(hashSessionToken(token));
    expect(digest).not.toContain(token);
  });

  it("readSessionToken ignores malformed cookie values", () => {
    const valid = generateSessionToken();
    expect(readSessionToken((n) => (n === "rs_session" ? valid : undefined))).toBe(valid);
    expect(readSessionToken((n) => (n === "__Host-rs_session" ? valid : undefined))).toBe(valid);
    expect(readSessionToken(() => "bad value")).toBeNull();
    expect(readSessionToken(() => undefined)).toBeNull();
  });
});
