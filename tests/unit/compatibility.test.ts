import { describe, expect, it } from "vitest";
import {
  calculateCompatibility,
  CATEGORY_KEYS,
  DEFAULT_WEIGHTS,
  displayScore,
  toSummary,
  type CompatibilityProfile,
} from "@/lib/compatibility";
import { scoreAccommodation } from "@/lib/compatibility/accommodation";
import { scoreBudget } from "@/lib/compatibility/budget";
import { scoreInterests } from "@/lib/compatibility/interests";
import { LIFESTYLE_RULES, scoreLifestyle } from "@/lib/compatibility/lifestyle";
import { scoreLocation } from "@/lib/compatibility/location";
import { scoreTiming } from "@/lib/compatibility/timing";
import { QUESTION_BY_KEY } from "@/lib/lifestyle/catalog";

const TODAY = "2027-01-10";
const ctx = { today: TODAY };

function person(overrides: Partial<CompatibilityProfile> = {}): CompatibilityProfile {
  return {
    name: "Asha",
    context: "SEEKING_PLACE",
    location: {
      city: "Bengaluru",
      localities: [{ key: "koramangala", name: "Koramangala" }],
    },
    rent: { minMinor: 1_000_000, maxMinor: 2_000_000, basis: "PER_PERSON", currency: "INR" },
    accommodationTypes: ["PRIVATE_ROOM"],
    spaceOffered: null,
    propertyTypes: null,
    furnishing: null,
    moveIn: { mode: "FROM_DATE", earliest: "2027-02-01", latest: "2027-02-28" },
    leaseDuration: "M6_12",
    interests: [
      { slug: "badminton", label: "Badminton" },
      { slug: "cooking", label: "Cooking" },
      { slug: "reading", label: "Reading" },
    ],
    lifestyle: {
      sleepSchedule: "EARLY_BIRD",
      cleaningFrequency: "FEW_TIMES_WEEK",
      noiseTolerance: "MOSTLY_QUIET",
      socialPreference: "BALANCED",
      guestFrequency: "OCCASIONALLY",
    },
    importance: {},
    ...overrides,
  };
}
const other = (overrides: Partial<CompatibilityProfile> = {}) =>
  person({ name: "Kabir", ...overrides });
const empty = (name: string): CompatibilityProfile => ({
  name,
  context: null,
  location: null,
  rent: null,
  accommodationTypes: null,
  spaceOffered: null,
  propertyTypes: null,
  furnishing: null,
  moveIn: null,
  leaseDuration: null,
  interests: [],
  lifestyle: {},
  importance: {},
});

describe("budget", () => {
  it("scores overlapping budgets highly and says how they overlap", () => {
    const r = scoreBudget(person(), other(), 25);
    expect(r.score).toBe(1);
    expect(r.status).toBe("aligned");
    expect(r.positives[0]).toMatch(/overlap/);
  });

  it("partial overlap scores between 0.7 and 1", () => {
    const r = scoreBudget(
      person(),
      other({
        rent: { minMinor: 1_800_000, maxMinor: 3_000_000, basis: "PER_PERSON", currency: "INR" },
      }),
      25,
    );
    // overlap 2 lakh of the narrower 10 lakh → 0.7 + 0.3 × 0.2
    expect(r.score).toBeCloseTo(0.76);
  });

  it("budgets that don't overlap fall off with the gap", () => {
    const near = scoreBudget(
      person(),
      other({
        rent: { minMinor: 2_100_000, maxMinor: 2_500_000, basis: "PER_PERSON", currency: "INR" },
      }),
      25,
    );
    expect(near.score).toBeCloseTo(0.5 - 2.5 * (100_000 / 2_500_000));
    expect(near.status).toBe("partial");
    expect(near.differences[0]).toMatch(/don't overlap/);
    const far = scoreBudget(
      person(),
      other({
        rent: { minMinor: 4_000_000, maxMinor: 5_000_000, basis: "PER_PERSON", currency: "INR" },
      }),
      25,
    );
    expect(far.score).toBe(0);
    expect(far.status).toBe("different");
  });

  it("is insufficient (not low) when a budget is missing, stated differently, or both host", () => {
    expect(scoreBudget(person(), other({ rent: null }), 25)).toMatchObject({
      status: "insufficient",
      score: null,
      missing: ["Kabir hasn't shared a budget with matches."],
    });
    expect(scoreBudget(person({ rent: null }), other(), 25).missing[0]).toMatch(/^You haven't/);
    expect(
      scoreBudget(
        person(),
        other({ rent: { minMinor: null, maxMinor: 4_000_000, basis: "TOTAL", currency: "INR" } }),
        25,
      ).status,
    ).toBe("insufficient");
    expect(
      scoreBudget(person({ context: "HAVE_PLACE" }), other({ context: "HAVE_PLACE" }), 25).status,
    ).toBe("insufficient");
  });

  it("compares a seeker's budget with the share a host expects", () => {
    const host = other({
      context: "HAVE_PLACE",
      rent: { minMinor: null, maxMinor: 1_500_000, basis: "PER_PERSON", currency: "INR" },
    });
    const r = scoreBudget(person(), host, 25);
    expect(r.status).toBe("aligned");
    expect(r.positives[0]).toBe("The rent share Kabir expects fits your budget.");
  });

  it("a must-have budget that clearly doesn't fit is a hard difference", () => {
    const r = scoreBudget(
      person({ importance: { rent: "MUST_HAVE" } }),
      other({
        rent: { minMinor: 4_000_000, maxMinor: 5_000_000, basis: "PER_PERSON", currency: "INR" },
      }),
      25,
    );
    expect(r.status).toBe("different");
  });
});

describe("location", () => {
  const at = (localities: string[], city = "Bengaluru") => ({
    location: { city, localities: localities.map((name) => ({ key: name.toLowerCase(), name })) },
  });

  it("scores by shared locality, same city and different city", () => {
    expect(scoreLocation(person(), other(), 25)).toMatchObject({ score: 1, status: "aligned" });
    expect(scoreLocation(person(), other(at([])), 25)).toMatchObject({
      score: 0.8,
      status: "aligned",
    });
    const areas = scoreLocation(person(), other(at(["HSR Layout"])), 25);
    expect(areas).toMatchObject({ score: 0.55, status: "partial" });
    expect(areas.differences[0]).toMatch(/Different areas.*Koramangala.*HSR Layout/);
    const city = scoreLocation(person(), other(at(["Baner"], "Pune")), 25);
    expect(city).toMatchObject({ score: 0, status: "different" });
  });

  it("compares cities case- and space-insensitively", () => {
    expect(scoreLocation(person(), other(at(["Koramangala"], " bengaluru ")), 25).score).toBe(1);
  });

  it("is insufficient without a shared location", () => {
    expect(scoreLocation(person(), other({ location: null }), 25).status).toBe("insufficient");
  });
});

describe("lifestyle", () => {
  it("needs at least three comparable answers", () => {
    const few = scoreLifestyle(
      person({ lifestyle: { sleepSchedule: "EARLY_BIRD", noiseTolerance: "VERY_QUIET" } }),
      other(),
      20,
    );
    expect(few.status).toBe("insufficient");
    expect(few.missing[0]).toMatch(/Only 2 lifestyle answers/);
  });

  it("agreement is aligned and explained from the actual answers", () => {
    const r = scoreLifestyle(person(), other(), 20);
    expect(r.score).toBe(1);
    expect(r.status).toBe("aligned");
    expect(r.positives).toContain("Sleep schedule: you both said “Early bird”.");
  });

  it("conflicts are listed as differences with both answers", () => {
    const r = scoreLifestyle(
      person(),
      other({
        lifestyle: {
          sleepSchedule: "NIGHT_OWL",
          cleaningFrequency: "FEW_TIMES_WEEK",
          noiseTolerance: "LIVELY",
          socialPreference: "BALANCED",
          guestFrequency: "FREQUENTLY",
        },
      }),
      20,
    );
    expect(r.differences).toContain(
      "Sleep schedule: you said “Early bird”; Kabir said “Night owl”.",
    );
    expect(r.differences.some((d) => d.startsWith("Noise at home"))).toBe(true);
    // (0 + 1 + 0.2 + 1 + 0.6) / 5
    expect(r.score).toBeCloseTo(0.56);
    expect(r.status).toBe("partial");
  });

  it("flexible answers count as compatible", () => {
    const r = scoreLifestyle(
      person(),
      other({ lifestyle: { ...person().lifestyle, sleepSchedule: "FLEXIBLE" } }),
      20,
    );
    expect(r.score).toBeCloseTo((0.8 + 4) / 5);
  });

  it("importance raises a comparison's weight, and a must-have conflict caps the category", () => {
    const them = other({ lifestyle: { ...person().lifestyle, sleepSchedule: "NIGHT_OWL" } });
    const plain = scoreLifestyle(person(), them, 20);
    expect(plain.score).toBeCloseTo(4 / 5);
    const important = scoreLifestyle(
      person({ importance: { sleepSchedule: "IMPORTANT" } }),
      them,
      20,
    );
    expect(important.score).toBeCloseTo(4 / 6);
    const must = scoreLifestyle(
      person(),
      other({ ...them, importance: { sleepSchedule: "MUST_HAVE" } }),
      20,
    );
    expect(must.score).toBe(0.3);
    expect(must.status).toBe("different");
    // Importance is never mentioned.
    expect(JSON.stringify(must)).not.toMatch(/must-have|important/i);
  });

  it("pets: compares each person's pet with the other's comfort", () => {
    const owner = person({ lifestyle: { ...person().lifestyle, hasPet: "DOG" } });
    const fine = other({ lifestyle: { ...person().lifestyle, petComfort: ["DOGS", "CATS"] } });
    const notFine = other({ lifestyle: { ...person().lifestyle, petComfort: ["NONE"] } });
    expect(scoreLifestyle(owner, fine, 20).positives).toContain(
      "Pets: you're both comfortable with each other's pets.",
    );
    expect(scoreLifestyle(owner, notFine, 20).differences).toContain(
      "Pets: You have a dog, and Kabir isn't comfortable with that.",
    );
  });

  it("never uses diet, smoking, alcohol or health answers", () => {
    const used = new Set(LIFESTYLE_RULES.map((r) => r.key));
    for (const key of [
      "diet",
      "smoking",
      "smokingComfort",
      "alcohol",
      "alcoholComfort",
      "petAllergy",
    ]) {
      expect(used.has(key), key).toBe(false);
    }
    for (const rule of LIFESTYLE_RULES) {
      const q = QUESTION_BY_KEY[rule.key];
      expect(q, rule.key).toBeDefined();
      expect(q.sensitive || q.health, rule.key).toBeFalsy();
    }
    // Even if such values were passed in, the result doesn't change.
    const sensitive = { diet: "VEGAN", smoking: "YES", alcohol: "REGULARLY", petAllergy: "YES" };
    const a = scoreLifestyle(person(), other(), 20);
    const b = scoreLifestyle(
      person({ lifestyle: { ...person().lifestyle, ...sensitive } }),
      other({ lifestyle: { ...person().lifestyle, diet: "NON_VEGETARIAN", smoking: "NO" } }),
      20,
    );
    expect(b).toEqual(a);
  });

  it("every rule's answer values exist in the questionnaire", () => {
    for (const rule of LIFESTYLE_RULES) {
      const q = QUESTION_BY_KEY[rule.key];
      expect("options" in q, rule.key).toBe(true);
    }
  });
});

describe("interests", () => {
  it("uses shared ÷ smaller list, by slug", () => {
    const r = scoreInterests(
      person(),
      other({
        interests: [
          { slug: "badminton", label: "Badminton (different label)" },
          { slug: "music", label: "Music" },
        ],
      }),
      10,
    );
    expect(r.score).toBe(0.5);
    expect(r.positives[0]).toBe("You both listed Badminton.");
  });

  it("no shared interests is described neutrally; none at all is insufficient", () => {
    const none = scoreInterests(
      person(),
      other({ interests: [{ slug: "music", label: "Music" }] }),
      10,
    );
    expect(none).toMatchObject({ score: 0, status: "different" });
    expect(none.differences[0]).toMatch(/No interests in common yet/);
    expect(scoreInterests(person(), other({ interests: [] }), 10).status).toBe("insufficient");
  });
});

describe("accommodation", () => {
  const host = (space: string) =>
    other({ context: "HAVE_PLACE", spaceOffered: space, accommodationTypes: null });

  it("seeker vs host: is the space offered one the seeker would consider?", () => {
    const fits = scoreAccommodation(person(), host("PRIVATE_ROOM"), 10);
    expect(fits).toMatchObject({ score: 1, status: "aligned" });
    expect(fits.positives[0]).toBe("Kabir offers their own room, which you're open to.");
    const no = scoreAccommodation(person(), host("SHARED_ROOM"), 10);
    expect(no).toMatchObject({ score: 0, status: "different" });
    // The host sees the same comparison from their side.
    expect(scoreAccommodation(host("SHARED_ROOM"), person(), 10).score).toBe(0);
  });

  it("two seekers: types, building and furnishing; 'no preference' meets anything", () => {
    const r = scoreAccommodation(
      person({ accommodationTypes: ["PRIVATE_ROOM", "ENTIRE_FLAT"], furnishing: ["FURNISHED"] }),
      other({ accommodationTypes: ["ENTIRE_FLAT"], furnishing: ["NO_PREFERENCE"] }),
      10,
    );
    expect(r.score).toBe(1);
    const apart = scoreAccommodation(person(), other({ accommodationTypes: ["PG"] }), 10);
    expect(apart.status).toBe("different");
    expect(apart.differences[0]).toMatch(/Different types of place/);
  });

  it("two hosts is a noted difference; unknown situation is insufficient", () => {
    expect(
      scoreAccommodation(person({ context: "HAVE_PLACE" }), host("PRIVATE_ROOM"), 10).status,
    ).toBe("different");
    expect(scoreAccommodation(person({ context: null }), other(), 10).status).toBe("insufficient");
  });
});

describe("move-in timing", () => {
  it("overlapping windows, flexible, and gaps", () => {
    expect(scoreTiming(person(), other(), 10, ctx).score).toBe(1);
    const flexible = scoreTiming(
      person(),
      other({ moveIn: { mode: "FLEXIBLE", earliest: null, latest: null } }),
      10,
      ctx,
    );
    expect(flexible.positives).toContain("Kabir is flexible about when to move in.");
    const later = (earliest: string) =>
      scoreTiming(
        person({ leaseDuration: null }),
        other({ moveIn: { mode: "FROM_DATE", earliest, latest: null } }),
        10,
        ctx,
      );
    expect(later("2027-03-20").score).toBe(0.6); // 20 days after the window ends
    expect(later("2027-03-20").differences[0]).toMatch(/about 3 weeks apart/);
    expect(later("2027-05-01").score).toBe(0.3);
    expect(later("2027-08-01").score).toBe(0);
  });

  it("'immediately' is the next 30 days from today; past dates start today", () => {
    const now = { mode: "IMMEDIATE" as const, earliest: null, latest: null };
    const past = { mode: "FROM_DATE" as const, earliest: "2026-12-01", latest: null };
    expect(
      scoreTiming(
        person({ moveIn: now, leaseDuration: null }),
        other({ moveIn: past, leaseDuration: null }),
        10,
        ctx,
      ).score,
    ).toBe(1);
  });

  it("stay length is compared on an ordered scale", () => {
    const stay = (a: string, b: string) =>
      scoreTiming(
        person({ moveIn: null, leaseDuration: a }),
        other({ moveIn: null, leaseDuration: b }),
        10,
        ctx,
      );
    expect(stay("M6_12", "M6_12").score).toBe(1);
    expect(stay("M6_12", "GT_12M").score).toBe(0.6);
    expect(stay("M1_3", "GT_12M").score).toBe(0);
    expect(stay("M1_3", "FLEXIBLE").score).toBe(0.85);
  });

  it("is insufficient when neither part is shared by both", () => {
    expect(
      scoreTiming(person({ moveIn: null }), other({ leaseDuration: null }), 10, ctx).status,
    ).toBe("insufficient");
  });
});

describe("overall score", () => {
  it("is the weighted average of evaluated categories, renormalised", () => {
    const a = person();
    const b = other({
      location: { city: "Bengaluru", localities: [{ key: "hsr layout", name: "HSR Layout" }] },
      interests: [{ slug: "music", label: "Music" }],
    });
    const r = calculateCompatibility(a, b, ctx);
    expect(r.coverage).toBe(100);
    const expected = (25 * 1 + 25 * 0.55 + 20 * 1 + 10 * 0 + 10 * 1 + 10 * 1) / 100;
    expect(r.rawScore).toBeCloseTo(expected * 100);
    expect(r.displayScore).toBe(80);
  });

  it("missing categories don't lower the score: they're left out and coverage drops", () => {
    const full = calculateCompatibility(person(), other(), ctx);
    const noBudget = calculateCompatibility(person(), other({ rent: null }), ctx);
    expect(noBudget.rawScore).toBeCloseTo(full.rawScore!);
    expect(noBudget.coverage).toBe(75);
    expect(noBudget.evaluated).not.toContain("budget");
    expect(noBudget.categories.find((c) => c.key === "budget")?.status).toBe("insufficient");
  });

  it("gives no overall score when too little can be compared", () => {
    const r = calculateCompatibility(empty("Asha"), empty("Kabir"), ctx);
    expect(r.rawScore).toBeNull();
    expect(r.displayScore).toBeNull();
    expect(r.coverage).toBe(0);
    // Only interests (10%) + timing (10%) → 20% coverage: still no score.
    const thin = calculateCompatibility(
      { ...empty("Asha"), interests: person().interests, leaseDuration: "M6_12" },
      { ...empty("Kabir"), interests: person().interests, leaseDuration: "M6_12" },
      ctx,
    );
    expect(thin.evaluated).toEqual(["interests", "timing"]);
    expect(thin.coverage).toBe(20);
    expect(thin.displayScore).toBeNull();
  });

  it("is never displayed as 100%, and is rounded to 5", () => {
    expect(calculateCompatibility(person(), other(), ctx).rawScore).toBe(100);
    expect(calculateCompatibility(person(), other(), ctx).displayScore).toBe(95);
    expect(displayScore(72.4)).toBe(70);
    expect(displayScore(72.5)).toBe(75);
  });

  it("is deterministic and symmetric", () => {
    const a = person({
      importance: { rent: "IMPORTANT" },
      lifestyle: { ...person().lifestyle, hasPet: "CAT" },
    });
    const b = other({
      context: "HAVE_PLACE",
      spaceOffered: "PRIVATE_ROOM",
      rent: { minMinor: null, maxMinor: 2_200_000, basis: "PER_PERSON", currency: "INR" },
      moveIn: { mode: "IMMEDIATE", earliest: null, latest: null },
      lifestyle: {
        sleepSchedule: "NIGHT_OWL",
        noiseTolerance: "MODERATE",
        guestFrequency: "RARELY",
        petComfort: ["DOGS"],
      },
      importance: { sleepSchedule: "MUST_HAVE" },
    });
    const ab = calculateCompatibility(a, b, ctx);
    expect(calculateCompatibility(a, b, ctx)).toEqual(ab);
    const ba = calculateCompatibility(b, a, ctx);
    expect(ba.rawScore).toBeCloseTo(ab.rawScore!);
    expect(ba.coverage).toBe(ab.coverage);
    expect(ba.categories.map((c) => [c.key, c.status])).toEqual(
      ab.categories.map((c) => [c.key, c.status]),
    );
  });

  it("weights are configurable and validated", () => {
    const onlyLocation = {
      ...DEFAULT_WEIGHTS,
      budget: 0,
      lifestyle: 0,
      interests: 0,
      accommodation: 0,
      timing: 0,
    };
    const b = other({ location: { city: "Pune", localities: [] } });
    // One category isn't enough for an overall score.
    expect(calculateCompatibility(person(), b, ctx, onlyLocation).rawScore).toBeNull();
    expect(() =>
      calculateCompatibility(person(), b, ctx, { ...DEFAULT_WEIGHTS, budget: -1 }),
    ).toThrow();
    expect(Object.values(DEFAULT_WEIGHTS).reduce((s, w) => s + w, 0)).toBe(100);
    expect(Object.keys(DEFAULT_WEIGHTS).sort()).toEqual([...CATEGORY_KEYS].sort());
  });

  it("the browser summary carries no unrounded numbers", () => {
    const summary = toSummary(calculateCompatibility(person(), other(), ctx));
    expect(summary.score).toBe(95);
    expect(summary).not.toHaveProperty("rawScore");
    for (const c of summary.categories) expect(c).not.toHaveProperty("score");
  });
});
