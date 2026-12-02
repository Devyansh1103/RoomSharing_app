import { describe, expect, it } from "vitest";
import {
  DELETE as meDelete,
  GET as meGet,
  PATCH as mePatch,
} from "@/app/api/housing-preferences/me/route";
import { POST as createPost } from "@/app/api/housing-preferences/route";
import { GET as profileMeGet } from "@/app/api/profile/me/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { GET as publicProfileGet } from "@/app/api/profiles/[profileId]/route";
import { FIELDS } from "@/lib/housing/catalog";
import { addDays, todayInMarket } from "@/lib/housing/values";
import { getDb } from "@/server/db";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();

const soon = addDays(todayInMarket(), 30);
const later = addDays(todayInMarket(), 60);

const MIN = {
  context: "SEEKING_PLACE",
  location: { region: "karnataka", city: "Bengaluru", localities: [] as string[] },
};
const FULL = {
  context: "SEEKING_PLACE",
  location: { region: "karnataka", city: "Bengaluru", localities: ["Koramangala", "HSR Layout"] },
  landmark: "Near Silk Board metro",
  maxCommuteKm: 8,
  rent: { min: 800_000, max: 1_500_000, basis: "PER_PERSON" },
  maxDeposit: 2_500_000,
  maintenanceBudget: 150_000,
  utilityBudget: 200_000,
  accommodationTypes: ["PRIVATE_ROOM", "ENTIRE_FLAT"],
  propertyTypes: ["APARTMENT"],
  occupancy: "SINGLE",
  minBedrooms: 2,
  minBathrooms: 1,
  furnishing: ["FURNISHED", "SEMI_FURNISHED"],
  amenities: {
    noPreference: false,
    items: [
      { amenity: "WIFI", importance: "MUST_HAVE" },
      { amenity: "PARKING", importance: "NICE_TO_HAVE" },
      { amenity: "BALCONY", importance: null },
    ],
  },
  moveIn: { mode: "FROM_DATE", earliest: soon, latest: later },
  leaseDuration: "M6_12",
  accessibilityNeeds: ["STEP_FREE"],
};

const post = (cookie: string | undefined, body: unknown) =>
  createPost(apiRequest("/api/housing-preferences", { body, cookie }), undefined);
const patch = (cookie: string | undefined, body: unknown) =>
  mePatch(apiRequest("/api/housing-preferences/me", { method: "PATCH", body, cookie }), undefined);
const getMe = (cookie?: string) =>
  meGet(apiRequest("/api/housing-preferences/me", { cookie }), undefined);
const del = (cookie?: string) =>
  meDelete(apiRequest("/api/housing-preferences/me", { method: "DELETE", cookie }), undefined);

type Housing = {
  answers: Record<string, unknown>;
  settings: Record<string, { visibility: string; importance: string | null }>;
  version: number;
  currency: string;
  progress: { answered: number; total: number; requiredAnswered: number };
  publicSummary: { items: { key: string }[]; card: { localities: unknown[]; budget: unknown } };
};
const housingOf = async (r: Response) => (await json(r)).housing as Housing;

async function withProfile(tag: string, visibility = "DISCOVERABLE") {
  const user = await newSignedInUser(tag);
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: { displayName: "Ravi", occupationCategory: "STUDENT", visibility },
      cookie: user.cookie,
    }),
    undefined,
  );
  return { ...user, profileId: ((await json(r)).profile as { id: string }).id };
}

describe("authentication and prerequisites", () => {
  it("answers 401 without a session", async () => {
    for (const r of [
      await post(undefined, { answers: MIN }),
      await patch(undefined, { version: 1, answers: { landmark: null } }),
      await getMe(),
      await del(),
    ]) {
      expect(r.status).toBe(401);
    }
  });

  it("requires a profile (404 PROFILE_NOT_FOUND) and reports HOUSING_NOT_FOUND before saving", async () => {
    const bare = await newSignedInUser("bare");
    const r = await post(bare.cookie, { answers: MIN });
    expect(r.status).toBe(404);
    expect((await json(r)).error).toMatchObject({ code: "PROFILE_NOT_FOUND" });
    const { cookie } = await withProfile("nohousing");
    const g = await getMe(cookie);
    expect(g.status).toBe(404);
    expect((await json(g)).error).toMatchObject({ code: "HOUSING_NOT_FOUND" });
  });
});

describe("POST /api/housing-preferences", () => {
  it("saves a minimal record: only situation and location; everything else null", async () => {
    const { cookie } = await withProfile("min");
    const r = await post(cookie, { answers: MIN });
    expect(r.status).toBe(201);
    const h = await housingOf(r);
    expect(Object.keys(h.answers).sort()).toEqual(FIELDS.map((f) => f.key).sort());
    expect(h.answers).toMatchObject({
      ...MIN,
      rent: null,
      amenities: null,
      moveIn: null,
      accessibilityNeeds: null,
    });
    expect(h.currency).toBe("INR");
    expect(h.progress).toMatchObject({ answered: 2, requiredAnswered: 2 });
  });

  it("saves every field, with localities, amenities, importance and dates", async () => {
    const { cookie } = await withProfile("full");
    const h = await housingOf(
      await post(cookie, {
        answers: FULL,
        settings: { rent: { importance: "MUST_HAVE" }, location: { importance: "IMPORTANT" } },
      }),
    );
    // Every key is present (spaceOffered doesn't apply to a seeker → null); amenities come
    // back in catalog order (essentials, room, building, …).
    expect(h.answers).toEqual({
      ...FULL,
      spaceOffered: null,
      amenities: {
        noPreference: false,
        items: [
          { amenity: "WIFI", importance: "MUST_HAVE" },
          { amenity: "BALCONY", importance: null },
          { amenity: "PARKING", importance: "NICE_TO_HAVE" },
        ],
      },
    });
    expect(h.settings.rent).toEqual({ visibility: "MATCHES", importance: "MUST_HAVE" });
    expect(h.settings.location).toEqual({ visibility: "DISCOVERY", importance: "IMPORTANT" });
    expect(h.settings.accessibilityNeeds).toEqual({ visibility: "PRIVATE", importance: null });
    const db = getDb();
    expect(
      await db.housingPreferredLocality.findMany({
        orderBy: { position: "asc" },
        select: { name: true, nameKey: true },
      }),
    ).toEqual([
      { name: "Koramangala", nameKey: "koramangala" },
      { name: "HSR Layout", nameKey: "hsr layout" },
    ]);
    expect(await db.housingAmenityPreference.count()).toBe(3);
    const row = await db.housingPreferences.findFirstOrThrow();
    expect(row.rentMinMinor).toBe(800_000);
    expect(row.moveInEarliest?.toISOString().slice(0, 10)).toBe(soon);
  });

  it("stores the rent of someone with a place as a per-person share", async () => {
    const { cookie } = await withProfile("host");
    const h = await housingOf(
      await post(cookie, {
        answers: {
          context: "HAVE_PLACE",
          location: { region: "maharashtra", city: "Pune", localities: ["Baner"] },
          rent: { min: null, max: 1_200_000, basis: "TOTAL" },
          spaceOffered: "PRIVATE_ROOM",
        },
      }),
    );
    expect(h.answers.rent).toEqual({ min: null, max: 1_200_000, basis: "PER_PERSON" });
  });

  it.each([
    ["missing situation", { location: MIN.location }, "answers.context"],
    ["missing location", { context: "SEEKING_PLACE" }, "answers.location"],
    ["unknown situation", { ...MIN, context: "LANDLORD" }, "answers.context"],
    [
      "unknown region",
      { ...MIN, location: { ...MIN.location, region: "atlantis" } },
      "answers.location",
    ],
    [
      "city with digits",
      { ...MIN, location: { ...MIN.location, city: "City 17" } },
      "answers.location",
    ],
    [
      "duplicate locality (case-insensitive)",
      { ...MIN, location: { ...MIN.location, localities: ["Indiranagar", "  indiranagar "] } },
      "answers.location",
    ],
    [
      "address instead of locality",
      { ...MIN, location: { ...MIN.location, localities: ["Flat 12 Rose Apartments"] } },
      "answers.location",
    ],
    [
      "PIN code",
      { ...MIN, location: { ...MIN.location, localities: ["560034"] } },
      "answers.location",
    ],
    [
      "too many localities",
      {
        ...MIN,
        location: {
          ...MIN.location,
          localities: ["Aa", "Bb", "Cc", "Dd", "Ee", "Ff", "Gg", "Hh", "Ii"],
        },
      },
      "answers.location",
    ],
    ["negative rent", { ...MIN, rent: { min: null, max: -100, basis: "TOTAL" } }, "answers.rent"],
    [
      "min above max",
      { ...MIN, rent: { min: 2_000_000, max: 1_000_000, basis: "TOTAL" } },
      "answers.rent",
    ],
    [
      "paise fraction",
      { ...MIN, rent: { min: null, max: 1_000_050, basis: "TOTAL" } },
      "answers.rent",
    ],
    ["rent without basis", { ...MIN, rent: { min: null, max: 1_000_000 } }, "answers.rent"],
    ["negative deposit", { ...MIN, maxDeposit: -1 }, "answers.maxDeposit"],
    ["deposit as text", { ...MIN, maxDeposit: "25000" }, "answers.maxDeposit"],
    [
      "unknown accommodation type",
      { ...MIN, accommodationTypes: ["CASTLE"] },
      "answers.accommodationTypes",
    ],
    [
      "exclusive furnishing combined",
      { ...MIN, furnishing: ["NO_PREFERENCE", "FURNISHED"] },
      "answers.furnishing",
    ],
    [
      "unknown amenity",
      {
        ...MIN,
        amenities: { noPreference: false, items: [{ amenity: "HELIPAD", importance: null }] },
      },
      "answers.amenities",
    ],
    [
      "duplicate amenity",
      {
        ...MIN,
        amenities: {
          noPreference: false,
          items: [
            { amenity: "WIFI", importance: null },
            { amenity: "WIFI", importance: "MUST_HAVE" },
          ],
        },
      },
      "answers.amenities",
    ],
    [
      "amenities and no-preference together",
      { ...MIN, amenities: { noPreference: true, items: [{ amenity: "WIFI", importance: null }] } },
      "answers.amenities",
    ],
    ["bedrooms out of range", { ...MIN, minBedrooms: 9 }, "answers.minBedrooms"],
    [
      "past move-in date",
      { ...MIN, moveIn: { mode: "FROM_DATE", earliest: "2020-01-01", latest: null } },
      "answers.moveIn",
    ],
    [
      "latest before earliest",
      { ...MIN, moveIn: { mode: "FROM_DATE", earliest: later, latest: soon } },
      "answers.moveIn",
    ],
    [
      "impossible date",
      { ...MIN, moveIn: { mode: "FROM_DATE", earliest: "2027-02-30", latest: null } },
      "answers.moveIn",
    ],
    [
      "dates with 'as soon as possible'",
      { ...MIN, moveIn: { mode: "IMMEDIATE", earliest: soon, latest: null } },
      "answers.moveIn",
    ],
    ["unknown lease", { ...MIN, leaseDuration: "FOREVER" }, "answers.leaseDuration"],
    [
      "health need made public",
      { ...MIN, accessibilityNeeds: ["STEP_FREE"], __settings: true },
      "settings.accessibilityNeeds",
    ],
    [
      "importance where not offered",
      { ...MIN, landmark: "Near the lake", __imp: true },
      "settings.landmark",
    ],
    ["unknown field", { ...MIN, gender: "ANY" }, "answers"],
  ])("rejects %s with 400 and stores nothing", async (_label, input, field) => {
    const { cookie } = await withProfile(`bad-${Math.random()}`);
    const answers = { ...(input as Record<string, unknown>) };
    let settings: object | undefined;
    if (answers.__settings) {
      delete answers.__settings;
      settings = { accessibilityNeeds: { visibility: "DISCOVERY" } };
    }
    if (answers.__imp) {
      delete answers.__imp;
      settings = { landmark: { importance: "MUST_HAVE" } };
    }
    const r = await post(cookie, { answers, ...(settings && { settings }) });
    expect(r.status).toBe(400);
    const { error } = (await json(r)) as { error: { code: string; fieldErrors: object } };
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.fieldErrors).toHaveProperty([field]);
    expect(await getDb().housingPreferences.count()).toBe(0);
  });

  it("rejects fields that don't apply to the situation", async () => {
    const { cookie } = await withProfile("wrongctx");
    const r = await post(cookie, {
      answers: {
        context: "HAVE_PLACE",
        location: MIN.location,
        amenities: { noPreference: true, items: [] },
      },
    });
    expect(r.status).toBe(400);
    expect(((await json(r)).error as { fieldErrors: object }).fieldErrors).toHaveProperty([
      "answers.amenities",
    ]);
  });

  it("allows one record per profile, also when racing", async () => {
    const { cookie } = await withProfile("dup");
    const rs = await Promise.all([
      post(cookie, { answers: MIN }),
      post(cookie, { answers: MIN }),
      post(cookie, { answers: MIN }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await getDb().housingPreferences.count()).toBe(1);
  });
});

describe("PATCH /api/housing-preferences/me", () => {
  async function saved(tag: string, visibility = "DISCOVERABLE") {
    const user = await withProfile(tag, visibility);
    const housing = await housingOf(await post(user.cookie, { answers: FULL }));
    return { ...user, housing };
  }

  it("keeps omitted values and replaces localities and amenities when sent", async () => {
    const { cookie, housing } = await saved("p1");
    const h = await housingOf(
      await patch(cookie, {
        version: housing.version,
        answers: {
          location: { region: "karnataka", city: "Bengaluru", localities: ["Indiranagar"] },
          amenities: { noPreference: true, items: [] },
        },
      }),
    );
    expect(h.version).toBe(2);
    expect(h.answers.location).toEqual({
      region: "karnataka",
      city: "Bengaluru",
      localities: ["Indiranagar"],
    });
    expect(h.answers.amenities).toEqual({ noPreference: true, items: [] });
    expect(h.answers.rent).toEqual(FULL.rent);
    expect(h.answers.furnishing).toEqual(FULL.furnishing);
    expect(await getDb().housingAmenityPreference.count()).toBe(0);
    expect(await getDb().housingPreferredLocality.count()).toBe(1);
  });

  it("clears optional values with null and keeps importance when editing an answer", async () => {
    const { cookie, housing } = await saved("p2");
    let h = await housingOf(
      await patch(cookie, {
        version: housing.version,
        settings: { rent: { importance: "MUST_HAVE" } },
      }),
    );
    h = await housingOf(
      await patch(cookie, {
        version: h.version,
        answers: { rent: { min: null, max: 1_800_000, basis: "TOTAL" }, maintenanceBudget: null },
      }),
    );
    expect(h.settings.rent.importance).toBe("MUST_HAVE");
    expect(h.answers.maintenanceBudget).toBeNull();
    expect(
      await getDb().housingPreferenceSetting.count({ where: { fieldKey: "maintenanceBudget" } }),
    ).toBe(0);
  });

  it("switching to 'I have a place' clears what no longer applies", async () => {
    const { cookie, housing } = await saved("p3");
    const h = await housingOf(
      await patch(cookie, {
        version: housing.version,
        answers: { context: "HAVE_PLACE", spaceOffered: "SHARED_ROOM" },
      }),
    );
    expect(h.answers).toMatchObject({
      context: "HAVE_PLACE",
      spaceOffered: "SHARED_ROOM",
      accommodationTypes: null,
      amenities: null,
      furnishing: null,
      landmark: null,
      maxCommuteKm: null,
      rent: { min: 800_000, max: 1_500_000, basis: "PER_PERSON" },
    });
    expect(await getDb().housingAmenityPreference.count()).toBe(0);
  });

  it("rejects invalid or required-clearing updates without changing anything", async () => {
    const { cookie, housing } = await saved("p4");
    for (const body of [
      { version: housing.version },
      { version: housing.version, answers: { location: null } },
      { version: housing.version, answers: { rent: { min: 5_000_00, max: 100, basis: "TOTAL" } } },
      { answers: { landmark: null } },
    ]) {
      expect((await patch(cookie, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await housingOf(await getMe(cookie))).version).toBe(housing.version);
  });

  it("detects stale versions; exactly one concurrent save wins", async () => {
    const { cookie, housing } = await saved("p5");
    const rs = await Promise.all([
      patch(cookie, { version: housing.version, answers: { leaseDuration: "GT_12M" } }),
      patch(cookie, { version: housing.version, answers: { leaseDuration: "M1_3" } }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const conflict = (await json(rs.find((r) => r.status === 409)!)) as {
      error: { code: string };
      housing: Housing;
    };
    expect(conflict.error.code).toBe("HOUSING_VERSION_CONFLICT");
    expect(conflict.housing.version).toBe(2);
  });

  it("only edits the session user's own preferences", async () => {
    const victim = await saved("victim");
    const attacker = await saved("attacker");
    expect(
      (
        await patch(attacker.cookie, {
          version: attacker.housing.version,
          answers: { leaseDuration: "LT_1M" },
          userId: victim.userId,
        })
      ).status,
    ).toBe(400);
    await patch(attacker.cookie, {
      version: attacker.housing.version,
      answers: { leaseDuration: "LT_1M" },
    });
    const row = await getDb().housingPreferences.findUniqueOrThrow({
      where: { profileId: victim.profileId },
    });
    expect(row.leaseDuration).toBe("M6_12");
  });

  it("refuses cross-site writes", async () => {
    const { cookie, housing } = await saved("csrf");
    const r = await mePatch(
      apiRequest("/api/housing-preferences/me", {
        method: "PATCH",
        body: { version: housing.version, answers: { leaseDuration: "LT_1M" } },
        cookie,
        headers: { origin: "https://evil.example" },
      }),
      undefined,
    );
    expect(r.status).toBe(403);
  });
});

describe("privacy (public profile is the only public view)", () => {
  const publicProfile = async (viewerCookie: string, profileId: string) =>
    publicProfileGet(apiRequest(`/api/profiles/${profileId}`, { cookie: viewerCookie }), {
      params: Promise.resolve({ profileId }),
    });

  it("shares only 'On my profile' fields of a Discoverable profile — area level, no budget by default", async () => {
    const owner = await withProfile("pub");
    await post(owner.cookie, { answers: FULL });
    const viewer = await newSignedInUser("viewer");
    const profile = (await json(await publicProfile(viewer.cookie, owner.profileId))).profile as {
      housing: {
        items: { key: string }[];
        card: { localities: unknown[]; budget: unknown; moveInFrom: string };
      };
    };
    expect(profile.housing.items.map((i) => i.key).sort()).toEqual(
      ["accommodationTypes", "context", "leaseDuration", "location", "moveIn"].sort(),
    );
    expect(profile.housing.card).toMatchObject({
      localities: [
        { name: "Koramangala", city: "Bengaluru" },
        { name: "HSR Layout", city: "Bengaluru" },
      ],
      budget: null,
      moveInFrom: soon,
    });
    const text = JSON.stringify(profile);
    for (const leak of [
      "Silk Board",
      "STEP_FREE",
      "Step-free",
      "800000",
      "1500000",
      "2500000",
      "MUST_HAVE",
      "WIFI",
      "Wi-Fi",
      "Furnished",
      "importance",
      "visibility",
    ]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it("shares the budget only after the owner opts in", async () => {
    const owner = await withProfile("optin");
    const h = await housingOf(await post(owner.cookie, { answers: FULL }));
    await patch(owner.cookie, {
      version: h.version,
      settings: { rent: { visibility: "DISCOVERY" } },
    });
    const viewer = await newSignedInUser("viewer2");
    const profile = (await json(await publicProfile(viewer.cookie, owner.profileId))).profile as {
      housing: { card: { budget: unknown } };
    };
    expect(profile.housing.card.budget).toEqual({
      minMinor: 800_000,
      maxMinor: 1_500_000,
      basis: "PER_PERSON",
      currency: "INR",
    });
  });

  it("shares nothing for Limited profiles, and Hidden profiles stay 404", async () => {
    const limited = await withProfile("lim", "LIMITED");
    await post(limited.cookie, { answers: FULL });
    const hidden = await withProfile("hid", "HIDDEN");
    await post(hidden.cookie, { answers: FULL });
    const viewer = await newSignedInUser("viewer3");
    expect(
      (
        (await json(await publicProfile(viewer.cookie, limited.profileId))).profile as {
          housing: unknown;
        }
      ).housing,
    ).toBeNull();
    expect((await publicProfile(viewer.cookie, hidden.profileId)).status).toBe(404);
  });

  it("the owner's publicSummary is exactly what members see", async () => {
    const owner = await withProfile("mirror");
    const h = await housingOf(await post(owner.cookie, { answers: FULL }));
    const viewer = await newSignedInUser("viewer4");
    const theirs = (
      (await json(await publicProfile(viewer.cookie, owner.profileId))).profile as {
        housing: unknown;
      }
    ).housing;
    expect(h.publicSummary).toEqual(theirs);
  });
});

describe("DELETE, completion and database integrity", () => {
  it("delete removes everything; completion follows; idempotent", async () => {
    const { cookie } = await withProfile("del");
    await post(cookie, { answers: FULL });
    const item = async () =>
      (
        (await json(await profileMeGet(apiRequest("/api/profile/me", { cookie }), undefined)))
          .profile as { completion: { items: { id: string; done: boolean }[] } }
      ).completion.items.find((i) => i.id === "housing")?.done;
    expect(await item()).toBe(true);
    expect(await json(await del(cookie))).toEqual({ deleted: true });
    expect(await getDb().housingPreferredLocality.count()).toBe(0);
    expect(await getDb().housingAmenityPreference.count()).toBe(0);
    expect(await getDb().housingPreferenceSetting.count()).toBe(0);
    expect(await item()).toBe(false);
    expect(await json(await del(cookie))).toEqual({ deleted: false });
  });

  it("cascades from account deletion", async () => {
    const { cookie, userId } = await withProfile("cascade");
    await post(cookie, { answers: FULL });
    await getDb().user.delete({ where: { id: userId } });
    expect(await getDb().housingPreferences.count()).toBe(0);
    expect(await getDb().housingPreferredLocality.count()).toBe(0);
  });

  it("the database rejects invalid data directly", async () => {
    const { cookie, profileId } = await withProfile("db");
    await post(cookie, { answers: FULL });
    const db = getDb();
    for (const sql of [
      `UPDATE housing_preferences SET region = 'atlantis'`,
      `UPDATE housing_preferences SET rent_min_minor = 9000000, rent_max_minor = 100`,
      `UPDATE housing_preferences SET rent_max_minor = NULL`,
      `UPDATE housing_preferences SET rent_max_minor = 100050`,
      `UPDATE housing_preferences SET max_deposit_minor = -100`,
      `UPDATE housing_preferences SET move_in_mode = 'FROM_DATE', move_in_earliest = NULL`,
      `UPDATE housing_preferences SET move_in_latest = move_in_earliest - 1`,
      `UPDATE housing_preferences SET move_in_mode = 'IMMEDIATE'`,
      `UPDATE housing_preferences SET furnishing = ARRAY['PALACE']::varchar(32)[]`,
      `UPDATE housing_preferences SET currency = 'USD'`,
      `UPDATE housing_preferences SET min_bedrooms = 0`,
      `INSERT INTO housing_preferred_localities (housing_id, name_key, name, position) SELECT id, 'koramangala', 'KORAMANGALA', 5 FROM housing_preferences`,
      `INSERT INTO housing_amenity_preferences (housing_id, amenity) SELECT id, 'HELIPAD' FROM housing_preferences`,
      `UPDATE housing_preference_settings SET visibility = 'DISCOVERY' WHERE field_key = 'accessibilityNeeds'`,
      `INSERT INTO housing_preference_settings (housing_id, field_key, visibility, importance, updated_at) SELECT id, 'landmark', 'PRIVATE', 'MUST_HAVE', now() FROM housing_preferences ON CONFLICT (housing_id, field_key) DO UPDATE SET importance = 'MUST_HAVE'`,
    ]) {
      await expect(db.$executeRawUnsafe(sql), sql).rejects.toThrow();
    }
    await expect(
      db.housingPreferences.create({
        data: { profileId, context: "SEEKING_PLACE", region: "goa", city: "Panaji" },
      }),
    ).rejects.toThrow();
  });
});
