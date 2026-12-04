import { describe, expect, it } from "vitest";
import { GET as interestsGet } from "@/app/api/interests/route";
import { GET as meGet, PATCH as mePatch } from "@/app/api/profile/me/route";
import { GET as previewGet } from "@/app/api/profile/me/preview/route";
import { POST as createPost } from "@/app/api/profile/route";
import * as publicRoute from "@/app/api/profiles/[profileId]/route";
import { getDb } from "@/server/db";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();

const BASE = {
  displayName: "Meera",
  occupationCategory: "STUDENT",
  occupationTitle: "M.Des student",
  bio: "Calm, tidy, likes early mornings.",
  prompts: { enjoy: "Long walks and cooking for friends." },
  interests: ["badminton", "cooking", "reading"],
  visibility: "DISCOVERABLE",
};

const create = (cookie: string | undefined, body: unknown) =>
  createPost(apiRequest("/api/profile", { body, cookie }), undefined);
const patch = (cookie: string | undefined, body: unknown) =>
  mePatch(apiRequest("/api/profile/me", { method: "PATCH", body, cookie }), undefined);
const getMe = (cookie?: string) => meGet(apiRequest("/api/profile/me", { cookie }), undefined);
const getPublic = (cookie: string | undefined, id: string) =>
  publicRoute.GET(apiRequest(`/api/profiles/${id}`, { cookie }), {
    params: Promise.resolve({ profileId: id }),
  });
const getPreview = (cookie: string) =>
  previewGet(apiRequest("/api/profile/me/preview", { cookie }), undefined);

type Profile = Record<string, unknown> & { id: string; version: number };
async function profileOf(response: Response): Promise<Profile> {
  return ((await json(response)).profile ?? null) as Profile;
}

const PRIVATE_LEAKS = /@example\.com|userId|user_id|passwordHash|"email"|"status"|sessions/;

describe("authentication is required", () => {
  it.each([
    ["GET /api/profile/me", () => getMe()],
    ["POST /api/profile", () => create(undefined, BASE)],
    ["PATCH /api/profile/me", () => patch(undefined, { version: 1, bio: "x" })],
    ["GET /api/profiles/:id", () => getPublic(undefined, crypto.randomUUID())],
    ["GET /api/interests", () => interestsGet(apiRequest("/api/interests"), undefined)],
  ])("%s answers 401 without a session", async (_name, run) => {
    const response = await run();
    expect(response.status).toBe(401);
  });
});

describe("GET /api/interests", () => {
  it("returns the seeded catalog grouped by category", async () => {
    const { cookie } = await newSignedInUser("cat");
    const response = await interestsGet(apiRequest("/api/interests", { cookie }), undefined);
    const { interests } = (await json(response)) as {
      interests: { slug: string; category: string }[];
    };
    expect(interests.length).toBeGreaterThanOrEqual(25);
    expect(interests.map((i) => i.slug)).toEqual(
      expect.arrayContaining(["badminton", "anime", "startups"]),
    );
    const order = ["SPORTS", "MUSIC_CREATIVE", "ENTERTAINMENT", "LIFESTYLE"];
    const categories = interests.map((i) => order.indexOf(i.category));
    expect([...categories].sort((a, b) => a - b)).toEqual(categories);
  });

  it("omits retired interests", async () => {
    const { cookie } = await newSignedInUser("cat2");
    await getDb().interest.update({ where: { slug: "flute" }, data: { isActive: false } });
    const { interests } = (await json(
      await interestsGet(apiRequest("/api/interests", { cookie }), undefined),
    )) as { interests: { slug: string }[] };
    expect(interests.map((i) => i.slug)).not.toContain("flute");
  });
});

describe("POST /api/profile (create)", () => {
  it("creates a profile and returns the owner view", async () => {
    const { cookie, userId } = await newSignedInUser("a");
    expect((await getMe(cookie)).status).toBe(404);

    const response = await create(cookie, BASE);
    expect(response.status).toBe(201);
    const profile = await profileOf(response);
    expect(profile).toMatchObject({
      displayName: "Meera",
      occupationCategory: "STUDENT",
      occupationTitle: "M.Des student",
      visibility: "DISCOVERABLE",
      version: 1,
      photo: null,
    });
    expect((profile.interests as { slug: string }[]).map((i) => i.slug)).toEqual(
      expect.arrayContaining(["badminton", "cooking", "reading"]),
    );
    expect(profile.prompts).toEqual([
      {
        key: "enjoy",
        question: "What do you enjoy doing?",
        answer: "Long walks and cooking for friends.",
      },
    ]);
    // basics + bio + 3 interests + prompt = 4 of 7 (no photo, lifestyle or housing yet)
    expect(profile.completion).toMatchObject({ done: 4, total: 7, percent: 57 });
    expect(JSON.stringify(profile)).not.toMatch(PRIVATE_LEAKS);
    expect(JSON.stringify(profile)).not.toContain(userId);
    expect((await getMe(cookie)).status).toBe(200);
  });

  it("needs only a display name and occupation category; defaults to Limited", async () => {
    const { cookie } = await newSignedInUser("min");
    const response = await create(cookie, {
      displayName: "  Ravi   K ",
      occupationCategory: "OTHER",
    });
    expect(response.status).toBe(201);
    const profile = await profileOf(response);
    expect(profile).toMatchObject({
      displayName: "Ravi K",
      visibility: "LIMITED",
      bio: null,
      occupationTitle: null,
      interests: [],
      prompts: [],
    });
    expect(profile.completion).toMatchObject({ done: 1, percent: 14 });
  });

  it.each([
    ["missing display name", { occupationCategory: "STUDENT" }, "displayName"],
    ["blank display name", { displayName: "   ", occupationCategory: "STUDENT" }, "displayName"],
    ["missing occupation", { displayName: "Meera" }, "occupationCategory"],
    ["unknown occupation", { ...BASE, occupationCategory: "ASTRONAUT" }, "occupationCategory"],
    ["unknown visibility", { ...BASE, visibility: "PUBLIC" }, "visibility"],
    ["bio too long", { ...BASE, bio: "x".repeat(501) }, "bio"],
    ["name too long", { ...BASE, displayName: "x".repeat(41) }, "displayName"],
    ["unknown prompt", { ...BASE, prompts: { favourite_colour: "blue" } }, "prompts"],
    ["answer too long", { ...BASE, prompts: { enjoy: "x".repeat(301) } }, "prompts"],
    ["duplicate interests", { ...BASE, interests: ["cricket", "cricket"] }, "interests"],
    [
      "too many interests",
      {
        ...BASE,
        interests: [
          "badminton",
          "cricket",
          "football",
          "basketball",
          "running",
          "gym",
          "yoga",
          "swimming",
          "singing",
          "guitar",
          "flute",
          "music",
          "dance",
        ],
      },
      "interests",
    ],
    ["malformed interest id", { ...BASE, interests: ["../etc"] }, "interests"],
    ["unknown interest", { ...BASE, interests: ["badminton", "underwater-hockey"] }, "interests"],
  ])("rejects %s with 400", async (_label, body, field) => {
    const { cookie } = await newSignedInUser(`bad-${field}-${Math.random()}`);
    const response = await create(cookie, body);
    expect(response.status).toBe(400);
    const { error } = (await json(response)) as { error: { code: string; fieldErrors: object } };
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.fieldErrors).toHaveProperty(field);
    expect(await getDb().profile.count()).toBe(0);
  });

  it("rejects a retired (deleted) interest", async () => {
    const { cookie } = await newSignedInUser("retired");
    await getDb().interest.update({ where: { slug: "cricket" }, data: { isActive: false } });
    const response = await create(cookie, { ...BASE, interests: ["cricket"] });
    expect(response.status).toBe(400);
  });

  it("refuses a second profile for the same account (409), even when racing", async () => {
    const { cookie } = await newSignedInUser("dup");
    const results = await Promise.all([
      create(cookie, BASE),
      create(cookie, BASE),
      create(cookie, BASE),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await getDb().profile.count()).toBe(1);
    expect((await json(await create(cookie, BASE))).error).toMatchObject({
      code: "PROFILE_EXISTS",
    });
  });

  it("ignores client-supplied ownership fields", async () => {
    const a = await newSignedInUser("owner-a");
    const b = await newSignedInUser("owner-b");
    const response = await create(b.cookie, {
      ...BASE,
      userId: a.userId,
      id: crypto.randomUUID(),
      version: 99,
    });
    expect(response.status).toBe(201);
    const row = await getDb().profile.findFirstOrThrow();
    expect(row.userId).toBe(b.userId);
    expect(row.version).toBe(1);
  });
});

describe("PATCH /api/profile/me (edit)", () => {
  async function withProfile(tag: string) {
    const user = await newSignedInUser(tag);
    const profile = await profileOf(await create(user.cookie, BASE));
    return { ...user, profile };
  }

  it("applies a partial update and keeps everything else", async () => {
    const { cookie, profile } = await withProfile("p1");
    const response = await patch(cookie, { version: profile.version, bio: "Updated bio." });
    expect(response.status).toBe(200);
    const updated = await profileOf(response);
    expect(updated).toMatchObject({
      bio: "Updated bio.",
      displayName: "Meera",
      occupationTitle: "M.Des student",
      visibility: "DISCOVERABLE",
      version: 2,
    });
    expect(updated.interests).toEqual(profile.interests);
    expect(updated.prompts).toEqual(profile.prompts);
  });

  it("clears optional fields with null or empty strings and normalises text", async () => {
    const { cookie, profile } = await withProfile("p2");
    const updated = await profileOf(
      await patch(cookie, {
        version: profile.version,
        bio: "   ",
        occupationTitle: null,
        prompts: { enjoy: null, looking_for: "  Someone tidy.\r\n\r\n\r\n\r\nAnd kind.  " },
      }),
    );
    expect(updated.bio).toBeNull();
    expect(updated.occupationTitle).toBeNull();
    expect(updated.prompts).toEqual([
      {
        key: "looking_for",
        question: "What are you looking for in a roommate?",
        answer: "Someone tidy.\n\nAnd kind.",
      },
    ]);
  });

  it("adds and removes interests; the stored set matches exactly", async () => {
    const { cookie, profile } = await withProfile("p3");
    const updated = await profileOf(
      await patch(cookie, { version: profile.version, interests: ["anime", "badminton"] }),
    );
    expect((updated.interests as { slug: string }[]).map((i) => i.slug).sort()).toEqual([
      "anime",
      "badminton",
    ]);
    expect(await getDb().profileInterest.count()).toBe(2);

    const cleared = await profileOf(
      await patch(cookie, { version: updated.version, interests: [] }),
    );
    expect(cleared.interests).toEqual([]);
    expect(await getDb().profileInterest.count()).toBe(0);
  });

  it("rejects invalid updates and leaves the profile unchanged", async () => {
    const { cookie, profile } = await withProfile("p4");
    for (const body of [
      { version: profile.version, displayName: "" },
      { version: profile.version, interests: ["gym", "gym"] },
      { version: profile.version, interests: ["no-such-interest"] },
      { version: profile.version, visibility: "EVERYONE" },
      { version: profile.version },
      { displayName: "No version" },
    ]) {
      expect((await patch(cookie, body)).status, JSON.stringify(body)).toBe(400);
    }
    const after = await profileOf(await getMe(cookie));
    expect(after.version).toBe(profile.version);
    expect(after.displayName).toBe("Meera");
  });

  it("detects a stale version (409) and returns the current profile", async () => {
    const { cookie, profile } = await withProfile("p5");
    await patch(cookie, { version: profile.version, bio: "From tab one." });
    const stale = await patch(cookie, { version: profile.version, bio: "From tab two." });
    expect(stale.status).toBe(409);
    const body = (await json(stale)) as { error: { code: string }; profile: Profile };
    expect(body.error.code).toBe("PROFILE_VERSION_CONFLICT");
    expect(body.profile).toMatchObject({ bio: "From tab one.", version: 2 });
  });

  it("lets exactly one of two concurrent saves win", async () => {
    const { cookie, profile } = await withProfile("p6");
    const results = await Promise.all([
      patch(cookie, { version: profile.version, bio: "A" }),
      patch(cookie, { version: profile.version, bio: "B" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("answers 404 when the user has no profile yet", async () => {
    const { cookie } = await newSignedInUser("none");
    const response = await patch(cookie, { version: 1, bio: "x" });
    expect(response.status).toBe(404);
    expect((await json(response)).error).toMatchObject({ code: "PROFILE_NOT_FOUND" });
  });

  it("cannot touch another user's profile: writes only ever target the session's own profile", async () => {
    const a = await withProfile("victim");
    const b = await withProfile("attacker");
    const response = await patch(b.cookie, {
      version: b.profile.version,
      bio: "pwned",
      id: a.profile.id,
      userId: a.userId,
    });
    expect(response.status).toBe(200);
    const victim = await getDb().profile.findUniqueOrThrow({ where: { userId: a.userId } });
    expect(victim.bio).toBe(BASE.bio);
    // There is no write endpoint addressed by profile id at all.
    expect(Object.keys(publicRoute)).toEqual(["GET"]);
  });

  it("refuses cross-site writes", async () => {
    const { cookie, profile } = await withProfile("csrf");
    const response = mePatch(
      apiRequest("/api/profile/me", {
        method: "PATCH",
        body: { version: profile.version, bio: "x" },
        cookie,
        headers: { origin: "https://evil.example" },
      }),
      undefined,
    );
    expect((await response).status).toBe(403);
  });

  it("keeps completion consistent with the data after each edit", async () => {
    const { cookie } = await newSignedInUser("comp");
    let profile = await profileOf(
      await create(cookie, { displayName: "Ana", occupationCategory: "OTHER" }),
    );
    expect(profile.completion).toMatchObject({ percent: 14 });
    profile = await profileOf(await patch(cookie, { version: profile.version, bio: "Hello" }));
    expect(profile.completion).toMatchObject({ percent: 29 });
    profile = await profileOf(
      await patch(cookie, { version: profile.version, interests: ["gym", "yoga"] }),
    );
    expect(profile.completion).toMatchObject({ percent: 29 }); // 2 < 3 recommended
    profile = await profileOf(
      await patch(cookie, { version: profile.version, interests: ["gym", "yoga", "anime"] }),
    );
    expect(profile.completion).toMatchObject({ percent: 43 });
    // Optional details outside the checklist never lower the number.
    profile = await profileOf(
      await patch(cookie, { version: profile.version, occupationTitle: null }),
    );
    expect(profile.completion).toMatchObject({ percent: 43 });
  });
});

describe("public profile and privacy", () => {
  async function owner(visibility: string) {
    const user = await newSignedInUser(`own-${visibility}-${Math.random()}`);
    const profile = await profileOf(await create(user.cookie, { ...BASE, visibility }));
    return { ...user, profile };
  }

  it("shows a Discoverable profile's public fields — and nothing private", async () => {
    const a = await owner("DISCOVERABLE");
    const viewer = await newSignedInUser("viewer1");
    const response = await getPublic(viewer.cookie, a.profile.id);
    expect(response.status).toBe(200);
    const profile = await profileOf(response);
    expect(Object.keys(profile).sort()).toEqual(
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
    expect(profile).toMatchObject({
      bio: BASE.bio,
      verification: [],
      occupationTitle: "M.Des student",
      detailsRestricted: false,
    });
    const text = JSON.stringify(profile);
    expect(text).not.toMatch(PRIVATE_LEAKS);
    expect(text).not.toContain(a.userId);
    expect(text).not.toMatch(/version|visibility|createdAt|updatedAt|completion/);
  });

  it("shows only the basics of a Limited profile", async () => {
    const a = await owner("LIMITED");
    const viewer = await newSignedInUser("viewer2");
    const profile = await profileOf(await getPublic(viewer.cookie, a.profile.id));
    expect(profile).toMatchObject({
      displayName: "Meera",
      occupationCategory: "STUDENT",
      occupationTitle: null,
      bio: null,
      prompts: [],
      detailsRestricted: true,
    });
    expect((profile.interests as unknown[]).length).toBe(3);
  });

  it("answers the same 404 for Hidden, unknown, malformed and suspended profiles", async () => {
    const hidden = await owner("HIDDEN");
    const suspended = await owner("DISCOVERABLE");
    await getDb().user.update({ where: { id: suspended.userId }, data: { status: "SUSPENDED" } });
    const viewer = await newSignedInUser("viewer3");

    const bodies = [];
    for (const id of [
      hidden.profile.id,
      crypto.randomUUID(),
      "not-a-uuid",
      "../../etc/passwd",
      suspended.profile.id,
    ]) {
      const response = await getPublic(viewer.cookie, id);
      expect(response.status, id).toBe(404);
      bodies.push(await json(response));
    }
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);

    // The owner too: Hidden means hidden from the public endpoint (use the preview instead).
    expect((await getPublic(hidden.cookie, hidden.profile.id)).status).toBe(404);
  });

  it("the owner's preview matches what members see, per visibility", async () => {
    const a = await owner("DISCOVERABLE");
    const viewer = await newSignedInUser("viewer4");
    const preview = (
      (await json(await getPreview(a.cookie))) as { preview: Record<string, unknown> }
    ).preview;
    expect(preview.visibility).toBe("DISCOVERABLE");
    expect(preview.photoNotice).toBe("none");
    expect(preview.asSeenByMembers).toEqual(
      await profileOf(await getPublic(viewer.cookie, a.profile.id)),
    );

    await patch(a.cookie, { version: a.profile.version, visibility: "HIDDEN" });
    const hidden = (
      (await json(await getPreview(a.cookie))) as { preview: Record<string, unknown> }
    ).preview;
    expect(hidden).toMatchObject({ visibility: "HIDDEN", asSeenByMembers: null });
  });

  it("hides retired interests from every view without failing", async () => {
    const a = await owner("DISCOVERABLE");
    await getDb().interest.update({ where: { slug: "reading" }, data: { isActive: false } });
    const viewer = await newSignedInUser("viewer5");
    const mine = await profileOf(await getMe(a.cookie));
    const theirs = await profileOf(await getPublic(viewer.cookie, a.profile.id));
    for (const p of [mine, theirs]) {
      expect((p.interests as { slug: string }[]).map((i) => i.slug)).not.toContain("reading");
    }
  });

  it("deleting an account removes its profile and children (cascade)", async () => {
    const a = await owner("DISCOVERABLE");
    await getDb().user.delete({ where: { id: a.userId } });
    expect(await getDb().profile.count()).toBe(0);
    expect(await getDb().profileInterest.count()).toBe(0);
    expect(await getDb().profilePromptAnswer.count()).toBe(0);
  });
});
