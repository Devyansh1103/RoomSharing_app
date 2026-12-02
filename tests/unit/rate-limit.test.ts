import { describe, expect, it } from "vitest";
import { FixedWindowLimiter } from "@/server/auth/rate-limit";

describe("FixedWindowLimiter", () => {
  it("allows up to the limit, then blocks until the window resets", () => {
    const limiter = new FixedWindowLimiter({ limit: 3, windowMs: 60_000 });
    const t0 = 1_000_000;
    expect(limiter.hit("k", t0).allowed).toBe(true);
    expect(limiter.hit("k", t0 + 1).allowed).toBe(true);
    expect(limiter.hit("k", t0 + 2).allowed).toBe(true);
    const blocked = limiter.hit("k", t0 + 3);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);

    // Lockout is temporary.
    expect(limiter.hit("k", t0 + 60_000).allowed).toBe(true);
  });

  it("check() does not consume", () => {
    const limiter = new FixedWindowLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.check("k", 0).allowed).toBe(true);
    expect(limiter.check("k", 0).allowed).toBe(true);
    limiter.hit("k", 0);
    expect(limiter.check("k", 1).allowed).toBe(false);
  });

  it("keys are independent and reset() clears one key", () => {
    const limiter = new FixedWindowLimiter({ limit: 1, windowMs: 1000 });
    limiter.hit("a", 0);
    expect(limiter.check("a", 1).allowed).toBe(false);
    expect(limiter.check("b", 1).allowed).toBe(true);
    limiter.reset("a");
    expect(limiter.check("a", 2).allowed).toBe(true);
  });

  it("reports remaining hits", () => {
    const limiter = new FixedWindowLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.hit("k", 0).remaining).toBe(1);
    expect(limiter.hit("k", 0).remaining).toBe(0);
  });
});
