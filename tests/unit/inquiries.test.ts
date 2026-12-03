import { describe, expect, it } from "vitest";
import { isProtectedPath } from "@/lib/auth/routes";
import {
  ACCEPTED_IS_NOT,
  ACTIVE_INQUIRY_STATUSES,
  availableActions,
  checkTransition,
  INQUIRY_ACTIONS,
  INQUIRY_STATUSES,
  isActiveInquiry,
  statusCopy,
} from "@/lib/inquiries/lifecycle";
import type { InquiryRole, InquiryStatus } from "@/lib/inquiries/types";
import {
  createInquirySchema,
  INQUIRY_LIMITS,
  messageProblem,
  normaliseMessage,
} from "@/lib/inquiries/validation";
import { contentIssue, contentProblem } from "@/lib/listings/values";

describe("inquiry lifecycle", () => {
  // Every allowed (role, action, from) → to. Anything not listed must be refused or a no-op.
  const ALLOWED: [InquiryRole, string, InquiryStatus, InquiryStatus][] = [
    ["owner", "view", "PENDING", "VIEWED"],
    ["owner", "accept", "PENDING", "ACCEPTED"],
    ["owner", "accept", "VIEWED", "ACCEPTED"],
    ["owner", "decline", "PENDING", "DECLINED"],
    ["owner", "decline", "VIEWED", "DECLINED"],
    ["requester", "withdraw", "PENDING", "WITHDRAWN"],
    ["requester", "withdraw", "VIEWED", "WITHDRAWN"],
    ["owner", "close", "ACCEPTED", "CLOSED"],
  ];

  it("allows exactly the documented transitions", () => {
    for (const role of ["owner", "requester"] as const) {
      for (const action of INQUIRY_ACTIONS) {
        for (const status of INQUIRY_STATUSES) {
          const allowed = ALLOWED.find(
            ([r, a, from]) => r === role && a === action && from === status,
          );
          const result = checkTransition(action, role, status);
          if (allowed)
            expect(result, `${role} ${action} ${status}`).toEqual({ ok: true, to: allowed[3] });
          else expect(result.ok, `${role} ${action} ${status}`).not.toBe(true);
        }
      }
    }
  });

  it("refuses the wrong side whatever the status", () => {
    for (const status of INQUIRY_STATUSES) {
      expect(checkTransition("accept", "requester", status)).toEqual({
        ok: false,
        reason: "not-allowed",
      });
      expect(checkTransition("withdraw", "owner", status)).toEqual({
        ok: false,
        reason: "not-allowed",
      });
    }
  });

  it("treats repeats as no-ops and other moves as invalid", () => {
    expect(checkTransition("accept", "owner", "ACCEPTED")).toEqual({ ok: "noop" });
    expect(checkTransition("withdraw", "requester", "WITHDRAWN")).toEqual({ ok: "noop" });
    expect(checkTransition("view", "owner", "DECLINED")).toEqual({ ok: "noop" });
    expect(checkTransition("decline", "owner", "ACCEPTED")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(checkTransition("withdraw", "requester", "ACCEPTED")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(checkTransition("close", "owner", "PENDING")).toEqual({ ok: false, reason: "invalid" });
    expect(checkTransition("accept", "owner", "CLOSED")).toEqual({ ok: false, reason: "invalid" });
  });

  it("lists the actions each side can take", () => {
    expect(availableActions("owner", "PENDING")).toEqual(["view", "accept", "decline"]);
    expect(availableActions("owner", "VIEWED")).toEqual(["accept", "decline"]);
    expect(availableActions("owner", "ACCEPTED")).toEqual(["close"]);
    expect(availableActions("requester", "PENDING")).toEqual(["withdraw"]);
    expect(availableActions("requester", "ACCEPTED")).toEqual([]);
    for (const status of ["DECLINED", "WITHDRAWN", "CLOSED"] as const) {
      expect(availableActions("owner", status)).toEqual([]);
      expect(availableActions("requester", status)).toEqual([]);
    }
  });

  it("knows which statuses are active", () => {
    expect(ACTIVE_INQUIRY_STATUSES).toEqual(["PENDING", "VIEWED", "ACCEPTED"]);
    expect(INQUIRY_STATUSES.filter(isActiveInquiry)).toEqual(["PENDING", "VIEWED", "ACCEPTED"]);
  });

  it("explains every status to both sides, and says what accepting is not", () => {
    for (const role of ["owner", "requester"] as const) {
      for (const status of INQUIRY_STATUSES) {
        const copy = statusCopy(role, status);
        expect(copy.label.length).toBeGreaterThan(0);
        expect(copy.explanation.length).toBeGreaterThan(20);
      }
      expect(statusCopy(role, "ACCEPTED").explanation).toContain(ACCEPTED_IS_NOT);
    }
    for (const word of [
      "reservation",
      "booking",
      "tenant selection",
      "lease",
      "payment",
      "roommate match",
    ]) {
      expect(ACCEPTED_IS_NOT).toContain(word);
    }
  });
});

describe("inquiry message", () => {
  it("normalises whitespace and treats blank as no message", () => {
    expect(normaliseMessage("  hi  there \r\n\r\n\r\n\r\nbye ")).toBe("hi there\n\nbye");
    expect(normaliseMessage(" \n\t ")).toBeNull();
  });

  it("applies the length and content rules with inquiry wording", () => {
    expect(messageProblem(null)).toBeNull();
    expect(messageProblem("I work nearby and keep things tidy.")).toBeNull();
    expect(messageProblem("a".repeat(INQUIRY_LIMITS.messageMax))).toBeNull();
    expect(messageProblem("a".repeat(INQUIRY_LIMITS.messageMax + 1))).toContain("500");
    expect(messageProblem("WhatsApp me on 9876543210")).toContain("your message");
    expect(messageProblem("bell\u0007")).toContain("unusual characters");
  });

  it("accepts only a message in the body", () => {
    expect(createInquirySchema.parse({})).toEqual({ message: null });
    expect(createInquirySchema.parse({ message: null })).toEqual({ message: null });
    expect(createInquirySchema.parse({ message: " Hello " })).toEqual({ message: "Hello" });
    expect(createInquirySchema.safeParse({ message: "Hi", ownerUserId: "x" }).success).toBe(false);
    expect(createInquirySchema.safeParse({ message: 5 }).success).toBe(false);
  });

  it("leaves the listing content messages unchanged", () => {
    expect(contentIssue("Call 9876543210")).toBe("contact");
    expect(contentProblem("Call 9876543210")).toBe(
      "Keep phone numbers, emails and links out of the listing. People contact you through the app.",
    );
    expect(contentProblem("A calm, bright room")).toBeNull();
  });
});

describe("inquiry pages", () => {
  it("require a signed-in user", () => {
    for (const path of ["/inquiries", "/inquiries/sent", "/inquiries/received", "/inquiries/abc"]) {
      expect(isProtectedPath(path), path).toBe(true);
    }
  });
});
