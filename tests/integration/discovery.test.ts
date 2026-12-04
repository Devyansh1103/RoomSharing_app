import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  DELETE as actionDelete,
  POST as actionPost,
} from "@/app/api/discovery/roommates/[profileId]/action/route";
import { GET as roommateGet } from "@/app/api/discovery/roommates/[profileId]/route";
import { DELETE as passesDelete } from "@/app/api/discovery/roommates/passes/route";
import { GET as roommatesGet } from "@/app/api/discovery/roommates/route";
import { GET as listingGet } from "@/app/api/discovery/listings/[listingId]/route";
import { GET as listingsGet } from "@/app/api/discovery/listings/route";
import { POST as housingPost } from "@/app/api/housing-preferences/route";
import { PATCH as housingPatch } from "@/app/api/housing-preferences/me/route";
import { POST as lifestylePost } from "@/app/api/lifestyle/route";
import { POST as archivePost } from "@/app/api/listings/[listingId]/archive/route";
import { POST as pausePost } from "@/app/api/listings/[listingId]/pause/route";
import { POST as photoPost } from "@/app/api/listings/[listingId]/photos/route";
import { POST as submitPost } from "@/app/api/listings/[listingId]/submit/route";
import { POST as createListingPost } from "@/app/api/listings/route";
import { POST as profilePost } from "@/app/api/profile/route";
import {
  DELETE as savedDelete,
  POST as savedPost,
} from "@/app/api/saved-listings/[listingId]/route";
import { GET as savedGet } from "@/app/api/saved-listings/route";
import { addDays, todayInMarket } from "@/lib/housing/values";
import { limiters } from "@/server/auth/rate-limit";
import { getDb } from "@/server/db";
import { approveListing, rejectListing } from "@/server/listings/moderation";
import { apiRequest, json, newSignedInUser, ORIGIN, setupTestDatabase } from "./helpers";

setupTestDatabase();

const soon = addDays(todayInMarket(), 20);
const later = addDays(todayInMarket(), 90);

/* ───────────────────────────── Setup helpers ───────────────────────────── */

type Person = { cookie: string; userId: string; profileId: string };

async function person(
  tag: string,
  options: {
    visibility?: "DISCOVERABLE" | "LIMITED" | "HIDDEN";
    occupation?: string;
    interests?: string[];
    housing?: Record<string, unknown> | null;
    housingSettings?: Record<string, { visibility: string }>;
    lifestyle?: Record<string, unknown>;
    lifestyleSettings?: Record<string, { visibility: string }>;
  } = {},
): Promise<Person> {
  const user = await newSignedInUser(tag);
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: {
        displayName: `Name ${tag}`,
        occupationCategory: options.occupation ?? "WORKING_PROFESSIONAL",
        occupationTitle: "Designer",
        bio: `Bio of ${tag}`,
        interests: options.interests ?? ["reading"],
        visibility: options.visibility ?? "DISCOVERABLE",
      },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const profileId = ((await json(r)).profile as { id: string }).id;
  if (options.housing !== null) {
    const h = await housingPost(
      apiRequest("/api/housing-preferences", {
        body: {
          answers: options.housing ?? {
            context: "SEEKING_PLACE",
            location: { region: "karnataka", city: "Bengaluru", localities: ["Koramangala"] },
          },
          ...(options.housingSettings && { settings: options.housingSettings }),
        },
        cookie: user.cookie,
      }),
      undefined,
    );
    expect(h.status).toBe(201);
  }
  if (options.lifestyle) {
    const l = await lifestylePost(
      apiRequest("/api/lifestyle", {
        body: {
          answers: {
            sleepSchedule: "EARLY_BIRD",
            cleaningFrequency: "WEEKLY",
            noiseTolerance: "MOSTLY_QUIET",
            socialPreference: "BALANCED",
            ...options.lifestyle,
          },
          ...(options.lifestyleSettings && { settings: options.lifestyleSettings }),
        },
        cookie: user.cookie,
      }),
      undefined,
    );
    expect(l.status).toBe(201);
  }
  return { ...user, profileId };
}

const feed = (cookie: string | undefined, query = "") =>
  roommatesGet(apiRequest(`/api/discovery/roommates${query}`, { cookie }), undefined);
const detail = (cookie: string | undefined, profileId: string) =>
  roommateGet(apiRequest(`/api/discovery/roommates/${profileId}`, { cookie }), {
    params: Promise.resolve({ profileId }),
  });
const act = (cookie: string | undefined, profileId: string, body: unknown, headers = {}) =>
  actionPost(
    apiRequest(`/api/discovery/roommates/${profileId}/action`, { body, cookie, headers }),
    { params: Promise.resolve({ profileId }) },
  );
const undo = (cookie: string | undefined, profileId: string) =>
  actionDelete(
    apiRequest(`/api/discovery/roommates/${profileId}/action`, { method: "DELETE", cookie }),
    { params: Promise.resolve({ profileId }) },
  );
const clearPasses = (cookie: string | undefined) =>
  passesDelete(
    apiRequest("/api/discovery/roommates/passes", { method: "DELETE", cookie }),
    undefined,
  );

type PersonOut = Record<string, unknown> & { id: string; displayName: string };
async function people(cookie: string, query = "") {
  const r = await feed(cookie, query);
  expect(r.status).toBe(200);
  return (await json(r)) as { people: PersonOut[]; nextCursor: string | null };
}
const names = async (cookie: string, query = "") =>
  (await people(cookie, query)).people.map((p) => p.displayName).sort();
const errorOf = async (r: Response) =>
  (await json(r)).error as { code: string; fieldErrors?: Record<string, string> };

/* Listings */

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
  availableFrom: soon,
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

/** Creates a listing and takes it to `status` through the real API and moderation code. */
async function listing(
  host: Person,
  overrides: Record<string, unknown> = {},
  status: "DRAFT" | "PENDING_REVIEW" | "ACTIVE" | "PAUSED" | "ARCHIVED" | "REJECTED" = "ACTIVE",
) {
  const r = await createListingPost(
    apiRequest("/api/listings", {
      body: { details: { listingType: "PRIVATE_ROOM", ...COMPLETE, ...overrides } },
      cookie: host.cookie,
    }),
    undefined,
  );
  expect(r.status).toBe(201);
  const id = ((await json(r)).listing as { id: string }).id;
  if (status === "DRAFT") return id;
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
  if (status === "PENDING_REVIEW") return id;
  if (status === "REJECTED") {
    expect(await rejectListing(id, "Photos are blurry")).toEqual({ ok: true });
    return id;
  }
  expect(await approveListing(id)).toEqual({ ok: true });
  if (status === "PAUSED" || status === "ARCHIVED") {
    const run = status === "PAUSED" ? pausePost : archivePost;
    const p = await run(
      apiRequest(`/api/listings/${id}/${status === "PAUSED" ? "pause" : "archive"}`, {
        body: {},
        cookie: host.cookie,
      }),
      listingCtx(id),
    );
    expect(p.status).toBe(200);
  }
  return id;
}

const roomFeed = (cookie: string | undefined, query = "") =>
  listingsGet(apiRequest(`/api/discovery/listings${query}`, { cookie }), undefined);
type ListingOut = Record<string, unknown> & { id: string; title: string; saved: boolean };
async function rooms(cookie: string, query = "") {
  const r = await roomFeed(cookie, query);
  expect(r.status).toBe(200);
  return (await json(r)) as { listings: ListingOut[]; nextCursor: string | null };
}
const roomIds = async (cookie: string, query = "") =>
  (await rooms(cookie, query)).listings.map((l) => l.id).sort();
const roomDetail = (cookie: string | undefined, id: string) =>
  listingGet(apiRequest(`/api/discovery/listings/${id}`, { cookie }), listingCtx(id));
const save = (cookie: string | undefined, id: string, headers = {}) =>
  savedPost(apiRequest(`/api/saved-listings/${id}`, { body: {}, cookie, headers }), listingCtx(id));
const unsave = (cookie: string | undefined, id: string) =>
  savedDelete(
    apiRequest(`/api/saved-listings/${id}`, { method: "DELETE", cookie }),
    listingCtx(id),
  );
async function savedList(cookie: string, query = "") {
  const r = await savedGet(apiRequest(`/api/saved-listings${query}`, { cookie }), undefined);
  expect(r.status).toBe(200);
  return (await json(r)) as {
    saved: { listingId: string; savedAt: string; listing: ListingOut | null }[];
    nextCursor: string | null;
  };
}

/* ═════════════════════════════ Roommate discovery ═════════════════════════════ */

describe("roommate discovery: access", () => {
  it("answers 401 without a session on every endpoint", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    for (const r of [
      await feed(undefined),
      await detail(undefined, id),
      await act(undefined, id, { action: "LIKE" }),
      await undo(undefined, id),
      await clearPasses(undefined),
    ]) {
      expect(r.status).toBe(401);
    }
  });

  it("needs the viewer to have a profile (people they like must be able to see them)", async () => {
    const viewer = await newSignedInUser("noprofile");
    const other = await person("other");
    const r = await feed(viewer.cookie);
    expect(r.status).toBe(404);
    expect((await errorOf(r)).code).toBe("PROFILE_NOT_FOUND");
    const a = await act(viewer.cookie, other.profileId, { action: "LIKE" });
    expect(a.status).toBe(404);
    expect((await errorOf(a)).code).toBe("PROFILE_NOT_FOUND");
    expect(await getDb().roommateDiscoveryAction.count()).toBe(0);
  });
});

describe("roommate discovery: who appears", () => {
  it("shows eligible people and excludes the viewer, hidden, inactive and non-seeking profiles", async () => {
    const viewer = await person("viewer");
    await person("visible");
    const limited = await person("limited", { visibility: "LIMITED" });
    await person("hidden", { visibility: "HIDDEN" });
    await person("nohousing", { housing: null });
    const suspended = await person("suspended");
    await getDb().user.update({ where: { id: suspended.userId }, data: { status: "SUSPENDED" } });
    const deactivated = await person("deactivated");
    await getDb().user.update({
      where: { id: deactivated.userId },
      data: { status: "DEACTIVATED" },
    });

    expect(await names(viewer.cookie)).toEqual(["Name limited", "Name visible"]);
    // Limited profiles get the reduced card (D32).
    const page = await people(viewer.cookie);
    const lim = page.people.find((p) => p.id === limited.profileId)!;
    expect(lim).toMatchObject({ bio: null, occupationTitle: null, housing: null, prompts: [] });
    expect(lim.detailsRestricted).toBe(true);
  });

  it("returns only public profile fields — no account data or private answers", async () => {
    const viewer = await person("viewer");
    const other = await person("other", {
      housing: {
        context: "SEEKING_PLACE",
        location: { region: "karnataka", city: "Bengaluru", localities: ["Indiranagar"] },
        landmark: "Opposite the blue temple",
        rent: { min: 900_000, max: 1_700_000, basis: "PER_PERSON" }, // matches-only by default
        accessibilityNeeds: ["STEP_FREE"], // locked private
      },
      lifestyle: { smoking: "YES", diet: "VEGAN" }, // private by default
    });
    const page = await people(viewer.cookie);
    expect(page.people).toHaveLength(1);
    const p = page.people[0];
    expect(Object.keys(p).sort()).toEqual(
      [
        "bio",
        "detailsRestricted",
        "displayName",
        "housing",
        "id",
        "interests",
        "lifestyleTags",
        "occupationCategory",
        "occupationTitle",
        "photo",
        "prompts",
        // Phase 12: completed checks only (none here).
        "verification",
      ].sort(),
    );
    expect(p.verification).toEqual([]);
    const text = JSON.stringify(page);
    expect(text).not.toContain(other.userId);
    expect(text).not.toContain("other@example.com");
    expect(text).not.toContain("Person other"); // account full name
    expect(text).not.toMatch(/blue temple|STEP_FREE|step-free|1,?700|17000|VEGAN|vegan|password/i);
  });

  it("hides people the viewer already liked or passed, and shows them again after undo", async () => {
    const viewer = await person("viewer");
    const a = await person("a");
    const b = await person("b");
    expect((await act(viewer.cookie, a.profileId, { action: "LIKE" })).status).toBe(200);
    expect((await act(viewer.cookie, b.profileId, { action: "PASS" })).status).toBe(200);
    expect(await names(viewer.cookie)).toEqual([]);
    expect((await undo(viewer.cookie, b.profileId)).status).toBe(200);
    expect(await names(viewer.cookie)).toEqual(["Name b"]);
    // Another viewer's decisions don't affect this viewer's feed.
    const second = await person("second");
    expect(await names(second.cookie)).toEqual(["Name a", "Name b", "Name viewer"]);
  });
});

describe("roommate discovery: pagination and sorting", () => {
  it("pages with a cursor, without overlaps or gaps, in the chosen order", async () => {
    const viewer = await person("viewer");
    const created: Person[] = [];
    for (const tag of ["p1", "p2", "p3", "p4", "p5"]) created.push(await person(tag));
    // Make "recently updated" differ from "newest": p1 was edited last.
    await getDb().profile.update({
      where: { id: created[0].profileId },
      data: { updatedAt: new Date(Date.now() + 60_000) },
    });

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: { people: PersonOut[]; nextCursor: string | null } = await people(
        viewer.cookie,
        `?limit=2&sort=newest${cursor ? `&cursor=${cursor}` : ""}`,
      );
      expect(page.people.length).toBeLessThanOrEqual(2);
      seen.push(...page.people.map((p) => p.displayName));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual(["Name p5", "Name p4", "Name p3", "Name p2", "Name p1"]);

    const recent = await people(viewer.cookie, "?sort=recent");
    expect(recent.people[0].displayName).toBe("Name p1");
  });

  it("rejects a tampered cursor or one from another sort order", async () => {
    const viewer = await person("viewer");
    for (const tag of ["p1", "p2", "p3"]) await person(tag);
    const first = await people(viewer.cookie, "?limit=1&sort=newest");
    expect(first.nextCursor).not.toBeNull();
    const other = await feed(viewer.cookie, `?limit=1&sort=recent&cursor=${first.nextCursor}`);
    expect(other.status).toBe(400);
    const junk = await feed(viewer.cookie, "?cursor=not-a-cursor");
    expect(junk.status).toBe(400);
  });
});

describe("roommate discovery: filters", () => {
  it("validates filter values and ranges", async () => {
    const viewer = await person("viewer");
    for (const query of [
      "?sort=random",
      "?minBudget=abc",
      "?minBudget=20000&maxBudget=10000",
      "?occupation=ASTRONAUT",
      "?moveInBy=2027-02-30",
      "?limit=500",
      "?situation=ANYTHING",
      "?interests=Not%20A%20Slug",
      `?city=${"x".repeat(61)}`,
    ]) {
      const r = await feed(viewer.cookie, query);
      expect(r.status, query).toBe(400);
      expect((await errorOf(r)).code).toBe("VALIDATION_ERROR");
    }
  });

  it("filters by occupation and interests (shown on every card)", async () => {
    const viewer = await person("viewer");
    await person("student", { occupation: "STUDENT", interests: ["cooking"] });
    await person("pro", { occupation: "WORKING_PROFESSIONAL", interests: ["badminton"] });
    await person("limitedstudent", {
      occupation: "STUDENT",
      visibility: "LIMITED",
      interests: ["badminton"],
    });
    expect(await names(viewer.cookie, "?occupation=STUDENT")).toEqual([
      "Name limitedstudent",
      "Name student",
    ]);
    expect(await names(viewer.cookie, "?interests=badminton,cooking")).toEqual([
      "Name limitedstudent",
      "Name pro",
      "Name student",
    ]);
    expect(await names(viewer.cookie, "?occupation=STUDENT&interests=badminton")).toEqual([
      "Name limitedstudent",
    ]);
  });

  it("filters by shared situation, city and area (case-insensitive); Limited profiles drop out", async () => {
    const viewer = await person("viewer");
    await person("blr");
    await person("host", {
      housing: {
        context: "HAVE_PLACE",
        location: { region: "maharashtra", city: "Pune", localities: ["Baner"] },
        spaceOffered: "PRIVATE_ROOM",
      },
    });
    await person("limited", { visibility: "LIMITED" });
    await person("cityprivate", {
      housingSettings: { location: { visibility: "PRIVATE" } },
    });

    expect(await names(viewer.cookie, "?city=bengaluru")).toEqual(["Name blr"]);
    expect(await names(viewer.cookie, "?locality=%20KORAMANGALA%20")).toEqual(["Name blr"]);
    expect(await names(viewer.cookie, "?situation=HAVE_PLACE")).toEqual(["Name host"]);
    expect(await names(viewer.cookie, "?city=Pune&accommodation=PRIVATE_ROOM")).toEqual([
      "Name host",
    ]);
    expect(await names(viewer.cookie, "?city=Mumbai")).toEqual([]);
  });

  it("matches a budget only when the person shared it (private values never filter)", async () => {
    const viewer = await person("viewer");
    const base = {
      context: "SEEKING_PLACE",
      location: { region: "karnataka", city: "Bengaluru", localities: [] },
    };
    await person("shared", {
      housing: { ...base, rent: { min: 1_000_000, max: 1_500_000, basis: "PER_PERSON" } },
      housingSettings: { rent: { visibility: "DISCOVERY" } },
    });
    const hidden = await person("matchesonly", {
      housing: { ...base, rent: { min: 1_000_000, max: 1_500_000, basis: "PER_PERSON" } },
    });
    await person("openmin", {
      housing: { ...base, rent: { min: null, max: 900_000, basis: "TOTAL" } },
      housingSettings: { rent: { visibility: "DISCOVERY" } },
    });

    expect(await names(viewer.cookie, "?minBudget=12000&maxBudget=20000")).toEqual(["Name shared"]);
    expect(await names(viewer.cookie, "?maxBudget=9000")).toEqual(["Name openmin"]);
    expect(await names(viewer.cookie, "?minBudget=16000")).toEqual([]);

    // Once the person chooses to show their budget, it can match.
    const me = (await json(
      await housingPatch(
        apiRequest("/api/housing-preferences/me", {
          method: "PATCH",
          body: { version: 1, settings: { rent: { visibility: "DISCOVERY" } } },
          cookie: hidden.cookie,
        }),
        undefined,
      ),
    )) as { housing?: unknown };
    expect(me.housing).toBeDefined();
    expect(await names(viewer.cookie, "?minBudget=12000&maxBudget=20000")).toEqual([
      "Name matchesonly",
      "Name shared",
    ]);
  });

  it("filters by move-in timing, including people moving now or flexible", async () => {
    const viewer = await person("viewer");
    const loc = { region: "karnataka", city: "Bengaluru", localities: [] };
    await person("now", {
      housing: {
        context: "SEEKING_PLACE",
        location: loc,
        moveIn: { mode: "IMMEDIATE", earliest: null, latest: null },
      },
    });
    await person("flex", {
      housing: {
        context: "SEEKING_PLACE",
        location: loc,
        moveIn: { mode: "FLEXIBLE", earliest: null, latest: null },
      },
    });
    await person("later", {
      housing: {
        context: "SEEKING_PLACE",
        location: loc,
        moveIn: { mode: "FROM_DATE", earliest: later, latest: null },
      },
    });
    await person("unknown");
    expect(await names(viewer.cookie, `?moveInBy=${soon}`)).toEqual(["Name flex", "Name now"]);
    expect(await names(viewer.cookie, `?moveInBy=${later}`)).toEqual([
      "Name flex",
      "Name later",
      "Name now",
    ]);
  });

  it("filters on lifestyle answers only when shared — private smoking answers never match", async () => {
    const viewer = await person("viewer");
    await person("sharednonsmoker", {
      lifestyle: { smoking: "NO" },
      lifestyleSettings: { smoking: { visibility: "DISCOVERY" } },
    });
    await person("privatenonsmoker", { lifestyle: { smoking: "NO" } });
    await person("nightowl", { lifestyle: { sleepSchedule: "NIGHT_OWL" } });
    await person("earlylimited", { visibility: "LIMITED", lifestyle: {} });

    expect(await names(viewer.cookie, "?smoking=NO")).toEqual(["Name sharednonsmoker"]);
    expect(await names(viewer.cookie, "?sleepSchedule=NIGHT_OWL")).toEqual(["Name nightowl"]);
    expect(await names(viewer.cookie, "?sleepSchedule=EARLY_BIRD")).toEqual([
      "Name privatenonsmoker",
      "Name sharednonsmoker",
    ]);
    // Every match's card shows the value it matched on.
    const page = await people(viewer.cookie, "?sleepSchedule=NIGHT_OWL");
    expect(page.people[0].lifestyleTags).toContain("Night owl");
  });
});

/* ═════════════════════════════ Like and pass ═════════════════════════════ */

describe("like and pass", () => {
  it("records a like once, replaces it with a pass, and undo removes it", async () => {
    const viewer = await person("viewer");
    const other = await person("other");
    const first = await act(viewer.cookie, other.profileId, { action: "LIKE" });
    expect(first.status).toBe(200);
    expect(await json(first)).toEqual({
      profileId: other.profileId,
      action: "LIKE",
      changed: true,
      match: null,
    });

    const again = await act(viewer.cookie, other.profileId, { action: "LIKE" });
    expect(await json(again)).toMatchObject({ action: "LIKE", changed: false });
    expect(await getDb().roommateDiscoveryAction.count()).toBe(1);

    const pass = await act(viewer.cookie, other.profileId, { action: "PASS" });
    expect(await json(pass)).toMatchObject({ action: "PASS", changed: true });
    const rows = await getDb().roommateDiscoveryAction.findMany();
    expect(rows).toMatchObject([
      { actorUserId: viewer.userId, targetUserId: other.userId, action: "PASS" },
    ]);

    const d = await json(await detail(viewer.cookie, other.profileId));
    expect(d).toMatchObject({ action: "PASS", own: false });

    expect(await json(await undo(viewer.cookie, other.profileId))).toMatchObject({
      action: null,
      changed: true,
    });
    expect(await json(await undo(viewer.cookie, other.profileId))).toMatchObject({
      changed: false,
    });
    expect(await getDb().roommateDiscoveryAction.count()).toBe(0);
  });

  it("handles identical requests arriving together without duplicates", async () => {
    const viewer = await person("viewer");
    const other = await person("other");
    const results = await Promise.all(
      Array.from({ length: 5 }, () => act(viewer.cookie, other.profileId, { action: "LIKE" })),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await getDb().roommateDiscoveryAction.count()).toBe(1);
  });

  it("a one-sided like is interest only: the other person can't tell", async () => {
    const viewer = await person("viewer");
    const other = await person("other");
    await act(viewer.cookie, other.profileId, { action: "LIKE" });
    // Nothing besides the like is created (mutual likes are covered in matching.test.ts).
    expect(await getDb().roommateDiscoveryAction.count()).toBe(1);
    expect(await getDb().match.count()).toBe(0);
    const theirView = await json(await detail(other.cookie, viewer.profileId));
    expect(theirView.action).toBeNull(); // their own action (none), never the viewer's
    expect(JSON.stringify(theirView)).not.toMatch(/likedYou|mutual|match/i);
  });

  it("refuses self-actions (API and database), invalid actions and unavailable people", async () => {
    const viewer = await person("viewer");
    const hidden = await person("hidden", { visibility: "HIDDEN" });
    const noHousing = await person("nohousing", { housing: null });

    const self = await act(viewer.cookie, viewer.profileId, { action: "LIKE" });
    expect(self.status).toBe(422);
    expect((await errorOf(self)).code).toBe("CANNOT_ACT_ON_SELF");
    await expect(
      getDb().roommateDiscoveryAction.create({
        data: { actorUserId: viewer.userId, targetUserId: viewer.userId, action: "LIKE" },
      }),
    ).rejects.toThrow();

    for (const body of [{ action: "SUPERLIKE" }, {}, { action: "LIKE", targetUserId: "x" }]) {
      expect((await act(viewer.cookie, hidden.profileId, body)).status).toBe(400);
    }
    for (const id of [
      hidden.profileId,
      noHousing.profileId,
      "not-a-uuid",
      "00000000-0000-4000-8000-000000000000",
    ]) {
      const r = await act(viewer.cookie, id, { action: "LIKE" });
      expect(r.status, id).toBe(404);
    }
    expect((await detail(viewer.cookie, hidden.profileId)).status).toBe(404);
    expect(await getDb().roommateDiscoveryAction.count()).toBe(0);

    const own = await json(await detail(viewer.cookie, viewer.profileId));
    expect(own).toMatchObject({ own: true, action: null });
  });

  it("rejects cross-site requests", async () => {
    const viewer = await person("viewer");
    const other = await person("other");
    const r = await act(
      viewer.cookie,
      other.profileId,
      { action: "LIKE" },
      {
        origin: "https://evil.example",
      },
    );
    expect(r.status).toBe(403);
    expect(await getDb().roommateDiscoveryAction.count()).toBe(0);
    expect(ORIGIN).toBe("http://localhost:3000");
  });

  it("'show people I passed' clears passes and keeps likes", async () => {
    const viewer = await person("viewer");
    const a = await person("a");
    const b = await person("b");
    await act(viewer.cookie, a.profileId, { action: "LIKE" });
    await act(viewer.cookie, b.profileId, { action: "PASS" });
    const r = await clearPasses(viewer.cookie);
    expect(await json(r)).toEqual({ cleared: 1 });
    expect(await names(viewer.cookie)).toEqual(["Name b"]);
    expect(await getDb().roommateDiscoveryAction.findMany({ select: { action: true } })).toEqual([
      { action: "LIKE" },
    ]);
  });

  it("rate-limits actions per user", async () => {
    const viewer = await person("viewer");
    const other = await person("other");
    for (let i = 0; i < 300; i += 1) limiters.roommateActionsPerUser.hit(viewer.userId);
    const r = await act(viewer.cookie, other.profileId, { action: "LIKE" });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBeTruthy();
    expect(await getDb().roommateDiscoveryAction.count()).toBe(0);
  });

  it("answers 503 and stores nothing when the database fails mid-request", async () => {
    const viewer = await person("viewer");
    const other = await person("other");
    // The like is written inside a transaction (Phase 8): fail its upsert there, so this also
    // checks that the transaction rolls back.
    const db = getDb();
    const realTransaction = db.$transaction.bind(db) as (
      fn: (tx: object) => Promise<unknown>,
    ) => Promise<unknown>;
    const failing = (tx: object) =>
      new Proxy(tx, {
        get(target, prop, receiver) {
          const value = Reflect.get(target, prop, receiver);
          if (prop !== "roommateDiscoveryAction") return value;
          return new Proxy(value as object, {
            get(delegate, method, r) {
              if (method !== "upsert") return Reflect.get(delegate, method, r);
              return () =>
                Promise.reject(
                  Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
                );
            },
          });
        },
      });
    const spy = vi
      .spyOn(db, "$transaction")
      .mockImplementationOnce(((fn: (tx: object) => Promise<unknown>) =>
        realTransaction((tx) => fn(failing(tx)))) as never);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await act(viewer.cookie, other.profileId, { action: "LIKE" });
      expect(r.status).toBe(503);
      expect(JSON.stringify(await json(r))).not.toMatch(/ECONNREFUSED|prisma|stack/i);
    } finally {
      spy.mockRestore();
      quiet.mockRestore();
    }
    expect(await getDb().roommateDiscoveryAction.count()).toBe(0);
    // A retry succeeds.
    expect((await act(viewer.cookie, other.profileId, { action: "LIKE" })).status).toBe(200);
  });

  it("deleting an account removes its decisions in both directions", async () => {
    const viewer = await person("viewer");
    const other = await person("other");
    await act(viewer.cookie, other.profileId, { action: "LIKE" });
    await act(other.cookie, viewer.profileId, { action: "PASS" });
    await getDb().user.delete({ where: { id: other.userId } });
    expect(await getDb().roommateDiscoveryAction.count()).toBe(0);
  });
});

/* ═════════════════════════════ Listing discovery ═════════════════════════════ */

describe("listing discovery", () => {
  it("answers 401 without a session", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    for (const r of [
      await roomFeed(undefined),
      await roomDetail(undefined, id),
      await save(undefined, id),
      await unsave(undefined, id),
      await savedGet(apiRequest("/api/saved-listings"), undefined),
    ]) {
      expect(r.status).toBe(401);
    }
  });

  it("shows only active listings of active accounts, never the viewer's own", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    const active = await listing(host);
    await listing(host, {}, "DRAFT");
    await listing(host, {}, "PENDING_REVIEW");
    await listing(host, {}, "PAUSED");
    await listing(host, {}, "ARCHIVED");
    await listing(host, {}, "REJECTED");
    const own = await listing(viewer);
    const suspendedHost = await person("suspendedhost");
    await listing(suspendedHost);
    await getDb().user.update({
      where: { id: suspendedHost.userId },
      data: { status: "SUSPENDED" },
    });

    expect(await roomIds(viewer.cookie)).toEqual([active]);
    // A viewer without a profile can browse rooms too.
    const browser = await newSignedInUser("browser");
    expect((await roomIds(browser.cookie)).sort()).toEqual([active, own].sort());

    // Unavailable listings are 404 on the detail endpoint.
    const statuses = await getDb().listing.findMany({ select: { id: true, status: true } });
    for (const row of statuses) {
      const r = await roomDetail(viewer.cookie, row.id);
      const visible = row.id === active || row.id === own;
      expect(r.status, row.status).toBe(visible ? 200 : 404);
    }
    expect((await json(await roomDetail(viewer.cookie, own))).own).toBe(true);
  });

  it("returns the public view only: area-level location, no owner id or review notes", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    await listing(host);
    const page = await rooms(viewer.cookie);
    const text = JSON.stringify(page);
    expect(text).not.toContain(host.userId);
    // Photo URLs go through the access-checked route; storage keys (…/<random>.webp) never leak.
    expect(text).not.toMatch(/ownerUserId|rejectionReason|"status"|storageKey|\.webp|PENDING/);
    expect(page.listings[0]).toMatchObject({
      location: { locality: "Koramangala", city: "Bengaluru" },
      card: { depositMinor: 3_000_000, furnishingLabel: "Furnished", bedrooms: 3 },
      saved: false,
    });
    expect(page.listings[0].provider).toEqual({
      displayName: "Name host",
      profileId: host.profileId,
      roleLabel: expect.any(String),
    });
  });

  it("applies filters together", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    const cheap = await listing(host, { rentMinor: 900_000, depositMinor: 1_000_000 });
    const mid = await listing(host, {
      title: "Furnished shared room close to the metro",
      listingType: "SHARED_ROOM",
      rentMinor: 1_200_000,
      roomCapacity: 2,
      availableBeds: 1,
      availableRooms: null,
      furnishing: "SEMI_FURNISHED",
      amenities: ["WIFI", "WASHING_MACHINE"],
      availability: "IMMEDIATE",
      availableFrom: null,
      leaseDuration: "GT_12M",
    });
    const flat = await listing(host, {
      title: "Whole two bedroom flat with balcony",
      listingType: "ENTIRE_FLAT",
      city: "Pune",
      region: "maharashtra",
      locality: "Baner",
      rentMinor: 3_000_000,
      rentBasis: "TOTAL",
      bedrooms: 2,
      availableRooms: null,
      currentOccupants: null,
      maxOccupants: 4,
      propertyType: "INDEPENDENT_HOUSE",
      depositMinor: 9_000_000,
      availableFrom: later,
    });

    expect(await roomIds(viewer.cookie, "?maxRent=12000")).toEqual([cheap, mid].sort());
    expect(await roomIds(viewer.cookie, "?minRent=10000&maxRent=20000")).toEqual([mid]);
    expect(await roomIds(viewer.cookie, "?maxDeposit=10000")).toEqual([cheap]);
    expect(await roomIds(viewer.cookie, "?type=SHARED_ROOM,ENTIRE_FLAT")).toEqual(
      [mid, flat].sort(),
    );
    expect(await roomIds(viewer.cookie, "?city=pune")).toEqual([flat]);
    expect(await roomIds(viewer.cookie, "?locality=koramangala")).toEqual([cheap, mid].sort());
    expect(await roomIds(viewer.cookie, "?property=INDEPENDENT_HOUSE")).toEqual([flat]);
    expect(await roomIds(viewer.cookie, "?furnishing=SEMI_FURNISHED")).toEqual([mid]);
    expect(await roomIds(viewer.cookie, "?minBedrooms=3")).toEqual([cheap, mid].sort());
    expect(await roomIds(viewer.cookie, "?amenities=WIFI,WASHING_MACHINE")).toEqual([mid]);
    expect(await roomIds(viewer.cookie, "?amenities=WIFI,GEYSER")).toEqual([cheap, flat].sort());
    expect(await roomIds(viewer.cookie, `?availableBy=${todayInMarket()}`)).toEqual([mid]);
    expect(await roomIds(viewer.cookie, `?availableBy=${soon}`)).toEqual([cheap, mid].sort());
    expect(await roomIds(viewer.cookie, "?stay=GT_12M")).toEqual([mid]);
    expect(await roomIds(viewer.cookie, "?type=PRIVATE_ROOM&maxRent=8000")).toEqual([]);

    for (const query of [
      "?maxRent=-1",
      "?type=CASTLE",
      "?minBedrooms=0",
      "?minRent=5&maxRent=1",
      "?amenities=HELIPAD",
    ]) {
      expect((await roomFeed(viewer.cookie, query)).status, query).toBe(400);
    }
  });

  it("sorts by rent and pages through results", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    const ids: Record<number, string> = {};
    for (const rent of [1_400_000, 900_000, 1_100_000, 2_000_000, 1_100_000]) {
      ids[rent] = await listing(host, { rentMinor: rent });
    }
    const rentOrder = async (sort: string) => {
      const seen: number[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page: { listings: ListingOut[]; nextCursor: string | null } = await rooms(
          viewer.cookie,
          `?sort=${sort}&limit=2${cursor ? `&cursor=${cursor}` : ""}`,
        );
        seen.push(...page.listings.map((l) => (l.rent as { amountMinor: number }).amountMinor));
        cursor = page.nextCursor;
        pages += 1;
      } while (cursor && pages < 10);
      return { seen, pages };
    };
    expect(await rentOrder("rent_asc")).toEqual({
      seen: [900_000, 1_100_000, 1_100_000, 1_400_000, 2_000_000],
      pages: 3,
    });
    expect((await rentOrder("rent_desc")).seen).toEqual([
      2_000_000, 1_400_000, 1_100_000, 1_100_000, 900_000,
    ]);
    const newest = await rooms(viewer.cookie, "?sort=newest&limit=30");
    expect(newest.listings).toHaveLength(5);
    expect(new Set(newest.listings.map((l) => l.id)).size).toBe(5);
  });
});

/* ═════════════════════════════ Saved listings ═════════════════════════════ */

describe("saved listings", () => {
  it("saves once, shows the saved state everywhere, and unsaves idempotently", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    const id = await listing(host);

    const first = await save(viewer.cookie, id);
    expect(first.status).toBe(200);
    expect(await json(first)).toEqual({ listingId: id, saved: true, changed: true });
    expect(await json(await save(viewer.cookie, id))).toMatchObject({ changed: false });
    await Promise.all([save(viewer.cookie, id), save(viewer.cookie, id)]);
    expect(await getDb().savedListing.count()).toBe(1);

    // Persisted: a fresh read (as after a page refresh) reports it as saved.
    expect((await rooms(viewer.cookie)).listings[0].saved).toBe(true);
    expect(((await json(await roomDetail(viewer.cookie, id))).listing as ListingOut).saved).toBe(
      true,
    );
    const list = await savedList(viewer.cookie);
    expect(list.saved).toHaveLength(1);
    expect(list.saved[0]).toMatchObject({ listingId: id, listing: { id, title: COMPLETE.title } });

    expect(await json(await unsave(viewer.cookie, id))).toMatchObject({
      saved: false,
      changed: true,
    });
    expect(await json(await unsave(viewer.cookie, id))).toMatchObject({ changed: false });
    expect((await rooms(viewer.cookie)).listings[0].saved).toBe(false);
    expect((await savedList(viewer.cookie)).saved).toEqual([]);
  });

  it("keeps each person's saved list private to them", async () => {
    const a = await person("a");
    const b = await person("b");
    const host = await person("host");
    const id = await listing(host);
    await save(a.cookie, id);
    expect((await savedList(b.cookie)).saved).toEqual([]);
    expect((await rooms(b.cookie)).listings[0].saved).toBe(false);
    // b removing "it" changes nothing for a.
    await unsave(b.cookie, id);
    expect((await savedList(a.cookie)).saved).toHaveLength(1);
  });

  it("refuses own, unavailable and unknown listings; cross-site requests are blocked", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    const own = await listing(viewer);
    const paused = await listing(host, {}, "PAUSED");
    const draft = await listing(host, {}, "DRAFT");
    const active = await listing(host);

    const r = await save(viewer.cookie, own);
    expect(r.status).toBe(422);
    expect((await errorOf(r)).code).toBe("CANNOT_SAVE_OWN_LISTING");
    for (const id of [paused, draft, "nope", "00000000-0000-4000-8000-000000000000"]) {
      const res = await save(viewer.cookie, id);
      expect(res.status, id).toBe(404);
    }
    expect((await save(viewer.cookie, active, { origin: "https://evil.example" })).status).toBe(
      403,
    );
    expect(await getDb().savedListing.count()).toBe(0);
  });

  it("keeps saved listings that go offline, without their details, until they return", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    const id = await listing(host);
    await save(viewer.cookie, id);
    const pause = await pausePost(
      apiRequest(`/api/listings/${id}/pause`, { body: {}, cookie: host.cookie }),
      listingCtx(id),
    );
    expect(pause.status).toBe(200);

    const offline = await savedList(viewer.cookie);
    expect(offline.saved).toEqual([{ listingId: id, savedAt: expect.any(String), listing: null }]);
    expect(JSON.stringify(offline)).not.toContain(COMPLETE.title);
    // It's out of discovery but can still be removed.
    expect(await roomIds(viewer.cookie)).toEqual([]);

    await getDb().listing.update({ where: { id }, data: { status: "ACTIVE" } });
    expect((await savedList(viewer.cookie)).saved[0].listing).toMatchObject({ id });
    expect((await unsave(viewer.cookie, id)).status).toBe(200);
  });

  it("pages through saved listings and cleans up when the listing or account is deleted", async () => {
    const viewer = await person("viewer");
    const host = await person("host");
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      ids.push(await listing(host, { rentMinor: 1_000_000 + i * 100_000 }));
      await save(viewer.cookie, ids[i]);
    }
    // Give them distinct save times so the order is deterministic.
    for (const [i, listingId] of ids.entries()) {
      await getDb().savedListing.update({
        where: { userId_listingId: { userId: viewer.userId, listingId } },
        data: { createdAt: new Date(Date.now() - (3 - i) * 60_000) },
      });
    }
    const first = await savedList(viewer.cookie);
    expect(first.saved.map((s) => s.listingId)).toEqual([...ids].reverse());
    expect(first.nextCursor).toBeNull();
    const bad = await savedGet(
      apiRequest("/api/saved-listings?cursor=garbage", { cookie: viewer.cookie }),
      undefined,
    );
    expect(bad.status).toBe(400);

    await getDb().user.delete({ where: { id: host.userId } });
    expect(await getDb().savedListing.count()).toBe(0);
  });
});
