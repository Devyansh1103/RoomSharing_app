import { createDecipheriv, createECDH, hkdfSync, randomUUID, type ECDH } from "node:crypto";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as messagesPost } from "@/app/api/conversations/[conversationId]/messages/route";
import { POST as convReadPost } from "@/app/api/conversations/[conversationId]/read/route";
import { POST as actionPost } from "@/app/api/discovery/roommates/[profileId]/action/route";
import { POST as housingPost } from "@/app/api/housing-preferences/route";
import { POST as acceptPost } from "@/app/api/inquiries/[inquiryId]/accept/route";
import { POST as closePost } from "@/app/api/inquiries/[inquiryId]/close/route";
import { POST as declinePost } from "@/app/api/inquiries/[inquiryId]/decline/route";
import { POST as viewPost } from "@/app/api/inquiries/[inquiryId]/view/route";
import { POST as withdrawPost } from "@/app/api/inquiries/[inquiryId]/withdraw/route";
import { POST as lifestylePost } from "@/app/api/lifestyle/route";
import { POST as inquiryCreatePost } from "@/app/api/listings/[listingId]/inquiries/route";
import { POST as photoPost } from "@/app/api/listings/[listingId]/photos/route";
import { POST as submitPost } from "@/app/api/listings/[listingId]/submit/route";
import { POST as createListingPost } from "@/app/api/listings/route";
import { POST as startPost } from "@/app/api/matches/[matchId]/conversation/route";
import { POST as unmatchPost } from "@/app/api/matches/[matchId]/unmatch/route";
import { POST as readOnePost } from "@/app/api/notifications/[notificationId]/read/route";
import { GET as prefsGet, PATCH as prefsPatch } from "@/app/api/notifications/preferences/route";
import { POST as pushCheckPost } from "@/app/api/notifications/push-subscriptions/check/route";
import {
  DELETE as pushDelete,
  POST as pushPost,
} from "@/app/api/notifications/push-subscriptions/route";
import { POST as readAllPost } from "@/app/api/notifications/read-all/route";
import { GET as listGet } from "@/app/api/notifications/route";
import { GET as unreadGet } from "@/app/api/notifications/unread-count/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { addDays, todayInMarket } from "@/lib/housing/values";
import type { RealtimeEvent } from "@/lib/messaging/types";
import type {
  NotificationItem,
  NotificationPage,
  NotificationSettingsView,
} from "@/lib/notifications/types";
import { getDb } from "@/server/db";
import { approveListing, rejectListing } from "@/server/listings/moderation";
import { MAX_ATTEMPTS, processDueDeliveries } from "@/server/notifications/delivery";
import { setEmailTransportForTests, type EmailMessage } from "@/server/notifications/email";
import { setVapidConfigForTests } from "@/server/notifications/push";
import { createNotifications } from "@/server/notifications/service";
import { resetBusForTests, subscribe } from "@/server/realtime/bus";
import { apiRequest, json, newSignedInUser, ORIGIN, setupTestDatabase } from "./helpers";

setupTestDatabase();
afterEach(() => {
  resetBusForTests();
  setEmailTransportForTests(undefined);
  setVapidConfigForTests(undefined);
});

/* ───────────────────────────── Setup helpers ───────────────────────────── */

type Person = { cookie: string; userId: string; profileId: string; name: string };

/** A member with a profile; `matchable` also gives them the preferences discovery needs. */
async function person(tag: string, matchable = true): Promise<Person> {
  const user = await newSignedInUser(tag);
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: {
        displayName: `Name ${tag}`,
        occupationCategory: "WORKING_PROFESSIONAL",
        occupationTitle: `Title ${tag}`,
        bio: `Bio of ${tag}`,
        interests: ["reading"],
        visibility: "DISCOVERABLE",
      },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const profileId = ((await json(r)).profile as { id: string }).id;
  if (matchable) {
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
  }
  return { ...user, profileId, name: `Name ${tag}` };
}

const like = async (who: Person, other: Person, action: "LIKE" | "PASS" = "LIKE") => {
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

/** a likes first, b completes the match. */
async function matched(a: Person, b: Person): Promise<string> {
  expect(await like(a, b)).toBeNull();
  const match = await like(b, a);
  expect(match).not.toBeNull();
  return match!.id;
}

const matchCtx = (matchId: string) => ({ params: Promise.resolve({ matchId }) });
const convCtx = (conversationId: string) => ({ params: Promise.resolve({ conversationId }) });
const listingCtx = (listingId: string) => ({ params: Promise.resolve({ listingId }) });
const inquiryCtx = (inquiryId: string) => ({ params: Promise.resolve({ inquiryId }) });
const notifCtx = (notificationId: string) => ({ params: Promise.resolve({ notificationId }) });

async function conversationFor(a: Person, b: Person) {
  const matchId = await matched(a, b);
  const r = await startPost(
    apiRequest(`/api/matches/${matchId}/conversation`, { method: "POST", cookie: a.cookie }),
    matchCtx(matchId),
  );
  expect(r.status).toBe(201);
  return { matchId, conversationId: (await json(r)).conversationId as string };
}

async function sendMessage(who: Person, conversationId: string, body: string) {
  const r = await messagesPost(
    apiRequest(`/api/conversations/${conversationId}/messages`, {
      body: { clientId: randomUUID(), body },
      cookie: who.cookie,
    }),
    convCtx(conversationId),
  );
  expect(r.status).toBe(201);
  return (await json(r)).message as { id: string; createdAt: string };
}

const readConversation = (who: Person, conversationId: string, messageId: string) =>
  convReadPost(
    apiRequest(`/api/conversations/${conversationId}/read`, {
      body: { messageId },
      cookie: who.cookie,
    }),
    convCtx(conversationId),
  );

const LISTING = {
  providerRole: "OWNER",
  title: "Sunny room by the lake",
  description:
    "A quiet, sunny room with a wardrobe and a desk. Calm flatmates, good light, five minutes to the bus stop.",
  region: "karnataka",
  city: "Bengaluru",
  locality: "Koramangala",
  landmark: "Near the park",
  rentMinor: 1_500_000,
  rentBasis: "PER_PERSON",
  depositMinor: 3_000_000,
  maintenance: "INCLUDED",
  utilities: "SEPARATE",
  propertyType: "APARTMENT",
  furnishing: "FURNISHED",
  bedrooms: 3,
  bathrooms: 2,
  floor: 2,
  maxOccupants: 3,
  currentOccupants: 2,
  availableRooms: 1,
  amenities: ["WIFI"],
  suitableFor: ["WORKING_PROFESSIONALS"],
  rules: { smoking: "OUTSIDE_ONLY" },
  availability: "FROM_DATE",
  availableFrom: addDays(todayInMarket(), 20),
  minimumStayMonths: 6,
  leaseDuration: "M6_12",
  noticePeriodDays: 30,
};

let image: Buffer | undefined;

/** A listing submitted for review (not yet approved). */
async function submittedListing(host: Person) {
  const r = await createListingPost(
    apiRequest("/api/listings", {
      body: { details: { listingType: "PRIVATE_ROOM", ...LISTING } },
      cookie: host.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const id = ((await json(r)).listing as { id: string }).id;
  image ??= await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 90, g: 140, b: 120 } },
  })
    .jpeg()
    .toBuffer();
  const up = await photoPost(
    apiRequest(`/api/listings/${id}/photos?category=BEDROOM`, {
      method: "POST",
      rawBody: image,
      cookie: host.cookie,
      headers: { "content-type": "image/jpeg" },
    }),
    listingCtx(id),
  );
  expect(up.status).toBe(201);
  const submitted = await submitPost(
    apiRequest(`/api/listings/${id}/submit`, {
      body: { confirmAuthority: true },
      cookie: host.cookie,
    }),
    listingCtx(id),
  );
  expect(submitted.status).toBe(200);
  return id;
}

async function activeListing(host: Person) {
  const id = await submittedListing(host);
  expect(await approveListing(id)).toEqual({ ok: true });
  return id;
}

async function inquire(seeker: Person, listingId: string, message?: string) {
  const r = await inquiryCreatePost(
    apiRequest(`/api/listings/${listingId}/inquiries`, {
      body: message ? { message } : {},
      cookie: seeker.cookie,
    }),
    listingCtx(listingId),
  );
  expect(r.status).toBe(201);
  return ((await json(r)).inquiry as { id: string }).id;
}

const INQUIRY_ROUTES = {
  view: viewPost,
  accept: acceptPost,
  decline: declinePost,
  withdraw: withdrawPost,
  close: closePost,
};
async function inquiryAction(who: Person, inquiryId: string, action: keyof typeof INQUIRY_ROUTES) {
  const r = await INQUIRY_ROUTES[action](
    apiRequest(`/api/inquiries/${inquiryId}/${action}`, { method: "POST", cookie: who.cookie }),
    inquiryCtx(inquiryId),
  );
  expect(r.status).toBe(200);
}

/* Notification API wrappers */

const list = (who: { cookie?: string }, query = "") =>
  listGet(apiRequest(`/api/notifications${query}`, { cookie: who.cookie }), undefined);

async function feed(who: Person): Promise<NotificationItem[]> {
  const r = await list(who, "?limit=50");
  expect(r.status).toBe(200);
  return ((await json(r)) as unknown as NotificationPage).notifications;
}

const unread = async (who: Person) => {
  const r = await unreadGet(
    apiRequest("/api/notifications/unread-count", { cookie: who.cookie }),
    undefined,
  );
  expect(r.status).toBe(200);
  return (await json(r)).unread as number;
};

const readOne = (who: { cookie?: string }, id: string, headers?: Record<string, string>) =>
  readOnePost(
    apiRequest(`/api/notifications/${id}/read`, { method: "POST", cookie: who.cookie, headers }),
    notifCtx(id),
  );

const readAll = (who: { cookie?: string }, headers?: Record<string, string>) =>
  readAllPost(
    apiRequest("/api/notifications/read-all", { method: "POST", cookie: who.cookie, headers }),
    undefined,
  );

const patchPrefs = (who: { cookie?: string }, body: unknown) =>
  prefsPatch(
    apiRequest("/api/notifications/preferences", { method: "PATCH", body, cookie: who.cookie }),
    undefined,
  );

/** Phase 12: email can only be turned on for a confirmed address. */
const emailOn = async (who: Person) => {
  await getDb().user.update({ where: { id: who.userId }, data: { emailVerifiedAt: new Date() } });
  return patchPrefs(who, { email: true });
};

const ofType = (items: NotificationItem[], type: NotificationItem["type"]) =>
  items.filter((n) => n.type === type);

function listen(who: Person) {
  const events: RealtimeEvent[] = [];
  subscribe(
    who.userId,
    (event) => events.push(event),
    () => {},
  );
  return events;
}

/* Push helpers */

function vapidKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString("base64url"),
    // Left-pad to 32 bytes: the scalar can have leading zero bytes.
    privateKey: Buffer.concat([
      Buffer.alloc(32 - ecdh.getPrivateKey().length),
      ecdh.getPrivateKey(),
    ]).toString("base64url"),
    subject: "mailto:ops@example.com",
  };
}

function browserSubscription(endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`) {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = Buffer.from(randomUUID().replaceAll("-", "").slice(0, 32), "hex");
  return {
    ua,
    auth,
    json: {
      endpoint,
      expirationTime: null,
      keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") },
    },
  };
}

/** The browser's side of RFC 8291, written out independently, to read what was pushed. */
function decryptPush(body: Uint8Array, ua: ECDH, auth: Buffer): string {
  const data = Buffer.from(body);
  const salt = data.subarray(0, 16);
  const idlen = data[20]!;
  const asPublic = data.subarray(21, 21 + idlen);
  const ciphertext = data.subarray(21 + idlen);
  const secret = ua.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", secret, auth, keyInfo, 32));
  const cek = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16),
  );
  const nonce = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12),
  );
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(-16));
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]);
  return plain.subarray(0, plain.lastIndexOf(2)).toString("utf8");
}

const registerPush = (who: Person, body: unknown) =>
  pushPost(
    apiRequest("/api/notifications/push-subscriptions", { body, cookie: who.cookie }),
    undefined,
  );

const deliveriesOf = (notificationId: string) =>
  getDb().notificationDelivery.findMany({ where: { notificationId }, orderBy: { channel: "asc" } });

/* ───────────────────────────── Matches ───────────────────────────── */

describe("match notifications", () => {
  it("a one-sided like notifies nobody; a mutual like notifies both, the first liker unread", async () => {
    const [a, b] = [await person("a"), await person("b")];
    expect(await like(a, b)).toBeNull();
    expect(await feed(a)).toEqual([]);
    expect(await feed(b)).toEqual([]);

    const match = await like(b, a);
    const [aFeed, bFeed] = [await feed(a), await feed(b)];
    expect(aFeed).toHaveLength(1);
    expect(aFeed[0]).toMatchObject({
      type: "MATCH_CREATED",
      category: "matches",
      title: "You matched with Name b",
      href: `/matches/${match!.id}`,
      read: false,
      count: 1,
      avatar: { name: "Name b", photoUrl: null },
    });
    // b completed the match and is looking at the "It's a match" dialog: history only.
    expect(bFeed).toHaveLength(1);
    expect(bFeed[0]).toMatchObject({
      type: "MATCH_CREATED",
      title: "You matched with Name a",
      read: true,
    });
    expect(await unread(a)).toBe(1);
    expect(await unread(b)).toBe(0);

    // Liking again changes nothing.
    await like(b, a);
    await like(a, b);
    expect(await feed(a)).toHaveLength(1);
  });

  it("an unmatch tells nobody; a later re-match is news again", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const matchId = await matched(a, b);
    const r = await unmatchPost(
      apiRequest(`/api/matches/${matchId}/unmatch`, { method: "POST", cookie: b.cookie }),
      matchCtx(matchId),
    );
    expect(r.status).toBe(200);
    const after = await feed(a);
    expect(after).toHaveLength(1);
    // The match has ended: the notification no longer leads anywhere.
    expect(after[0]).toMatchObject({ href: null, body: "This match has ended." });

    // b undoes the pass the unmatch left, and both like again.
    await getDb().roommateDiscoveryAction.deleteMany({ where: { actorUserId: b.userId } });
    expect(await like(b, a)).not.toBeNull();
    const again = ofType(await feed(a), "MATCH_CREATED");
    expect(again).toHaveLength(2);
    expect(again[0]!.href).toBe(`/matches/${matchId}`);
  });

  it("shows a hidden person as 'a member', with no name or photo", async () => {
    const [a, b] = [await person("a"), await person("b")];
    await matched(a, b);
    await getDb().profile.update({ where: { id: b.profileId }, data: { visibility: "HIDDEN" } });
    const [item] = await feed(a);
    expect(item).toMatchObject({ title: "You have a new roommate match", avatar: null });
    expect(JSON.stringify(item)).not.toContain("Name b");
  });
});

/* ───────────────────────────── Inquiries and listings ───────────────────────────── */

describe("inquiry and listing notifications", () => {
  it("notifies the owner of a new inquiry and the sender of the answer — never the actor", async () => {
    const host = await person("host", false);
    const seeker = await person("seeker", false);
    const listingId = await activeListing(host);
    // Approval itself notified the owner.
    expect(ofType(await feed(host), "LISTING_APPROVED")).toHaveLength(1);

    const inquiryId = await inquire(
      seeker,
      listingId,
      "Hello, I work nearby and keep things tidy.",
    );
    expect(await feed(seeker)).toEqual([]);
    const [received] = ofType(await feed(host), "INQUIRY_RECEIVED");
    expect(received).toMatchObject({
      title: "New inquiry about “Sunny room by the lake”",
      body: "Name seeker asked about your room.",
      href: `/inquiries/${inquiryId}`,
      read: false,
      avatar: { name: "Name seeker" },
    });
    // The introduction itself is never in a notification.
    expect(JSON.stringify(await feed(host))).not.toContain("tidy");

    // Opening the inquiry (mark viewed) reads the owner's notification, and tells the sender nothing.
    await inquiryAction(host, inquiryId, "view");
    expect(ofType(await feed(host), "INQUIRY_RECEIVED")[0]!.read).toBe(true);
    expect(await feed(seeker)).toEqual([]);

    await inquiryAction(host, inquiryId, "accept");
    const [accepted] = await feed(seeker);
    expect(accepted).toMatchObject({
      type: "INQUIRY_ACCEPTED",
      title: "Your inquiry about “Sunny room by the lake” was accepted",
      href: `/inquiries/${inquiryId}`,
      avatar: null,
    });
    expect(ofType(await feed(host), "INQUIRY_ACCEPTED")).toEqual([]);

    await inquiryAction(host, inquiryId, "close");
    expect(ofType(await feed(seeker), "INQUIRY_CLOSED")).toHaveLength(1);
  });

  it("decline goes to the sender; withdraw goes to the owner", async () => {
    const host = await person("host", false);
    const [s1, s2] = [await person("s1", false), await person("s2", false)];
    const listingId = await activeListing(host);
    const i1 = await inquire(s1, listingId);
    const i2 = await inquire(s2, listingId);
    await inquiryAction(host, i1, "decline");
    expect((await feed(s1)).map((n) => n.type)).toEqual(["INQUIRY_DECLINED"]);
    await inquiryAction(s2, i2, "withdraw");
    expect(ofType(await feed(host), "INQUIRY_WITHDRAWN")).toMatchObject([
      { body: "Name s2 is no longer asking about this room.", href: `/inquiries/${i2}` },
    ]);
    expect(ofType(await feed(s2), "INQUIRY_WITHDRAWN")).toEqual([]);
  });

  it("tells the owner about approval and rejection, without the rejection reason", async () => {
    const host = await person("host", false);
    const id = await submittedListing(host);
    expect(await rejectListing(id, "Photos show a different flat")).toEqual({ ok: true });
    const [rejected] = await feed(host);
    expect(rejected).toMatchObject({
      type: "LISTING_REJECTED",
      title: "Your listing needs changes",
      href: `/listings/${id}`,
    });
    expect(JSON.stringify(rejected)).not.toContain("different flat");
  });
});

/* ───────────────────────────── Messages ───────────────────────────── */

describe("message notifications", () => {
  it("one unread notification per conversation for the recipient only, without message text", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    await sendMessage(b, conversationId, "secret plan one");
    await sendMessage(b, conversationId, "secret plan two");
    const last = await sendMessage(b, conversationId, "secret plan three");

    const messages = ofType(await feed(a), "NEW_MESSAGE");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      title: "3 new messages from Name b",
      count: 3,
      href: `/messages/${conversationId}`,
      read: false,
    });
    expect(ofType(await feed(b), "NEW_MESSAGE")).toEqual([]);
    expect(JSON.stringify(await feed(a))).not.toContain("secret");

    // Reading the conversation reads the notification; the next message starts a new one.
    expect((await readConversation(a, conversationId, last.id)).status).toBe(200);
    expect(ofType(await feed(a), "NEW_MESSAGE")[0]!.read).toBe(true);
    await sendMessage(b, conversationId, "secret plan four");
    const after = ofType(await feed(a), "NEW_MESSAGE");
    expect(after.map((n) => [n.read, n.count])).toEqual([
      [false, 1],
      [true, 3],
    ]);

    // Replying counts as having read it.
    await sendMessage(a, conversationId, "got it");
    expect(ofType(await feed(a), "NEW_MESSAGE").every((n) => n.read)).toBe(true);
  });

  it("reading only up to an older message keeps it unread", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const first = await sendMessage(b, conversationId, "one");
    await sendMessage(b, conversationId, "two");
    await readConversation(a, conversationId, first.id);
    expect(ofType(await feed(a), "NEW_MESSAGE")[0]!.read).toBe(false);
  });
});

/* ───────────────────────────── API ───────────────────────────── */

describe("notification API", () => {
  it("needs a session", async () => {
    expect((await list({})).status).toBe(401);
    expect((await readAll({})).status).toBe(401);
    expect((await readOne({}, randomUUID())).status).toBe(401);
    expect((await unreadGet(apiRequest("/api/notifications/unread-count"), undefined)).status).toBe(
      401,
    );
    expect((await prefsGet(apiRequest("/api/notifications/preferences"), undefined)).status).toBe(
      401,
    );
  });

  it("pages newest first without overlap, and rejects bad paging input", async () => {
    const host = await person("host", false);
    const listingId = await activeListing(host);
    const base = Date.now();
    await getDb().$transaction((tx) =>
      createNotifications(
        tx,
        Array.from({ length: 24 }, (_, i) => ({
          userId: host.userId,
          type: "LISTING_APPROVED" as const,
          target: { listingId },
          dedupeKey: `test:${i}`,
          at: new Date(base + i * 1000),
        })),
      ),
    );
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r = await list(host, `?limit=10${cursor ? `&cursor=${cursor}` : ""}`);
      expect(r.status).toBe(200);
      const page = (await json(r)) as unknown as NotificationPage;
      expect(page.unread).toBe(25);
      seen.push(...page.notifications.map((n) => n.createdAt));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(25);
    expect([...seen].sort().reverse()).toEqual(seen);

    expect((await list(host, "?cursor=garbage")).status).toBe(400);
    expect((await list(host, "?limit=0")).status).toBe(400);
    expect((await list(host, "?limit=51")).status).toBe(400);
  });

  it("marks one read (returning where it leads) and all read; counts stay right", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const matchId = await matched(a, b);
    const { conversationId } = await (async () => {
      const r = await startPost(
        apiRequest(`/api/matches/${matchId}/conversation`, { method: "POST", cookie: a.cookie }),
        matchCtx(matchId),
      );
      return { conversationId: (await json(r)).conversationId as string };
    })();
    await sendMessage(b, conversationId, "hi");
    expect(await unread(a)).toBe(2);

    const [newest] = await feed(a);
    const r = await readOne(a, newest!.id);
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body).toMatchObject({ changed: true, unread: 1 });
    expect((body.notification as NotificationItem).href).toBe(`/messages/${conversationId}`);
    // Again: nothing changes.
    expect(await json(await readOne(a, newest!.id))).toMatchObject({ changed: false, unread: 1 });

    const all = await readAll(a);
    expect(await json(all)).toEqual({ changed: 1, unread: 0 });
    expect(await unread(a)).toBe(0);
  });

  it("never lets anyone read or mark another person's notification", async () => {
    const [a, b, c] = [await person("a"), await person("b"), await person("c")];
    await matched(a, b);
    const [mine] = await feed(a);
    const r = await readOne(c, mine!.id);
    expect(r.status).toBe(404);
    expect((await json(r)).error).toMatchObject({ code: "NOTIFICATION_NOT_FOUND" });
    expect((await readOne(c, "not-a-uuid")).status).toBe(404);
    expect((await readOne(c, randomUUID())).status).toBe(404);
    // c's "mark all" touches only c's.
    await readAll(c);
    expect(await unread(a)).toBe(1);
    expect(await feed(c)).toEqual([]);
  });

  it("refuses cross-site writes", async () => {
    const a = await person("a", false);
    const evil = { origin: "https://evil.example" };
    expect((await readAll(a, evil)).status).toBe(403);
    expect((await readOne(a, randomUUID(), evil)).status).toBe(403);
    const r = await prefsPatch(
      apiRequest("/api/notifications/preferences", {
        method: "PATCH",
        body: { matches: false },
        cookie: a.cookie,
        headers: evil,
      }),
      undefined,
    );
    expect(r.status).toBe(403);
    expect(ORIGIN).toBe("http://localhost:3000");
  });

  it("pushes new notifications live to the recipient's streams only", async () => {
    const [a, b, c] = [await person("a"), await person("b"), await person("c")];
    const [aEvents, bEvents, cEvents] = [listen(a), listen(b), listen(c)];
    await matched(a, b);
    const notification = aEvents.find((e) => e.type === "notification");
    expect(notification).toMatchObject({
      type: "notification",
      unread: 1,
      notification: { type: "MATCH_CREATED", title: "You matched with Name b", read: false },
    });
    // b's own copy (already read) is announced too, so an open list shows it; c hears nothing.
    expect(bEvents.filter((e) => e.type === "notification")).toHaveLength(1);
    expect(cEvents).toEqual([]);

    await readAll(a);
    expect(aEvents.at(-1)).toEqual({ type: "notifications-read", unread: 0 });
  });

  it("returns no private data", async () => {
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    await sendMessage(b, conversationId, "my number is in here");
    const text = JSON.stringify(await json(await list(a)));
    for (const secret of [
      "b@example.com",
      "Person b",
      b.userId,
      a.userId,
      "my number",
      "dedupe",
      "Bio of b",
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});

/* ───────────────────────────── Preferences ───────────────────────────── */

describe("preferences", () => {
  it("has documented defaults and saves partial changes", async () => {
    const a = await person("a", false);
    const r = await prefsGet(
      apiRequest("/api/notifications/preferences", { cookie: a.cookie }),
      undefined,
    );
    expect(r.status).toBe(200);
    expect(await json(r)).toEqual({
      preferences: { matches: true, messages: true, inquiries: true, listings: true, email: false },
      email: { available: false, verified: false },
      push: { available: false, publicKey: null, devices: 0 },
    });
    const p = await patchPrefs(a, { messages: false });
    expect(p.status).toBe(200);
    expect(((await json(p)) as unknown as NotificationSettingsView).preferences).toEqual({
      matches: true,
      messages: false,
      inquiries: true,
      listings: true,
      email: false,
    });
  });

  it("validates the body", async () => {
    const a = await person("a", false);
    expect((await patchPrefs(a, {})).status).toBe(400);
    expect((await patchPrefs(a, { matches: "yes" })).status).toBe(400);
    expect((await patchPrefs(a, { userId: randomUUID(), matches: false })).status).toBe(400);
  });

  it("can't turn email on without an email provider", async () => {
    const a = await person("a", false);
    const r = await patchPrefs(a, { email: true });
    expect(r.status).toBe(409);
    expect((await json(r)).error).toMatchObject({ code: "EMAIL_UNAVAILABLE" });
    expect((await patchPrefs(a, { email: false })).status).toBe(200);
  });

  it("a topic that's off creates no notification at all", async () => {
    const [a, b] = [await person("a"), await person("b")];
    expect((await patchPrefs(a, { matches: false, messages: false })).status).toBe(200);
    const { conversationId } = await conversationFor(a, b);
    await sendMessage(b, conversationId, "hello");
    expect(await feed(a)).toEqual([]);
    expect(await getDb().notification.count({ where: { userId: a.userId } })).toBe(0);
  });
});

/* ───────────────────────────── Delivery: email ───────────────────────────── */

function captureEmail(result: "ok" | "retry" | "fail" = "ok") {
  const sent: EmailMessage[] = [];
  setEmailTransportForTests({
    name: "test",
    async send(message) {
      sent.push(message);
      if (result === "retry") return { ok: false, retry: true, code: "provider-unavailable" };
      if (result === "fail") return { ok: false, retry: false, code: "provider-rejected" };
      return { ok: true, providerMessageId: `test-${sent.length}` };
    },
  });
  return sent;
}

describe("email delivery", () => {
  it("queues an email copy only when email is on, and sends a generic one", async () => {
    const sent = captureEmail();
    const host = await person("host", false);
    const seeker = await person("seeker", false);
    const listingId = await activeListing(host);
    // Email off (default): nothing queued for the approval.
    expect(await getDb().notificationDelivery.count()).toBe(0);

    expect((await emailOn(host)).status).toBe(200);
    await inquire(seeker, listingId, "I keep a tidy kitchen.");
    const [received] = ofType(await feed(host), "INQUIRY_RECEIVED");
    const deliveries = await deliveriesOf(received!.id);
    expect(deliveries.map((d) => [d.channel, d.status])).toEqual([["EMAIL", "PENDING"]]);

    const summary = await processDueDeliveries();
    expect(summary).toMatchObject({ claimed: 1, sent: 1 });
    expect(sent).toHaveLength(1);
    const mail = sent[0]!;
    expect(mail.to).toBe("host@example.com");
    expect(mail.subject).toBe("You received a new inquiry for your listing");
    expect(mail.text).toContain(`http://localhost:3000/notifications/${received!.id}`);
    expect(mail.text).toContain("/settings#notifications");
    for (const secret of ["Name seeker", "Sunny room", "tidy", "seeker@example.com"]) {
      expect(mail.text + mail.subject).not.toContain(secret);
    }
    expect(mail.idempotencyKey).toBe(deliveries[0]!.id);
    const [done] = await deliveriesOf(received!.id);
    expect(done).toMatchObject({ status: "SENT", attempts: 1, providerMessageId: "test-1" });
    // Nothing left to do: a second pass sends nothing more.
    expect((await processDueDeliveries()).claimed).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it("skips safely when the provider is missing, and never touches the notification", async () => {
    captureEmail();
    const host = await person("host", false);
    expect((await emailOn(host)).status).toBe(200);
    await activeListing(host);
    const [approved] = await feed(host);
    const summary = await processDueDeliveries({ email: null });
    expect(summary).toMatchObject({ claimed: 1, skipped: 1 });
    expect((await deliveriesOf(approved!.id))[0]).toMatchObject({
      status: "SKIPPED",
      failureCode: "email-not-configured",
    });
    expect((await feed(host))[0]).toMatchObject({ id: approved!.id, read: false });
  });

  it("retries temporary failures with backoff, then gives up — the notification stays", async () => {
    const sent = captureEmail("retry");
    const host = await person("host", false);
    expect((await emailOn(host)).status).toBe(200);
    await activeListing(host);
    const [approved] = await feed(host);
    let now = Date.now();
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const summary = await processDueDeliveries({ now: () => new Date(now) });
      expect(summary.claimed).toBe(1);
      const [d] = await deliveriesOf(approved!.id);
      expect(d!.attempts).toBe(attempt);
      if (attempt < MAX_ATTEMPTS) {
        expect(d).toMatchObject({ status: "PENDING", failureCode: "provider-unavailable" });
        // Not due again straight away.
        expect((await processDueDeliveries({ now: () => new Date(now + 1000) })).claimed).toBe(0);
        now = d!.nextAttemptAt.getTime();
      } else {
        expect(d).toMatchObject({ status: "FAILED", failureCode: "provider-unavailable" });
      }
    }
    expect(sent).toHaveLength(MAX_ATTEMPTS);
    expect(await feed(host)).toHaveLength(1);
  });

  it("waits before emailing about messages, and skips it if they were read meanwhile", async () => {
    const sent = captureEmail();
    const [a, b] = [await person("a"), await person("b")];
    expect((await emailOn(a)).status).toBe(200);
    const { conversationId } = await conversationFor(a, b);
    // a's match email goes out now; clear it.
    await processDueDeliveries();
    sent.length = 0;
    const message = await sendMessage(b, conversationId, "hi there");
    expect((await processDueDeliveries()).claimed).toBe(0);
    await readConversation(a, conversationId, message.id);
    const later = await processDueDeliveries({ now: () => new Date(Date.now() + 16 * 60_000) });
    expect(later).toMatchObject({ claimed: 1, skipped: 1 });
    expect(sent).toEqual([]);
  });

  it("skips copies after the topic or email is turned off", async () => {
    captureEmail();
    const host = await person("host", false);
    expect((await emailOn(host)).status).toBe(200);
    await activeListing(host);
    expect((await patchPrefs(host, { email: false })).status).toBe(200);
    expect(await processDueDeliveries()).toMatchObject({ claimed: 1, skipped: 1 });
    const [d] = await getDb().notificationDelivery.findMany();
    expect(d).toMatchObject({ status: "SKIPPED", failureCode: "preference-off" });
  });
});

/* ───────────────────────────── Delivery: push ───────────────────────────── */

describe("browser push", () => {
  it("can't register without VAPID keys", async () => {
    const a = await person("a", false);
    const r = await registerPush(a, browserSubscription().json);
    expect(r.status).toBe(409);
    expect((await json(r)).error).toMatchObject({ code: "PUSH_UNAVAILABLE" });
  });

  it("accepts known push services only, and well-formed keys", async () => {
    setVapidConfigForTests(vapidKeys());
    const a = await person("a", false);
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://evil.example/push",
      "https://fcm.googleapis.com.evil.example/x",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/x",
      "https://wns2.notify.windows.com:8443/w/x",
    ]) {
      const r = await registerPush(a, browserSubscription(endpoint).json);
      expect(r.status, endpoint).toBe(400);
    }
    const good = browserSubscription().json;
    expect((await registerPush(a, { ...good, keys: { ...good.keys, auth: "short" } })).status).toBe(
      400,
    );
    expect((await registerPush(a, { ...good, userId: randomUUID() })).status).toBe(400);
    expect(await getDb().pushSubscription.count()).toBe(0);
  });

  it("registers a browser without echoing its keys, and only its owner can remove or see it", async () => {
    const vapid = vapidKeys();
    setVapidConfigForTests(vapid);
    const [a, b] = [await person("a", false), await person("b", false)];
    const sub = browserSubscription().json;
    const r = await registerPush(a, sub);
    expect(r.status).toBe(201);
    const body = JSON.stringify(await json(r));
    expect(body).toBe('{"devices":1}');
    expect((await registerPush(a, sub)).status).toBe(200);

    const settings = await json(
      await prefsGet(apiRequest("/api/notifications/preferences", { cookie: a.cookie }), undefined),
    );
    expect(settings.push).toEqual({ available: true, publicKey: vapid.publicKey, devices: 1 });
    expect(JSON.stringify(settings)).not.toContain(sub.endpoint);

    const check = async (who: Person) =>
      (
        await json(
          await pushCheckPost(
            apiRequest("/api/notifications/push-subscriptions/check", {
              body: { endpoint: sub.endpoint },
              cookie: who.cookie,
            }),
            undefined,
          ),
        )
      ).registered;
    expect(await check(a)).toBe(true);
    expect(await check(b)).toBe(false);

    const del = await pushDelete(
      apiRequest("/api/notifications/push-subscriptions", {
        method: "DELETE",
        body: { endpoint: sub.endpoint },
        cookie: b.cookie,
      }),
      undefined,
    );
    expect(await json(del)).toEqual({ removed: 0, devices: 0 });
    expect(await getDb().pushSubscription.count({ where: { userId: a.userId } })).toBe(1);
  });

  it("signing out stops push to that browser", async () => {
    setVapidConfigForTests(vapidKeys());
    const a = await person("a", false);
    expect((await registerPush(a, browserSubscription().json)).status).toBe(201);
    await logoutPost(
      apiRequest("/api/auth/logout", { method: "POST", cookie: a.cookie }),
      undefined,
    );
    expect(await getDb().pushSubscription.count()).toBe(0);
  });

  it("sends an encrypted, generic push; forgets a browser that's gone; keeps the notification", async () => {
    const vapid = vapidKeys();
    setVapidConfigForTests(vapid);
    const [a, b] = [await person("a"), await person("b")];
    const browser = browserSubscription();
    expect((await registerPush(a, browser.json)).status).toBe(201);
    await matched(a, b);
    const [match] = await feed(a);
    expect((await deliveriesOf(match!.id)).map((d) => d.channel)).toEqual(["PUSH"]);

    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init! });
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    expect(await processDueDeliveries({ fetchImpl })).toMatchObject({ claimed: 1, sent: 1 });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url).toBe(browser.json.endpoint);
    expect(init.redirect).toBe("error");
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers.Authorization).toMatch(
      new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${vapid.publicKey}$`),
    );
    expect(headers.Topic).toBe(match!.id.replaceAll("-", ""));
    const payload = JSON.parse(decryptPush(init.body as Uint8Array, browser.ua, browser.auth));
    expect(payload).toEqual({
      title: "You have a new roommate match",
      body: "You both said you're interested. Open the app to see who it is.",
      url: `/notifications/${match!.id}`,
      tag: match!.id,
    });
    expect(JSON.stringify(payload)).not.toContain("Name b");

    // Next time the push service says the subscription is gone: the browser is forgotten.
    const c = await person("c");
    await matched(a, c);
    const gone = vi.fn(async () => new Response(null, { status: 410 })) as unknown as typeof fetch;
    expect(await processDueDeliveries({ fetchImpl: gone })).toMatchObject({
      claimed: 1,
      failed: 1,
    });
    expect(await getDb().pushSubscription.count()).toBe(0);
    expect(ofType(await feed(a), "MATCH_CREATED")).toHaveLength(2);
  });

  it("retries when the push service is down, and skips when there's no browser left", async () => {
    setVapidConfigForTests(vapidKeys());
    const [a, b] = [await person("a"), await person("b")];
    expect((await registerPush(a, browserSubscription().json)).status).toBe(201);
    await matched(a, b);
    const down = vi.fn(async () => new Response(null, { status: 503 })) as unknown as typeof fetch;
    expect(await processDueDeliveries({ fetchImpl: down })).toMatchObject({ retrying: 1 });
    await getDb().pushSubscription.deleteMany();
    const later = await processDueDeliveries({ now: () => new Date(Date.now() + 2 * 60 * 60_000) });
    expect(later).toMatchObject({ claimed: 1, skipped: 1 });
    expect((await getDb().notificationDelivery.findFirst())!.failureCode).toBe("no-device");
  });
});

/* ───────────────────────────── Reliability and database rules ───────────────────────────── */

describe("reliability", () => {
  it("the same event twice creates one notification and one copy per channel", async () => {
    const host = await person("host", false);
    const listingId = await activeListing(host);
    const event = {
      userId: host.userId,
      type: "LISTING_APPROVED" as const,
      target: { listingId },
      dedupeKey: "same-event",
    };
    const first = await getDb().$transaction((tx) => createNotifications(tx, [event]));
    const second = await getDb().$transaction((tx) => createNotifications(tx, [event]));
    expect(first).toHaveLength(1);
    expect(second).toEqual([]);
    expect(await getDb().notification.count({ where: { dedupeKey: "same-event" } })).toBe(1);
  });

  it("marks read even when created_at is ahead of this process's clock", async () => {
    // e.g. written by another instance, or by the database's own clock (the dev moderation script).
    const ahead = new Date(Date.now() + 6 * 60 * 60_000);
    const host = await person("host", false);
    const seeker = await person("seeker", false);
    const listingId = await activeListing(host);
    const [a, b] = [await person("a"), await person("b")];
    const { conversationId } = await conversationFor(a, b);
    const message = await sendMessage(b, conversationId, "hi");
    const inquiryId = await inquire(seeker, listingId);
    await getDb().notification.updateMany({
      where: { readAt: null },
      data: { createdAt: ahead, eventAt: ahead },
    });

    const [approved] = ofType(await feed(host), "LISTING_APPROVED");
    expect((await readOne(host, approved!.id)).status).toBe(200);
    expect((await readConversation(a, conversationId, message.id)).status).toBe(200);
    await inquiryAction(host, inquiryId, "view");
    expect((await readAll(a)).status).toBe(200);
    expect((await readAll(b)).status).toBe(200);

    const rows = await getDb().notification.findMany();
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      expect(row.readAt, row.type).not.toBeNull();
      expect(row.readAt!.getTime()).toBeGreaterThanOrEqual(row.createdAt.getTime());
    }
  });

  it("the database refuses a notification for someone it isn't about", async () => {
    const host = await person("host", false);
    const stranger = await person("stranger", false);
    const listingId = await activeListing(host);
    await expect(
      getDb().$transaction((tx) =>
        createNotifications(tx, [
          {
            userId: stranger.userId,
            type: "LISTING_APPROVED",
            target: { listingId },
            dedupeKey: "x",
          },
        ]),
      ),
    ).rejects.toThrow();
    await expect(
      getDb().notification.create({
        data: { userId: host.userId, type: "LISTING_APPROVED", dedupeKey: "y" },
      }),
    ).rejects.toThrow();
  });

  it("deleting what a notification is about deletes the notification", async () => {
    const host = await person("host", false);
    await activeListing(host);
    expect(await feed(host)).toHaveLength(1);
    await getDb().listing.deleteMany({ where: { ownerUserId: host.userId } });
    expect(await feed(host)).toEqual([]);
  });
});
