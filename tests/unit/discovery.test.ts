import { describe, expect, it } from "vitest";
import {
  DISCOVERY_PAGE,
  LIFESTYLE_FILTER_KEYS,
  LISTING_FILTERS,
  LISTING_SORTS,
  MONEY_FILTER_MAX,
  RANGE_PAIRS,
  ROOMMATE_FILTERS,
  ROOMMATE_SORTS,
} from "@/lib/discovery/catalog";
import {
  filterChips,
  parseDiscoveryQuery,
  parseFilters,
  toSearchParams,
  withoutChip,
} from "@/lib/discovery/query";
import { allowedVisibilities as housingVisibilities, FIELD_BY_KEY } from "@/lib/housing/catalog";
import { allowedVisibilities, QUESTION_BY_KEY } from "@/lib/lifestyle/catalog";
import { LISTING_AMENITIES } from "@/lib/listings/values";
import { decodeCursor, encodeCursor, keysetAfter } from "@/server/discovery/cursor";

const ID = "3f2c1b8e-9a7d-4c6e-8b5a-1d2e3f4a5b6c";
const q = (s: string) => new URLSearchParams(s);
const money = (n: number) => `₹${n}`;
const date = (iso: string) => iso;

describe("discovery catalog", () => {
  it("has unique filter keys that don't clash with paging parameters", () => {
    for (const defs of [ROOMMATE_FILTERS, LISTING_FILTERS]) {
      const keys = defs.map((d) => d.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const reserved of ["sort", "cursor", "limit"]) expect(keys).not.toContain(reserved);
    }
  });

  it("offers only lifestyle answers that can be shared in discovery, never health/diet/alcohol", () => {
    for (const key of LIFESTYLE_FILTER_KEYS) {
      const question = QUESTION_BY_KEY[key];
      expect(question, key).toBeDefined();
      expect(question.health, key).toBeFalsy();
      expect(allowedVisibilities(question), key).toContain("DISCOVERY");
      const def = ROOMMATE_FILTERS.find((d) => d.key === key)!;
      expect(def.kind).toBe("multi");
      if (def.kind === "multi") {
        expect(def.options.length, key).toBeGreaterThan(1);
        expect(def.options.map((o) => o.value)).not.toContain("PREFER_NOT_TO_SAY");
      }
    }
    for (const excluded of ["diet", "alcohol", "drinking"]) {
      expect(ROOMMATE_FILTERS.some((d) => d.key.toLowerCase().includes(excluded))).toBe(false);
    }
  });

  it("filters on housing fields that people can share in discovery", () => {
    for (const key of [
      "context",
      "location",
      "rent",
      "accommodationTypes",
      "spaceOffered",
      "moveIn",
    ]) {
      expect(FIELD_BY_KEY[key], key).toBeDefined();
      expect(housingVisibilities(FIELD_BY_KEY[key]), key).toContain("DISCOVERY");
    }
  });

  it("range pairs refer to money filters", () => {
    const all = [...ROOMMATE_FILTERS, ...LISTING_FILTERS];
    for (const [low, high] of RANGE_PAIRS) {
      expect(all.find((d) => d.key === low)?.kind).toBe("money");
      expect(all.find((d) => d.key === high)?.kind).toBe("money");
    }
  });

  it("default sorts come first", () => {
    expect(ROOMMATE_SORTS[0].value).toBe("recent");
    expect(LISTING_SORTS[0].value).toBe("newest");
  });
});

describe("parseDiscoveryQuery", () => {
  it("defaults when the query is empty", () => {
    const result = parseDiscoveryQuery("listings", q(""));
    expect(result).toEqual({
      ok: true,
      query: { filters: {}, sort: "newest", cursor: null, limit: DISCOVERY_PAGE.defaultSize },
    });
  });

  it("parses every kind of filter and ignores unknown parameters", () => {
    const result = parseDiscoveryQuery(
      "listings",
      q(
        "city=%20%20Bengaluru%20&minRent=8000&maxRent=20000&type=PRIVATE_ROOM,PRIVATE_ROOM" +
          "&minBedrooms=2&availableBy=2027-01-31&sort=rent_asc&limit=5&utm_source=x",
      ),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.query).toEqual({
      filters: {
        city: "Bengaluru",
        minRent: 8000,
        maxRent: 20000,
        type: ["PRIVATE_ROOM"],
        minBedrooms: 2,
        availableBy: "2027-01-31",
      },
      sort: "rent_asc",
      cursor: null,
      limit: 5,
    });
  });

  it("accepts Next's searchParams object (first value wins)", () => {
    const result = parseDiscoveryQuery("roommates", { city: ["Pune", "Goa"], sort: "newest" });
    expect(result.ok && result.query.filters.city).toBe("Pune");
    expect(result.ok && result.query.sort).toBe("newest");
  });

  it.each([
    ["minRent=abc", "minRent"],
    ["minRent=-5", "minRent"],
    ["minRent=12.5", "minRent"],
    [`maxRent=${MONEY_FILTER_MAX + 1}`, "maxRent"],
    ["minRent=20000&maxRent=100", "maxRent"],
    ["type=CASTLE", "type"],
    ["minBedrooms=0", "minBedrooms"],
    ["minBedrooms=11", "minBedrooms"],
    ["availableBy=2027-02-30", "availableBy"],
    ["availableBy=tomorrow", "availableBy"],
    [`city=${"a".repeat(61)}`, "city"],
    ["sort=cheapest", "sort"],
    ["limit=0", "limit"],
    [`limit=${DISCOVERY_PAGE.maxSize + 1}`, "limit"],
    [`cursor=${"x".repeat(DISCOVERY_PAGE.cursorMax + 1)}`, "cursor"],
  ])("rejects %s", (query, field) => {
    const result = parseDiscoveryQuery("listings", q(query));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.fieldErrors)).toContain(field);
  });

  it("validates roommate budgets, lifestyle values and interest slugs", () => {
    expect(parseDiscoveryQuery("roommates", q("minBudget=30000&maxBudget=10000")).ok).toBe(false);
    expect(parseDiscoveryQuery("roommates", q("smoking=PREFER_NOT_TO_SAY")).ok).toBe(false);
    expect(parseDiscoveryQuery("roommates", q("interests=Not%20A%20Slug")).ok).toBe(false);
    const ok = parseDiscoveryQuery("roommates", q("interests=badminton,cooking&smoking=NO"));
    expect(ok.ok && ok.query.filters).toEqual({
      interests: ["badminton", "cooking"],
      smoking: ["NO"],
    });
    // Listing-only sorts aren't roommate sorts.
    expect(parseDiscoveryQuery("roommates", q("sort=rent_asc")).ok).toBe(false);
  });

  it("treats empty values as absent", () => {
    const result = parseDiscoveryQuery("listings", q("city=&minRent=&type=,&sort="));
    expect(result.ok && result.query.filters).toEqual({});
  });
});

describe("URL round trip and chips", () => {
  const values = {
    city: "Bengaluru",
    maxRent: 20000,
    amenities: LISTING_AMENITIES.slice(0, 2).map((a) => a.value),
    availableBy: "2027-01-31",
  };

  it("writes a stable query string that parses back to the same values", () => {
    const params = toSearchParams(LISTING_FILTERS, values, { sort: "rent_desc", cursor: null });
    expect(params.get("sort")).toBe("rent_desc");
    expect(params.has("cursor")).toBe(false);
    expect(parseFilters(LISTING_FILTERS, params)).toEqual({ values, fieldErrors: {} });
    // Same values in another insertion order → same string.
    const reordered = Object.fromEntries(Object.entries(values).reverse());
    expect(toSearchParams(LISTING_FILTERS, reordered).toString()).toBe(
      toSearchParams(LISTING_FILTERS, values).toString(),
    );
  });

  it("makes one chip per list value, and removing a chip removes just that", () => {
    const chips = filterChips(LISTING_FILTERS, values, money, date);
    expect(chips.map((c) => c.label)).toEqual(
      expect.arrayContaining(["City: Bengaluru", "Rent up to ₹20000", "Available by 2027-01-31"]),
    );
    expect(chips.filter((c) => c.key === "amenities")).toHaveLength(values.amenities.length);
    const city = chips.find((c) => c.key === "city")!;
    expect(withoutChip(values, city)).not.toHaveProperty("city");
    const [first, second] = chips.filter((c) => c.key === "amenities");
    expect(withoutChip(values, first).amenities).toEqual([values.amenities[1]]);
    expect(withoutChip(withoutChip(values, first), second)).not.toHaveProperty("amenities");
  });

  it("labels interests from the runtime catalog", () => {
    const chips = filterChips(ROOMMATE_FILTERS, { interests: ["badminton"] }, money, date, {
      interests: [{ value: "badminton", label: "Badminton" }],
    });
    expect(chips).toEqual([
      { key: "interests", value: "badminton", label: "Interests: Badminton" },
    ]);
  });
});

describe("keyset cursors", () => {
  it("round-trips and is bound to its sort", () => {
    const raw = encodeCursor({ sort: "rent_asc", value: 1_200_000, id: ID });
    expect(decodeCursor(raw, "rent_asc", "number")).toEqual({
      sort: "rent_asc",
      value: 1_200_000,
      id: ID,
    });
    expect(decodeCursor(raw, "rent_desc", "number")).toBeNull();
    const dated = encodeCursor({ sort: "newest", value: "2026-12-01T10:00:00.000Z", id: ID });
    expect(decodeCursor(dated, "newest", "date")?.value).toBe("2026-12-01T10:00:00.000Z");
  });

  it.each([
    "not-base64-json",
    Buffer.from("[]").toString("base64url"),
    Buffer.from(JSON.stringify({ s: "newest", v: "2026-12-01", i: "nope" })).toString("base64url"),
    Buffer.from(JSON.stringify({ s: "newest", v: "garbage", i: ID })).toString("base64url"),
    Buffer.from(JSON.stringify({ s: "rent_asc", v: 1.5, i: ID })).toString("base64url"),
  ])("rejects a tampered cursor %#", (raw) => {
    expect(decodeCursor(raw, "newest", "date")).toBeNull();
    expect(decodeCursor(raw, "rent_asc", "number")).toBeNull();
  });

  it("builds a (value, id) condition in the sort direction", () => {
    const cursor = { sort: "rent_asc", value: 500, id: ID };
    expect(keysetAfter("rentMinor", cursor, "asc", "number")).toEqual({
      OR: [{ rentMinor: { gt: 500 } }, { rentMinor: 500, id: { gt: ID } }],
    });
    expect(keysetAfter("rentMinor", cursor, "desc", "number")).toEqual({
      OR: [{ rentMinor: { lt: 500 } }, { rentMinor: 500, id: { lt: ID } }],
    });
  });
});
