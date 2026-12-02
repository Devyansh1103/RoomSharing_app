import { describe, expect, it } from "vitest";
import * as publicLifestyle from "@/app/api/lifestyle/[profileId]/route";
import { DELETE as meDelete, GET as meGet, PATCH as mePatch } from "@/app/api/lifestyle/me/route";
import { POST as createPost } from "@/app/api/lifestyle/route";
import { GET as profileMeGet } from "@/app/api/profile/me/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { GET as publicProfileGet } from "@/app/api/profiles/[profileId]/route";
import { QUESTIONS } from "@/lib/lifestyle/catalog";
import { getDb } from "@/server/db";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();

const REQUIRED = {
  sleepSchedule: "EARLY_BIRD",
  cleaningFrequency: "WEEKLY",
  noiseTolerance: "MOSTLY_QUIET",
  socialPreference: "BALANCED",
};

/** One valid answer for every question. */
const FULL: Record<string, unknown> = Object.fromEntries(
  QUESTIONS.map((q) => [
    q.key,
    q.kind === "timeRange"
      ? { from: "23:30", to: "00:30" }
      : q.kind === "multi"
        ? [q.options[0].value]
        : q.options[0].value,
  ]),
);

const post = (cookie: string | undefined, body: unknown) =>
  createPost(apiRequest("/api/lifestyle", { body, cookie }), undefined);
const patch = (cookie: string | undefined, body: unknown) =>
  mePatch(apiRequest("/api/lifestyle/me", { method: "PATCH", body, cookie }), undefined);
const getMe = (cookie?: string) => meGet(apiRequest("/api/lifestyle/me", { cookie }), undefined);
const del = (cookie?: string) =>
  meDelete(apiRequest("/api/lifestyle/me", { method: "DELETE", cookie }), undefined);
const getPublic = (cookie: string | undefined, id: string) =>
  publicLifestyle.GET(apiRequest(`/api/lifestyle/${id}`, { cookie }), {
    params: Promise.resolve({ profileId: id }),
  });

type Lifestyle = {
  answers: Record<string, unknown>;
  settings: Record<string, { visibility: string; importance: string | null }>;
  version: number;
  progress: { answered: number; total: number; requiredAnswered: number; requiredTotal: number };
  publicSummary: { items: { key: string }[]; tags: string[] };
};
const lifestyleOf = async (r: Response) => (await json(r)).lifestyle as Lifestyle;

async function withProfile(tag: string, visibility = "DISCOVERABLE") {
  const user = await newSignedInUser(tag);
  const response = await profilePost(
    apiRequest("/api/profile", {
      body: { displayName: "Asha", occupationCategory: "STUDENT", visibility },
      cookie: user.cookie,
    }),
    undefined,
  );
  const profile = (await json(response)).profile as { id: string };
  return { ...user, profileId: profile.id };
}

describe("authentication and prerequisites", () => {
  it("answers 401 without a session on every endpoint", async () => {
    for (const response of [
      await post(undefined, { answers: REQUIRED }),
      await patch(undefined, { version: 1, answers: { diet: null } }),
      await getMe(),
      await del(),
      await getPublic(undefined, crypto.randomUUID()),
    ]) {
      expect(response.status).toBe(401);
    }
  });

  it("requires a profile first (404 PROFILE_NOT_FOUND)", async () => {
    const { cookie } = await newSignedInUser("noprofile");
    for (const response of [await post(cookie, { answers: REQUIRED }), await getMe(cookie)]) {
      expect(response.status).toBe(404);
      expect((await json(response)).error).toMatchObject({ code: "PROFILE_NOT_FOUND" });
    }
  });

  it("reports LIFESTYLE_NOT_FOUND before the questionnaire is saved", async () => {
    const { cookie } = await withProfile("empty");
    const response = await getMe(cookie);
    expect(response.status).toBe(404);
    expect((await json(response)).error).toMatchObject({ code: "LIFESTYLE_NOT_FOUND" });
  });
});

describe("POST /api/lifestyle", () => {
  it("saves a partial questionnaire: required answered, everything else null (not negative)", async () => {
    const { cookie } = await withProfile("partial");
    const response = await post(cookie, { answers: REQUIRED });
    expect(response.status).toBe(201);
    const lifestyle = await lifestyleOf(response);
    expect(Object.keys(lifestyle.answers).sort()).toEqual(QUESTIONS.map((q) => q.key).sort());
    expect(lifestyle.answers).toMatchObject({
      ...REQUIRED,
      smoking: null,
      bedtime: null,
      petComfort: null,
    });
    expect(lifestyle.progress).toMatchObject({
      answered: 4,
      total: QUESTIONS.length,
      requiredAnswered: 4,
      requiredTotal: 4,
    });
    expect(lifestyle.version).toBe(1);
    expect(lifestyle.settings.sleepSchedule).toEqual({ visibility: "DISCOVERY", importance: null });
    expect(lifestyle.settings.smoking).toEqual({ visibility: "PRIVATE", importance: null });
  });

  it("saves every question, including times across midnight and multi-select", async () => {
    const { cookie } = await withProfile("full");
    const lifestyle = await lifestyleOf(await post(cookie, { answers: FULL }));
    expect(lifestyle.answers).toEqual(FULL);
    expect(lifestyle.progress.answered).toBe(QUESTIONS.length);
    const row = await getDb().lifestylePreferences.findFirstOrThrow();
    expect(row.bedtimeFrom).toBe(23 * 60 + 30);
    expect(row.bedtimeTo).toBe(30);
    expect(row.petComfort).toEqual(["DOGS"]);
  });

  it("freezes each answer's visibility when it is answered", async () => {
    const { cookie } = await withProfile("frozen");
    await post(cookie, { answers: { ...REQUIRED, smoking: "NO", petAllergy: "YES" } });
    const rows = await getDb().lifestyleAnswerSetting.findMany({ orderBy: { questionKey: "asc" } });
    expect(rows.map((r) => [r.questionKey, r.visibility])).toEqual(
      expect.arrayContaining([
        ["sleepSchedule", "DISCOVERY"],
        ["smoking", "PRIVATE"],
        ["petAllergy", "PRIVATE"],
      ]),
    );
    expect(rows).toHaveLength(6); // only answered questions have rows
  });

  it("stores importance and custom visibility", async () => {
    const { cookie } = await withProfile("settings");
    const lifestyle = await lifestyleOf(
      await post(cookie, {
        answers: { ...REQUIRED, smokingComfort: "SMOKE_FREE" },
        settings: {
          sleepSchedule: { importance: "MUST_HAVE" },
          smokingComfort: { visibility: "DISCOVERY", importance: "IMPORTANT" },
          noiseTolerance: { visibility: "MATCHES" },
        },
      }),
    );
    expect(lifestyle.settings.sleepSchedule).toEqual({
      visibility: "DISCOVERY",
      importance: "MUST_HAVE",
    });
    expect(lifestyle.settings.smokingComfort).toEqual({
      visibility: "DISCOVERY",
      importance: "IMPORTANT",
    });
    expect(lifestyle.settings.noiseTolerance).toEqual({ visibility: "MATCHES", importance: null });
  });

  it.each([
    [
      "missing required answer",
      { answers: { sleepSchedule: "EARLY_BIRD" } },
      "answers.cleaningFrequency",
    ],
    [
      "required answer null",
      { answers: { ...REQUIRED, noiseTolerance: null } },
      "answers.noiseTolerance",
    ],
    [
      "unknown option",
      { answers: { ...REQUIRED, sleepSchedule: "VAMPIRE" } },
      "answers.sleepSchedule",
    ],
    ["wrong type", { answers: { ...REQUIRED, diet: 42 } }, "answers.diet"],
    [
      "invalid time",
      { answers: { ...REQUIRED, bedtime: { from: "25:00", to: "23:00" } } },
      "answers.bedtime",
    ],
    [
      "12-hour time",
      { answers: { ...REQUIRED, wakeTime: { from: "7am", to: "8am" } } },
      "answers.wakeTime",
    ],
    ["half a range", { answers: { ...REQUIRED, bedtime: { from: "22:00" } } }, "answers.bedtime"],
    ["empty multi-select", { answers: { ...REQUIRED, petComfort: [] } }, "answers.petComfort"],
    [
      "duplicate multi-select",
      { answers: { ...REQUIRED, petComfort: ["DOGS", "DOGS"] } },
      "answers.petComfort",
    ],
    [
      "exclusive combined",
      { answers: { ...REQUIRED, petComfort: ["NONE", "CATS"] } },
      "answers.petComfort",
    ],
    ["unknown question", { answers: { ...REQUIRED, starSign: "LEO" } }, "answers"],
    [
      "importance where not allowed",
      { answers: { ...REQUIRED, diet: "VEGAN" }, settings: { diet: { importance: "MUST_HAVE" } } },
      "settings.diet",
    ],
    [
      "health answer made public",
      {
        answers: { ...REQUIRED, petAllergy: "YES" },
        settings: { petAllergy: { visibility: "DISCOVERY" } },
      },
      "settings.petAllergy",
    ],
    [
      "unknown visibility",
      { answers: REQUIRED, settings: { sleepSchedule: { visibility: "EVERYONE" } } },
      "settings.sleepSchedule",
    ],
    [
      "unknown importance",
      { answers: REQUIRED, settings: { sleepSchedule: { importance: "CRITICAL" } } },
      "settings.sleepSchedule",
    ],
  ])("rejects %s with 400 and stores nothing", async (_label, body, field) => {
    const { cookie } = await withProfile(`bad-${Math.random()}`);
    const response = await post(cookie, body);
    expect(response.status).toBe(400);
    const { error } = (await json(response)) as { error: { code: string; fieldErrors: object } };
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.fieldErrors).toHaveProperty([field]);
    expect(await getDb().lifestylePreferences.count()).toBe(0);
  });

  it("refuses a second record (409), also when racing", async () => {
    const { cookie } = await withProfile("dup");
    const results = await Promise.all([
      post(cookie, { answers: REQUIRED }),
      post(cookie, { answers: REQUIRED }),
      post(cookie, { answers: REQUIRED }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await getDb().lifestylePreferences.count()).toBe(1);
  });
});

describe("PATCH /api/lifestyle/me", () => {
  async function saved(tag: string, visibility = "DISCOVERABLE") {
    const user = await withProfile(tag, visibility);
    const lifestyle = await lifestyleOf(
      await post(user.cookie, {
        answers: { ...REQUIRED, diet: "VEGETARIAN", bedtime: { from: "22:30", to: "23:00" } },
      }),
    );
    return { ...user, lifestyle };
  }

  it("updates only what is sent", async () => {
    const { cookie, lifestyle } = await saved("p1");
    const updated = await lifestyleOf(
      await patch(cookie, { version: lifestyle.version, answers: { sleepSchedule: "NIGHT_OWL" } }),
    );
    expect(updated.version).toBe(2);
    expect(updated.answers).toMatchObject({
      sleepSchedule: "NIGHT_OWL",
      diet: "VEGETARIAN",
      bedtime: { from: "22:30", to: "23:00" },
    });
  });

  it("skipping = clearing an optional answer to null; its settings row goes too", async () => {
    const { cookie, lifestyle } = await saved("p2");
    const updated = await lifestyleOf(
      await patch(cookie, { version: lifestyle.version, answers: { diet: null, bedtime: null } }),
    );
    expect(updated.answers.diet).toBeNull();
    expect(updated.answers.bedtime).toBeNull();
    expect(
      await getDb().lifestyleAnswerSetting.count({
        where: { questionKey: { in: ["diet", "bedtime"] } },
      }),
    ).toBe(0);
    const row = await getDb().lifestylePreferences.findFirstOrThrow();
    expect([row.diet, row.bedtimeFrom, row.bedtimeTo]).toEqual([null, null, null]);
  });

  it("will not clear a required answer", async () => {
    const { cookie, lifestyle } = await saved("p3");
    const response = await patch(cookie, {
      version: lifestyle.version,
      answers: { sleepSchedule: null },
    });
    expect(response.status).toBe(400);
    expect((await lifestyleOf(await getMe(cookie))).answers.sleepSchedule).toBe("EARLY_BIRD");
  });

  it("changes settings alone", async () => {
    const { cookie, lifestyle } = await saved("p4");
    const updated = await lifestyleOf(
      await patch(cookie, {
        version: lifestyle.version,
        settings: { noiseTolerance: { importance: "NICE_TO_HAVE", visibility: "PRIVATE" } },
      }),
    );
    expect(updated.settings.noiseTolerance).toEqual({
      visibility: "PRIVATE",
      importance: "NICE_TO_HAVE",
    });
    expect(updated.answers.noiseTolerance).toBe("MOSTLY_QUIET");
  });

  it("rejects invalid updates without changing anything", async () => {
    const { cookie, lifestyle } = await saved("p5");
    for (const body of [
      { version: lifestyle.version },
      { version: lifestyle.version, answers: {} },
      { answers: { diet: "VEGAN" } },
      { version: lifestyle.version, answers: { diet: "CARNIVORE" } },
      { version: lifestyle.version, answers: { bedtime: { from: "24:00", to: "01:00" } } },
      { version: lifestyle.version, settings: { petAllergy: { visibility: "MATCHES" } } },
    ]) {
      expect((await patch(cookie, body)).status, JSON.stringify(body)).toBe(400);
    }
    const after = await lifestyleOf(await getMe(cookie));
    expect(after.version).toBe(lifestyle.version);
    expect(after.answers.diet).toBe("VEGETARIAN");
  });

  it("detects stale versions and lets exactly one concurrent save win", async () => {
    const { cookie, lifestyle } = await saved("p6");
    const results = await Promise.all([
      patch(cookie, { version: lifestyle.version, answers: { sleepSchedule: "NIGHT_OWL" } }),
      patch(cookie, { version: lifestyle.version, answers: { sleepSchedule: "FLEXIBLE" } }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const conflict = results.find((r) => r.status === 409)!;
    const body = (await json(conflict)) as { error: { code: string }; lifestyle: Lifestyle };
    expect(body.error.code).toBe("LIFESTYLE_VERSION_CONFLICT");
    expect(body.lifestyle.version).toBe(2);
  });

  it("only ever edits the session user's own answers", async () => {
    const a = await saved("victim");
    const b = await saved("attacker");
    const response = await patch(b.cookie, {
      version: b.lifestyle.version,
      answers: { sleepSchedule: "NIGHT_OWL" },
      profileId: a.profileId,
    } as unknown as object);
    expect(response.status).toBe(400); // unknown fields are rejected outright
    await patch(b.cookie, {
      version: b.lifestyle.version,
      answers: { sleepSchedule: "NIGHT_OWL" },
    });
    const victim = await getDb().lifestylePreferences.findUniqueOrThrow({
      where: { profileId: a.profileId },
    });
    expect(victim.sleepSchedule).toBe("EARLY_BIRD");
    expect(Object.keys(publicLifestyle)).toEqual(["GET"]); // no write route addressed by id
  });

  it("refuses cross-site writes", async () => {
    const { cookie, lifestyle } = await saved("csrf");
    const response = await mePatch(
      apiRequest("/api/lifestyle/me", {
        method: "PATCH",
        body: { version: lifestyle.version, answers: { sleepSchedule: "NIGHT_OWL" } },
        cookie,
        headers: { origin: "https://evil.example" },
      }),
      undefined,
    );
    expect(response.status).toBe(403);
  });
});

describe("privacy", () => {
  async function discoverable(tag: string, visibility = "DISCOVERABLE") {
    const user = await withProfile(tag, visibility);
    await post(user.cookie, {
      answers: {
        ...REQUIRED,
        workRoutine: "WFH",
        guestFrequency: "PREFER_NOT_TO_SAY",
        overnightGuests: "NOT_OK", // matches-only by default
        smoking: "YES", // sensitive, private by default
        diet: "VEGAN", // sensitive, private by default
        petAllergy: "YES", // health, locked private
        smokingComfort: "SMOKE_FREE",
      },
      settings: { sleepSchedule: { importance: "MUST_HAVE" } },
    });
    return user;
  }

  it("shows only 'On my profile' answers — no sensitive, matches-only, declined or importance data", async () => {
    const owner = await discoverable("pub");
    const viewer = await newSignedInUser("viewer");
    const response = await getPublic(viewer.cookie, owner.profileId);
    expect(response.status).toBe(200);
    const body = (await json(response)) as {
      lifestyle: { items: { key: string }[]; tags: string[] };
      restricted: boolean;
    };
    expect(body.restricted).toBe(false);
    expect(body.lifestyle.items.map((i) => i.key).sort()).toEqual(
      [
        "cleaningFrequency",
        "noiseTolerance",
        "sleepSchedule",
        "socialPreference",
        "workRoutine",
      ].sort(),
    );
    expect(body.lifestyle.tags).toEqual(
      expect.arrayContaining(["Early bird", "Works from home", "Quiet environment"]),
    );
    const text = JSON.stringify(body);
    for (const leak of [
      "smoking",
      "Vegan",
      "petAllergy",
      "overnightGuests",
      "PREFER_NOT_TO_SAY",
      "guestFrequency",
      "MUST_HAVE",
      "importance",
      "visibility",
    ]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it("shares a sensitive answer only after the owner explicitly chooses to", async () => {
    const owner = await discoverable("optin");
    const viewer = await newSignedInUser("viewer2");
    const current = await lifestyleOf(await getMe(owner.cookie));
    await patch(owner.cookie, {
      version: current.version,
      settings: { smokingComfort: { visibility: "DISCOVERY" } },
    });
    const body = (await json(await getPublic(viewer.cookie, owner.profileId))) as {
      lifestyle: { tags: string[] };
    };
    expect(body.lifestyle.tags).toContain("Prefers a smoke-free home");
  });

  it("Limited profiles share no lifestyle details; Hidden, unknown and suspended give the same 404", async () => {
    const limited = await discoverable("lim", "LIMITED");
    const hidden = await discoverable("hid", "HIDDEN");
    const suspended = await discoverable("sus");
    await getDb().user.update({ where: { id: suspended.userId }, data: { status: "SUSPENDED" } });
    const viewer = await newSignedInUser("viewer3");

    const lim = (await json(await getPublic(viewer.cookie, limited.profileId))) as {
      lifestyle: { items: unknown[]; tags: unknown[] };
      restricted: boolean;
    };
    expect(lim).toEqual({ lifestyle: { items: [], tags: [] }, restricted: true });

    const bodies = [];
    for (const id of [hidden.profileId, crypto.randomUUID(), "nope", suspended.profileId]) {
      const response = await getPublic(viewer.cookie, id);
      expect(response.status, id).toBe(404);
      bodies.push(JSON.stringify(await json(response)));
    }
    expect(new Set(bodies).size).toBe(1);
  });

  it("the public profile carries the same tags, only while Discoverable", async () => {
    const owner = await discoverable("card");
    const viewer = await newSignedInUser("viewer4");
    const get = async () =>
      (
        await json(
          await publicProfileGet(
            apiRequest(`/api/profiles/${owner.profileId}`, { cookie: viewer.cookie }),
            {
              params: Promise.resolve({ profileId: owner.profileId }),
            },
          ),
        )
      ).profile as { lifestyleTags: string[] };
    expect((await get()).lifestyleTags).toEqual(
      expect.arrayContaining(["Early bird", "Works from home"]),
    );
    expect((await get()).lifestyleTags).not.toContain("Vegan");

    await getDb().profile.update({
      where: { id: owner.profileId },
      data: { visibility: "LIMITED" },
    });
    expect((await get()).lifestyleTags).toEqual([]);
  });

  it("the owner's publicSummary matches what members see", async () => {
    const owner = await discoverable("mirror");
    const viewer = await newSignedInUser("viewer5");
    const mine = await lifestyleOf(await getMe(owner.cookie));
    const theirs = (await json(await getPublic(viewer.cookie, owner.profileId))).lifestyle;
    expect(mine.publicSummary).toEqual(theirs);
  });
});

describe("DELETE /api/lifestyle/me and data integrity", () => {
  it("deletes all answers and settings; idempotent; profile completion follows", async () => {
    const { cookie } = await withProfile("del");
    await post(cookie, { answers: { ...REQUIRED, smoking: "NO" } });
    const profileBefore = (
      await json(await profileMeGet(apiRequest("/api/profile/me", { cookie }), undefined))
    ).profile as { completion: { items: { id: string; done: boolean }[] } };
    expect(profileBefore.completion.items.find((i) => i.id === "lifestyle")?.done).toBe(true);

    expect(await json(await del(cookie))).toEqual({ deleted: true });
    expect((await getMe(cookie)).status).toBe(404);
    expect(await getDb().lifestyleAnswerSetting.count()).toBe(0);
    expect(await json(await del(cookie))).toEqual({ deleted: false });

    const profileAfter = (
      await json(await profileMeGet(apiRequest("/api/profile/me", { cookie }), undefined))
    ).profile as { completion: { items: { id: string; done: boolean }[] } };
    expect(profileAfter.completion.items.find((i) => i.id === "lifestyle")?.done).toBe(false);
  });

  it("cascades from account deletion", async () => {
    const { cookie, userId } = await withProfile("cascade");
    await post(cookie, { answers: REQUIRED });
    await getDb().user.delete({ where: { id: userId } });
    expect(await getDb().lifestylePreferences.count()).toBe(0);
    expect(await getDb().lifestyleAnswerSetting.count()).toBe(0);
  });

  it("the database itself rejects invalid values and a second row per profile", async () => {
    const { cookie, profileId } = await withProfile("db");
    await post(cookie, { answers: REQUIRED });
    const db = getDb();
    await expect(
      db.$executeRawUnsafe(`UPDATE lifestyle_preferences SET sleep_schedule = 'VAMPIRE'`),
    ).rejects.toThrow();
    await expect(
      db.$executeRawUnsafe(`UPDATE lifestyle_preferences SET bedtime_from = 1500, bedtime_to = 10`),
    ).rejects.toThrow();
    await expect(
      db.$executeRawUnsafe(`UPDATE lifestyle_preferences SET bedtime_from = 10`),
    ).rejects.toThrow(); // half a range
    await expect(
      db.$executeRawUnsafe(
        `UPDATE lifestyle_preferences SET pet_comfort = ARRAY['DOGS','UNICORNS']::varchar(32)[]`,
      ),
    ).rejects.toThrow();
    await expect(
      db.$executeRawUnsafe(
        `UPDATE lifestyle_answer_settings SET visibility = 'DISCOVERY' WHERE question_key = 'sleepSchedule'; `,
      ),
    ).resolves.toBeDefined();
    await expect(
      db.$executeRawUnsafe(
        `INSERT INTO lifestyle_answer_settings (lifestyle_id, question_key, visibility, updated_at) SELECT id, 'petAllergy', 'DISCOVERY', now() FROM lifestyle_preferences`,
      ),
    ).rejects.toThrow();
    await expect(
      db.$executeRawUnsafe(
        `INSERT INTO lifestyle_answer_settings (lifestyle_id, question_key, visibility, importance, updated_at) SELECT id, 'diet', 'PRIVATE', 'MUST_HAVE', now() FROM lifestyle_preferences`,
      ),
    ).rejects.toThrow();
    await expect(db.lifestylePreferences.create({ data: { profileId } })).rejects.toThrow();
  });

  it("the database accepts every option the catalog offers", async () => {
    const { cookie } = await withProfile("allvalues");
    await post(cookie, { answers: REQUIRED });
    const db = getDb();
    for (const q of QUESTIONS) {
      if (q.kind === "timeRange") continue;
      for (const option of q.options) {
        const value = q.kind === "multi" ? [option.value] : option.value;
        await db.lifestylePreferences.updateMany({ data: { [q.key]: value } });
      }
    }
  });
});
