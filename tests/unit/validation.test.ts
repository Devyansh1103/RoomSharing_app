import { describe, expect, it } from "vitest";
import {
  emailSchema,
  fieldErrors,
  fullNameSchema,
  loginSchema,
  normalizeEmail,
  passwordProblem,
  registerSchema,
} from "@/lib/auth/validation";

describe("email", () => {
  it("normalizes case and surrounding whitespace", () => {
    expect(normalizeEmail("  Asha.K@Example.COM ")).toBe("asha.k@example.com");
    expect(emailSchema.parse(" Asha.K@Example.COM ")).toBe("asha.k@example.com");
  });

  it.each(["", "plainaddress", "a@", "@b.co", "a b@c.co", `${"x".repeat(250)}@e.co`])(
    "rejects %j",
    (value) => {
      expect(emailSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("full name", () => {
  it("trims and collapses internal whitespace", () => {
    expect(fullNameSchema.parse("  Asha   K  Rao ")).toBe("Asha K Rao");
  });
  it("accepts non-Latin scripts", () => {
    expect(fullNameSchema.parse("आशा राव")).toBe("आशा राव");
  });
  it.each(["", "   ", "1234", "a\u0000b", "x".repeat(101)])("rejects %j", (value) => {
    expect(fullNameSchema.safeParse(value).success).toBe(false);
  });
});

describe("password policy", () => {
  it("accepts a long passphrase", () => {
    expect(passwordProblem("tea on the balcony at six")).toBeNull();
  });
  it.each([
    ["too short", "abc123xyz"],
    ["too long", "a1".repeat(65)],
    ["only spaces", " ".repeat(12)],
    ["too repetitive", "aaaaaaaaaaab"],
    ["common", "Password123"],
    ["common (case-insensitive)", "QWERTYUIOP"],
  ])("rejects a password that is %s", (_label, password) => {
    expect(passwordProblem(password)).not.toBeNull();
  });
  it("rejects a password containing the email's local part", () => {
    expect(passwordProblem("my-name-is-asha.k!", "Asha.K@example.com")).toMatch(/email/i);
  });
  it("does not impose composition rules (no forced symbols/digits)", () => {
    expect(passwordProblem("purple elephants dance")).toBeNull();
  });
});

describe("registerSchema", () => {
  const valid = {
    fullName: "Asha Rao",
    email: "asha@example.com",
    password: "tea on the balcony",
    acceptTerms: true,
    confirmAge: true,
  };

  it("accepts a valid body and normalizes it", () => {
    const parsed = registerSchema.parse({ ...valid, email: "ASHA@example.com" });
    expect(parsed.email).toBe("asha@example.com");
  });

  it("requires explicit consent and age confirmation (true, not truthy)", () => {
    for (const value of [false, "true", 1, undefined]) {
      const result = registerSchema.safeParse({ ...valid, acceptTerms: value, confirmAge: value });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(fieldErrors(result.error)).toHaveProperty("acceptTerms");
        expect(fieldErrors(result.error)).toHaveProperty("confirmAge");
      }
    }
  });

  it("ignores unknown fields instead of storing them", () => {
    const parsed = registerSchema.parse({ ...valid, role: "admin", status: "ACTIVE" });
    expect(parsed).not.toHaveProperty("role");
    expect(parsed).not.toHaveProperty("status");
  });
});

describe("loginSchema", () => {
  it("does not apply strength rules (so old passwords keep working)", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });
  it("caps the password size", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x".repeat(1025) }).success).toBe(
      false,
    );
  });
});
