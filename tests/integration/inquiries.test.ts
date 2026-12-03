import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { POST as acceptPost } from "@/app/api/inquiries/[inquiryId]/accept/route";
import { POST as closePost } from "@/app/api/inquiries/[inquiryId]/close/route";
import { POST as declinePost } from "@/app/api/inquiries/[inquiryId]/decline/route";
import { GET as inquiryGet } from "@/app/api/inquiries/[inquiryId]/route";
import { POST as viewPost } from "@/app/api/inquiries/[inquiryId]/view/route";
import { POST as withdrawPost } from "@/app/api/inquiries/[inquiryId]/withdraw/route";
import { GET as receivedGet } from "@/app/api/inquiries/received/route";
import { GET as sentGet } from "@/app/api/inquiries/sent/route";
import { POST as inquiryCreatePost } from "@/app/api/listings/[listingId]/inquiries/route";
import { POST as pausePost } from "@/app/api/listings/[listingId]/pause/route";
import { POST as photoPost } from "@/app/api/listings/[listingId]/photos/route";
import { POST as submitPost } from "@/app/api/listings/[listingId]/submit/route";
import { POST as createListingPost } from "@/app/api/listings/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { addDays, todayInMarket } from "@/lib/housing/values";
import { INQUIRY_LIMITS } from "@/lib/inquiries/validation";
import { getDb } from "@/server/db";
import { inquiryStateFor } from "@/server/inquiries/service";
import { approveListing } from "@/server/listings/moderation";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();

/* ───────────────────────────── Setup helpers ───────────────────────────── */

type Person = { cookie: string; userId: string; profileId: string; email: string };

async function person(
  tag: string,
  options: { visibility?: "DISCOVERABLE" | "LIMITED" | "HIDDEN"; profile?: boolean } = {},
): Promise<Person> {
  const user = await newSignedInUser(tag);
  const email = `${tag}@example.com`;
  if (options.profile === false) return { ...user, profileId: "", email };
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: {
        displayName: `Name ${tag}`,
        occupationCategory: "WORKING_PROFESSIONAL",
        occupationTitle: "Designer",
        bio: `Bio of ${tag}`,
        interests: ["reading"],
        visibility: options.visibility ?? "DISCOVERABLE",
      },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  return { ...user, profileId: ((await json(r)).profile as { id: string }).id, email };
}

const COMPLETE = {
  providerRole: "OWNER",
  title: "Bright private room near the park",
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
  amenities: ["WIFI", "GEYSER"],
  suitableFor: ["WORKING_PROFESSIONALS"],
  rules: { smoking: "OUTSIDE_ONLY" },
  availability: "FROM_DATE",
  availableFrom: addDays(todayInMarket(), 20),
  minimumStayMonths: 6,
  leaseDuration: "M6_12",
  noticePeriodDays: 30,
};

let image: Buffer | undefined;
async function photo() {
  image ??= await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 90, g: 140, b: 120 } },
  })
    .jpeg()
    .toBuffer();
  return image;
}

const listingCtx = (listingId: string) => ({ params: Promise.resolve({ listingId }) });
const inquiryCtx = (inquiryId: string) => ({ params: Promise.resolve({ inquiryId }) });

/** An active listing owned by `host`, through the real API and moderation code. */
async function activeListing(host: Person, title = COMPLETE.title) {
  const r = await createListingPost(
    apiRequest("/api/listings", {
      body: { details: { listingType: "PRIVATE_ROOM", ...COMPLETE, title } },
      cookie: host.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const id = ((await json(r)).listing as { id: string }).id;
  const up = await photoPost(
    apiRequest(`/api/listings/${id}/photos?category=BEDROOM`, {
      method: "POST",
      rawBody: await photo(),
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
  expect(await approveListing(id)).toEqual({ ok: true });
  return id;
}

const ask = (
  cookie: string | undefined,
  listingId: string,
  body: unknown = {},
  headers?: Record<string, string>,
) =>
  inquiryCreatePost(
    apiRequest(`/api/listings/${listingId}/inquiries`, { body, cookie, headers }),
    listingCtx(listingId),
  );

const ROUTES = {
  view: viewPost,
  accept: acceptPost,
  decline: declinePost,
  withdraw: withdrawPost,
  close: closePost,
};
const act = (
  cookie: string | undefined,
  inquiryId: string,
  action: keyof typeof ROUTES,
  headers?: Record<string, string>,
) =>
  ROUTES[action](
    apiRequest(`/api/inquiries/${inquiryId}/${action}`, { method: "POST", cookie, headers }),
    inquiryCtx(inquiryId),
  );

const detail = (cookie: string | undefined, inquiryId: string) =>
  inquiryGet(apiRequest(`/api/inquiries/${inquiryId}`, { cookie }), inquiryCtx(inquiryId));
const sent = (cookie: string, query = "") =>
  sentGet(apiRequest(`/api/inquiries/sent${query}`, { cookie }), undefined);
const received = (cookie: string, query = "") =>
  receivedGet(apiRequest(`/api/inquiries/received${query}`, { cookie }), undefined);

const errorOf = async (r: Response) =>
  (await json(r)).error as { code: string; message: string; fieldErrors?: Record<string, string> };

type Inquiry = Record<string, unknown> & {
  id: string;
  status: string;
  role: string;
  actions: string[];
  message: string | null;
};

async function create(seeker: Person, listingId: string, message?: string) {
  const r = await ask(seeker.cookie, listingId, message === undefined ? {} : { message });
  expect(r.status).toBe(201);
  return (await json(r)).inquiry as Inquiry;
}

/** host owns an active listing; seeker can ask about it; outsider is unrelated. */
async function scene() {
  const host = await person("host");
  const seeker = await person("seeker");
  const outsider = await person("outsider");
  const listingId = await activeListing(host);
  return { host, seeker, outsider, listingId };
}

/* ───────────────────────────── Creating ───────────────────────────── */

describe("POST /api/listings/:listingId/inquiries", () => {
  it("needs a session", async () => {
    const { listingId } = await scene();
    const r = await ask(undefined, listingId, {});
    expect(r.status).toBe(401);
    expect((await errorOf(r)).code).toBe("UNAUTHENTICATED");
  });

  it("sends an inquiry to the listing's owner, read from the database", async () => {
    const { host, seeker, listingId } = await scene();
    const r = await ask(seeker.cookie, listingId, {
      message: "  Hi!   I work nearby and would like to move in next month.\r\n\r\n\r\nThanks  ",
    });
    expect(r.status).toBe(201);
    const inquiry = (await json(r)).inquiry as Inquiry;
    expect(inquiry).toMatchObject({
      role: "requester",
      status: "PENDING",
      message: "Hi! I work nearby and would like to move in next month.\n\nThanks",
      viewedAt: null,
      respondedAt: null,
      actions: ["withdraw"],
    });
    expect(inquiry.listing).toMatchObject({
      id: listingId,
      title: COMPLETE.title,
      locality: "Koramangala",
      city: "Bengaluru",
      active: true,
      providerName: "Name host",
    });
    const row = await getDb().listingInquiry.findUniqueOrThrow({
      where: { id: inquiry.id },
      include: { listing: { select: { ownerUserId: true } } },
    });
    expect(row.requesterUserId).toBe(seeker.userId);
    expect(row.listing.ownerUserId).toBe(host.userId);
    // Nothing identifying the owner's account leaks to the sender.
    const text = JSON.stringify(inquiry);
    expect(text).not.toContain(host.userId);
    expect(text).not.toContain(host.email);
    expect(text).not.toContain("ownerUserId");
  });

  it("treats a missing, null or blank message as no message", async () => {
    const host = await person("host");
    const listings = await Promise.all(
      [1, 2, 3].map((n) => activeListing(host, `Sunny room number ${n}`)),
    );
    const seeker = await person("seeker");
    for (const [i, body] of [{}, { message: null }, { message: "   \n  " }].entries()) {
      const r = await ask(seeker.cookie, listings[i], body);
      expect(r.status).toBe(201);
      expect(((await json(r)).inquiry as Inquiry).message).toBeNull();
    }
  });

  it("refuses your own listing", async () => {
    const { host, listingId } = await scene();
    const r = await ask(host.cookie, listingId, {});
    expect(r.status).toBe(422);
    expect((await errorOf(r)).code).toBe("CANNOT_INQUIRE_OWN_LISTING");
  });

  it("refuses listings that aren't active, unknown ids and malformed ids alike", async () => {
    const { host, seeker, listingId } = await scene();
    const paused = await pausePost(
      apiRequest(`/api/listings/${listingId}/pause`, { body: {}, cookie: host.cookie }),
      listingCtx(listingId),
    );
    expect(paused.status).toBe(200);
    const draft = await createListingPost(
      apiRequest("/api/listings", {
        body: { details: { listingType: "PRIVATE_ROOM", ...COMPLETE } },
        cookie: host.cookie,
      }),
      undefined,
    );
    const draftId = ((await json(draft)).listing as { id: string }).id;
    for (const id of [listingId, draftId, "00000000-0000-4000-8000-000000000000", "not-a-uuid"]) {
      const r = await ask(seeker.cookie, id, {});
      expect(r.status, id).toBe(404);
      expect(await errorOf(r)).toEqual({
        code: "LISTING_NOT_FOUND",
        message: "This listing isn't taking inquiries.",
      });
    }
    expect(await getDb().listingInquiry.count()).toBe(0);
  });

  it("refuses a listing whose owner's account isn't active", async () => {
    const { host, seeker, listingId } = await scene();
    await getDb().user.update({ where: { id: host.userId }, data: { status: "SUSPENDED" } });
    expect((await ask(seeker.cookie, listingId, {})).status).toBe(404);
  });

  it("needs a profile the provider can see", async () => {
    const { listingId } = await scene();
    const noProfile = await person("noprofile", { profile: false });
    const r1 = await ask(noProfile.cookie, listingId, {});
    expect(r1.status).toBe(404);
    expect((await errorOf(r1)).code).toBe("PROFILE_NOT_FOUND");
    const hidden = await person("hidden", { visibility: "HIDDEN" });
    const r2 = await ask(hidden.cookie, listingId, {});
    expect(r2.status).toBe(422);
    expect((await errorOf(r2)).code).toBe("PROFILE_HIDDEN");
    const limited = await person("limited", { visibility: "LIMITED" });
    expect((await ask(limited.cookie, listingId, {})).status).toBe(201);
  });

  it("allows one active inquiry per person per listing, returning the existing one", async () => {
    const { seeker, listingId } = await scene();
    const first = await create(seeker, listingId);
    const again = await ask(seeker.cookie, listingId, { message: "Me again" });
    expect(again.status).toBe(409);
    const body = await json(again);
    expect((body.error as { code: string }).code).toBe("INQUIRY_EXISTS");
    expect(body.inquiryId).toBe(first.id);
    expect(await getDb().listingInquiry.count()).toBe(1);
  });

  it("creates exactly one inquiry when the same person asks many times at once", async () => {
    const { seeker, listingId } = await scene();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => ask(seeker.cookie, listingId, {})),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    expect(await getDb().listingInquiry.count()).toBe(1);
  });

  it("validates the introduction", async () => {
    const { seeker, listingId } = await scene();
    const cases: [unknown, string][] = [
      [{ message: "x".repeat(INQUIRY_LIMITS.messageMax + 1) }, "500 characters or fewer"],
      [{ message: "Call me on 98765 43210 please" }, "Keep phone numbers"],
      [{ message: "Email me at someone@example.com" }, "Keep phone numbers"],
      [{ message: "See https://example.com/me" }, "Keep phone numbers"],
      [{ message: "PLEASE REPLY QUICKLY I NEED THIS ROOM" }, "capital letters"],
      [{ message: "Hello\u0007there" }, "unusual characters"],
      [{ message: 42 }, "Write your message as text."],
    ];
    for (const [body, expected] of cases) {
      const r = await ask(seeker.cookie, listingId, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      const error = await errorOf(r);
      expect(error.code).toBe("VALIDATION_ERROR");
      expect(error.fieldErrors?.message).toContain(expected);
    }
    // Exactly the limit is fine.
    expect((await ask(seeker.cookie, listingId, { message: "a".repeat(500) })).status).toBe(201);
  });

  it("rejects any field but the message — an owner or recipient can't be supplied", async () => {
    const { seeker, outsider, listingId } = await scene();
    for (const extra of [
      { ownerUserId: outsider.userId },
      { recipientUserId: outsider.userId },
      { status: "ACCEPTED" },
    ]) {
      const r = await ask(seeker.cookie, listingId, { message: "Hi", ...extra });
      expect(r.status).toBe(400);
      expect((await errorOf(r)).code).toBe("VALIDATION_ERROR");
    }
    expect(await getDb().listingInquiry.count()).toBe(0);
  });

  it("needs JSON from this site", async () => {
    const { seeker, listingId } = await scene();
    const cross = await ask(seeker.cookie, listingId, {}, { origin: "https://evil.example" });
    expect(cross.status).toBe(403);
    expect((await errorOf(cross)).code).toBe("FORBIDDEN_ORIGIN");
    const form = await ask(seeker.cookie, listingId, {}, { "content-type": "text/plain" });
    expect(form.status).toBe(415);
  });

  it("follows the re-inquiry policy: after a withdraw or close, up to the total; never after a decline", async () => {
    const { host, seeker, listingId } = await scene();
    const a = await create(seeker, listingId);
    expect((await act(seeker.cookie, a.id, "withdraw")).status).toBe(200);
    const b = await create(seeker, listingId);
    expect((await act(host.cookie, b.id, "accept")).status).toBe(200);
    expect((await act(host.cookie, b.id, "close")).status).toBe(200);
    const c = await create(seeker, listingId);
    expect((await act(seeker.cookie, c.id, "withdraw")).status).toBe(200);
    const fourth = await ask(seeker.cookie, listingId, {});
    expect(fourth.status).toBe(409);
    expect((await errorOf(fourth)).code).toBe("INQUIRY_NOT_ALLOWED");
    expect(await inquiryStateFor(seeker.userId, listingId)).toEqual({
      kind: "blocked",
      reason: "listing-limit",
    });

    const other = await person("other");
    const d = await create(other, listingId);
    expect(await inquiryStateFor(other.userId, listingId)).toEqual({
      kind: "active",
      inquiry: { id: d.id, status: "PENDING" },
    });
    expect((await act(host.cookie, d.id, "decline")).status).toBe(200);
    const afterDecline = await ask(other.cookie, listingId, {});
    expect(afterDecline.status).toBe(409);
    expect((await errorOf(afterDecline)).message).toContain("declined");
    expect(await inquiryStateFor(other.userId, listingId)).toEqual({
      kind: "blocked",
      reason: "declined",
    });
  });

  it("is rate limited per hour, and capped per day in the database", async () => {
    const { host, seeker, listingId } = await scene();
    for (let i = 0; i < 10; i += 1) await ask(seeker.cookie, listingId, {});
    const limited = await ask(seeker.cookie, listingId, {});
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();

    // A different person who already sent the daily maximum today.
    const busy = await person("busy");
    const elsewhere = await activeListing(host, "Another sunny room for rent");
    const now = new Date();
    await getDb().listingInquiry.createMany({
      data: Array.from({ length: INQUIRY_LIMITS.perDay }, () => ({
        listingId: elsewhere,
        requesterUserId: busy.userId,
        status: "WITHDRAWN" as const,
        withdrawnAt: now,
        createdAt: now,
      })),
    });
    const capped = await ask(busy.cookie, listingId, {});
    expect(capped.status).toBe(429);
    expect((await errorOf(capped)).message).toContain(`${INQUIRY_LIMITS.perDay} inquiries a day`);
  });
});

/* ───────────────────────────── Database rules ───────────────────────────── */

describe("database constraints", () => {
  it("backs up the service: own listing, one active inquiry, status/time consistency, message", async () => {
    const { host, seeker, listingId } = await scene();
    const db = getDb();
    await expect(
      db.listingInquiry.create({ data: { listingId, requesterUserId: host.userId } }),
    ).rejects.toThrow(/requester owns the listing/);
    await db.listingInquiry.create({ data: { listingId, requesterUserId: seeker.userId } });
    await expect(
      db.listingInquiry.create({
        data: { listingId, requesterUserId: seeker.userId, status: "VIEWED", viewedAt: new Date() },
      }),
    ).rejects.toThrow();
    await expect(
      db.listingInquiry.create({
        data: { listingId, requesterUserId: seeker.userId, status: "ACCEPTED" },
      }),
    ).rejects.toThrow(/listing_inquiries_status_chk/);
    await expect(
      db.listingInquiry.create({
        data: {
          listingId,
          requesterUserId: seeker.userId,
          status: "WITHDRAWN",
          withdrawnAt: new Date(),
          message: "   ",
        },
      }),
    ).rejects.toThrow(/listing_inquiries_message_chk/);
    // A finished inquiry doesn't block history rows.
    await db.listingInquiry.create({
      data: {
        listingId,
        requesterUserId: seeker.userId,
        status: "WITHDRAWN",
        withdrawnAt: new Date(),
      },
    });
    expect(await db.listingInquiry.count()).toBe(2);
  });

  it("goes with the listing or either account", async () => {
    const { host, seeker, listingId } = await scene();
    await create(seeker, listingId);
    await getDb().user.delete({ where: { id: seeker.userId } });
    expect(await getDb().listingInquiry.count()).toBe(0);
    const other = await person("other");
    await create(other, listingId);
    await getDb().user.delete({ where: { id: host.userId } });
    expect(await getDb().listingInquiry.count()).toBe(0);
  });
});

/* ───────────────────────────── Reading ───────────────────────────── */

describe("reading inquiries", () => {
  it("shows the sender their side and the owner theirs, and nobody else anything", async () => {
    const { host, seeker, outsider, listingId } = await scene();
    const otherHost = await person("otherhost");
    await activeListing(otherHost, "A different listing entirely");
    const inquiry = await create(seeker, listingId, "Hello, is it still free?");

    const mine = await detail(seeker.cookie, inquiry.id);
    expect(mine.status).toBe(200);
    expect(((await json(mine)).inquiry as Inquiry).role).toBe("requester");

    const theirs = await detail(host.cookie, inquiry.id);
    expect(theirs.status).toBe(200);
    const ownerView = (await json(theirs)).inquiry as Inquiry & {
      requester: { available: boolean; profile: Record<string, unknown> };
    };
    expect(ownerView.role).toBe("owner");
    expect(ownerView.message).toBe("Hello, is it still free?");
    expect(ownerView.actions).toEqual(["view", "accept", "decline"]);
    expect(ownerView.requester.available).toBe(true);
    expect(ownerView.requester.profile).toMatchObject({
      id: seeker.profileId,
      displayName: "Name seeker",
      bio: "Bio of seeker",
    });

    const notFound = {
      error: { code: "INQUIRY_NOT_FOUND", message: "This inquiry isn't available." },
    };
    for (const [cookie, id] of [
      [outsider.cookie, inquiry.id],
      [otherHost.cookie, inquiry.id],
      [seeker.cookie, "00000000-0000-4000-8000-000000000000"],
      [seeker.cookie, "nope"],
    ] as const) {
      const r = await detail(cookie, id);
      expect(r.status).toBe(404);
      expect(await json(r)).toEqual(notFound);
    }
    expect((await detail(undefined, inquiry.id)).status).toBe(401);
  });

  it("never exposes contact details, account ids or private answers", async () => {
    const { host, seeker, listingId } = await scene();
    const inquiry = await create(seeker, listingId, "Hi there");
    const ownerText = JSON.stringify(await json(await detail(host.cookie, inquiry.id)));
    const listText = JSON.stringify(await json(await received(host.cookie)));
    for (const text of [ownerText, listText]) {
      expect(text).not.toContain(seeker.userId);
      expect(text).not.toContain(seeker.email);
      expect(text).not.toContain(host.userId);
      expect(text).not.toContain("passwordHash");
      expect(text).not.toContain("moderationStatus");
      expect(text).not.toContain("requesterUserId");
    }
    const senderText = JSON.stringify(await json(await detail(seeker.cookie, inquiry.id)));
    const sentText = JSON.stringify(await json(await sent(seeker.cookie)));
    for (const text of [senderText, sentText]) {
      expect(text).not.toContain(host.userId);
      expect(text).not.toContain(host.email);
      expect(text).not.toContain(seeker.userId);
    }
  });

  it("follows the sender's profile visibility and account status", async () => {
    const { host, seeker, listingId } = await scene();
    const inquiry = await create(seeker, listingId, "Hi there");
    await getDb().profile.update({
      where: { userId: seeker.userId },
      data: { visibility: "LIMITED" },
    });
    let view = (await json(await detail(host.cookie, inquiry.id))).inquiry as {
      requester: {
        available: boolean;
        profile: { bio: string | null; detailsRestricted: boolean };
      };
    };
    expect(view.requester.profile.bio).toBeNull();
    expect(view.requester.profile.detailsRestricted).toBe(true);

    await getDb().profile.update({
      where: { userId: seeker.userId },
      data: { visibility: "HIDDEN" },
    });
    view = (await json(await detail(host.cookie, inquiry.id))).inquiry as typeof view;
    expect(view.requester).toEqual({ available: false, profile: null });

    await getDb().profile.update({
      where: { userId: seeker.userId },
      data: { visibility: "DISCOVERABLE" },
    });
    await getDb().user.update({ where: { id: seeker.userId }, data: { status: "SUSPENDED" } });
    const suspended = (await json(await detail(host.cookie, inquiry.id))).inquiry as {
      requester: unknown;
      message: string | null;
    };
    expect(suspended.requester).toEqual({ available: false, profile: null });
    expect(suspended.message).toBeNull();
    const accept = await act(host.cookie, inquiry.id, "accept");
    expect(accept.status).toBe(409);
    expect((await errorOf(accept)).code).toBe("INQUIRY_INVALID_TRANSITION");
    expect((await act(host.cookie, inquiry.id, "decline")).status).toBe(200);
  });

  it("keeps history when the listing goes offline, without its details for the sender", async () => {
    const { host, seeker, listingId } = await scene();
    const inquiry = await create(seeker, listingId);
    await pausePost(
      apiRequest(`/api/listings/${listingId}/pause`, { body: {}, cookie: host.cookie }),
      listingCtx(listingId),
    );
    const sender = (await json(await detail(seeker.cookie, inquiry.id))).inquiry as Inquiry;
    expect(sender.listing).toBeNull();
    expect(sender.status).toBe("PENDING");
    expect(sender.actions).toEqual(["withdraw"]);
    const owner = (await json(await detail(host.cookie, inquiry.id))).inquiry as Inquiry & {
      listing: { active: boolean; statusLabel: string };
    };
    expect(owner.listing).toMatchObject({ active: false, statusLabel: "Paused" });
    const accept = await act(host.cookie, inquiry.id, "accept");
    expect(accept.status).toBe(409);
    expect((await errorOf(accept)).message).toContain("isn't active");
    expect((await act(host.cookie, inquiry.id, "decline")).status).toBe(200);
  });

  it("lists only your own, newest first, page by page", async () => {
    const { host, listingId } = await scene();
    const seekers = await Promise.all(["s1", "s2", "s3"].map((t) => person(t)));
    const ids: string[] = [];
    for (const s of seekers) ids.push((await create(s, listingId)).id);

    const first = await json(await received(host.cookie, "?limit=2"));
    const page1 = first.inquiries as Inquiry[];
    expect(page1.map((i) => i.id)).toEqual([ids[2], ids[1]]);
    expect(page1.every((i) => i.role === "owner")).toBe(true);
    const cursor = first.nextCursor as string;
    expect(cursor).toBeTruthy();
    const second = await json(
      await received(host.cookie, `?limit=2&cursor=${encodeURIComponent(cursor)}`),
    );
    expect((second.inquiries as Inquiry[]).map((i) => i.id)).toEqual([ids[0]]);
    expect(second.nextCursor).toBeNull();

    // A received-list cursor isn't valid for the sent list, and bad parameters are 400s.
    expect((await sent(seekers[0].cookie, `?cursor=${encodeURIComponent(cursor)}`)).status).toBe(
      400,
    );
    for (const q of ["?limit=0", "?limit=51", "?limit=abc", "?cursor=garbage"]) {
      expect((await received(host.cookie, q)).status, q).toBe(400);
    }

    const s1 = await json(await sent(seekers[0].cookie));
    expect((s1.inquiries as Inquiry[]).map((i) => i.id)).toEqual([ids[0]]);
    expect((await json(await received(seekers[0].cookie))).inquiries).toEqual([]);
    expect((await json(await sent(host.cookie))).inquiries).toEqual([]);
  });
});

/* ───────────────────────────── Changing status ───────────────────────────── */

describe("inquiry status changes", () => {
  it("lets the owner mark viewed, accept and close; repeats are no-ops", async () => {
    const { host, seeker, listingId } = await scene();
    const { id } = await create(seeker, listingId);

    const viewed = await act(host.cookie, id, "view");
    expect(await json(viewed)).toEqual({ inquiryId: id, status: "VIEWED", changed: true });
    expect(await json(await act(host.cookie, id, "view"))).toEqual({
      inquiryId: id,
      status: "VIEWED",
      changed: false,
    });
    const sender = (await json(await detail(seeker.cookie, id))).inquiry as Inquiry;
    expect(sender.status).toBe("VIEWED");
    expect(sender.viewedAt).toEqual(expect.any(String));

    expect(await json(await act(host.cookie, id, "accept"))).toMatchObject({
      status: "ACCEPTED",
      changed: true,
    });
    expect(await json(await act(host.cookie, id, "accept"))).toMatchObject({ changed: false });
    // Viewing after acceptance changes nothing.
    expect(await json(await act(host.cookie, id, "view"))).toMatchObject({
      status: "ACCEPTED",
      changed: false,
    });
    const accepted = (await json(await detail(seeker.cookie, id))).inquiry as Inquiry;
    expect(accepted).toMatchObject({ status: "ACCEPTED", actions: [] });
    expect(accepted.respondedAt).toEqual(expect.any(String));

    expect(await json(await act(host.cookie, id, "close"))).toMatchObject({
      status: "CLOSED",
      changed: true,
    });
    const closed = await getDb().listingInquiry.findUniqueOrThrow({ where: { id } });
    expect(closed.closedAt).not.toBeNull();
  });

  it("accepting creates no match, like, saved listing or conversation", async () => {
    const { host, seeker, listingId } = await scene();
    const { id } = await create(seeker, listingId);
    expect((await act(host.cookie, id, "accept")).status).toBe(200);
    const db = getDb();
    expect(await db.match.count()).toBe(0);
    expect(await db.roommateDiscoveryAction.count()).toBe(0);
    expect(await db.savedListing.count()).toBe(0);
    // There is no chat or conversation storage at all in this phase.
    const tables = await db.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND (table_name ILIKE '%conversation%' OR table_name ILIKE '%message%' OR table_name ILIKE '%chat%')`;
    expect(tables).toEqual([]);
  });

  it("accepting directly from new records when it was seen", async () => {
    const { host, seeker, listingId } = await scene();
    const { id } = await create(seeker, listingId);
    expect((await act(host.cookie, id, "decline")).status).toBe(200);
    const row = await getDb().listingInquiry.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("DECLINED");
    expect(row.viewedAt).not.toBeNull();
    expect(row.respondedAt).not.toBeNull();
  });

  it("lets the sender withdraw while pending or viewed, and nothing else", async () => {
    const { host, seeker, listingId } = await scene();
    const { id } = await create(seeker, listingId);
    await act(host.cookie, id, "view");
    expect(await json(await act(seeker.cookie, id, "withdraw"))).toEqual({
      inquiryId: id,
      status: "WITHDRAWN",
      changed: true,
    });
    const owner = (await json(await detail(host.cookie, id))).inquiry as Inquiry;
    expect(owner).toMatchObject({ status: "WITHDRAWN", actions: [] });
  });

  it("refuses actions by the wrong side, with 403 for participants and 404 for anyone else", async () => {
    const { host, seeker, outsider, listingId } = await scene();
    const { id } = await create(seeker, listingId);
    for (const action of ["view", "accept", "decline", "close"] as const) {
      const r = await act(seeker.cookie, id, action);
      expect(r.status, action).toBe(403);
      expect((await errorOf(r)).code).toBe("INQUIRY_ACTION_FORBIDDEN");
    }
    const ownerWithdraw = await act(host.cookie, id, "withdraw");
    expect(ownerWithdraw.status).toBe(403);
    for (const action of ["view", "accept", "decline", "withdraw", "close"] as const) {
      const r = await act(outsider.cookie, id, action);
      expect(r.status, action).toBe(404);
      expect((await errorOf(r)).code).toBe("INQUIRY_NOT_FOUND");
    }
    expect((await act(undefined, id, "accept")).status).toBe(401);
    expect((await act(host.cookie, id, "accept", { origin: "https://evil.example" })).status).toBe(
      403,
    );
    const row = await getDb().listingInquiry.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("PENDING");
  });

  it("refuses transitions the lifecycle doesn't allow", async () => {
    const { host, seeker, listingId } = await scene();
    const pending = await create(seeker, listingId);
    const close = await act(host.cookie, pending.id, "close");
    expect(close.status).toBe(409);
    expect((await errorOf(close)).code).toBe("INQUIRY_INVALID_TRANSITION");

    await act(host.cookie, pending.id, "accept");
    for (const [cookie, action] of [
      [seeker.cookie, "withdraw"],
      [host.cookie, "decline"],
    ] as const) {
      const r = await act(cookie, pending.id, action);
      expect(r.status, action).toBe(409);
    }
    await act(host.cookie, pending.id, "close");
    const reopen = await act(host.cookie, pending.id, "accept");
    expect(reopen.status).toBe(409);

    const other = await person("other");
    const declined = await create(other, listingId);
    await act(host.cookie, declined.id, "decline");
    expect((await act(host.cookie, declined.id, "accept")).status).toBe(409);
    expect((await act(other.cookie, declined.id, "withdraw")).status).toBe(409);
  });

  it("settles a race between accept and withdraw: exactly one wins", async () => {
    const { host, seeker, listingId } = await scene();
    const { id } = await create(seeker, listingId);
    const [a, w] = await Promise.all([
      act(host.cookie, id, "accept"),
      act(seeker.cookie, id, "withdraw"),
    ]);
    expect([a.status, w.status].sort()).toEqual([200, 409]);
    const row = await getDb().listingInquiry.findUniqueOrThrow({ where: { id } });
    expect(["ACCEPTED", "WITHDRAWN"]).toContain(row.status);
  });
});
