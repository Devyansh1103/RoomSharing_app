import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DELETE as actionDelete,
  POST as actionPost,
} from "@/app/api/discovery/roommates/[profileId]/action/route";
import { GET as roommateGet } from "@/app/api/discovery/roommates/[profileId]/route";
import { POST as housingPost } from "@/app/api/housing-preferences/route";
import { POST as lifestylePost } from "@/app/api/lifestyle/route";
import { GET as compatibilityGet } from "@/app/api/matches/[matchId]/compatibility/route";
import { GET as matchGet } from "@/app/api/matches/[matchId]/route";
import { POST as unmatchPost } from "@/app/api/matches/[matchId]/unmatch/route";
import { GET as matchesGet } from "@/app/api/matches/route";
import { POST as profilePost } from "@/app/api/profile/route";
import { addDays, todayInMarket } from "@/lib/housing/values";
import { limiters } from "@/server/auth/rate-limit";
import { getDb } from "@/server/db";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();

/* ───────────────────────────── Setup helpers ───────────────────────────── */

type Person = { cookie: string; userId: string; profileId: string };

const SEEKER = {
  context: "SEEKING_PLACE",
  location: { region: "karnataka", city: "Bengaluru", localities: ["Koramangala"] },
  rent: { min: 1_000_000, max: 2_000_000, basis: "PER_PERSON" },
  accommodationTypes: ["PRIVATE_ROOM"],
  moveIn: { mode: "FROM_DATE", earliest: addDays(todayInMarket(), 20), latest: null },
  leaseDuration: "M6_12",
};

async function person(
  tag: string,
  options: {
    visibility?: "DISCOVERABLE" | "LIMITED" | "HIDDEN";
    interests?: string[];
    housing?: Record<string, unknown> | null;
    housingSettings?: Record<string, { visibility?: string; importance?: string }>;
    lifestyle?: Record<string, unknown> | null;
    lifestyleSettings?: Record<string, { visibility?: string; importance?: string }>;
  } = {},
): Promise<Person> {
  const user = await newSignedInUser(tag);
  const r = await profilePost(
    apiRequest("/api/profile", {
      body: {
        displayName: `Name ${tag}`,
        occupationCategory: "WORKING_PROFESSIONAL",
        occupationTitle: `Title ${tag}`,
        bio: `Bio of ${tag}`,
        interests: options.interests ?? ["reading", "cooking"],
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
          answers: options.housing ?? SEEKER,
          ...(options.housingSettings && { settings: options.housingSettings }),
        },
        cookie: user.cookie,
      }),
      undefined,
    );
    expect(h.status).toBe(201);
  }
  if (options.lifestyle !== null) {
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

const act = (who: Person, other: Person, action: "LIKE" | "PASS") =>
  actionPost(
    apiRequest(`/api/discovery/roommates/${other.profileId}/action`, {
      body: { action },
      cookie: who.cookie,
    }),
    { params: Promise.resolve({ profileId: other.profileId }) },
  );
const undo = (who: Person, other: Person) =>
  actionDelete(
    apiRequest(`/api/discovery/roommates/${other.profileId}/action`, {
      method: "DELETE",
      cookie: who.cookie,
    }),
    { params: Promise.resolve({ profileId: other.profileId }) },
  );
const list = (cookie: string | undefined, query = "") =>
  matchesGet(apiRequest(`/api/matches${query}`, { cookie }), undefined);
const getMatch = (cookie: string | undefined, matchId: string) =>
  matchGet(apiRequest(`/api/matches/${matchId}`, { cookie }), {
    params: Promise.resolve({ matchId }),
  });
const getCompatibility = (cookie: string | undefined, matchId: string) =>
  compatibilityGet(apiRequest(`/api/matches/${matchId}/compatibility`, { cookie }), {
    params: Promise.resolve({ matchId }),
  });
const unmatch = (cookie: string | undefined, matchId: string, headers = {}) =>
  unmatchPost(apiRequest(`/api/matches/${matchId}/unmatch`, { method: "POST", cookie, headers }), {
    params: Promise.resolve({ matchId }),
  });

type MatchOutcome = { id: string; isNew: boolean } | null;
async function like(who: Person, other: Person): Promise<MatchOutcome> {
  const r = await act(who, other, "LIKE");
  expect(r.status).toBe(200);
  return (await json(r)).match as MatchOutcome;
}
/** Two people who like each other; returns the match id. */
async function matched(a: Person, b: Person): Promise<string> {
  expect(await like(a, b)).toBeNull();
  const match = await like(b, a);
  expect(match).toMatchObject({ isNew: true });
  return match!.id;
}
type ListOut = {
  matches: {
    id: string;
    matchedAt: string;
    counterpart: {
      available: boolean;
      profile: { id: string; displayName: string } | null;
      compatibility: { score: number | null; coverage: number } | null;
    };
  }[];
  nextCursor: string | null;
};
async function matchesOf(who: Person, query = ""): Promise<ListOut> {
  const r = await list(who.cookie, query);
  expect(r.status).toBe(200);
  return (await json(r)) as ListOut;
}
const errorOf = async (r: Response) => (await json(r)).error as { code: string };
const UNKNOWN = "00000000-0000-4000-8000-000000000000";

/* ═════════════════════════════ Creating matches ═════════════════════════════ */

describe("mutual likes create a match", () => {
  it("a one-sided like creates nothing; the second like creates exactly one match", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    expect(await like(a, b)).toBeNull();
    expect(await getDb().match.count()).toBe(0);
    expect((await matchesOf(a)).matches).toEqual([]);
    expect((await matchesOf(b)).matches).toEqual([]);

    const match = await like(b, a);
    expect(match).toEqual({ id: expect.any(String), isNew: true });
    const rows = await getDb().match.findMany();
    expect(rows).toHaveLength(1);
    const [low, high] = [a.userId, b.userId].sort();
    expect(rows[0]).toMatchObject({
      id: match!.id,
      userLowId: low,
      userHighId: high,
      status: "ACTIVE",
      unmatchedAt: null,
      unmatchedByUserId: null,
    });

    // Both see it, each with the other person.
    expect((await matchesOf(a)).matches.map((m) => m.counterpart.profile?.id)).toEqual([
      b.profileId,
    ]);
    expect((await matchesOf(b)).matches.map((m) => m.counterpart.profile?.id)).toEqual([
      a.profileId,
    ]);
  });

  it("repeating a like doesn't duplicate the match and reports it as not new", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const id = await matched(a, b);
    expect(await like(a, b)).toEqual({ id, isNew: false });
    expect(await like(b, a)).toEqual({ id, isNew: false });
    expect(await getDb().match.count()).toBe(1);
  });

  it("a pass never creates a match, whatever the other person did", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    expect(await like(a, b)).toBeNull();
    const pass = await act(b, a, "PASS");
    expect(await json(pass)).toMatchObject({ action: "PASS", match: null });
    expect(await getDb().match.count()).toBe(0);
    // Changing their mind later (undo, then like) does create it.
    expect((await undo(b, a)).status).toBe(200);
    expect(await like(b, a)).toMatchObject({ isNew: true });
  });

  it("likes made at the same moment from both sides produce exactly one match", async () => {
    for (let round = 0; round < 4; round++) {
      const a = await person(`race${round}a`);
      const b = await person(`race${round}b`);
      const responses = await Promise.all([act(a, b, "LIKE"), act(b, a, "LIKE")]);
      expect(responses.map((r) => r.status)).toEqual([200, 200]);
      const outcomes = (await Promise.all(responses.map((r) => json(r)))).map(
        (body) => body.match as MatchOutcome,
      );
      // One request sees the other's like (and creates the match); the other ran first.
      expect(outcomes.filter((m) => m?.isNew === true)).toHaveLength(1);
      expect(outcomes.filter((m) => m === null)).toHaveLength(1);
    }
    expect(await getDb().match.count()).toBe(4);
  });

  it("many identical likes racing still create one match", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    await like(a, b);
    const responses = await Promise.all(Array.from({ length: 5 }, () => act(b, a, "LIKE")));
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const outcomes = await Promise.all(responses.map(async (r) => (await json(r)).match));
    expect(outcomes.filter((m) => (m as MatchOutcome)?.isNew)).toHaveLength(1);
    expect(await getDb().match.count()).toBe(1);
  });

  it("can't match yourself: refused by the API and impossible in the database", async () => {
    const a = await person("alpha");
    const self = await act(a, a, "LIKE");
    expect(self.status).toBe(422);
    await expect(
      getDb().match.create({ data: { userLowId: a.userId, userHighId: a.userId } }),
    ).rejects.toThrow();
    // Nor out of canonical order (which would allow a second row for the same pair).
    const b = await person("bravo");
    const [low, high] = [a.userId, b.userId].sort();
    await expect(
      getDb().match.create({ data: { userLowId: high, userHighId: low } }),
    ).rejects.toThrow();
  });

  it("no match while one of them isn't matchable; it forms once they are", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    expect(await like(b, a)).toBeNull();
    // a hides their profile, then likes b back: recorded, but no match.
    await getDb().profile.update({ where: { id: a.profileId }, data: { visibility: "HIDDEN" } });
    expect(await like(a, b)).toBeNull();
    expect(await getDb().match.count()).toBe(0);
    // Visible again: liking again (a repeat) creates it.
    await getDb().profile.update({
      where: { id: a.profileId },
      data: { visibility: "DISCOVERABLE" },
    });
    expect(await like(a, b)).toMatchObject({ isNew: true });
  });

  it("the migration's backfill turns earlier mutual likes into matches, by the same rule", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const c = await person("charlie");
    const hidden = await person("hidden");
    const db = getDb();
    // Likes stored directly, as Phase 7 left them (no match was created back then).
    const likes = [
      [a, b],
      [b, a],
      [a, c], // one-sided
      [a, hidden],
      [hidden, a],
    ] as const;
    await db.roommateDiscoveryAction.createMany({
      data: likes.map(([x, y]) => ({
        actorUserId: x.userId,
        targetUserId: y.userId,
        action: "LIKE",
      })),
    });
    await db.profile.update({ where: { id: hidden.profileId }, data: { visibility: "HIDDEN" } });

    const sql = readFileSync("prisma/migrations/20261208000000_matches/migration.sql", "utf8");
    const backfill = sql.slice(sql.indexOf("-- BEGIN backfill"), sql.indexOf("-- END backfill"));
    expect(backfill).toContain("INSERT INTO");
    await db.$executeRawUnsafe(backfill);
    await db.$executeRawUnsafe(backfill); // re-runnable

    const rows = await db.match.findMany();
    expect(rows).toHaveLength(1);
    expect([rows[0].userLowId, rows[0].userHighId]).toEqual([a.userId, b.userId].sort());
  });
});

/* ═════════════════════════════ While matched ═════════════════════════════ */

describe("while matched", () => {
  it("the like can't be turned into a pass or undone (409); unmatch is the way out", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    await matched(a, b);
    const pass = await act(a, b, "PASS");
    expect(pass.status).toBe(409);
    expect(await errorOf(pass)).toMatchObject({ code: "MATCH_EXISTS" });
    const removed = await undo(b, a);
    expect(removed.status).toBe(409);
    const actions = await getDb().roommateDiscoveryAction.findMany();
    expect(actions.map((x) => x.action)).toEqual(["LIKE", "LIKE"]);
  });

  it("matched people stay out of each other's discovery feed", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    await matched(a, b);
    const { GET } = await import("@/app/api/discovery/roommates/route");
    const feed = await json(
      await GET(apiRequest("/api/discovery/roommates", { cookie: a.cookie }), undefined),
    );
    expect((feed.people as { id: string }[]).map((p) => p.id)).not.toContain(b.profileId);
  });
});

/* ═════════════════════════════ Reading matches ═════════════════════════════ */

describe("reading matches", () => {
  it("lists matches newest first with a rounded score and coverage, paginated", async () => {
    const me = await person("me");
    const others = [await person("one"), await person("two"), await person("three")];
    for (const other of others) await matched(me, other);

    const first = await matchesOf(me, "?limit=2");
    expect(first.matches.map((m) => m.counterpart.profile?.displayName)).toEqual([
      "Name three",
      "Name two",
    ]);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await matchesOf(me, `?limit=2&cursor=${first.nextCursor}`);
    expect(second.matches.map((m) => m.counterpart.profile?.displayName)).toEqual(["Name one"]);
    expect(second.nextCursor).toBeNull();

    for (const m of first.matches) {
      expect(m.counterpart.available).toBe(true);
      const { score, coverage } = m.counterpart.compatibility!;
      expect(score! % 5).toBe(0);
      expect(score).toBeLessThanOrEqual(95);
      expect(coverage).toBeGreaterThanOrEqual(50);
    }

    expect((await list(me.cookie, "?cursor=nonsense")).status).toBe(400);
    expect((await list(me.cookie, "?limit=0")).status).toBe(400);
    expect((await list(me.cookie, "?limit=51")).status).toBe(400);
    expect((await list(undefined)).status).toBe(401);
  });

  it("someone without a profile gets a clear 404, not an empty list", async () => {
    const user = await newSignedInUser("noprofile");
    const r = await list(user.cookie);
    expect(r.status).toBe(404);
    expect(await errorOf(r)).toMatchObject({ code: "PROFILE_NOT_FOUND" });
  });

  it("only the two people can read a match: everyone else gets the same 404", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const outsider = await person("outsider");
    const id = await matched(a, b);

    expect((await getMatch(a.cookie, id)).status).toBe(200);
    expect((await getMatch(b.cookie, id)).status).toBe(200);
    for (const target of [id, UNKNOWN, "not-a-uuid"]) {
      for (const r of [
        await getMatch(outsider.cookie, target),
        await getCompatibility(outsider.cookie, target),
        await unmatch(outsider.cookie, target),
      ]) {
        expect(r.status).toBe(404);
        expect(await errorOf(r)).toEqual({
          code: "MATCH_NOT_FOUND",
          message: "This match isn't available any more.",
        });
      }
    }
    expect((await getMatch(undefined, id)).status).toBe(401);
    expect((await getCompatibility(undefined, id)).status).toBe(401);
    expect((await unmatch(undefined, id)).status).toBe(401);
    // The outsider's attempt changed nothing.
    expect((await getDb().match.findUniqueOrThrow({ where: { id } })).status).toBe("ACTIVE");
  });

  it("the compatibility is the same for both people and fully explained", async () => {
    const a = await person("alpha", {
      lifestyle: { guestFrequency: "OCCASIONALLY" },
      interests: ["reading", "cooking", "badminton"],
    });
    const b = await person("bravo", {
      housing: {
        ...SEEKER,
        location: { region: "karnataka", city: "Bengaluru", localities: ["HSR Layout"] },
      },
      lifestyle: { sleepSchedule: "NIGHT_OWL", guestFrequency: "OCCASIONALLY" },
      interests: ["reading", "music"],
    });
    const id = await matched(a, b);
    type Summary = {
      version: string;
      score: number | null;
      coverage: number;
      categories: {
        key: string;
        label: string;
        weight: number;
        status: string;
        positives: string[];
        differences: string[];
        missing: string[];
      }[];
    };
    const fromA = (await json(await getCompatibility(a.cookie, id))).compatibility as Summary;
    const fromB = (await json(await getCompatibility(b.cookie, id))).compatibility as Summary;
    expect(fromA.version).toBe("compat-v1");
    expect(fromA.score).toBe(fromB.score);
    expect(fromA.coverage).toBe(fromB.coverage);
    expect(fromA.categories.map((c) => [c.key, c.status])).toEqual(
      fromB.categories.map((c) => [c.key, c.status]),
    );
    expect(fromA.categories.map((c) => c.key)).toEqual([
      "budget",
      "location",
      "lifestyle",
      "interests",
      "accommodation",
      "timing",
    ]);
    const byKey = Object.fromEntries(fromA.categories.map((c) => [c.key, c]));
    expect(byKey.location.differences[0]).toMatch(/Koramangala.*HSR Layout/);
    expect(byKey.lifestyle.differences).toContain(
      "Sleep schedule: you said “Early bird”; Name said “Night owl”.",
    );
    expect(byKey.interests.positives).toEqual(["You both listed Reading."]);
    // The detail endpoint carries the same summary.
    const detail = (await json(await getMatch(a.cookie, id))).match as { compatibility: Summary };
    expect(detail.compatibility).toEqual(fromA);
    // Never a raw score or a perfect 100.
    expect(JSON.stringify(fromA)).not.toMatch(/rawScore|"score":100/);
  });
});

/* ═════════════════════════════ Privacy ═════════════════════════════ */

describe("privacy", () => {
  it("a match sees 'Matches only' answers; private, sensitive scoring inputs and importance never leak", async () => {
    const a = await person("alpha", {
      housingSettings: { rent: { importance: "MUST_HAVE" } },
      lifestyleSettings: { sleepSchedule: { importance: "MUST_HAVE" } },
    });
    const b = await person("bravo", {
      housing: { ...SEEKER, rent: { min: 900_000, max: 1_300_000, basis: "PER_PERSON" } },
      housingSettings: { rent: { visibility: "MATCHES", importance: "IMPORTANT" } },
      lifestyle: {
        guestFrequency: "FREQUENTLY", // made private below
        overnightGuests: "OK", // matches only
        smoking: "OUTSIDE_ONLY", // sensitive, shared with matches by choice
        diet: "VEGAN", // sensitive, private (default)
        petAllergy: "YES", // health, always private
      },
      lifestyleSettings: {
        guestFrequency: { visibility: "PRIVATE" },
        overnightGuests: { visibility: "MATCHES" },
        smoking: { visibility: "MATCHES" },
      },
    });
    const outsider = await person("outsider");

    // Before matching, discovery shows neither the budget nor matches-only answers.
    const discovery = await json(
      await roommateGet(
        apiRequest(`/api/discovery/roommates/${b.profileId}`, { cookie: outsider.cookie }),
        {
          params: Promise.resolve({ profileId: b.profileId }),
        },
      ),
    );
    const discovered = (
      discovery.profile as { housing: { items: { key: string }[]; card: { budget: unknown } } }
    ).housing;
    expect(discovered.items.map((i) => i.key)).not.toContain("rent");
    expect(discovered.card.budget).toBeNull();
    expect(JSON.stringify(discovery)).not.toMatch(/Overnight|Smok|outside only/i);

    const id = await matched(a, b);
    const detail = (await json(await getMatch(a.cookie, id))).match as {
      counterpart: {
        available: true;
        person: {
          profile: { housing: { items: { key: string; answer: string }[] } };
          lifestyle: { items: { key: string; answer: string }[] };
        };
      };
      compatibility: { categories: { key: string; positives: string[]; differences: string[] }[] };
    };
    const shown = detail.counterpart.person;
    // Matches-only answers are visible to the match…
    expect(shown.profile.housing.items.map((i) => i.key)).toContain("rent");
    expect(shown.lifestyle.items.map((i) => i.key)).toEqual(
      expect.arrayContaining(["overnightGuests", "smoking"]),
    );
    // …private ones are not.
    const keys = shown.lifestyle.items.map((i) => i.key);
    for (const key of ["guestFrequency", "diet", "petAllergy"]) expect(keys).not.toContain(key);

    const body = JSON.stringify(detail);
    // Importance is never sent; nor ids, emails or account details.
    expect(body).not.toMatch(/MUST_HAVE|IMPORTANT|importance/);
    expect(body).not.toMatch(
      /@example\.com|userId|user_low|userLow|userHigh|status":"(SUSPENDED|HIDDEN)/,
    );
    expect(body).not.toContain(a.userId);
    expect(body).not.toContain(b.userId);
    // Sensitive answers are never used for compatibility, even when shared.
    const explanations = JSON.stringify(detail.compatibility);
    expect(explanations).not.toMatch(/Smok|Vegan|diet|allerg|Frequently/i);
    // The shared budget is used.
    const budget = detail.compatibility.categories.find((c) => c.key === "budget")!;
    expect(budget.positives.join(" ")).toMatch(/overlap/);
  });

  it("a private budget is never compared: the category says there isn't enough information", async () => {
    const a = await person("alpha");
    const b = await person("bravo", { housingSettings: { rent: { visibility: "PRIVATE" } } });
    const id = await matched(a, b);
    const { compatibility } = (await json(await getCompatibility(a.cookie, id))) as {
      compatibility: {
        coverage: number;
        categories: { key: string; status: string; missing: string[] }[];
      };
    };
    const budget = compatibility.categories.find((c) => c.key === "budget")!;
    expect(budget).toMatchObject({
      status: "insufficient",
      missing: ["Name hasn't shared a budget with matches."],
    });
    expect(compatibility.coverage).toBe(75);
  });

  it("a Limited profile is shown in full to a match, and only to a match", async () => {
    const a = await person("alpha");
    const b = await person("bravo", { visibility: "LIMITED" });
    const outsider = await person("outsider");
    const public_ = await json(
      await roommateGet(
        apiRequest(`/api/discovery/roommates/${b.profileId}`, { cookie: outsider.cookie }),
        {
          params: Promise.resolve({ profileId: b.profileId }),
        },
      ),
    );
    expect(public_.profile).toMatchObject({
      bio: null,
      occupationTitle: null,
      detailsRestricted: true,
    });

    const id = await matched(a, b);
    const detail = (await json(await getMatch(a.cookie, id))).match as {
      counterpart: {
        person: { profile: Record<string, unknown>; lifestyle: { items: unknown[] } };
      };
    };
    expect(detail.counterpart.person.profile).toMatchObject({
      bio: "Bio of bravo",
      occupationTitle: "Title bravo",
      detailsRestricted: false,
    });
    expect(detail.counterpart.person.lifestyle.items.length).toBeGreaterThan(0);
  });

  it("if the other person hides their profile, the match shows them as unavailable", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const id = await matched(a, b);
    await getDb().profile.update({ where: { id: b.profileId }, data: { visibility: "HIDDEN" } });

    const listed = await matchesOf(a);
    expect(listed.matches).toEqual([
      {
        id,
        matchedAt: expect.any(String),
        counterpart: { available: false, profile: null, compatibility: null },
      },
    ]);
    const detail = await json(await getMatch(a.cookie, id));
    expect(detail.match).toMatchObject({
      counterpart: { available: false, person: null },
      compatibility: null,
    });
    expect(JSON.stringify(detail)).not.toMatch(/bravo/);
    expect(await json(await getCompatibility(a.cookie, id))).toEqual({ compatibility: null });

    // Same for a suspended account.
    await getDb().profile.update({
      where: { id: b.profileId },
      data: { visibility: "DISCOVERABLE" },
    });
    await getDb().user.update({ where: { id: b.userId }, data: { status: "SUSPENDED" } });
    expect((await matchesOf(a)).matches[0].counterpart.available).toBe(false);
  });
});

/* ═════════════════════════════ Unmatching ═════════════════════════════ */

describe("unmatch", () => {
  it("either person can unmatch; the row is kept and their like becomes a pass", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const id = await matched(a, b);

    const r = await unmatch(b.cookie, id);
    expect(r.status).toBe(200);
    expect(await json(r)).toEqual({ matchId: id, status: "UNMATCHED", changed: true });

    const row = await getDb().match.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "UNMATCHED", unmatchedByUserId: b.userId });
    expect(row.unmatchedAt).toBeInstanceOf(Date);
    const actions = await getDb().roommateDiscoveryAction.findMany({
      orderBy: { createdAt: "asc" },
    });
    expect(actions.map((x) => [x.actorUserId, x.action])).toEqual([
      [a.userId, "LIKE"],
      [b.userId, "PASS"],
    ]);

    // Gone for both.
    expect((await matchesOf(a)).matches).toEqual([]);
    expect((await matchesOf(b)).matches).toEqual([]);
    expect((await getMatch(a.cookie, id)).status).toBe(404);
    expect((await getCompatibility(b.cookie, id)).status).toBe(404);

    // Repeating it, from either side, is harmless.
    expect(await json(await unmatch(b.cookie, id))).toMatchObject({ changed: false });
    expect(await json(await unmatch(a.cookie, id))).toMatchObject({ changed: false });
    expect((await getDb().match.findUniqueOrThrow({ where: { id } })).unmatchedByUserId).toBe(
      b.userId,
    );

    // The other person may now withdraw their like.
    expect((await undo(a, b)).status).toBe(200);
  });

  it("the match doesn't re-form by itself, but can if the unmatching person likes again", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const id = await matched(a, b);
    await unmatch(a.cookie, id);
    // b liking again changes nothing: a's like is now a pass.
    expect(await like(b, a)).toBeNull();
    expect(await getDb().match.count({ where: { status: "ACTIVE" } })).toBe(0);
    // a undoes the pass and likes again: the same match row comes back.
    expect((await undo(a, b)).status).toBe(200);
    expect(await like(a, b)).toEqual({ id, isNew: true });
    expect(await getDb().match.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "ACTIVE",
      unmatchedAt: null,
      unmatchedByUserId: null,
    });
    expect(await getDb().match.count()).toBe(1);
  });

  it("requires the same origin and is rate limited", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const id = await matched(a, b);
    const cross = await unmatch(a.cookie, id, { origin: "https://evil.example" });
    expect(cross.status).toBe(403);
    expect((await getDb().match.findUniqueOrThrow({ where: { id } })).status).toBe("ACTIVE");

    for (let i = 0; i < 30; i++) limiters.unmatchesPerUser.hit(a.userId);
    const limited = await unmatch(a.cookie, id);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
  });

  it("deleting an account removes its matches, active or unmatched, and nobody else's", async () => {
    const a = await person("alpha");
    const b = await person("bravo");
    const c = await person("charlie");
    const ab = await matched(a, b);
    const bc = await matched(b, c);
    const ac = await matched(a, c);
    await unmatch(b.cookie, ab);
    await getDb().user.delete({ where: { id: b.userId } });
    expect(await getDb().match.findUnique({ where: { id: ab } })).toBeNull();
    expect(await getDb().match.findUnique({ where: { id: bc } })).toBeNull();
    expect((await getDb().match.findUniqueOrThrow({ where: { id: ac } })).status).toBe("ACTIVE");
  });
});
