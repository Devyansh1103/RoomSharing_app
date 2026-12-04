import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as actionPost } from "@/app/api/discovery/roommates/[profileId]/action/route";
import { GET as conversationGet } from "@/app/api/conversations/[conversationId]/route";
import {
  GET as messagesGet,
  POST as messagesPost,
} from "@/app/api/conversations/[conversationId]/messages/route";
import { POST as readPost } from "@/app/api/conversations/[conversationId]/read/route";
import { POST as typingPost } from "@/app/api/conversations/[conversationId]/typing/route";
import { GET as conversationsGet } from "@/app/api/conversations/route";
import { GET as unreadGet } from "@/app/api/conversations/unread/route";
import { POST as housingPost } from "@/app/api/housing-preferences/route";
import { POST as lifestylePost } from "@/app/api/lifestyle/route";
import { POST as startPost } from "@/app/api/matches/[matchId]/conversation/route";
import { POST as unmatchPost } from "@/app/api/matches/[matchId]/unmatch/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { GET as realtimeGet } from "@/app/api/realtime/route";
import { addDays, todayInMarket } from "@/lib/housing/values";
import { MESSAGING_LIMITS } from "@/lib/messaging/policy";
import type {
  ChatMessage,
  ConversationDetail,
  ConversationPage,
  MessagePage,
  RealtimeEvent,
} from "@/lib/messaging/types";
import { isSessionStillValid } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { sendMessage } from "@/server/messaging/service";
import { resetBusForTests, streamCount, subscribe } from "@/server/realtime/bus";
import { apiRequest, COOKIE, json, newSignedInUser, ORIGIN, setupTestDatabase } from "./helpers";

setupTestDatabase();
afterEach(() => resetBusForTests());

/* ───────────────────────────── Setup helpers ───────────────────────────── */

type Person = { cookie: string; userId: string; profileId: string; email: string };

async function person(
  tag: string,
  visibility: "DISCOVERABLE" | "LIMITED" | "HIDDEN" = "DISCOVERABLE",
): Promise<Person> {
  const user = await newSignedInUser(tag);
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: {
        displayName: `Name ${tag}`,
        occupationCategory: "WORKING_PROFESSIONAL",
        occupationTitle: `Title ${tag}`,
        bio: `Bio of ${tag}`,
        interests: ["reading"],
        visibility,
      },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const profileId = ((await json(r)).profile as { id: string }).id;
  const h = await housingPost(
    apiRequest("/api/housing-preferences", {
      body: {
        answers: {
          context: "SEEKING_PLACE",
          location: { region: "karnataka", city: "Bengaluru", localities: ["Koramangala"] },
          rent: { min: 1_000_000, max: 2_000_000, basis: "PER_PERSON" },
          accommodationTypes: ["PRIVATE_ROOM"],
          moveIn: { mode: "FROM_DATE", earliest: addDays(todayInMarket(), 20), latest: null },
          leaseDuration: "M6_12",
        },
      },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(h.status).toBe(201);
  const l = await lifestylePost(
    apiRequest("/api/lifestyle", {
      body: {
        answers: {
          sleepSchedule: "EARLY_BIRD",
          cleaningFrequency: "WEEKLY",
          noiseTolerance: "MOSTLY_QUIET",
          socialPreference: "BALANCED",
        },
      },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(l.status).toBe(201);
  return { ...user, profileId, email: `${tag}@example.com` };
}

const act = async (who: Person, other: Person, action: "LIKE" | "PASS") => {
  const r = await actionPost(
    apiRequest(`/api/discovery/roommates/${other.profileId}/action`, {
      body: { action },
      cookie: who.cookie,
    }),
    { params: Promise.resolve({ profileId: other.profileId }) },
  );
  expect(r.status).toBe(200);
  return (await json(r)).match as { id: string } | null;
};

async function matched(a: Person, b: Person): Promise<string> {
  expect(await act(a, b, "LIKE")).toBeNull();
  const match = await act(b, a, "LIKE");
  expect(match).not.toBeNull();
  return match!.id;
}

const matchCtx = (matchId: string) => ({ params: Promise.resolve({ matchId }) });
const convCtx = (conversationId: string) => ({ params: Promise.resolve({ conversationId }) });

const start = (who: Person | { cookie?: string }, matchId: string) =>
  startPost(
    apiRequest(`/api/matches/${matchId}/conversation`, { method: "POST", cookie: who.cookie }),
    matchCtx(matchId),
  );

async function conversationFor(a: Person, b: Person) {
  const matchId = await matched(a, b);
  const r = await start(a, matchId);
  expect(r.status).toBe(201);
  const conversationId = (await json(r)).conversationId as string;
  return { matchId, conversationId };
}

const send = (who: { cookie?: string }, id: string, body: unknown, headers = {}) =>
  messagesPost(
    apiRequest(`/api/conversations/${id}/messages`, { body, cookie: who.cookie, headers }),
    convCtx(id),
  );

async function sent(who: Person, id: string, text: string, clientId = randomUUID()) {
  const r = await send(who, id, { clientId, body: text });
  expect(r.status).toBe(201);
  return (await json(r)).message as ChatMessage;
}

const history = (who: { cookie?: string }, id: string, query = "") =>
  messagesGet(
    apiRequest(`/api/conversations/${id}/messages${query}`, { cookie: who.cookie }),
    convCtx(id),
  );
const detail = (who: { cookie?: string }, id: string) =>
  conversationGet(apiRequest(`/api/conversations/${id}`, { cookie: who.cookie }), convCtx(id));
const list = (who: { cookie?: string }, query = "") =>
  conversationsGet(apiRequest(`/api/conversations${query}`, { cookie: who.cookie }), undefined);
const read = (who: { cookie?: string }, id: string, messageId: string) =>
  readPost(
    apiRequest(`/api/conversations/${id}/read`, { body: { messageId }, cookie: who.cookie }),
    convCtx(id),
  );
const typing = (who: { cookie?: string }, id: string, value: unknown) =>
  typingPost(
    apiRequest(`/api/conversations/${id}/typing`, { body: { typing: value }, cookie: who.cookie }),
    convCtx(id),
  );
const unread = async (who: Person) =>
  (
    await json(
      await unreadGet(apiRequest("/api/conversations/unread", { cookie: who.cookie }), undefined),
    )
  ).unread as number;
const unmatch = (who: Person, matchId: string) =>
  unmatchPost(
    apiRequest(`/api/matches/${matchId}/unmatch`, { method: "POST", cookie: who.cookie }),
    matchCtx(matchId),
  );

const errorOf = async (r: Response) => (await json(r)).error as { code: string; message: string };

/** Collects the realtime events delivered to a user. */
function listen(who: Person) {
  const events: RealtimeEvent[] = [];
  subscribe(
    who.userId,
    (event) => events.push(event),
    () => {},
  );
  return events;
}

/* ───────────────────────────── Eligibility ───────────────────────────── */

describe("who can have a conversation", () => {
  it("only a mutual match: a one-sided like or a pass never creates one", async () => {
    const [a, b, c] = [await person("a"), await person("b"), await person("c")];
    expect(await act(a, b, "LIKE")).toBeNull(); // one-sided
    expect(await act(a, c, "PASS")).toBeNull();
    expect(await getDb().conversation.count()).toBe(0);
    // Nothing to start from: there is no match id for a one-sided like.
    const r = await start(a, randomUUID());
    expect(r.status).toBe(404);
    expect((await errorOf(r)).code).toBe("MATCH_NOT_FOUND");
    expect(await getDb().conversation.count()).toBe(0);
    // Matching alone doesn't create a conversation either; it's created on first use.
    await act(b, a, "LIKE");
    expect(await getDb().match.count()).toBe(1);
    expect(await getDb().conversation.count()).toBe(0);
  });

  it("creates one conversation per match, idempotently and under concurrent requests", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const matchId = await matched(a, b);
    const results = await Promise.all([
      start(a, matchId),
      start(b, matchId),
      start(a, matchId),
      start(b, matchId),
      start(a, matchId),
    ]);
    const ids = new Set<string>();
    let created = 0;
    for (const r of results) {
      expect([200, 201]).toContain(r.status);
      const body = await json(r);
      ids.add(body.conversationId as string);
      if (body.created) created += 1;
    }
    expect(ids.size).toBe(1);
    expect(created).toBe(1);
    expect(await getDb().conversation.count()).toBe(1);
    const again = await start(b, matchId);
    expect(again.status).toBe(200);
    expect(await json(again)).toEqual({ conversationId: [...ids][0], created: false });
  });

  it("is 404 for someone outside the match, for an ended match and for a bad id", async () => {
    const [a, b, outsider] = [await person("a"), await person("b"), await person("x")];
    const matchId = await matched(a, b);
    expect((await start(outsider, matchId)).status).toBe(404);
    expect((await start(a, "not-a-uuid")).status).toBe(404);
    expect((await start({}, matchId)).status).toBe(401);
    expect((await unmatch(a, matchId)).status).toBe(200);
    expect((await start(a, matchId)).status).toBe(404);
    expect(await getDb().conversation.count()).toBe(0);
  });

  it("can't be started while either person is hidden", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const matchId = await matched(a, b);
    await getDb().profile.update({ where: { id: b.profileId }, data: { visibility: "HIDDEN" } });
    const r = await start(a, matchId);
    expect(r.status).toBe(409);
    expect((await errorOf(r)).code).toBe("CONVERSATION_UNAVAILABLE");
  });

  it("ignores anything the client says about participants", async () => {
    const [a, b, outsider] = [await person("a"), await person("b"), await person("x")];
    const { conversationId } = await conversationFor(a, b);
    // Extra fields are rejected outright, so a sender or recipient can't be smuggled in.
    const r = await send(a, conversationId, {
      clientId: randomUUID(),
      body: "hi",
      senderUserId: outsider.userId,
    });
    expect(r.status).toBe(400);
    const sneaky = await send(a, conversationId, {
      clientId: randomUUID(),
      body: "hi",
      recipientUserId: outsider.userId,
    });
    expect(sneaky.status).toBe(400);
    expect(await getDb().message.count()).toBe(0);
  });
});

/* ───────────────────────────── Authorization ───────────────────────────── */

describe("authorization on every operation", () => {
  it("answers 401 without a session", async () => {
    const id = randomUUID();
    expect((await list({})).status).toBe(401);
    expect((await detail({}, id)).status).toBe(401);
    expect((await history({}, id)).status).toBe(401);
    expect((await send({}, id, { clientId: randomUUID(), body: "hi" })).status).toBe(401);
    expect((await read({}, id, randomUUID())).status).toBe(401);
    expect((await typing({}, id, true)).status).toBe(401);
    expect((await realtimeGet(apiRequest("/api/realtime"), undefined)).status).toBe(401);
  });

  it("gives a non-participant the same 404 as a conversation that doesn't exist", async () => {
    const [a, b, outsider] = [await person("a"), await person("b"), await person("x")];
    const { conversationId } = await conversationFor(a, b);
    const message = await sent(a, conversationId, "Hello B");
    for (const id of [conversationId, randomUUID(), "nope"]) {
      const responses = [
        await detail(outsider, id),
        await history(outsider, id),
        await send(outsider, id, { clientId: randomUUID(), body: "let me in" }),
        await read(outsider, id, message.id),
        await typing(outsider, id, true),
      ];
      for (const r of responses) {
        expect(r.status).toBe(404);
        expect((await errorOf(r)).code).toBe("CONVERSATION_NOT_FOUND");
      }
    }
    const outsiderList = (await json(await list(outsider))) as unknown as ConversationPage;
    expect(outsiderList.conversations).toEqual([]);
    expect(await getDb().message.count()).toBe(1);
  });

  it("needs JSON from this site for writes", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const cross = await send(
      a,
      conversationId,
      { clientId: randomUUID(), body: "hi" },
      { origin: "https://evil.example" },
    );
    expect(cross.status).toBe(403);
    const form = await send(
      a,
      conversationId,
      { clientId: randomUUID(), body: "hi" },
      { "content-type": "text/plain" },
    );
    expect(form.status).toBe(415);
    expect(await getDb().message.count()).toBe(0);
  });
});

/* ───────────────────────────── Sending ───────────────────────────── */

describe("sending messages", () => {
  it("saves a message from the session user and returns it", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const clientId = randomUUID();
    const r = await send(a, conversationId, {
      clientId,
      body: "  Hi B!\r\n\r\n\r\n\r\nFree on Sunday?  ",
    });
    expect(r.status).toBe(201);
    const { message, created } = (await json(r)) as { message: ChatMessage; created: boolean };
    expect(created).toBe(true);
    expect(message).toMatchObject({ body: "Hi B!\n\nFree on Sunday?", mine: true, clientId });
    const row = await getDb().message.findUniqueOrThrow({ where: { id: message.id } });
    expect(row.senderUserId).toBe(a.userId);
    expect(row.conversationId).toBe(conversationId);
    // B sees it as theirs to read, without A's idempotency key.
    const page = (await json(await history(b, conversationId))) as unknown as MessagePage;
    expect(page.messages).toEqual([{ ...message, mine: false, clientId: null }]);
  });

  it("rejects empty, blank, oversized and malformed messages", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const bad = [
      { clientId: randomUUID(), body: "" },
      { clientId: randomUUID(), body: " \n\t " },
      { clientId: randomUUID(), body: "x".repeat(MESSAGING_LIMITS.bodyMax + 1) },
      { clientId: randomUUID(), body: "bell\u0007" },
      { clientId: randomUUID(), body: 42 },
      { clientId: "not-a-uuid", body: "hi" },
      { body: "no client id" },
      {},
    ];
    for (const body of bad) {
      const r = await send(a, conversationId, body);
      expect(r.status, JSON.stringify(body).slice(0, 40)).toBe(400);
      expect((await errorOf(r)).code).toBe("VALIDATION_ERROR");
    }
    expect(await getDb().message.count()).toBe(0);
    // Exactly at the limit is fine.
    await sent(a, conversationId, "y".repeat(MESSAGING_LIMITS.bodyMax));
  });

  it("stores markup as plain text (the UI renders it as text, never HTML)", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const body = '<img src=x onerror="alert(1)"> <script>alert(2)</script>';
    expect((await sent(a, conversationId, body)).body).toBe(body);
  });

  it("treats a retry with the same clientId as the same message, even concurrently", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const clientId = randomUUID();
    const first = await send(a, conversationId, { clientId, body: "only once" });
    expect(first.status).toBe(201);
    const retry = await send(a, conversationId, { clientId, body: "only once" });
    expect(retry.status).toBe(200);
    const one = (await json(first)).message as ChatMessage;
    const two = (await json(retry)) as { message: ChatMessage; created: boolean };
    expect(two).toEqual({ message: one, created: false });

    const racing = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => send(a, conversationId, { clientId: racing, body: "race" })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(await getDb().message.count()).toBe(2);
    // The same clientId from the other person is a different message.
    await sent(b, conversationId, "mine", clientId);
    expect(await getDb().message.count()).toBe(3);
  });

  it("is rate limited", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    for (let i = 0; i < 30; i += 1) await sent(a, conversationId, `m${i}`);
    const r = await send(a, conversationId, { clientId: randomUUID(), body: "one too many" });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBeTruthy();
    expect(await getDb().message.count()).toBe(30);
  });

  it("never writes message text to the logs", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const previous = process.env.LOG_IN_TESTS;
    process.env.LOG_IN_TESTS = "1";
    const lines: string[] = [];
    const spies = (["info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((line: unknown) => {
        lines.push(String(line));
      }),
    );
    try {
      await sent(a, conversationId, "secret-body-text-123");
      await send(a, conversationId, { clientId: randomUUID(), body: "x".repeat(3000) });
    } finally {
      for (const spy of spies) spy.mockRestore();
      process.env.LOG_IN_TESTS = previous;
    }
    expect(lines.some((line) => line.includes("messaging.message_sent"))).toBe(true);
    expect(lines.join("\n")).not.toContain("secret-body-text-123");
  });
});

/* ───────────────────────────── History ───────────────────────────── */

describe("history and the conversation list", () => {
  it("pages history newest first with a cursor for older messages", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    for (let i = 1; i <= 35; i += 1) {
      const r = await sendMessage(i % 2 ? a.userId : b.userId, conversationId, {
        clientId: randomUUID(),
        body: `message ${i}`,
      });
      expect(r.ok).toBe(true);
    }
    const first = (await json(await history(a, conversationId))) as unknown as MessagePage;
    expect(first.messages).toHaveLength(MESSAGING_LIMITS.pageSize);
    expect(first.messages[0]!.body).toBe("message 6");
    expect(first.messages.at(-1)!.body).toBe("message 35");
    expect(first.nextCursor).toBeTruthy();
    const older = (await json(
      await history(a, conversationId, `?cursor=${encodeURIComponent(first.nextCursor!)}`),
    )) as unknown as MessagePage;
    expect(older.messages.map((m) => m.body)).toEqual([1, 2, 3, 4, 5].map((i) => `message ${i}`));
    expect(older.nextCursor).toBeNull();
    const small = (await json(
      await history(a, conversationId, "?limit=10"),
    )) as unknown as MessagePage;
    expect(small.messages).toHaveLength(10);
    expect((await history(a, conversationId, "?cursor=garbage")).status).toBe(400);
    expect((await history(a, conversationId, "?limit=500")).status).toBe(400);
  });

  it("lists conversations by latest activity with a preview, state and unread count", async () => {
    const [a, b, c] = [await person("a"), await person("b"), await person("c")];
    const ab = await conversationFor(a, b);
    const ac = await conversationFor(a, c);
    await sent(b, ab.conversationId, "from b");
    await sent(c, ac.conversationId, "from c ".repeat(40));
    await sent(c, ac.conversationId, "again from c");
    await sent(a, ab.conversationId, "a replies to b");

    const page = (await json(await list(a))) as unknown as ConversationPage;
    expect(page.conversations.map((x) => x.id)).toEqual([ab.conversationId, ac.conversationId]);
    const [first, second] = page.conversations;
    expect(first).toMatchObject({
      state: "open",
      counterpart: { available: true, displayName: "Name b", occupationTitle: "Title b" },
      lastMessage: { body: "a replies to b", mine: true },
      // Replying counts as having read what came before.
      unreadCount: 0,
    });
    expect(second).toMatchObject({
      lastMessage: { body: "again from c", mine: false },
      unreadCount: 2,
    });
    expect(await unread(a)).toBe(2);
    // Own messages never count as unread.
    expect(await unread(b)).toBe(1);
    expect(await unread(c)).toBe(0);

    const paged = (await json(await list(a, "?limit=1"))) as unknown as ConversationPage;
    expect(paged.conversations.map((x) => x.id)).toEqual([ab.conversationId]);
    const rest = (await json(
      await list(a, `?limit=1&cursor=${encodeURIComponent(paged.nextCursor!)}`),
    )) as unknown as ConversationPage;
    expect(rest.conversations.map((x) => x.id)).toEqual([ac.conversationId]);
    expect(rest.nextCursor).toBeNull();
  });

  it("shares no private details of the other person", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    await sent(b, conversationId, "hello");
    const bodies = [
      await (await list(a)).text(),
      await (await detail(a, conversationId)).text(),
      await (await history(a, conversationId)).text(),
    ].join("\n");
    expect(bodies).not.toContain(b.email);
    expect(bodies).not.toContain(b.userId);
    expect(bodies).not.toContain("Person b"); // account full name
    expect(bodies).toContain("Name b"); // profile display name, which matches can see
  });
});

/* ───────────────────────────── Read receipts ───────────────────────────── */

describe("read positions", () => {
  it("marks read up to a message, moves forward only and restores after a reload", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const m1 = await sent(b, conversationId, "one");
    await new Promise((r) => setTimeout(r, 5));
    const m2 = await sent(b, conversationId, "two");
    expect(await unread(a)).toBe(2);

    const r1 = await read(a, conversationId, m1.id);
    expect(await json(r1)).toMatchObject({ changed: true, lastReadAt: m1.createdAt });
    expect(await unread(a)).toBe(1);
    const r2 = await read(a, conversationId, m2.id);
    expect(await json(r2)).toMatchObject({ changed: true, lastReadAt: m2.createdAt });
    // Going back changes nothing.
    const back = await read(a, conversationId, m1.id);
    expect(await json(back)).toMatchObject({ changed: false, lastReadAt: m2.createdAt });
    expect(await unread(a)).toBe(0);

    // "Seen" for B comes from A's read position, which survives a reload.
    const bView = (await json(await detail(b, conversationId))).conversation as ConversationDetail;
    expect(bView.otherLastReadAt).toBe(m2.createdAt);
    const aView = (await json(await detail(a, conversationId))).conversation as ConversationDetail;
    expect(aView.otherLastReadAt).toBe(m2.createdAt); // B's own send counts as read by B
  });

  it("only accepts messages from the same conversation", async () => {
    const [a, b, c] = [await person("a"), await person("b"), await person("c")];
    const ab = await conversationFor(a, b);
    const ac = await conversationFor(a, c);
    const elsewhere = await sent(c, ac.conversationId, "other chat");
    const r = await read(a, ab.conversationId, elsewhere.id);
    expect(r.status).toBe(404);
    expect((await errorOf(r)).code).toBe("MESSAGE_NOT_FOUND");
    expect((await read(a, ab.conversationId, "nope")).status).toBe(400);
  });
});

/* ───────────────────────────── Unmatch and availability ───────────────────────────── */

describe("when the match ends", () => {
  it("stops new messages, keeps the history readable for both and tells open chats", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { matchId, conversationId } = await conversationFor(a, b);
    await sent(a, conversationId, "before");
    const aEvents = listen(a);
    const bEvents = listen(b);

    expect((await unmatch(b, matchId)).status).toBe(200);
    for (const events of [aEvents, bEvents]) {
      expect(events).toContainEqual({ type: "conversation", conversationId, state: "ended" });
    }

    for (const who of [a, b]) {
      const r = await send(who, conversationId, { clientId: randomUUID(), body: "after" });
      expect(r.status).toBe(409);
      const body = await json(r);
      expect(body.state).toBe("ended");
      expect((body.error as { code: string }).code).toBe("MESSAGING_NOT_ALLOWED");
      expect((await typing(who, conversationId, true)).status).toBe(409);
      const page = (await json(await history(who, conversationId))) as unknown as MessagePage;
      expect(page.messages.map((m) => m.body)).toEqual(["before"]);
      const view = (await json(await detail(who, conversationId)))
        .conversation as ConversationDetail;
      expect(view).toMatchObject({ state: "ended", matchId: null });
      const listed = (await json(await list(who))) as unknown as ConversationPage;
      expect(listed.conversations[0]).toMatchObject({ id: conversationId, state: "ended" });
    }
    expect(await getDb().message.count()).toBe(1);
  });

  it("re-matching reopens the same conversation with its history", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { matchId, conversationId } = await conversationFor(a, b);
    await sent(a, conversationId, "first time round");
    expect((await unmatch(a, matchId)).status).toBe(200);
    await act(a, b, "LIKE"); // a's like had become a pass; b still likes a
    const r = await start(a, matchId);
    expect(r.status).toBe(200);
    expect((await json(r)).conversationId).toBe(conversationId);
    await sent(b, conversationId, "welcome back");
  });

  it("pauses while either person is hidden or inactive, and resumes after", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    await getDb().profile.update({ where: { id: b.profileId }, data: { visibility: "HIDDEN" } });
    const view = (await json(await detail(a, conversationId))).conversation as ConversationDetail;
    expect(view.state).toBe("unavailable");
    expect(view.counterpart).toEqual({
      available: false,
      displayName: null,
      photoUrl: null,
      occupationTitle: null,
    });
    const r = await send(a, conversationId, { clientId: randomUUID(), body: "hello?" });
    expect(r.status).toBe(409);
    expect((await json(r)).state).toBe("unavailable");
    // The hidden person can't send either: it's paused for both.
    expect((await send(b, conversationId, { clientId: randomUUID(), body: "hi" })).status).toBe(
      409,
    );

    await getDb().profile.update({ where: { id: b.profileId }, data: { visibility: "LIMITED" } });
    await sent(a, conversationId, "back again");

    await getDb().user.update({ where: { id: b.userId }, data: { status: "SUSPENDED" } });
    expect((await send(a, conversationId, { clientId: randomUUID(), body: "x" })).status).toBe(409);
  });
});

/* ───────────────────────────── Realtime ───────────────────────────── */

describe("realtime delivery", () => {
  it("delivers a saved message to both participants only, after it is saved", async () => {
    const [a, b, c] = [await person("a"), await person("b"), await person("c")];
    const { conversationId } = await conversationFor(a, b);
    const aEvents = listen(a);
    const cEvents = listen(c);
    const seenInDb: boolean[] = [];
    const bEvents: RealtimeEvent[] = [];
    subscribe(
      b.userId,
      (event) => {
        if (event.type !== "message") return;
        // Persist-before-broadcast: by the time anyone hears of it, it's in the database.
        void getDb()
          .message.count({ where: { id: event.message.id } })
          .then((n) => seenInDb.push(n === 1));
        bEvents.push(event);
      },
      () => {},
    );
    const clientId = randomUUID();
    const message = await sent(a, conversationId, "live!", clientId);
    await vi.waitFor(() => expect(seenInDb).toEqual([true]));

    expect(aEvents).toEqual([{ type: "message", conversationId, message }]);
    expect(bEvents).toEqual([
      { type: "message", conversationId, message: { ...message, mine: false, clientId: null } },
    ]);
    expect(cEvents).toEqual([]);
    // A retry is not delivered again.
    await send(a, conversationId, { clientId, body: "live!" });
    expect(bEvents).toHaveLength(1);
  });

  it("sends typing to the other person only and read receipts to both sides", async () => {
    const [a, b, c] = [await person("a"), await person("b"), await person("c")];
    const { conversationId } = await conversationFor(a, b);
    const message = await sent(b, conversationId, "ping");
    const [aEvents, bEvents, cEvents] = [listen(a), listen(b), listen(c)];

    expect((await typing(a, conversationId, true)).status).toBe(200);
    expect((await typing(a, conversationId, "yes")).status).toBe(400);
    expect(bEvents).toEqual([{ type: "typing", conversationId, typing: true }]);
    expect(aEvents).toEqual([]);

    await read(a, conversationId, message.id);
    expect(bEvents.at(-1)).toEqual({
      type: "read",
      conversationId,
      readAt: message.createdAt,
      reader: "other",
    });
    // Phase 11 notification events share the stream; this test is about the messaging ones.
    const messagingEvents = (events: RealtimeEvent[]) =>
      events.filter((e) => "conversationId" in e);
    expect(messagingEvents(aEvents)).toEqual([
      { type: "read", conversationId, readAt: message.createdAt, reader: "me" },
    ]);
    // Phase 11: reading also read A's "new message" notification (A still has the unread match one).
    expect(aEvents.at(-1)).toEqual({ type: "notifications-read", unread: 1 });
    // Reading again changes nothing and tells nobody.
    await read(a, conversationId, message.id);
    expect(aEvents).toHaveLength(2);
    expect(cEvents).toEqual([]);
  });

  it("streams events to the signed-in user and cleans up when the client disconnects", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const controller = new AbortController();
    const r = await realtimeGet(
      new NextRequest(new URL("/api/realtime", ORIGIN), {
        headers: { cookie: `${COOKIE}=${a.cookie}` },
        signal: controller.signal,
      }),
      undefined,
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/event-stream");
    expect(r.headers.get("cache-control")).toContain("no-transform");
    expect(streamCount(a.userId)).toBe(1);

    const reader = r.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    const readUntil = async (needle: string) => {
      while (!text.includes(needle)) {
        const { value, done } = await reader.read();
        if (done) break;
        text += decoder.decode(value);
      }
    };
    await readUntil("event: ready");
    await sent(b, conversationId, "over the wire");
    await readUntil("over the wire");
    expect(text).toContain("event: message");
    expect(text).not.toContain(b.userId);

    controller.abort();
    await vi.waitFor(() => expect(streamCount(a.userId)).toBe(0));
  });

  it("keeps at most a few streams per user", async () => {
    const [a] = [await person("a")];
    const closed: number[] = [];
    for (let i = 0; i < 7; i += 1)
      subscribe(
        a.userId,
        () => {},
        () => closed.push(i),
      );
    expect(streamCount(a.userId)).toBe(5);
    expect(closed).toEqual([0, 1]);
  });

  it("re-checks the session behind a stream", async () => {
    const a = await person("a");
    const session = await getDb().session.findFirstOrThrow({ where: { userId: a.userId } });
    expect(await isSessionStillValid(session.id)).toBe(true);
    await getDb().user.update({ where: { id: a.userId }, data: { status: "SUSPENDED" } });
    expect(await isSessionStillValid(session.id)).toBe(false);
    await getDb().user.update({ where: { id: a.userId }, data: { status: "ACTIVE" } });
    expect(await isSessionStillValid(session.id)).toBe(true);
    // Past its expiry (checked with a later clock), the stream's session is no longer good.
    expect(await isSessionStillValid(session.id, new Date(session.expiresAt.getTime() + 1))).toBe(
      false,
    );
    await getDb().session.delete({ where: { id: session.id } }); // signed out
    expect(await isSessionStillValid(session.id)).toBe(false);
  });
});

/* ───────────────────────────── Database rules ───────────────────────────── */

describe("database constraints", () => {
  it("only lets the two participants write messages and read positions", async () => {
    const [a, b, outsider] = [await person("a"), await person("b"), await person("x")];
    const { conversationId } = await conversationFor(a, b);
    const db = getDb();
    await expect(
      db.message.create({
        data: { conversationId, senderUserId: outsider.userId, clientId: randomUUID(), body: "x" },
      }),
    ).rejects.toThrow();
    await expect(
      db.conversationRead.create({
        data: { conversationId, userId: outsider.userId, lastReadAt: new Date() },
      }),
    ).rejects.toThrow();
    await expect(
      db.message.create({
        data: { conversationId, senderUserId: a.userId, clientId: randomUUID(), body: "   " },
      }),
    ).rejects.toThrow();
    const matchId = (await db.conversation.findUniqueOrThrow({ where: { id: conversationId } }))
      .matchId;
    await expect(db.conversation.create({ data: { matchId } })).rejects.toThrow();
    expect(await db.message.count()).toBe(0);
  });

  it("deletes a person's messages and conversations with their account", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    await sent(a, conversationId, "bye");
    await getDb().user.delete({ where: { id: a.userId } });
    expect(await getDb().message.count()).toBe(0);
    expect(await getDb().conversation.count()).toBe(0);
  });
});
