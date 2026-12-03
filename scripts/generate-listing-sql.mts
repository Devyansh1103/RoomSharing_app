// Generates from the listing catalog (src/lib/listings/catalog.ts) and the shared housing
// catalog (regions, amenities, stay lengths):
//   --sql   CHECK constraints for the migration
//   --dict  the markdown data dictionary tables (docs/phase-6/data-dictionary.md)
// Run: node scripts/generate-listing-sql.mts --sql
import { SUPPORTED_COUNTRIES, SUPPORTED_CURRENCIES } from "../src/config/market.ts";
import { AMENITIES, FIELDS, MONEY_LIMITS, REGIONS } from "../src/lib/housing/catalog.ts";
import {
  AVAILABILITY_MODES,
  FURNISHING,
  LISTING_LIMITS,
  LISTING_TYPES,
  MAINTENANCE_MODES,
  NOTICE_PERIODS,
  PAYMENT_FREQUENCIES,
  PHOTO_CATEGORIES,
  PROPERTY_TYPES,
  PROVIDER_ROLES,
  RENT_BASES,
  RULES,
  SUITABLE_FOR,
  TYPE_SPECIFIC,
  UTILITY_MODES,
  type Option,
} from "../src/lib/listings/catalog.ts";

const mode = process.argv[2];
const q = (values: readonly string[]) => values.map((v) => `'${v}'`).join(", ");
const vals = (options: Option[]) => options.map((o) => o.value);
const LISTING_AMENITIES = AMENITIES.filter((a) => !a.notForListings).map((a) => a.value);
const LEASE = (FIELDS.find((f) => f.key === "leaseDuration")!.options ?? []).map((o) => o.value);

/** Columns that must be filled in once a listing has been submitted (D58). */
const COMPLETE_WHEN_SUBMITTED = [
  "provider_role",
  "title",
  "description",
  "region",
  "city",
  "locality",
  "rent_minor",
  "rent_basis",
  "deposit_minor",
  "maintenance",
  "utilities",
  "property_type",
  "furnishing",
  "bedrooms",
  "bathrooms",
  "max_occupants",
  "availability",
  "authority_confirmed_at",
  "submitted_at",
];

const TYPE_COLUMNS: Record<string, string> = {
  currentOccupants: "current_occupants",
  availableRooms: "available_rooms",
  roomCapacity: "room_capacity",
  availableBeds: "available_beds",
};

if (mode === "--sql") {
  const t = '"listings"';
  const add = (name: string, check: string, table = t) =>
    console.log(`ALTER TABLE ${table} ADD CONSTRAINT "${name}" CHECK (${check});`);
  const oneOf = (column: string, options: Option[] | string[], nullable = true) => {
    const list = typeof options[0] === "string" ? (options as string[]) : vals(options as Option[]);
    add(
      `listings_${column}_chk`,
      `${nullable ? `"${column}" IS NULL OR ` : ""}"${column}" IN (${q(list)})`,
    );
  };
  const range = (column: string, min: number, max: number) =>
    add(`listings_${column}_chk`, `"${column}" IS NULL OR "${column}" BETWEEN ${min} AND ${max}`);
  const money = (column: string, cap: number, positive = false) =>
    add(
      `listings_${column}_chk`,
      `"${column}" IS NULL OR ("${column}" ${positive ? ">" : ">="} 0 AND "${column}" <= ${cap} AND "${column}" % 100 = 0)`,
    );
  const text = (column: string, min: number) =>
    add(`listings_${column}_chk`, `"${column}" IS NULL OR length(btrim("${column}")) >= ${min}`);

  oneOf("listing_type", LISTING_TYPES, false);
  oneOf("provider_role", PROVIDER_ROLES);
  add("listings_country_chk", `"country_code" IN (${q(SUPPORTED_COUNTRIES)})`);
  add("listings_currency_chk", `"currency" IN (${q(SUPPORTED_CURRENCIES)})`);
  oneOf(
    "region",
    REGIONS.map((r) => r.value),
  );
  text("title", 1);
  text("description", 1);
  text("city", 2);
  text("landmark", 2);
  add(
    "listings_locality_chk",
    `("locality" IS NULL AND "locality_key" IS NULL) OR ("locality" IS NOT NULL AND "locality_key" IS NOT NULL AND length(btrim("locality")) >= 2 AND "locality_key" = lower(btrim("locality_key")))`,
  );

  money("rent_minor", MONEY_LIMITS.monthlyMaxMinor);
  money("deposit_minor", MONEY_LIMITS.depositMaxMinor);
  money("maintenance_minor", MONEY_LIMITS.monthlyMaxMinor, true);
  money("brokerage_minor", MONEY_LIMITS.depositMaxMinor, true);
  money("one_time_charges_minor", MONEY_LIMITS.depositMaxMinor, true);
  oneOf("rent_basis", RENT_BASES);
  add(
    "listings_room_rent_basis_chk",
    `"listing_type" = 'ENTIRE_FLAT' OR "rent_basis" IS NULL OR "rent_basis" = 'PER_PERSON'`,
  );
  oneOf("payment_frequency", PAYMENT_FREQUENCIES, false);
  oneOf("maintenance", MAINTENANCE_MODES);
  add(
    "listings_maintenance_amount_chk",
    `"maintenance_minor" IS NULL OR ("maintenance" IS NOT NULL AND "maintenance" = 'SEPARATE')`,
  );
  oneOf("utilities", UTILITY_MODES);

  oneOf("property_type", PROPERTY_TYPES);
  oneOf("furnishing", FURNISHING);
  range("bedrooms", 1, LISTING_LIMITS.bedroomsMax);
  range("bathrooms", 1, LISTING_LIMITS.bathroomsMax);
  range("floor", 0, LISTING_LIMITS.floorMax);
  range("max_occupants", 1, LISTING_LIMITS.occupantsMax);
  range("current_occupants", 0, LISTING_LIMITS.occupantsMax - 1);
  range("available_rooms", 1, LISTING_LIMITS.bedroomsMax);
  range("room_capacity", LISTING_LIMITS.roomCapacityMin, LISTING_LIMITS.roomCapacityMax);
  range("available_beds", 1, LISTING_LIMITS.roomCapacityMax);
  for (const [key, column] of Object.entries(TYPE_COLUMNS)) {
    add(
      `listings_${column}_type_chk`,
      `"${column}" IS NULL OR "listing_type" IN (${q(TYPE_SPECIFIC[key])})`,
    );
  }
  add(
    "listings_rooms_vs_bedrooms_chk",
    `"available_rooms" IS NULL OR "bedrooms" IS NULL OR "available_rooms" <= "bedrooms"`,
  );
  add(
    "listings_beds_vs_capacity_chk",
    `"available_beds" IS NULL OR "room_capacity" IS NULL OR "available_beds" <= "room_capacity"`,
  );
  add(
    "listings_suitable_for_chk",
    `"suitable_for" <@ ARRAY[${q(vals(SUITABLE_FOR))}]::varchar(32)[]`,
  );

  oneOf("availability", AVAILABILITY_MODES);
  add(
    "listings_available_from_chk",
    `"available_from" IS NULL OR ("availability" IS NOT NULL AND "availability" = 'FROM_DATE')`,
  );
  range("minimum_stay_months", 0, LISTING_LIMITS.minimumStayMonthsMax);
  oneOf("lease_duration", LEASE);
  add(
    "listings_notice_period_days_chk",
    `"notice_period_days" IS NULL OR "notice_period_days" IN (${vals(NOTICE_PERIODS).join(", ")})`,
  );
  add("listings_version_chk", `"version" >= 1`);
  // Anything submitted, live or paused is complete — whatever path it took to get there.
  add(
    "listings_complete_when_submitted_chk",
    `"status" NOT IN ('PENDING_REVIEW', 'ACTIVE', 'PAUSED') OR (${COMPLETE_WHEN_SUBMITTED.map((c) => `"${c}" IS NOT NULL`).join(" AND ")})`,
  );
  add(
    "listings_details_complete_when_submitted_chk",
    `"status" NOT IN ('PENDING_REVIEW', 'ACTIVE', 'PAUSED') OR (("maintenance" <> 'SEPARATE' OR "maintenance_minor" IS NOT NULL) AND ("availability" <> 'FROM_DATE' OR "available_from" IS NOT NULL) AND ("listing_type" = 'ENTIRE_FLAT' OR "current_occupants" IS NOT NULL) AND ("listing_type" <> 'PRIVATE_ROOM' OR "available_rooms" IS NOT NULL) AND ("listing_type" <> 'SHARED_ROOM' OR ("room_capacity" IS NOT NULL AND "available_beds" IS NOT NULL)))`,
  );
  add(
    "listings_published_chk",
    `"status" NOT IN ('ACTIVE', 'PAUSED') OR "published_at" IS NOT NULL`,
  );

  add(
    "listing_amenities_amenity_chk",
    `"amenity" IN (${q(LISTING_AMENITIES)})`,
    '"listing_amenities"',
  );
  add(
    "listing_rules_value_chk",
    RULES.map((r) => `("rule_key" = '${r.key}' AND "value" IN (${q(vals(r.options))}))`).join(
      " OR ",
    ),
    '"listing_rules"',
  );
  const p = '"listing_photos"';
  add("listing_photos_category_chk", `"category" IN (${q(vals(PHOTO_CATEGORIES))})`, p);
  // Upper bound (maxPhotos) is enforced under the listing row lock; reordering briefly
  // shifts positions up by 100 so the unique (listing_id, position) index never clashes.
  add("listing_photos_position_chk", `"position" >= 0`, p);
  add("listing_photos_dimensions_chk", `"width" > 0 AND "height" > 0 AND "byte_size" > 0`, p);
  add(
    "listing_status_changes_reason_chk",
    `"reason" IS NULL OR length(btrim("reason")) >= 1`,
    '"listing_status_changes"',
  );
  // Housing preferences share the amenity catalog, which gained GEYSER in this phase.
  console.log(`ALTER TABLE "housing_amenity_preferences" DROP CONSTRAINT "housing_amenity_chk";`);
  add(
    "housing_amenity_chk",
    `"amenity" IN (${q(AMENITIES.map((a) => a.value))})`,
    '"housing_amenity_preferences"',
  );
} else if (mode === "--dict") {
  const list = (options: Option[]) => options.map((o) => `\`${o.value}\` (${o.label})`).join(", ");
  const rows: [string, string, string, string][] = [
    [
      "`listingType` / `listing_type`",
      "Listing type",
      list(LISTING_TYPES),
      "Always (set at creation)",
    ],
    [
      "`providerRole` / `provider_role`",
      "How the provider is connected to the place",
      list(PROVIDER_ROLES),
      "Submit",
    ],
    [
      "`title`",
      "Title",
      `Text, ${LISTING_LIMITS.titleMin}–${LISTING_LIMITS.titleMax} chars, one line, no contact details`,
      "Submit",
    ],
    [
      "`description`",
      "Short description",
      `Text, ${LISTING_LIMITS.descriptionMin}–${LISTING_LIMITS.descriptionMax} chars, no contact details`,
      "Submit",
    ],
    [
      "`region`",
      "State or union territory",
      "Region slug (same list as housing preferences)",
      "Submit",
    ],
    ["`city`", "City", "Letters, 2–60 chars", "Submit"],
    [
      "`locality` (+ `locality_key`)",
      "Locality or neighbourhood",
      "Area name, 2–60 chars, no house numbers or PIN codes",
      "Submit",
    ],
    ["`landmark`", "Nearby landmark", "Public place name, 2–80 chars", "Optional"],
    ["`rentMinor` / `rent_minor`", "Monthly rent", "Paise, whole rupees, > 0 on submit", "Submit"],
    [
      "`rentBasis` / `rent_basis`",
      "Per person or total",
      `${list(RENT_BASES)}; rooms are always \`PER_PERSON\``,
      "Submit",
    ],
    [
      "`paymentFrequency`",
      "How often rent is paid",
      list(PAYMENT_FREQUENCIES),
      "Default `MONTHLY`",
    ],
    ["`rentNegotiable`", "Rent negotiable", "Boolean", "Default false"],
    [
      "`depositMinor`",
      "Security deposit",
      `Paise, ≥ 0 (0 = none), ≤ ${LISTING_LIMITS.depositMonthsMax}× rent`,
      "Submit",
    ],
    [
      "`maintenance` (+ `maintenanceMinor`)",
      "Maintenance",
      `${list(MAINTENANCE_MODES)}; amount > 0 only when \`SEPARATE\``,
      "Submit",
    ],
    ["`utilities`", "Utilities", list(UTILITY_MODES), "Submit"],
    ["`brokerageMinor`", "Brokerage", "Paise > 0, or null = no brokerage", "Optional"],
    ["`oneTimeChargesMinor`", "Other one-time charges", "Paise > 0, or null = none", "Optional"],
    ["`propertyType`", "Type of building", list(PROPERTY_TYPES), "Submit"],
    ["`furnishing`", "Furnishing", list(FURNISHING), "Submit"],
    ["`bedrooms` / `bathrooms`", "In the whole place", `1–${LISTING_LIMITS.bedroomsMax}`, "Submit"],
    ["`floor`", "Floor", `0 (ground) – ${LISTING_LIMITS.floorMax}`, "Optional"],
    [
      "`maxOccupants`",
      "People the whole place can house",
      `1–${LISTING_LIMITS.occupantsMax}`,
      "Submit",
    ],
    [
      "`currentOccupants`",
      "People living there now (rooms only)",
      `0–${LISTING_LIMITS.occupantsMax - 1}; + spaces available ≤ max`,
      "Submit (rooms)",
    ],
    [
      "`availableRooms`",
      "Rooms available (private room only)",
      "1 … bedrooms",
      "Submit (private room)",
    ],
    [
      "`roomCapacity`",
      "People sharing the bedroom (shared room only)",
      `${LISTING_LIMITS.roomCapacityMin}–${LISTING_LIMITS.roomCapacityMax}, ≤ max occupants`,
      "Submit (shared room)",
    ],
    [
      "`availableBeds`",
      "Beds available (shared room only)",
      "1 … room capacity",
      "Submit (shared room)",
    ],
    [
      "`amenities`",
      "Amenities the place has",
      "Codes from the amenity catalog below (rows in `listing_amenities`)",
      "Optional",
    ],
    ["`suitableFor`", "Good fit for", list(SUITABLE_FOR), "Optional"],
    [
      "`rules`",
      "House rules (published only when set)",
      "See the rules table (rows in `listing_rules`)",
      "Optional",
    ],
    [
      "`availability` (+ `availableFrom`)",
      "When it's available",
      `${list(AVAILABILITY_MODES)}; date required for \`FROM_DATE\`, not in the past on submit, within ${LISTING_LIMITS.availabilityHorizonDays} days`,
      "Submit",
    ],
    [
      "`minimumStayMonths`",
      "Minimum stay",
      `0–${LISTING_LIMITS.minimumStayMonthsMax} months (0 = none), ≤ ideal stay`,
      "Optional",
    ],
    [
      "`leaseDuration`",
      "Ideal stay length",
      `Same codes as housing preferences: ${LEASE.map((v) => `\`${v}\``).join(", ")}`,
      "Optional",
    ],
    ["`noticePeriodDays`", "Notice period", list(NOTICE_PERIODS), "Optional"],
  ];
  console.log("| Field | Meaning | Allowed values | Required |");
  console.log("| --- | --- | --- | --- |");
  for (const r of rows) console.log(`| ${r.join(" | ")} |`);
  console.log("\n### House rules\n");
  console.log("| Rule key | Question | Values |");
  console.log("| --- | --- | --- |");
  for (const r of RULES) console.log(`| \`${r.key}\` | ${r.question} | ${list(r.options)} |`);
  console.log(`\n### Listing amenities\n\n${LISTING_AMENITIES.map((a) => `\`${a}\``).join(", ")}`);
  console.log(`\n### Photo categories\n\n${list(PHOTO_CATEGORIES)}`);
} else {
  console.error("Usage: node scripts/generate-listing-sql.mts --sql|--dict");
  process.exit(1);
}
