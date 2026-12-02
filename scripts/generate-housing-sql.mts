// Generates from the housing catalog (src/lib/housing/catalog.ts):
//   --sql   CHECK constraints for the migration (value lists + NULL-safe relational rules)
//   --dict  the markdown data dictionary tables
// Run: node scripts/generate-housing-sql.mts --sql
import { SUPPORTED_COUNTRIES, SUPPORTED_CURRENCIES } from "../src/config/market.ts";
import {
  allowedVisibilities,
  AMENITIES,
  AMENITY_GROUPS,
  FIELDS,
  LOCALITY_LIMIT,
  MONEY_LIMITS,
  MOVE_IN_MODES,
  REGIONS,
  RENT_BASES,
  SECTIONS,
  type Field,
} from "../src/lib/housing/catalog.ts";

const mode = process.argv[2];
const q = (values: readonly string[]) => values.map((v) => `'${v}'`).join(", ");
const values = (f: Field) => (f.options ?? []).map((o) => o.value);

/** Field key → column(s) used by single/multi value lists. */
const SINGLE_COLUMNS: Record<string, string> = {
  context: "context",
  spaceOffered: "space_offered",
  occupancy: "occupancy",
  leaseDuration: "lease_duration",
};
const MULTI_COLUMNS: Record<string, string> = {
  accommodationTypes: "accommodation_types",
  propertyTypes: "property_types",
  furnishing: "furnishing",
  accessibilityNeeds: "accessibility_needs",
};
const COUNT_COLUMNS: Record<string, string> = {
  maxCommuteKm: "max_commute_km",
  minBedrooms: "min_bedrooms",
  minBathrooms: "min_bathrooms",
};

if (mode === "--sql") {
  const t = '"housing_preferences"';
  const add = (name: string, check: string, table = t) =>
    console.log(`ALTER TABLE ${table} ADD CONSTRAINT "${name}" CHECK (${check});`);

  add(
    "housing_context_chk",
    `"context" IN (${q(values(FIELDS.find((f) => f.key === "context")!))})`,
  );
  add("housing_country_chk", `"country_code" IN (${q(SUPPORTED_COUNTRIES)})`);
  add("housing_currency_chk", `"currency" IN (${q(SUPPORTED_CURRENCIES)})`);
  add("housing_region_chk", `"region" IN (${q(REGIONS.map((r) => r.value))})`);
  add("housing_city_chk", `length(btrim("city")) >= 2`);
  add("housing_landmark_chk", `"landmark" IS NULL OR length(btrim("landmark")) >= 2`);
  for (const [key, column] of Object.entries(SINGLE_COLUMNS)) {
    if (key === "context") continue;
    const f = FIELDS.find((x) => x.key === key)!;
    add(`housing_${column}_chk`, `"${column}" IS NULL OR "${column}" IN (${q(values(f))})`);
  }
  for (const [key, column] of Object.entries(MULTI_COLUMNS)) {
    const f = FIELDS.find((x) => x.key === key)!;
    add(`housing_${column}_chk`, `"${column}" <@ ARRAY[${q(values(f))}]::varchar(32)[]`);
  }
  for (const [key, column] of Object.entries(COUNT_COLUMNS)) {
    const f = FIELDS.find((x) => x.key === key)!;
    add(
      `housing_${column}_chk`,
      `"${column}" IS NULL OR "${column}" BETWEEN ${f.min} AND ${f.max}`,
    );
  }
  const money = (column: string, cap: number) =>
    add(
      `housing_${column}_chk`,
      `"${column}" IS NULL OR ("${column}" >= 0 AND "${column}" <= ${cap} AND "${column}" % 100 = 0)`,
    );
  money("rent_min_minor", MONEY_LIMITS.monthlyMaxMinor);
  money("rent_max_minor", MONEY_LIMITS.monthlyMaxMinor);
  money("maintenance_budget_minor", MONEY_LIMITS.monthlyMaxMinor);
  money("utility_budget_minor", MONEY_LIMITS.monthlyMaxMinor);
  money("max_deposit_minor", MONEY_LIMITS.depositMaxMinor);
  // Every branch is fully specified with IS [NOT] NULL so no branch can evaluate to NULL
  // (a CHECK that evaluates to NULL passes — see Phase 4 database notes).
  add(
    "housing_rent_consistency_chk",
    `("rent_max_minor" IS NULL AND "rent_min_minor" IS NULL AND "rent_basis" IS NULL) OR ("rent_max_minor" IS NOT NULL AND "rent_basis" IS NOT NULL AND "rent_basis" IN (${q(RENT_BASES.map((b) => b.value))}) AND ("rent_min_minor" IS NULL OR "rent_min_minor" <= "rent_max_minor"))`,
  );
  add(
    "housing_move_in_chk",
    `("move_in_mode" IS NULL AND "move_in_earliest" IS NULL AND "move_in_latest" IS NULL) OR ("move_in_mode" IS NOT NULL AND "move_in_mode" IN (${q(MOVE_IN_MODES.filter((m) => m.value !== "FROM_DATE").map((m) => m.value))}) AND "move_in_earliest" IS NULL AND "move_in_latest" IS NULL) OR ("move_in_mode" IS NOT NULL AND "move_in_mode" = 'FROM_DATE' AND "move_in_earliest" IS NOT NULL AND ("move_in_latest" IS NULL OR "move_in_latest" >= "move_in_earliest"))`,
  );
  add("housing_version_chk", `"version" >= 1`);

  const l = '"housing_preferred_localities"';
  add("housing_locality_position_chk", `"position" BETWEEN 0 AND ${LOCALITY_LIMIT - 1}`, l);
  add(
    "housing_locality_name_chk",
    `length(btrim("name")) >= 2 AND "name_key" = lower(btrim("name_key")) AND length("name_key") >= 2`,
    l,
  );

  add(
    "housing_amenity_chk",
    `"amenity" IN (${q(AMENITIES.map((a) => a.value))})`,
    '"housing_amenity_preferences"',
  );

  const s = '"housing_preference_settings"';
  add("housing_settings_field_chk", `"field_key" IN (${q(FIELDS.map((f) => f.key))})`, s);
  add(
    "housing_settings_importance_chk",
    `"importance" IS NULL OR "field_key" IN (${q(FIELDS.filter((f) => f.importance).map((f) => f.key))})`,
    s,
  );
  for (const f of FIELDS.filter((x) => allowedVisibilities(x).length < 3)) {
    add(
      `housing_settings_${f.key}_visibility_chk`,
      `"field_key" <> '${f.key}' OR "visibility" IN (${q(allowedVisibilities(f))})`,
      s,
    );
  }
} else if (mode === "--dict") {
  const vis = (f: Field) =>
    allowedVisibilities(f).length === 1
      ? "**Only me (locked)**"
      : `Default **${{ DISCOVERY: "On my profile", MATCHES: "Matches only", PRIVATE: "Only me" }[f.defaultVisibility]}**`;
  const shape: Record<string, string> = {
    location:
      '`{ "region": slug, "city": text, "localities": text[] (0–8, unique) }`. DB: `region`, `city`, rows in `housing_preferred_localities`',
    text: "Text, 2–80 chars, area/place names only (no house numbers or PIN codes)",
    count: "Whole number",
    money: "Integer paise (whole rupees), ≥ 0",
    moneyRange:
      '`{ "min": paise | null, "max": paise, "basis": "PER_PERSON" | "TOTAL" }`, min ≤ max',
    moveIn:
      '`{ "mode": "IMMEDIATE" | "FROM_DATE" | "FLEXIBLE", "earliest": "YYYY-MM-DD" | null, "latest": … }`',
    amenities:
      '`{ "noPreference": bool, "items": [{ "amenity": code, "importance": level | null }] }`. DB rows in `housing_amenity_preferences`',
  };
  const allowed = (f: Field) =>
    f.kind === "single" || f.kind === "multi"
      ? f
          .options!.map((o) => `\`${o.value}\` (${o.label}${o.exclusive ? "; exclusive" : ""})`)
          .join(", ") + (f.kind === "multi" ? " — one or more" : "")
      : f.kind === "count"
        ? `${shape.count}, ${f.min}–${f.max}`
        : shape[f.kind];
  const ctx = (f: Field) =>
    f.contexts.length === 2
      ? "Both"
      : f.contexts[0] === "SEEKING_PLACE"
        ? "Seeking a place"
        : "Has a place";
  for (const section of SECTIONS) {
    console.log(`\n### ${section.title}\n`);
    console.log(
      "| Field | Question | Allowed values | Applies to | Required | Visibility | Importance |",
    );
    console.log("| --- | --- | --- | --- | --- | --- | --- |");
    for (const f of FIELDS.filter((x) => x.section === section.id)) {
      const flags = [f.sensitive ? "sensitive" : "", f.health ? "health" : ""]
        .filter(Boolean)
        .join(", ");
      console.log(
        `| \`${f.key}\`${flags ? ` (${flags})` : ""} | ${f.question}${f.questionFor?.HAVE_PLACE ? ` / *${f.questionFor.HAVE_PLACE}*` : ""} | ${allowed(f)} | ${ctx(f)} | ${f.required ? "**Required**" : "Optional"} | ${vis(f)} | ${f.importance ? "Yes" : f.kind === "amenities" ? "Per amenity" : "—"} |`,
      );
    }
  }
  console.log("\n### Amenity catalog\n");
  for (const g of AMENITY_GROUPS) {
    console.log(
      `- **${g.title}:** ${AMENITIES.filter((a) => a.group === g.id)
        .map((a) => `\`${a.value}\` (${a.label})`)
        .join(", ")}`,
    );
  }
  console.log(
    `\n### Regions\n\n${REGIONS.map((r) => `\`${r.value}\``).join(", ")} (app-defined slugs for India's states and union territories).`,
  );
} else {
  console.error("Usage: node scripts/generate-housing-sql.mts --sql|--dict");
  process.exit(1);
}
