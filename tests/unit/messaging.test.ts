import { describe, expect, it } from "vitest";
import { listTimestamp } from "@/features/messages/time";
import {
  canSend,
  conversationState,
  MESSAGING_LIMITS,
  STATE_COPY,
  UNMATCHED_CONVERSATIONS,
} from "@/lib/messaging/policy";
import {
  bodyProblem,
  markReadSchema,
  normaliseBody,
  sendMessageSchema,
  typingSchema,
} from "@/lib/messaging/validation";

describe("conversation state", () => {
  it("is open only while the match is active and both people are available", () => {
    expect(conversationState({ matchActive: true, otherAvailable: true })).toBe("open");
    expect(conversationState({ matchActive: true, otherAvailable: false })).toBe("unavailable");
    expect(conversationState({ matchActive: false, otherAvailable: true })).toBe("ended");
    expect(conversationState({ matchActive: false, otherAvailable: false })).toBe("ended");
  });

  it("allows sending only when open", () => {
    expect(canSend("open")).toBe(true);
    expect(canSend("ended")).toBe(false);
    expect(canSend("unavailable")).toBe(false);
  });

  it("keeps ended conversations readable by default and explains every closed state", () => {
    expect(UNMATCHED_CONVERSATIONS).toBe("read-only");
    expect(STATE_COPY.ended.text).toMatch(/history stays/i);
    expect(STATE_COPY.unavailable.text).toMatch(/paused/i);
  });
});

describe("message text", () => {
  it("trims, normalises line breaks and keeps at most one blank line", () => {
    expect(normaliseBody("  hi\r\nthere  ")).toBe("hi\nthere");
    expect(normaliseBody("a\n\n\n\n\nb")).toBe("a\n\nb");
    expect(normaliseBody("   \n\t ")).toBe("");
  });

  it("explains what's wrong", () => {
    expect(bodyProblem("")).toMatch(/write a message/i);
    expect(bodyProblem("x".repeat(MESSAGING_LIMITS.bodyMax + 1))).toMatch(/2000/);
    expect(bodyProblem("x".repeat(MESSAGING_LIMITS.bodyMax))).toBeNull();
    expect(bodyProblem("ring\u0007")).toMatch(/unusual characters/);
    expect(bodyProblem("tabs\tand\nnew lines are fine")).toBeNull();
    expect(bodyProblem("emoji 🙂 and हिन्दी")).toBeNull();
  });

  it("accepts only a client id and the text", () => {
    const clientId = "2b7d1e8a-5c43-4f0e-9a6b-1d2c3e4f5a6b";
    expect(sendMessageSchema.parse({ clientId, body: " hi " })).toEqual({ clientId, body: "hi" });
    expect(
      sendMessageSchema.safeParse({ clientId, body: "hi", senderUserId: clientId }).success,
    ).toBe(false);
    expect(sendMessageSchema.safeParse({ clientId: "x", body: "hi" }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ clientId, body: "  " }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ clientId, body: null }).success).toBe(false);
  });

  it("validates read and typing bodies", () => {
    expect(markReadSchema.safeParse({ messageId: "nope" }).success).toBe(false);
    expect(typingSchema.safeParse({ typing: "yes" }).success).toBe(false);
    expect(typingSchema.parse({ typing: false })).toEqual({ typing: false });
  });
});

describe("list timestamps", () => {
  it("shows the time for today and the date before that (market time zone)", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    expect(listTimestamp("2026-12-03T05:00:00Z", now)).toMatch(/\d/);
    expect(listTimestamp("2026-12-03T05:00:00Z", now)).not.toMatch(/Dec/);
    expect(listTimestamp("2026-11-28T05:00:00Z", now)).toMatch(/28 Nov/);
  });
});

describe("realtime bus", () => {
  it("delivers only to the addressed user and survives a failing listener", async () => {
    const { publish, resetBusForTests, subscribe } = await import("@/server/realtime/bus");
    resetBusForTests();
    const got: string[] = [];
    const closed: string[] = [];
    subscribe(
      "u1",
      () => {
        throw new Error("broken tab");
      },
      () => closed.push("broken"),
    );
    subscribe(
      "u1",
      (e) => got.push(`u1:${e.type}`),
      () => {},
    );
    subscribe(
      "u2",
      (e) => got.push(`u2:${e.type}`),
      () => {},
    );
    publish("u1", { type: "typing", conversationId: "c", typing: true });
    expect(got).toEqual(["u1:typing"]);
    expect(closed).toEqual(["broken"]);
    resetBusForTests();
  });

  it("unsubscribes cleanly", async () => {
    const { publish, resetBusForTests, streamCount, subscribe } =
      await import("@/server/realtime/bus");
    resetBusForTests();
    const got: string[] = [];
    const off = subscribe(
      "u1",
      (e) => got.push(e.type),
      () => {},
    );
    expect(streamCount("u1")).toBe(1);
    off();
    off();
    expect(streamCount("u1")).toBe(0);
    publish("u1", { type: "typing", conversationId: "c", typing: true });
    expect(got).toEqual([]);
  });
});
