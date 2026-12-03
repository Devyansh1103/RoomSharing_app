import { describe, expect, it } from "vitest";
import {
  allowedVisibilities,
  AMENITIES,
  appliesTo,
  FIELDS,
  REGIONS,
  SECTIONS,
} from "@/lib/housing/catalog";
import { createHousingSchema } from "@/lib/housing/validation";
import {
  addDays,
  buildHousingSummary,
  computeHousingProgress,
  defaultFieldSetting,
  describeMoveIn,
  describeRent,
  emptyHousingAnswers,
  rupeesToMinor,
  todayInMarket,
} from "@/lib/housing/values";
import { localityKey } from "@/server/housing/service";
import { formatMoney } from "@/lib/format";

const MIN = {
  context: "SEEKING_PLACE",
  location: { region: "kerala", city: "Kochi", localities: [] },
};
const ok = (answers: object) =>
  createHousingSchema.safeParse({ answers: { ...MIN, ...answers } }).success;

describe("catalog invariants", () => {
  it("unique keys, values and sections", () => {
    expect(new Set(FIELDS.map((f) => f.key)).size).toBe(FIELDS.length);
    expect(new Set(AMENITIES.map((a) => a.value)).size).toBe(AMENITIES.length);
    expect(new Set(REGIONS.map((r) => r.value)).size).toBe(36);
    const sections = new Set<string>(SECTIONS.map((s) => s.id));
    for (const f of FIELDS) expect(sections.has(f.section), f.key).toBe(true);
  });

  it("health/sensitive fields are optional and locked private", () => {
    for (const f of FIELDS.filter((x) => x.health)) {
      expect(f.required).toBeFalsy();
      expect(allowedVisibilities(f)).toEqual(["PRIVATE"]);
    }
  });

  it("no gender-related field exists (pending legal review, D9 / PRD §8.3)", () => {
    expect(JSON.stringify(FIELDS)).not.toMatch(/gender|female|male/i);
  });

  it("budgets and private details are not public by default", () => {
    for (const key of [
      "rent",
      "maxDeposit",
      "maintenanceBudget",
      "utilityBudget",
      "landmark",
      "maxCommuteKm",
      "accessibilityNeeds",
    ]) {
      expect(FIELDS.find((f) => f.key === key)!.defaultVisibility, key).not.toBe("DISCOVERY");
    }
  });

  it("listing-like property details don't apply to people who already have a place", () => {
    for (const key of [
      "amenities",
      "furnishing",
      "propertyTypes",
      "minBedrooms",
      "accommodationTypes",
    ]) {
      expect(
        appliesTo(
          FIELDS.find((f) => f.key === key)!,
          "HAVE_PLACE",
        ),
        key,
      ).toBe(false);
    }
  });
});

describe("money", () => {
  it("formats with the market currency and describes open-ended ranges", () => {
    expect(formatMoney({ amountMinor: 1_500_000, currency: "INR" })).toBe("₹15,000");
    expect(describeRent({ min: 800_000, max: 1_500_000, basis: "PER_PERSON" })).toBe(
      "₹8,000–₹15,000 per person / month",
    );
    expect(describeRent({ min: null, max: 1_500_000, basis: "TOTAL" })).toBe(
      "Up to ₹15,000 total / month",
    );
    expect(rupeesToMinor(8000)).toBe(800_000);
  });

  it("validates amounts", () => {
    expect(ok({ rent: { min: 0, max: 0, basis: "TOTAL" } })).toBe(true);
    expect(ok({ rent: { min: null, max: 1_500_000, basis: "PER_PERSON" } })).toBe(true);
    expect(ok({ rent: { min: 100, max: -100, basis: "TOTAL" } })).toBe(false);
    expect(ok({ rent: { min: 1_600_000, max: 1_500_000, basis: "TOTAL" } })).toBe(false);
    expect(ok({ rent: { min: null, max: 1.5, basis: "TOTAL" } })).toBe(false);
    expect(ok({ maxDeposit: 2_500_050 })).toBe(false);
    expect(ok({ maxDeposit: null })).toBe(true);
  });
});

describe("locations", () => {
  it("accept area names in any script, reject addresses and duplicates", () => {
    expect(
      ok({
        location: {
          region: "kerala",
          city: "Kochi",
          localities: ["Kakkanad", "Edappally", "Sector 21"],
        },
      }),
    ).toBe(true);
    expect(ok({ location: { region: "delhi", city: "नई दिल्ली", localities: ["हौज़ ख़ास"] } })).toBe(
      true,
    );
    expect(
      ok({ location: { region: "kerala", city: "Kochi", localities: ["Kakkanad", "kakkanad"] } }),
    ).toBe(false);
    for (const bad of ["Flat 4B Palm Court", "#12 MG Road", "682030", "House No 7"]) {
      expect(ok({ location: { region: "kerala", city: "Kochi", localities: [bad] } }), bad).toBe(
        false,
      );
    }
    expect(localityKey("  HSR   Layout ")).toBe("hsr layout");
  });
});

describe("move-in dates", () => {
  const today = todayInMarket();
  it("uses the market's calendar date and validates ranges", () => {
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ok({ moveIn: { mode: "FROM_DATE", earliest: today, latest: null } })).toBe(true);
    expect(ok({ moveIn: { mode: "FROM_DATE", earliest: addDays(today, -1), latest: null } })).toBe(
      false,
    );
    expect(
      ok({
        moveIn: { mode: "FROM_DATE", earliest: addDays(today, 10), latest: addDays(today, 5) },
      }),
    ).toBe(false);
    expect(ok({ moveIn: { mode: "FROM_DATE", earliest: addDays(today, 800), latest: null } })).toBe(
      false,
    );
    expect(ok({ moveIn: { mode: "FROM_DATE", earliest: null, latest: null } })).toBe(false);
    expect(ok({ moveIn: { mode: "FLEXIBLE", earliest: null, latest: null } })).toBe(true);
  });

  it("describes move-in without inventing urgency", () => {
    expect(describeMoveIn({ mode: "FLEXIBLE", earliest: null, latest: null })).toBe("I'm flexible");
    expect(describeMoveIn({ mode: "FROM_DATE", earliest: "2027-01-05", latest: null })).toBe(
      "From 5 Jan 2027",
    );
  });
});

describe("public summary and progress", () => {
  const answers = {
    ...emptyHousingAnswers(),
    ...MIN,
    location: { region: "kerala", city: "Kochi", localities: ["Kakkanad"] },
    rent: { min: null, max: 1_000_000, basis: "TOTAL" as const },
    accommodationTypes: ["PRIVATE_ROOM"],
    accessibilityNeeds: ["STEP_FREE"],
    landmark: "Infopark",
  };
  const settings = Object.fromEntries(FIELDS.map((f) => [f.key, defaultFieldSetting(f)]));

  it("shares only default-public fields; nothing for non-Discoverable profiles", () => {
    const s = buildHousingSummary(answers, settings, "DISCOVERABLE");
    expect(s.items.map((i) => i.key)).toEqual(["context", "location", "accommodationTypes"]);
    expect(s.card.budget).toBeNull();
    expect(s.card.localities).toEqual([{ name: "Kakkanad", city: "Kochi" }]);
    expect(JSON.stringify(s)).not.toMatch(/Infopark|STEP_FREE|Step-free/);
    expect(buildHousingSummary(answers, settings, "LIMITED").items).toEqual([]);
  });

  it("never publishes a health field even with a forced setting", () => {
    const forced = {
      ...settings,
      accessibilityNeeds: { visibility: "DISCOVERY" as const, importance: null },
    };
    expect(
      buildHousingSummary(answers, forced, "DISCOVERABLE").items.map((i) => i.key),
    ).not.toContain("accessibilityNeeds");
  });

  it("a match (Phase 8) also sees “Matches only” fields, Limited profiles included", () => {
    const forMatch = buildHousingSummary(answers, settings, "LIMITED", "match");
    expect(forMatch.items.map((i) => i.key)).toEqual([
      "context",
      "location",
      "rent", // matches only by default
      "accommodationTypes",
    ]);
    expect(forMatch.card.budget).toMatchObject({ maxMinor: 1_000_000, basis: "TOTAL" });
    expect(JSON.stringify(forMatch)).not.toMatch(/Infopark|STEP_FREE|Step-free/);
    expect(buildHousingSummary(answers, settings, "HIDDEN", "match").items).toEqual([]);
    const forced = {
      ...settings,
      accessibilityNeeds: { visibility: "MATCHES" as const, importance: null },
    };
    expect(
      buildHousingSummary(answers, forced, "DISCOVERABLE", "match").items.map((i) => i.key),
    ).not.toContain("accessibilityNeeds");
  });

  it("progress counts only fields that apply to the situation", () => {
    const seeker = computeHousingProgress(answers);
    const host = computeHousingProgress({
      ...emptyHousingAnswers(),
      context: "HAVE_PLACE",
      location: MIN.location,
    });
    expect(seeker.total).toBeGreaterThan(host.total);
    expect(host).toMatchObject({ answered: 2, requiredAnswered: 2, requiredTotal: 2 });
  });
});
