import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as photoGet } from "@/app/api/listing-photos/[photoId]/route";
import { POST as archivePost } from "@/app/api/listings/[listingId]/archive/route";
import { POST as confirmPost } from "@/app/api/listings/[listingId]/confirm-availability/route";
import { POST as pausePost } from "@/app/api/listings/[listingId]/pause/route";
import {
  DELETE as photoDelete,
  PATCH as photoPatch,
} from "@/app/api/listings/[listingId]/photos/[photoId]/route";
import {
  PATCH as photoOrderPatch,
  POST as photoPost,
} from "@/app/api/listings/[listingId]/photos/route";
import { POST as restorePost } from "@/app/api/listings/[listingId]/restore/route";
import { POST as resumePost } from "@/app/api/listings/[listingId]/resume/route";
import {
  DELETE as oneDelete,
  GET as oneGet,
  PATCH as onePatch,
} from "@/app/api/listings/[listingId]/route";
import { POST as submitPost } from "@/app/api/listings/[listingId]/submit/route";
import { POST as withdrawPost } from "@/app/api/listings/[listingId]/withdraw/route";
import { GET as mineGet } from "@/app/api/listings/me/route";
import { POST as createPost } from "@/app/api/listings/route";
import { POST as lifestylePost } from "@/app/api/lifestyle/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { addDays, todayInMarket } from "@/lib/housing/values";
import { LISTING_PHOTO_LIMITS } from "@/lib/listings/catalog";
import { getDb } from "@/server/db";
import { approveListing, rejectListing } from "@/server/listings/moderation";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();

const soon = addDays(todayInMarket(), 20);

const COMPLETE = {
  providerRole: "CURRENT_OCCUPANT",
  title: "Sunny private room in a 3BHK flat",
  description:
    "A bright, quiet room with a wardrobe and a study table. Two calm flatmates who mostly work from offices.",
  region: "karnataka",
  city: "Bengaluru",
  locality: "Koramangala",
  landmark: "Near Forum Mall",
  rentMinor: 1_800_000,
  rentBasis: "PER_PERSON",
  depositMinor: 5_000_000,
  maintenance: "SEPARATE",
  maintenanceMinor: 150_000,
  utilities: "SEPARATE",
  propertyType: "APARTMENT",
  furnishing: "FURNISHED",
  bedrooms: 3,
  bathrooms: 2,
  floor: 4,
  maxOccupants: 3,
  currentOccupants: 2,
  availableRooms: 1,
  amenities: ["WIFI", "GEYSER", "WASHING_MACHINE"],
  suitableFor: ["WORKING_PROFESSIONALS"],
  rules: { smoking: "OUTSIDE_ONLY", guests: "OVERNIGHT_WITH_NOTICE" },
  availability: "FROM_DATE",
  availableFrom: soon,
  minimumStayMonths: 6,
  leaseDuration: "M6_12",
  noticePeriodDays: 30,
};

/* ───────────────────────────── Request helpers ───────────────────────────── */

const ctx = (listingId: string) => ({ params: Promise.resolve({ listingId }) });
const photoCtx = (listingId: string, photoId: string) => ({
  params: Promise.resolve({ listingId, photoId }),
});

const create = (cookie: string | undefined, body: unknown) =>
  createPost(apiRequest("/api/listings", { body, cookie }), undefined);
const getOne = (cookie: string | undefined, id: string) =>
  oneGet(apiRequest(`/api/listings/${id}`, { cookie }), ctx(id));
const patch = (cookie: string | undefined, id: string, body: unknown) =>
  onePatch(apiRequest(`/api/listings/${id}`, { method: "PATCH", body, cookie }), ctx(id));
const del = (cookie: string | undefined, id: string) =>
  oneDelete(apiRequest(`/api/listings/${id}`, { method: "DELETE", cookie }), ctx(id));
const mine = (cookie: string | undefined, query = "") =>
  mineGet(apiRequest(`/api/listings/me${query}`, { cookie }), undefined);

const actions = {
  submit: submitPost,
  withdraw: withdrawPost,
  pause: pausePost,
  resume: resumePost,
  archive: archivePost,
  restore: restorePost,
  confirm: confirmPost,
};
const act = (
  cookie: string | undefined,
  id: string,
  action: keyof typeof actions,
  body: unknown = action === "submit" ? { confirmAuthority: true } : {},
) => actions[action](apiRequest(`/api/listings/${id}/${action}`, { body, cookie }), ctx(id));

const upload = (
  cookie: string | undefined,
  id: string,
  bytes: Uint8Array,
  type = "image/jpeg",
  category = "BEDROOM",
) =>
  photoPost(
    apiRequest(`/api/listings/${id}/photos?category=${category}`, {
      method: "POST",
      rawBody: bytes,
      cookie,
      headers: { "content-type": type },
    }),
    ctx(id),
  );
const getPhoto = (cookie: string, photoId: string) =>
  photoGet(apiRequest(`/api/listing-photos/${photoId}`, { cookie }), {
    params: Promise.resolve({ photoId }),
  });

async function image(format: "jpeg" | "png" | "webp" = "jpeg", width = 800, height = 600) {
  return sharp({ create: { width, height, channels: 3, background: { r: 90, g: 140, b: 120 } } })
    .withExif({
      IFD0: { Make: "TestCam", Copyright: "owner-secret-name" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "12/1 58/1 0/1",
        GPSLongitudeRef: "E",
        GPSLongitude: "77/1 35/1 0/1",
      },
    })
    .toFormat(format)
    .toBuffer();
}

type Listing = {
  id: string;
  status: string;
  version: number;
  details: Record<string, unknown>;
  photos: { id: string; position: number; category: string; moderationStatus: string }[];
  actions: string[];
  deletable: boolean;
  editable: boolean;
  rejectionReason: string | null;
  submissionProblems: Record<string, string>;
  submittedAt: string | null;
  publishedAt: string | null;
  availabilityConfirmedAt: string | null;
};
const listingOf = async (r: Response) => (await json(r)).listing as Listing;
const errorOf = async (r: Response) =>
  (await json(r)).error as { code: string; fieldErrors?: Record<string, string> };

async function member(tag: string, visibility = "DISCOVERABLE") {
  const user = await newSignedInUser(tag);
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: { displayName: `Host ${tag}`, occupationCategory: "WORKING_PROFESSIONAL", visibility },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const profileId = ((await json(r)).profile as { id: string }).id;
  return { ...user, profileId };
}

async function draft(cookie: string, details: Record<string, unknown> = {}) {
  const r = await create(cookie, { details: { listingType: "PRIVATE_ROOM", ...details } });
  expect(r.status).toBe(201);
  return listingOf(r);
}

/** A complete listing with one photo, submitted and (optionally) approved. */
async function liveListing(cookie: string, approve = true) {
  const l = await draft(cookie, COMPLETE);
  expect((await upload(cookie, l.id, await image())).status).toBe(201);
  const submitted = await act(cookie, l.id, "submit");
  expect(submitted.status).toBe(200);
  if (approve) expect(await approveListing(l.id)).toEqual({ ok: true });
  return l.id;
}

/* ───────────────────────────── Creation ───────────────────────────── */

describe("creating listings", () => {
  it("requires a session", async () => {
    const r = await create(undefined, { details: { listingType: "PRIVATE_ROOM" } });
    expect(r.status).toBe(401);
    expect(await getDb().listing.count()).toBe(0);
  });

  it("requires a profile (the provider name comes from it)", async () => {
    const user = await newSignedInUser("noprofile");
    const r = await create(user.cookie, { details: { listingType: "PRIVATE_ROOM" } });
    expect(r.status).toBe(404);
    expect((await errorOf(r)).code).toBe("PROFILE_NOT_FOUND");
  });

  it("creates a private draft owned by the session user", async () => {
    const host = await member("host");
    const l = await draft(host.cookie, { title: "Room near the lake" });
    expect(l.status).toBe("DRAFT");
    expect(l.version).toBe(1);
    expect(l.deletable).toBe(true);
    expect(l.actions).toEqual(["submit", "archive"]);
    expect(l.details).toMatchObject({ listingType: "PRIVATE_ROOM", rentBasis: "PER_PERSON" });
    expect(l.submissionProblems.photos).toBeDefined();
    const row = await getDb().listing.findUniqueOrThrow({ where: { id: l.id } });
    expect(row.ownerUserId).toBe(host.userId);
    const history = await getDb().listingStatusChange.findMany({ where: { listingId: l.id } });
    expect(history).toMatchObject([{ fromStatus: null, toStatus: "DRAFT", actor: "OWNER" }]);
  });

  it("ignores no client-supplied owner or status: such fields are rejected outright", async () => {
    const host = await member("host");
    const other = await member("other");
    for (const body of [
      { details: { listingType: "PRIVATE_ROOM", ownerUserId: other.userId } },
      { details: { listingType: "PRIVATE_ROOM" }, ownerUserId: other.userId },
      { details: { listingType: "PRIVATE_ROOM" }, status: "ACTIVE" },
      { details: { listingType: "PRIVATE_ROOM", status: "ACTIVE" } },
    ]) {
      const r = await create(host.cookie, body);
      expect(r.status).toBe(400);
    }
    expect(await getDb().listing.count()).toBe(0);
  });

  it.each([
    ["unsupported listing type", { listingType: "CASTLE" }, "listingType"],
    ["negative rent", { rentMinor: -100 }, "rentMinor"],
    ["fractional rupees", { rentMinor: 150_050 }, "rentMinor"],
    ["negative deposit", { depositMinor: -1 }, "depositMinor"],
    [
      "impossible date",
      { availability: "FROM_DATE", availableFrom: "2027-02-30" },
      "availableFrom",
    ],
    [
      "date in the past",
      { availability: "FROM_DATE", availableFrom: addDays(todayInMarket(), -1) },
      "availableFrom",
    ],
    [
      "date too far ahead",
      { availability: "FROM_DATE", availableFrom: addDays(todayInMarket(), 400) },
      "availableFrom",
    ],
    ["date without FROM_DATE", { availability: "IMMEDIATE", availableFrom: soon }, "availableFrom"],
    ["room rent as a total", { rentBasis: "TOTAL" }, "rentBasis"],
    ["more rooms than bedrooms", { bedrooms: 2, availableRooms: 3 }, "availableRooms"],
    [
      "over capacity",
      { maxOccupants: 3, currentOccupants: 3, availableRooms: 1 },
      "currentOccupants",
    ],
    ["shared-room field on a private room", { roomCapacity: 3 }, "roomCapacity"],
    [
      "amount for included maintenance",
      { maintenance: "INCLUDED", maintenanceMinor: 100_000 },
      "maintenanceMinor",
    ],
    ["absurd deposit", { rentMinor: 100_000, depositMinor: 5_000_000 }, "depositMinor"],
    [
      "min stay longer than ideal stay",
      { minimumStayMonths: 12, leaseDuration: "M3_6" },
      "minimumStayMonths",
    ],
    ["phone number in title", { title: "Call 98765 43210 for room" }, "title"],
    [
      "email in description",
      { description: "Write to me at host@example.com for details." },
      "description",
    ],
    [
      "discriminatory description",
      { description: "Lovely bright room, strictly no Muslims please." },
      "description",
    ],
    ["shouting title", { title: "BEST ROOM IN THE WHOLE CITY" }, "title"],
    ["address as locality", { locality: "Flat 12, Rose Apartments" }, "locality"],
    ["PIN code as landmark", { landmark: "560034" }, "landmark"],
    ["unknown amenity", { amenities: ["HELIPAD"] }, "amenities"],
    ["preference-only amenity", { amenities: ["PETS_ALLOWED"] }, "amenities"],
    ["unknown rule", { rules: { curfew: "NONE" } }, "rules"],
    ["unknown rule value", { rules: { smoking: "SOMETIMES" } }, "rules"],
    ["gender preference", { genderPreference: "FEMALE" }, "form"],
  ])("rejects %s", async (_label, details, key) => {
    const host = await member("host");
    const r = await create(host.cookie, { details: { listingType: "PRIVATE_ROOM", ...details } });
    expect(r.status).toBe(400);
    const error = await errorOf(r);
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.fieldErrors?.[key]).toBeTruthy();
    expect(await getDb().listing.count()).toBe(0);
  });

  it("limits open listings per person, and creations per hour", async () => {
    const host = await member("host");
    await getDb().listing.createMany({
      data: Array.from({ length: 10 }, () => ({
        ownerUserId: host.userId,
        listingType: "PRIVATE_ROOM",
      })),
    });
    const full = await create(host.cookie, { details: { listingType: "ENTIRE_FLAT" } });
    expect(full.status).toBe(409);
    expect((await errorOf(full)).code).toBe("LISTING_LIMIT_REACHED");

    // Archived listings don't count towards the limit, but the hourly create limit applies.
    await getDb().listing.updateMany({
      where: { ownerUserId: host.userId },
      data: { status: "ARCHIVED" },
    });
    for (let i = 0; i < 9; i++)
      expect((await create(host.cookie, { details: { listingType: "ENTIRE_FLAT" } })).status).toBe(
        201,
      );
    const limited = await create(host.cookie, { details: { listingType: "ENTIRE_FLAT" } });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });
});

/* ───────────────────────────── Ownership ───────────────────────────── */

describe("ownership", () => {
  it("only the owner can read, edit, act on or delete a draft", async () => {
    const host = await member("host");
    const other = await member("other");
    const l = await draft(host.cookie, { title: "Room near the lake" });

    expect((await getOne(host.cookie, l.id)).status).toBe(200);
    expect((await json(await getOne(host.cookie, l.id))).view).toBe("owner");
    expect((await getOne(undefined, l.id)).status).toBe(401);

    const attempts = [
      await getOne(other.cookie, l.id),
      await patch(other.cookie, l.id, { version: 1, details: { title: "Hijacked listing title" } }),
      await del(other.cookie, l.id),
      await act(other.cookie, l.id, "submit"),
      await act(other.cookie, l.id, "archive"),
      await upload(other.cookie, l.id, await image()),
    ];
    for (const r of attempts) {
      expect(r.status).toBe(404);
      expect((await errorOf(r)).code).toBe("LISTING_NOT_FOUND");
    }
    const row = await getDb().listing.findUniqueOrThrow({ where: { id: l.id } });
    expect(row).toMatchObject({ title: "Room near the lake", status: "DRAFT", version: 1 });
    expect(await getDb().listingPhoto.count()).toBe(0);
  });

  it("can't move a listing to another account through the payload", async () => {
    const host = await member("host");
    const other = await member("other");
    const l = await draft(host.cookie);
    const r = await patch(host.cookie, l.id, {
      version: 1,
      details: { ownerUserId: other.userId, title: "A perfectly fine title" },
    });
    expect(r.status).toBe(400);
    const r2 = await patch(host.cookie, l.id, {
      version: 1,
      ownerUserId: other.userId,
      details: { title: "A perfectly fine title" },
    });
    expect(r2.status).toBe(400);
    const row = await getDb().listing.findUniqueOrThrow({ where: { id: l.id } });
    expect(row.ownerUserId).toBe(host.userId);
  });

  it("treats malformed ids as not found", async () => {
    const host = await member("host");
    expect((await getOne(host.cookie, "not-a-uuid")).status).toBe(404);
    expect((await getOne(host.cookie, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await getPhoto(host.cookie, "../../etc/passwd")).status).toBe(404);
  });

  it("GET /api/listings/me returns only my listings, with counts and pages", async () => {
    const host = await member("host");
    const other = await member("other");
    await draft(other.cookie);
    await getDb().listing.createMany({
      data: Array.from({ length: 25 }, (_, i) => ({
        ownerUserId: host.userId,
        listingType: "ENTIRE_FLAT",
        title: `Listing number ${i}`,
        status: i < 3 ? ("DRAFT" as const) : ("ARCHIVED" as const),
      })),
    });
    const first = await json(await mine(host.cookie));
    const page1 = first.listings as { id: string; title: string }[];
    expect(page1).toHaveLength(20);
    expect(first.counts).toEqual({ DRAFT: 3, ARCHIVED: 22 });
    expect(first.nextCursor).toBeTruthy();
    const second = await json(await mine(host.cookie, `?cursor=${first.nextCursor}`));
    const page2 = second.listings as { id: string }[];
    expect(page2).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...page1, ...page2].map((l) => l.id)).size).toBe(25);

    const drafts = await json(await mine(host.cookie, "?status=DRAFT"));
    expect((drafts.listings as unknown[]).length).toBe(3);
    expect((await mine(host.cookie, "?status=LIVE")).status).toBe(400);
    expect((await mine(undefined)).status).toBe(401);
  });
});

/* ───────────────────────────── Editing ───────────────────────────── */

describe("editing", () => {
  it("saves partial, versioned changes and rejects stale versions", async () => {
    const host = await member("host");
    const l = await draft(host.cookie);
    const r = await patch(host.cookie, l.id, {
      version: 1,
      details: {
        title: "  Calm room   near the park ",
        amenities: ["WIFI", "GEYSER"],
        rules: { pets: "DISCUSS" },
      },
    });
    expect(r.status).toBe(200);
    const saved = await listingOf(r);
    expect(saved.version).toBe(2);
    expect(saved.details).toMatchObject({
      title: "Calm room near the park",
      amenities: ["GEYSER", "WIFI"],
      rules: { pets: "DISCUSS" },
    });

    const stale = await patch(host.cookie, l.id, {
      version: 1,
      details: { title: "Overwritten by an old tab" },
    });
    expect(stale.status).toBe(409);
    const staleBody = (await json(stale)) as { error: { code: string }; listing: Listing };
    expect(staleBody.error.code).toBe("LISTING_VERSION_CONFLICT");
    // The conflict response carries the latest version so the editor can offer to reload it.
    expect(staleBody.listing.details.title).toBe("Calm room near the park");

    // Replacing rules and amenities, and clearing them.
    const cleared = await listingOf(
      await patch(host.cookie, l.id, { version: 2, details: { amenities: [], rules: {} } }),
    );
    expect(cleared.details).toMatchObject({ amenities: [], rules: {} });
    expect(await getDb().listingAmenity.count()).toBe(0);
    expect(await getDb().listingRule.count()).toBe(0);
  });

  it("changing the listing type clears fields that no longer apply", async () => {
    const host = await member("host");
    const l = await draft(host.cookie, { bedrooms: 3, availableRooms: 2, currentOccupants: 1 });
    const flat = await listingOf(
      await patch(host.cookie, l.id, {
        version: 1,
        details: { listingType: "ENTIRE_FLAT", rentBasis: "TOTAL" },
      }),
    );
    expect(flat.details).toMatchObject({
      listingType: "ENTIRE_FLAT",
      availableRooms: null,
      currentOccupants: null,
      rentBasis: "TOTAL",
      bedrooms: 3,
    });
    const shared = await listingOf(
      await patch(host.cookie, l.id, {
        version: 2,
        details: { listingType: "SHARED_ROOM", roomCapacity: 3, availableBeds: 1 },
      }),
    );
    expect(shared.details).toMatchObject({
      rentBasis: "PER_PERSON",
      roomCapacity: 3,
      availableBeds: 1,
    });
    const tooMany = await patch(host.cookie, l.id, { version: 3, details: { availableBeds: 4 } });
    expect(tooMany.status).toBe(400);
    expect((await errorOf(tooMany)).fieldErrors?.availableBeds).toBeTruthy();
  });
});

/* ───────────────────────────── Lifecycle ───────────────────────────── */

describe("lifecycle", () => {
  it("won't submit an incomplete listing, or without the authority confirmation", async () => {
    const host = await member("host");
    const l = await draft(host.cookie, { title: "Room near the lake" });
    const r = await act(host.cookie, l.id, "submit");
    expect(r.status).toBe(422);
    const error = await errorOf(r);
    expect(error.code).toBe("LISTING_INCOMPLETE");
    expect(Object.keys(error.fieldErrors ?? {})).toEqual(
      expect.arrayContaining([
        "providerRole",
        "description",
        "rentMinor",
        "photos",
        "availability",
      ]),
    );
    const noConfirm = await act(host.cookie, l.id, "submit", {});
    expect(noConfirm.status).toBe(400);
    expect((await errorOf(noConfirm)).fieldErrors?.confirmAuthority).toBeTruthy();
    expect((await getDb().listing.findUniqueOrThrow({ where: { id: l.id } })).status).toBe("DRAFT");
  });

  it("draft → pending review → active → paused → active → archived → draft", async () => {
    const host = await member("host");
    const other = await member("other");
    const l = await draft(host.cookie, COMPLETE);
    expect(Object.keys(l.submissionProblems)).toEqual(["photos"]);
    await upload(host.cookie, l.id, await image());

    const submitted = await listingOf(await act(host.cookie, l.id, "submit"));
    expect(submitted.status).toBe("PENDING_REVIEW");
    expect(submitted.submittedAt).toBeTruthy();
    expect(submitted.deletable).toBe(false);
    expect(submitted.actions).toEqual(["withdraw", "archive"]);
    // Not public, not editable, can't jump to active or paused by request.
    expect((await getOne(other.cookie, l.id)).status).toBe(404);
    const locked = await patch(host.cookie, l.id, {
      version: submitted.version,
      details: { floor: 2 },
    });
    expect(locked.status).toBe(409);
    expect((await errorOf(locked)).code).toBe("LISTING_NOT_EDITABLE");
    for (const action of ["pause", "resume", "restore", "submit"] as const) {
      const r = await act(host.cookie, l.id, action);
      expect(r.status).toBe(409);
      expect((await errorOf(r)).code).toBe("LISTING_INVALID_TRANSITION");
    }

    expect(await approveListing(l.id)).toEqual({ ok: true });
    const active = await listingOf(await getOne(host.cookie, l.id));
    expect(active.status).toBe("ACTIVE");
    expect(active.publishedAt).toBeTruthy();
    expect(active.photos[0].moderationStatus).toBe("APPROVED");
    expect((await getOne(other.cookie, l.id)).status).toBe(200);

    const paused = await listingOf(await act(host.cookie, l.id, "pause"));
    expect(paused.status).toBe("PAUSED");
    expect((await getOne(other.cookie, l.id)).status).toBe(404);
    expect((await getPhoto(other.cookie, paused.photos[0].id)).status).toBe(404);

    const resumed = await listingOf(await act(host.cookie, l.id, "resume"));
    expect(resumed.status).toBe("ACTIVE");
    expect((await getOne(other.cookie, l.id)).status).toBe(200);
    expect((await getPhoto(other.cookie, resumed.photos[0].id)).status).toBe(200);

    const before = resumed.availabilityConfirmedAt;
    await new Promise((r) => setTimeout(r, 5));
    const confirmed = await listingOf(await act(host.cookie, l.id, "confirm"));
    expect(confirmed.status).toBe("ACTIVE");
    expect(confirmed.availabilityConfirmedAt! > before!).toBe(true);

    const archived = await listingOf(await act(host.cookie, l.id, "archive"));
    expect(archived.status).toBe("ARCHIVED");
    expect(archived.actions).toEqual(["restore"]);
    expect((await getOne(other.cookie, l.id)).status).toBe(404);
    expect((await act(host.cookie, l.id, "resume")).status).toBe(409);
    expect(
      (await patch(host.cookie, l.id, { version: archived.version, details: { floor: 1 } })).status,
    ).toBe(409);
    expect(await approveListing(l.id)).toEqual({ ok: false, code: "invalid-transition" });

    const restored = await listingOf(await act(host.cookie, l.id, "restore"));
    expect(restored.status).toBe("DRAFT");
    expect(restored.deletable).toBe(false); // it has been submitted before: archive instead
    const notDeleted = await del(host.cookie, l.id);
    expect(notDeleted.status).toBe(409);
    expect((await errorOf(notDeleted)).code).toBe("LISTING_NOT_DELETABLE");

    const history = await getDb().listingStatusChange.findMany({
      where: { listingId: l.id },
      orderBy: { createdAt: "asc" },
    });
    expect(history.map((h) => `${h.fromStatus}>${h.toStatus}:${h.actor}`)).toEqual([
      "null>DRAFT:OWNER",
      "DRAFT>PENDING_REVIEW:OWNER",
      "PENDING_REVIEW>ACTIVE:MODERATOR",
      "ACTIVE>PAUSED:OWNER",
      "PAUSED>ACTIVE:OWNER",
      "ACTIVE>ARCHIVED:OWNER",
      "ARCHIVED>DRAFT:OWNER",
    ]);
  });

  it("withdrawing from review returns the listing to drafts", async () => {
    const host = await member("host");
    const id = await liveListing(host.cookie, false);
    const withdrawn = await listingOf(await act(host.cookie, id, "withdraw"));
    expect(withdrawn.status).toBe("DRAFT");
    expect(withdrawn.editable).toBe(true);
  });

  it("editing a live listing needs acknowledgement and sends it back for review", async () => {
    const host = await member("host");
    const other = await member("other");
    const id = await liveListing(host.cookie);
    const live = await listingOf(await getOne(host.cookie, id));
    const noAck = await patch(host.cookie, id, {
      version: live.version,
      details: { rentMinor: 2_000_000 },
    });
    expect(noAck.status).toBe(409);
    expect((await errorOf(noAck)).code).toBe("LISTING_REVIEW_ACK_REQUIRED");

    const incomplete = await patch(host.cookie, id, {
      version: live.version,
      acknowledgeReview: true,
      details: { title: null },
    });
    expect(incomplete.status).toBe(422);
    expect((await getDb().listing.findUniqueOrThrow({ where: { id } })).status).toBe("ACTIVE");

    const edited = await listingOf(
      await patch(host.cookie, id, {
        version: live.version,
        acknowledgeReview: true,
        details: { rentMinor: 2_000_000 },
      }),
    );
    expect(edited.status).toBe("PENDING_REVIEW");
    expect(edited.publishedAt).toBeTruthy();
    expect((await getOne(other.cookie, id)).status).toBe(404);
  });

  it("a rejected listing shows the reason to its owner only, and editing returns it to drafts", async () => {
    const host = await member("host");
    const other = await member("other");
    const id = await liveListing(host.cookie, false);
    expect(await rejectListing(id, "Photos don't show the room being offered.")).toEqual({
      ok: true,
    });
    const rejected = await listingOf(await getOne(host.cookie, id));
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toBe("Photos don't show the room being offered.");
    expect(rejected.actions).toEqual(["archive", "restore"]);
    expect((await getOne(other.cookie, id)).status).toBe(404);
    expect((await act(host.cookie, id, "resume")).status).toBe(409);
    expect((await act(host.cookie, id, "submit")).status).toBe(409);

    const edited = await listingOf(
      await patch(host.cookie, id, { version: rejected.version, details: { floor: 5 } }),
    );
    expect(edited.status).toBe("DRAFT");
    const resubmitted = await listingOf(await act(host.cookie, id, "submit"));
    expect(resubmitted.status).toBe("PENDING_REVIEW");
    expect(resubmitted.rejectionReason).toBeNull();
  });

  it("deletes a never-submitted draft with its photos and stored bytes", async () => {
    const host = await member("host");
    const l = await draft(host.cookie);
    await upload(host.cookie, l.id, await image());
    expect(await getDb().mediaObject.count()).toBe(1);
    const r = await del(host.cookie, l.id);
    expect(r.status).toBe(200);
    expect(await getDb().listing.count()).toBe(0);
    expect(await getDb().listingPhoto.count()).toBe(0);
    expect(await getDb().mediaObject.count()).toBe(0);
    expect((await del(host.cookie, l.id)).status).toBe(404);
  });

  it("listings disappear from public view when the owner's account is suspended", async () => {
    const host = await member("host");
    const other = await member("other");
    const id = await liveListing(host.cookie);
    await getDb().user.update({ where: { id: host.userId }, data: { status: "SUSPENDED" } });
    expect((await getOne(other.cookie, id)).status).toBe(404);
  });
});

/* ───────────────────────────── Privacy ───────────────────────────── */

describe("public view and privacy", () => {
  it("shows only area-level, published information — no account, lifestyle or internal data", async () => {
    const host = await member("host");
    const other = await member("other");
    // Private lifestyle answers exist and must not leak through listings.
    const lifestyle = await lifestylePost(
      apiRequest("/api/lifestyle", {
        cookie: host.cookie,
        body: {
          answers: {
            sleepSchedule: "EARLY_BIRD",
            cleaningFrequency: "WEEKLY",
            noiseTolerance: "MOSTLY_QUIET",
            socialPreference: "BALANCED",
            diet: "VEGETARIAN",
          },
        },
      }),
      undefined,
    );
    expect(lifestyle.status).toBe(201);
    const id = await liveListing(host.cookie);

    const r = await getOne(other.cookie, id);
    const body = await json(r);
    expect(body.view).toBe("public");
    const listing = body.listing as Record<string, unknown>;
    expect(Object.keys(listing).sort()).toEqual(
      [
        "id",
        "listingType",
        "typeLabel",
        "title",
        "description",
        "location",
        "rent",
        "charges",
        "space",
        "amenities",
        "suitableFor",
        "rules",
        "availability",
        "photos",
        "provider",
        "availabilityConfirmedOn",
        // Phase 7: a summary for discovery cards, built from the facts above.
        "card",
        // Phase 12: completed listing review only (none here).
        "verification",
      ].sort(),
    );
    expect(listing.verification).toEqual([]);
    expect(Object.keys(listing.card as object).sort()).toEqual(
      ["availableLabel", "bedrooms", "depositMinor", "furnishingLabel"].sort(),
    );
    expect(listing.location).toEqual({
      locality: "Koramangala",
      city: "Bengaluru",
      regionLabel: "Karnataka",
      landmark: "Near Forum Mall",
    });
    expect(listing.provider).toEqual({
      displayName: "Host host",
      profileId: host.profileId,
      roleLabel: "Lives here",
    });
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/listing-photos\/[a-f0-9]{32}\.webp/);
    for (const secret of [
      host.userId,
      "host@example.com",
      "Person host",
      "VEGETARIAN",
      "PENDING_REVIEW",
      "ownerUserId",
      "version",
      "latitude",
      "address",
    ]) {
      expect(text).not.toContain(secret);
    }
    // Only rules the owner set are published.
    expect(listing.rules).toEqual([
      { label: "Smoking", value: "Outside or on the balcony only" },
      { label: "Guests", value: "Overnight guests with notice" },
    ]);
  });

  it("hides the provider's name when their profile is hidden", async () => {
    const host = await member("host", "HIDDEN");
    const other = await member("other");
    const id = await liveListing(host.cookie);
    const listing = (await json(await getOne(other.cookie, id))).listing as {
      provider: Record<string, unknown>;
    };
    expect(listing.provider).toEqual({
      displayName: null,
      profileId: null,
      roleLabel: "Lives here",
    });
  });
});

/* ───────────────────────────── Photos ───────────────────────────── */

describe("photos", () => {
  let host: Awaited<ReturnType<typeof member>>;
  let other: Awaited<ReturnType<typeof member>>;
  let listingId: string;
  beforeEach(async () => {
    host = await member("host");
    other = await member("other");
    listingId = (await draft(host.cookie)).id;
  });

  it("re-encodes uploads as WebP without metadata, pending moderation, behind access checks", async () => {
    const r = await upload(host.cookie, listingId, await image("jpeg"));
    expect(r.status).toBe(201);
    const body = await json(r);
    const listing = body.listing as Listing;
    expect(listing.photos).toHaveLength(1);
    expect(listing.photos[0]).toMatchObject({
      position: 0,
      category: "BEDROOM",
      moderationStatus: "PENDING",
    });
    // The URL is an opaque route; the storage key never leaves the server.
    expect(JSON.stringify(body)).not.toMatch(/listing-photos\/[a-f0-9]{32}\.webp/);

    const row = await getDb().listingPhoto.findFirstOrThrow();
    expect(row.storageKey).toMatch(/^listing-photos\/[a-f0-9]{32}\.webp$/);
    const own = await getPhoto(host.cookie, row.id);
    expect(own.status).toBe(200);
    expect(own.headers.get("content-type")).toBe("image/webp");
    expect(own.headers.get("cache-control")).toBe("private, max-age=300");
    const bytes = Buffer.from(await own.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(bytes.toString("latin1")).not.toContain("owner-secret-name");

    expect((await getPhoto(other.cookie, row.id)).status).toBe(404);
  });

  it.each([
    ["a non-image type", new TextEncoder().encode("hello"), "text/plain", 415],
    [
      "SVG",
      new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
      "image/svg+xml",
      415,
    ],
    [
      "script bytes declared as PNG",
      new TextEncoder().encode("<script>alert(1)</script>"),
      "image/png",
      415,
    ],
    ["a corrupt JPEG", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), "image/jpeg", 422],
  ])("rejects %s", async (_label, bytes, type, status) => {
    const r = await upload(host.cookie, listingId, bytes, type);
    expect(r.status).toBe(status);
    expect(await getDb().listingPhoto.count()).toBe(0);
    expect(await getDb().mediaObject.count()).toBe(0);
  });

  it("rejects tiny, oversized, oddly shaped images and unknown categories", async () => {
    expect(
      (await upload(host.cookie, listingId, await image("png", 200, 200), "image/png")).status,
    ).toBe(422);
    expect(
      (await upload(host.cookie, listingId, await image("png", 2000, 400), "image/png")).status,
    ).toBe(422);
    const big = new Uint8Array(LISTING_PHOTO_LIMITS.maxUploadBytes + 1);
    expect((await upload(host.cookie, listingId, big)).status).toBe(413);
    const badCategory = await upload(
      host.cookie,
      listingId,
      await image(),
      "image/jpeg",
      "BASEMENT_SAFE",
    );
    expect(badCategory.status).toBe(400);
    expect(await getDb().listingPhoto.count()).toBe(0);
  });

  it("reorders (first = cover), recategorises and removes with compacted positions", async () => {
    const ids: string[] = [];
    for (const category of ["BEDROOM", "KITCHEN", "BALCONY"]) {
      const r = await upload(host.cookie, listingId, await image("webp"), "image/webp", category);
      ids.push((await json(r)).photoId as string);
    }
    const order = [ids[2], ids[0], ids[1]];
    const reordered = await listingOf(
      await photoOrderPatch(
        apiRequest(`/api/listings/${listingId}/photos`, {
          method: "PATCH",
          body: { order },
          cookie: host.cookie,
        }),
        ctx(listingId),
      ),
    );
    expect(reordered.photos.map((p) => p.id)).toEqual(order);
    expect(reordered.photos.map((p) => p.position)).toEqual([0, 1, 2]);

    const partial = await photoOrderPatch(
      apiRequest(`/api/listings/${listingId}/photos`, {
        method: "PATCH",
        body: { order: [ids[0]] },
        cookie: host.cookie,
      }),
      ctx(listingId),
    );
    expect(partial.status).toBe(400);

    const recat = await listingOf(
      await photoPatch(
        apiRequest(`/api/listings/${listingId}/photos/${ids[1]}`, {
          method: "PATCH",
          body: { category: "LIVING_ROOM" },
          cookie: host.cookie,
        }),
        photoCtx(listingId, ids[1]),
      ),
    );
    expect(recat.photos.find((p) => p.id === ids[1])?.category).toBe("LIVING_ROOM");

    const removed = await listingOf(
      await photoDelete(
        apiRequest(`/api/listings/${listingId}/photos/${ids[2]}`, {
          method: "DELETE",
          cookie: host.cookie,
        }),
        photoCtx(listingId, ids[2]),
      ),
    );
    expect(removed.photos.map((p) => [p.id, p.position])).toEqual([
      [ids[0], 0],
      [ids[1], 1],
    ]);
    expect(await getDb().mediaObject.count()).toBe(2);

    // Someone else can't remove or recategorise them.
    const foreign = await photoDelete(
      apiRequest(`/api/listings/${listingId}/photos/${ids[0]}`, {
        method: "DELETE",
        cookie: other.cookie,
      }),
      photoCtx(listingId, ids[0]),
    );
    expect(foreign.status).toBe(404);
  });

  it(`allows at most ${LISTING_PHOTO_LIMITS.maxPhotos} photos`, async () => {
    const bytes = await image("jpeg", 400, 320);
    for (let i = 0; i < LISTING_PHOTO_LIMITS.maxPhotos; i++) {
      expect((await upload(host.cookie, listingId, bytes)).status).toBe(201);
    }
    const r = await upload(host.cookie, listingId, bytes);
    expect(r.status).toBe(409);
    expect((await errorOf(r)).code).toBe("PHOTO_LIMIT_REACHED");
  });

  it("only approved photos of an active listing are public; a live listing keeps one photo", async () => {
    const id = await liveListing(host.cookie);
    const extra = await upload(host.cookie, id, await image("png"), "image/png", "KITCHEN");
    expect(extra.status).toBe(201);
    const pendingId = (await json(extra)).photoId as string;
    const pub = (await json(await getOne(other.cookie, id))).listing as {
      photos: { id: string }[];
    };
    expect(pub.photos).toHaveLength(1);
    expect(pub.photos.map((p) => p.id)).not.toContain(pendingId);
    expect((await getPhoto(other.cookie, pendingId)).status).toBe(404);

    const owner = await listingOf(await getOne(host.cookie, id));
    const approvedId = owner.photos.find((p) => p.moderationStatus === "APPROVED")!.id;
    await photoDelete(
      apiRequest(`/api/listings/${id}/photos/${pendingId}`, {
        method: "DELETE",
        cookie: host.cookie,
      }),
      photoCtx(id, pendingId),
    );
    const last = await photoDelete(
      apiRequest(`/api/listings/${id}/photos/${approvedId}`, {
        method: "DELETE",
        cookie: host.cookie,
      }),
      photoCtx(id, approvedId),
    );
    expect(last.status).toBe(409);
  });
});

/* ───────────────────────────── Database guarantees ───────────────────────────── */

describe("database constraints", () => {
  it("the database itself rejects invalid listings, even when the app is bypassed", async () => {
    const host = await member("db");
    const id = await liveListing(host.cookie);
    const db = getDb();
    const one = `WHERE id = '${id}'`;
    for (const sql of [
      // Completeness once submitted (D58) and publication bookkeeping.
      `UPDATE listings SET title = NULL ${one}`,
      `UPDATE listings SET rent_minor = NULL ${one}`,
      `UPDATE listings SET available_rooms = NULL ${one}`,
      `UPDATE listings SET maintenance_minor = NULL ${one}`,
      `UPDATE listings SET published_at = NULL ${one}`,
      // Vocabularies, ranges and money.
      `UPDATE listings SET region = 'atlantis' ${one}`,
      `UPDATE listings SET currency = 'USD' ${one}`,
      `UPDATE listings SET listing_type = 'PG' ${one}`,
      `UPDATE listings SET rent_minor = 1800050 ${one}`,
      `UPDATE listings SET deposit_minor = -100 ${one}`,
      `UPDATE listings SET bedrooms = 0 ${one}`,
      `UPDATE listings SET notice_period_days = 45 ${one}`,
      `UPDATE listings SET suitable_for = ARRAY['BACHELORS']::varchar(32)[] ${one}`,
      // Cross-field rules.
      `UPDATE listings SET rent_basis = 'TOTAL' ${one}`,
      `UPDATE listings SET available_beds = 1 ${one}`,
      `UPDATE listings SET available_rooms = 9 ${one}`,
      `UPDATE listings SET maintenance = 'INCLUDED' ${one}`,
      `UPDATE listings SET availability = 'IMMEDIATE' ${one}`,
      `UPDATE listings SET locality_key = 'KORAMANGALA' ${one}`,
      // Child tables.
      `INSERT INTO listing_amenities (listing_id, amenity) VALUES ('${id}', 'PETS_ALLOWED')`,
      `INSERT INTO listing_rules (listing_id, rule_key, value) VALUES ('${id}', 'smoking', 'SOMETIMES')`,
      `INSERT INTO listing_rules (listing_id, rule_key, value) VALUES ('${id}', 'religion', 'ANY')`,
      `UPDATE listing_photos SET position = -1 WHERE listing_id = '${id}'`,
      `UPDATE listing_photos SET category = 'SELFIE' WHERE listing_id = '${id}'`,
    ]) {
      // A constraint violation — not a typo in the statement.
      await expect(db.$executeRawUnsafe(sql), sql).rejects.toThrow(/constraint|23514/i);
    }
    // Still intact after all of that.
    const row = await db.listing.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("ACTIVE");
    expect(row.title).toBe(COMPLETE.title);
  });

  it("deleting the account removes its listings, photos and stored bytes", async () => {
    const host = await member("cascade");
    const id = await liveListing(host.cookie);
    const db = getDb();
    const keys = (await db.listingPhoto.findMany({ where: { listingId: id } })).map(
      (p) => p.storageKey,
    );
    expect(keys.length).toBe(1);
    await db.user.delete({ where: { id: host.userId } });
    expect(await db.listing.count({ where: { id } })).toBe(0);
    expect(await db.listingPhoto.count({ where: { listingId: id } })).toBe(0);
    expect(await db.listingStatusChange.count({ where: { listingId: id } })).toBe(0);
    expect(await db.mediaObject.count({ where: { key: { in: keys } } })).toBe(0);
  });
});
