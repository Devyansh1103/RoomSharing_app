import { describe, expect, it } from "vitest";
import { AMENITIES } from "@/lib/housing/catalog";
import {
  LISTING_STATUSES,
  OWNER_TRANSITIONS,
  ownerActions,
  RULES,
  SUITABLE_FOR,
  type ListingStatus,
} from "@/lib/listings/catalog";
import type { ListingDetails } from "@/lib/listings/types";
import {
  createListingSchema,
  detailsShape,
  listingFieldErrors,
  updateListingSchema,
} from "@/lib/listings/validation";
import {
  buildPublicListing,
  consistencyProblems,
  contentProblem,
  DETAIL_KEYS,
  emptyDetails,
  LISTING_AMENITIES,
  submissionProblems,
  withListingType,
} from "@/lib/listings/values";

const TODAY = "2026-12-03";

const complete = (overrides: Partial<ListingDetails> = {}): ListingDetails => ({
  ...emptyDetails("PRIVATE_ROOM"),
  providerRole: "OWNER",
  title: "Furnished private room in a 3BHK flat",
  description: "A bright room with a wardrobe and a desk, in a calm flat with two flatmates.",
  region: "karnataka",
  city: "Bengaluru",
  locality: "Indiranagar",
  rentMinor: 2_000_000,
  depositMinor: 4_000_000,
  maintenance: "INCLUDED",
  utilities: "SEPARATE",
  propertyType: "APARTMENT",
  furnishing: "FURNISHED",
  bedrooms: 3,
  bathrooms: 2,
  maxOccupants: 3,
  currentOccupants: 2,
  availableRooms: 1,
  availability: "IMMEDIATE",
  ...overrides,
});

describe("listing catalog and lifecycle table", () => {
  it("detail keys and the input schema describe the same fields", () => {
    expect(Object.keys(detailsShape).sort()).toEqual([...DETAIL_KEYS].sort());
    expect(Object.keys(emptyDetails("ENTIRE_FLAT")).sort()).toEqual([...DETAIL_KEYS].sort());
  });

  it("collects no gender, religion, caste, diet or marital-status fields (legal review, D52)", () => {
    const names = [
      ...DETAIL_KEYS,
      ...RULES.map((r) => r.key),
      ...SUITABLE_FOR.map((s) => s.value),
    ].join(" ");
    expect(names).not.toMatch(
      /gender|sex|female|male|religio|caste|diet|veg|marital|bachelor|family/i,
    );
  });

  it("listing amenities reuse the shared catalog, minus preference-only items", () => {
    expect(LISTING_AMENITIES.length).toBe(AMENITIES.length - 1);
    expect(LISTING_AMENITIES.map((a) => a.value)).not.toContain("PETS_ALLOWED");
    expect(LISTING_AMENITIES.map((a) => a.value)).toContain("GEYSER");
  });

  it("owners can never make a listing ACTIVE except by resuming one they paused", () => {
    const toActive = Object.entries(OWNER_TRANSITIONS).filter(([, t]) => t.to === "ACTIVE");
    expect(toActive).toEqual([["resume", expect.objectContaining({ from: ["PAUSED"] })]]);
    // Nothing leaves REJECTED or ARCHIVED except back to a draft (or archive).
    for (const status of ["REJECTED", "ARCHIVED"] as ListingStatus[]) {
      for (const action of ownerActions(status)) {
        expect(["DRAFT", "ARCHIVED"]).toContain(OWNER_TRANSITIONS[action].to);
      }
    }
  });

  it.each([
    ["DRAFT", ["submit", "archive"]],
    ["PENDING_REVIEW", ["withdraw", "archive"]],
    ["ACTIVE", ["pause", "archive", "confirmAvailability"]],
    ["PAUSED", ["resume", "archive", "confirmAvailability"]],
    ["REJECTED", ["archive", "restore"]],
    ["ARCHIVED", ["restore"]],
  ])("%s allows %j", (status, expected) => {
    expect(LISTING_STATUSES).toContain(status);
    expect(ownerActions(status as ListingStatus)).toEqual(expected);
  });
});

describe("listing input schemas", () => {
  it("requires the listing type on create and rejects unknown fields", () => {
    expect(createListingSchema.safeParse({ details: {} }).success).toBe(false);
    const extra = createListingSchema.safeParse({
      details: { listingType: "PRIVATE_ROOM", ownerUserId: "x" },
    });
    expect(extra.success).toBe(false);
    if (!extra.success) expect(listingFieldErrors(extra.error).form).toMatch(/ownerUserId/);
    expect(createListingSchema.safeParse({ details: { listingType: "ENTIRE_FLAT" } }).success).toBe(
      true,
    );
  });

  it("trims and normalises text, and caps lengths", () => {
    const parsed = updateListingSchema.parse({
      version: 1,
      details: { title: "  Quiet   room ", description: "Line one\r\n\r\n\r\n\r\nLine two" },
    });
    expect(parsed.details).toEqual({ title: "Quiet room", description: "Line one\n\nLine two" });
    const long = updateListingSchema.safeParse({ version: 1, details: { title: "x".repeat(81) } });
    expect(long.success).toBe(false);
  });

  it("rejects an empty update", () => {
    expect(updateListingSchema.safeParse({ version: 1, details: {} }).success).toBe(false);
  });
});

describe("consistency rules (every save)", () => {
  it("accepts an empty draft", () => {
    expect(consistencyProblems(emptyDetails("SHARED_ROOM"), TODAY)).toEqual({});
  });

  it.each<[string, Partial<ListingDetails>, string]>([
    ["room rent as total", { rentBasis: "TOTAL" }, "rentBasis"],
    ["more rooms than bedrooms", { bedrooms: 1, availableRooms: 2 }, "availableRooms"],
    ["place already full", { maxOccupants: 2, currentOccupants: 2 }, "currentOccupants"],
    [
      "occupants + rooms > max",
      { maxOccupants: 3, currentOccupants: 2, availableRooms: 2 },
      "currentOccupants",
    ],
    ["shared field on private", { availableBeds: 1 }, "availableBeds"],
    [
      "included maintenance amount",
      { maintenance: "NONE", maintenanceMinor: 50_000 },
      "maintenanceMinor",
    ],
    ["zero brokerage", { brokerageMinor: 0 }, "brokerageMinor"],
    ["deposit > 24 months", { rentMinor: 100_000, depositMinor: 2_500_000 }, "depositMinor"],
    [
      "date with immediate",
      { availability: "IMMEDIATE", availableFrom: "2026-12-20" },
      "availableFrom",
    ],
    [
      "date beyond a year",
      { availability: "FROM_DATE", availableFrom: "2028-01-01" },
      "availableFrom",
    ],
    ["min stay > ideal", { minimumStayMonths: 4, leaseDuration: "M1_3" }, "minimumStayMonths"],
    ["unknown rule", { rules: { curfew: "NONE" } }, "rules"],
    ["contact in title", { title: "Room, whatsapp me" }, "title"],
  ])("flags %s", (_label, overrides, key) => {
    const problems = consistencyProblems({ ...emptyDetails("PRIVATE_ROOM"), ...overrides }, TODAY);
    expect(problems[key]).toBeTruthy();
  });

  it("checks shared-room beds against the room and the whole place", () => {
    const shared = { ...emptyDetails("SHARED_ROOM"), roomCapacity: 3, availableBeds: 4 };
    expect(consistencyProblems(shared, TODAY).availableBeds).toBeTruthy();
    const tooBig = { ...emptyDetails("SHARED_ROOM"), roomCapacity: 4, maxOccupants: 3 };
    expect(consistencyProblems(tooBig, TODAY).roomCapacity).toBeTruthy();
    const ok = {
      ...emptyDetails("SHARED_ROOM"),
      roomCapacity: 3,
      availableBeds: 1,
      maxOccupants: 5,
      currentOccupants: 2,
    };
    expect(consistencyProblems(ok, TODAY)).toEqual({});
  });

  it("changing the type clears what no longer applies", () => {
    const room = complete();
    const flat = withListingType(room, "ENTIRE_FLAT");
    expect(flat).toMatchObject({ currentOccupants: null, availableRooms: null, bedrooms: 3 });
    const shared = withListingType({ ...flat, rentBasis: "TOTAL" }, "SHARED_ROOM");
    expect(shared.rentBasis).toBe("PER_PERSON");
  });
});

describe("submission rules", () => {
  it("a complete listing with a photo is ready", () => {
    expect(submissionProblems(complete(), 1, TODAY)).toEqual({});
  });

  it("lists what is missing, including a photo", () => {
    const problems = submissionProblems(emptyDetails("SHARED_ROOM"), 0, TODAY);
    expect(Object.keys(problems)).toEqual(
      expect.arrayContaining(["title", "rentMinor", "roomCapacity", "availableBeds", "photos"]),
    );
    expect(problems.availableRooms).toBeUndefined();
  });

  it.each<[string, Partial<ListingDetails>, string]>([
    ["zero rent", { rentMinor: 0 }, "rentMinor"],
    ["short title", { title: "Room" }, "title"],
    ["short description", { description: "Nice room." }, "description"],
    ["separate maintenance without amount", { maintenance: "SEPARATE" }, "maintenanceMinor"],
    ["from a date without a date", { availability: "FROM_DATE" }, "availableFrom"],
    [
      "a date that has passed",
      { availability: "FROM_DATE", availableFrom: "2026-12-01" },
      "availableFrom",
    ],
  ])("blocks %s", (_label, overrides, key) => {
    expect(submissionProblems(complete(overrides), 1, TODAY)[key]).toBeTruthy();
  });
});

describe("content rules", () => {
  it.each([
    "Call 9876543210 today",
    "Call +91 98765-43210",
    "mail me: someone@example.in",
    "see www.example.com",
    "Details at https://example.org",
    "Message me on Telegram",
    "Only for Hindus",
    "No Muslims please",
    "Jain community only",
    "strictly brahmins",
    "LOVELY ROOM AVAILABLE NOW",
    "this is shit",
  ])("rejects %j", (text) => {
    expect(contentProblem(text)).not.toBeNull();
  });

  it.each([
    "Furnished private room in a 3BHK flat",
    "Near the metro, 10 minutes to the tech park",
    "Rent ₹18,000 per person, deposit two months",
    "Quiet flat with two working professionals",
    "No smoking indoors, pets considered",
  ])("accepts %j", (text) => {
    expect(contentProblem(text)).toBeNull();
  });
});

describe("public view", () => {
  const input = (details: ListingDetails) => ({
    id: "l1",
    currency: "INR",
    details,
    photos: [
      { id: "p1", url: "/api/listing-photos/p1", category: "BEDROOM", width: 800, height: 600 },
    ],
    provider: { displayName: "Asha", profileId: "pr1" },
    availabilityConfirmedOn: "2026-12-01",
  });

  it("is null until the listing has the basics", () => {
    expect(buildPublicListing(input(emptyDetails("PRIVATE_ROOM")), TODAY)).toBeNull();
  });

  it("shows area-level location, separate charges and only the rules that were set", () => {
    const view = buildPublicListing(
      input(
        complete({
          landmark: "Near the metro station",
          maintenance: "SEPARATE",
          maintenanceMinor: 150_000,
          brokerageMinor: 1_000_000,
          rules: { smoking: "NOT_ALLOWED" },
          amenities: ["WIFI", "GEYSER"],
        }),
      ),
      TODAY,
    )!;
    expect(view.location).toEqual({
      locality: "Indiranagar",
      city: "Bengaluru",
      regionLabel: "Karnataka",
      landmark: "Near the metro station",
    });
    expect(view.rent).toMatchObject({ amountMinor: 2_000_000, basisLabel: "per person / month" });
    expect(view.charges.map((c) => c.label)).toEqual([
      "Deposit",
      "Maintenance",
      "Utilities",
      "Brokerage",
    ]);
    expect(view.charges.find((c) => c.label === "Maintenance")?.value).toMatch(/1,500/);
    expect(view.rules).toEqual([{ label: "Smoking", value: "No smoking" }]);
    expect(view.amenities).toEqual(["Wi-Fi", "Geyser / hot water"]);
    expect(view.availability[0]).toEqual({ label: "Available", value: "Now" });
    expect(view.photos[0].alt).toBe("Bedroom photo of this private room listing");
    expect(Object.keys(view)).not.toContain("status");
  });

  it("shows a past 'from' date as available now", () => {
    const view = buildPublicListing(
      input(complete({ availability: "FROM_DATE", availableFrom: "2026-11-01" })),
      TODAY,
    )!;
    expect(view.availability[0].value).toBe("Now");
  });
});
