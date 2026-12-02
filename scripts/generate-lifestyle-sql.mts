// Generates, from the lifestyle catalog (src/lib/lifestyle/catalog.ts):
//   --prisma  the answer columns of the Prisma `LifestylePreferences` model
//   --sql     CHECK constraints for the migration
//   --dict    the markdown data dictionary
// Run: node scripts/generate-lifestyle-sql.mts --sql
// Keeping these generated means the DB, API and docs cannot drift from the catalog.
import {
  allowedVisibilities,
  importanceLabel,
  QUESTIONS,
  SECTIONS,
  visibilityLabel,
  type Question,
} from "../src/lib/lifestyle/catalog.ts";

const mode = process.argv[2];
const quote = (values: string[]) => values.map((v) => `'${v}'`).join(", ");
const allValues = (q: Question) => (q.kind === "timeRange" ? [] : q.options.map((o) => o.value));

if (mode === "--prisma") {
  for (const q of QUESTIONS) {
    if (q.kind === "timeRange") {
      console.log(`  ${q.key}From Int? @map("${q.column}_from") @db.SmallInt`);
      console.log(`  ${q.key}To Int? @map("${q.column}_to") @db.SmallInt`);
    } else if (q.kind === "multi") {
      console.log(`  ${q.key} String[] @default([]) @map("${q.column}") @db.VarChar(32)`);
    } else {
      console.log(`  ${q.key} String? @map("${q.column}") @db.VarChar(32)`);
    }
  }
} else if (mode === "--sql") {
  const t = '"lifestyle_preferences"';
  for (const q of QUESTIONS) {
    const name = `lifestyle_${q.column}_chk`;
    if (q.kind === "timeRange") {
      // Both-or-neither. "IS NOT NULL" is explicit: a CHECK that evaluates to NULL passes,
      // so "from BETWEEN … AND to BETWEEN …" alone would accept half a range.
      const f = `"${q.column}_from"`;
      const to = `"${q.column}_to"`;
      console.log(
        `ALTER TABLE ${t} ADD CONSTRAINT "${name}" CHECK ((${f} IS NULL AND ${to} IS NULL) OR (${f} IS NOT NULL AND ${to} IS NOT NULL AND ${f} BETWEEN 0 AND 1439 AND ${to} BETWEEN 0 AND 1439));`,
      );
    } else if (q.kind === "multi") {
      console.log(
        `ALTER TABLE ${t} ADD CONSTRAINT "${name}" CHECK ("${q.column}" <@ ARRAY[${quote(allValues(q))}]::varchar(32)[]);`,
      );
    } else {
      console.log(
        `ALTER TABLE ${t} ADD CONSTRAINT "${name}" CHECK ("${q.column}" IS NULL OR "${q.column}" IN (${quote(allValues(q))}));`,
      );
    }
  }
  const s = '"lifestyle_answer_settings"';
  console.log(
    `ALTER TABLE ${s} ADD CONSTRAINT "lifestyle_settings_question_chk" CHECK ("question_key" IN (${quote(QUESTIONS.map((q) => q.key))}));`,
  );
  console.log(
    `ALTER TABLE ${s} ADD CONSTRAINT "lifestyle_settings_importance_chk" CHECK ("importance" IS NULL OR "question_key" IN (${quote(QUESTIONS.filter((q) => q.importance).map((q) => q.key))}));`,
  );
  const restricted = QUESTIONS.filter((q) => allowedVisibilities(q).length < 3);
  for (const q of restricted) {
    console.log(
      `ALTER TABLE ${s} ADD CONSTRAINT "lifestyle_settings_${q.column}_visibility_chk" CHECK ("question_key" <> '${q.key}' OR "visibility" IN (${quote(allowedVisibilities(q))}));`,
    );
  }
} else if (mode === "--dict") {
  const visText = (q: Question) =>
    allowedVisibilities(q).length === 1
      ? `**${visibilityLabel[allowedVisibilities(q)[0]].label} (locked)**`
      : `Default **${visibilityLabel[q.defaultVisibility].label}**; can be changed to ${allowedVisibilities(
          q,
        )
          .filter((v) => v !== q.defaultVisibility)
          .map((v) => visibilityLabel[v].label)
          .join(" / ")}`;
  const unanswered = (q: Question) =>
    q.kind === "timeRange"
      ? "API `null`; DB both columns NULL"
      : q.kind === "multi"
        ? "API `null`; DB empty array `{}`"
        : "API `null`; DB NULL";
  const values = (q: Question) =>
    q.kind === "timeRange"
      ? '`{ "from": "HH:MM", "to": "HH:MM" }` (24-hour; may cross midnight). DB: minutes after midnight 0–1439'
      : q.options
          .map((o) => `\`${o.value}\` (${o.label}${o.exclusive ? "; exclusive" : ""})`)
          .join(", ") + (q.kind === "multi" ? " — one or more" : "");
  for (const section of SECTIONS) {
    console.log(`\n### ${section.title}\n`);
    console.log(
      "| Field (API / DB) | Question | Allowed values | Required | Visibility | Importance | Unanswered |",
    );
    console.log("| --- | --- | --- | --- | --- | --- | --- |");
    for (const q of QUESTIONS.filter((x) => x.section === section.id)) {
      const db = q.kind === "timeRange" ? `${q.column}_from/_to` : q.column;
      const flags = [q.sensitive ? "sensitive" : "", q.health ? "health" : ""]
        .filter(Boolean)
        .join(", ");
      console.log(
        `| \`${q.key}\` / \`${db}\`${flags ? ` (${flags})` : ""} | ${q.question} | ${values(q)} | ${q.required ? "**Required**" : "Optional"} | ${visText(q)} | ${q.importance ? "Yes" : "—"} | ${unanswered(q)} |`,
      );
    }
  }
  console.log(
    `\nImportance levels: ${Object.entries(importanceLabel)
      .map(([k, v]) => `\`${k}\` (${v.label})`)
      .join(", ")}.`,
  );
} else {
  console.error("Usage: node scripts/generate-lifestyle-sql.mts --prisma|--sql|--dict");
  process.exit(1);
}
