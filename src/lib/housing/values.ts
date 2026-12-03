import { market } from "@/config/market";
import { formatDate, formatMoney } from "@/lib/format";
import {
  allowedVisibilities,
  AMENITIES,
  appliesTo,
  FIELDS,
  MOVE_IN_MODES,
  questionText,
  REGIONS,
  SECTIONS,
  type Field,
  type HousingContext,
  type Visibility,
} from "./catalog";
import type {
  AmenitiesAnswer,
  FieldSetting,
  HousingAnswers,
  HousingProgress,
  HousingSummary,
  HousingValue,
  LocationAnswer,
  MoveInAnswer,
  RentAnswer,
} from "./types";

export function emptyHousingAnswers(): HousingAnswers {
  return Object.fromEntries(FIELDS.map((f) => [f.key, null]));
}

export function defaultFieldSetting(field: Field): FieldSetting {
  return { visibility: field.defaultVisibility, importance: null };
}

export function contextOf(answers: HousingAnswers): HousingContext | null {
  const value = answers.context;
  return value === "SEEKING_PLACE" || value === "HAVE_PLACE" ? value : null;
}

export function isAnswered(field: Field, value: HousingValue | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (field.kind === "amenities") {
    const a = value as AmenitiesAnswer;
    return a.noPreference || a.items.length > 0;
  }
  if (field.kind === "text") return String(value).trim().length > 0;
  return true;
}

export const regionLabel = (value: string) =>
  REGIONS.find((r) => r.value === value)?.label ?? value;
const optionLabel = (field: Field, value: string) =>
  field.options?.find((o) => o.value === value)?.label ?? value;
const money = (amountMinor: number) =>
  formatMoney({ amountMinor, currency: market.currency as "INR" });

export function describeRent(rent: RentAnswer): string {
  const basis = rent.basis === "PER_PERSON" ? "per person / month" : "total / month";
  if (rent.min === null || rent.min === rent.max) {
    return `${rent.min === null ? "Up to " : ""}${money(rent.max)} ${basis}`;
  }
  return `${money(rent.min)}–${money(rent.max)} ${basis}`;
}

export function describeMoveIn(moveIn: MoveInAnswer): string {
  if (moveIn.mode === "FROM_DATE" && moveIn.earliest) {
    return moveIn.latest
      ? `Between ${formatDate(moveIn.earliest, true)} and ${formatDate(moveIn.latest, true)}`
      : `From ${formatDate(moveIn.earliest, true)}`;
  }
  return MOVE_IN_MODES.find((m) => m.value === moveIn.mode)?.label ?? moveIn.mode;
}

export function describeLocation(location: LocationAnswer): string {
  const place = `${location.city}, ${regionLabel(location.region)}`;
  return location.localities.length > 0 ? `${location.localities.join(", ")} — ${place}` : place;
}

/** Human-readable answer. */
export function answerText(field: Field, value: HousingValue): string {
  switch (field.kind) {
    case "location":
      return describeLocation(value as LocationAnswer);
    case "moneyRange":
      return describeRent(value as RentAnswer);
    case "money":
      return money(value as number);
    case "moveIn":
      return describeMoveIn(value as MoveInAnswer);
    case "count":
      return field.key === "maxCommuteKm" ? `Up to ${value} km` : `At least ${value}`;
    case "amenities": {
      const a = value as AmenitiesAnswer;
      if (a.noPreference) return "No particular requirements";
      return a.items
        .map((item) => AMENITIES.find((x) => x.value === item.amenity)?.label ?? item.amenity)
        .join(", ");
    }
    case "multi":
      return (value as string[]).map((v) => optionLabel(field, v)).join(", ");
    case "single":
      return optionLabel(field, value as string);
    default:
      return String(value);
  }
}

/**
 * Who a summary is for: any member ("discovery", fields "On my profile") or a mutual match
 * ("match", Phase 8: also "Matches only" fields, Limited profiles included; D89).
 */
export type SummaryAudience = "discovery" | "match";

export const AUDIENCE_VISIBILITIES: Record<SummaryAudience, readonly Visibility[]> = {
  discovery: ["DISCOVERY"],
  match: ["DISCOVERY", "MATCHES"],
};

/**
 * Housing summary for another person (decision D49). Only fields that apply to the person's
 * context and that the audience may see (see SummaryAudience); for discovery, only
 * Discoverable profiles. Health fields never (they only allow "Only me"); importance never;
 * landmarks/commute (private by default) only if explicitly shared. Locations are area-level.
 */
export function buildHousingSummary(
  answers: HousingAnswers,
  settings: Record<string, FieldSetting>,
  profileVisibility: "DISCOVERABLE" | "LIMITED" | "HIDDEN",
  audience: SummaryAudience = "discovery",
): HousingSummary {
  const context = contextOf(answers);
  const summary: HousingSummary = {
    context: null,
    items: [],
    tags: [],
    card: { localities: [], budget: null, moveInFrom: null },
  };
  if (profileVisibility === "HIDDEN" || !context) return summary;
  if (audience === "discovery" && profileVisibility !== "DISCOVERABLE") return summary;
  const visible = AUDIENCE_VISIBILITIES[audience];
  for (const field of FIELDS) {
    if (!appliesTo(field, context)) continue;
    const value = answers[field.key];
    if (!isAnswered(field, value)) continue;
    const setting = settings[field.key] ?? defaultFieldSetting(field);
    if (
      !visible.includes(setting.visibility) ||
      !allowedVisibilities(field).includes(setting.visibility)
    )
      continue;
    if (field.key === "context") summary.context = context;
    summary.items.push({
      key: field.key,
      question: questionText(field, context),
      answer: answerText(field, value!),
    });
    if (field.kind === "single" || field.kind === "multi") {
      for (const v of Array.isArray(value) ? value : [value as string]) {
        const tag = field.options?.find((o) => o.value === v)?.tag;
        if (tag) summary.tags.push(tag);
      }
    }
    if (field.kind === "location") {
      const location = value as LocationAnswer;
      summary.card.localities = (
        location.localities.length > 0 ? location.localities : [location.city]
      ).map((name) => ({ name, city: location.city }));
    }
    if (field.kind === "moneyRange") {
      const rent = value as RentAnswer;
      summary.card.budget = {
        minMinor: rent.min,
        maxMinor: rent.max,
        basis: rent.basis,
        currency: market.currency,
      };
    }
    if (field.kind === "moveIn") {
      const moveIn = value as MoveInAnswer;
      summary.card.moveInFrom = moveIn.mode === "FROM_DATE" ? moveIn.earliest : null;
      summary.tags.push(
        moveIn.mode === "IMMEDIATE"
          ? "Moving soon"
          : moveIn.mode === "FLEXIBLE"
            ? "Flexible move-in"
            : `Move-in ${describeMoveIn(moveIn).replace(/^From /, "from ")}`,
      );
    }
  }
  return summary;
}

export function computeHousingProgress(answers: HousingAnswers): HousingProgress {
  const context = contextOf(answers);
  const applicable = FIELDS.filter((f) => appliesTo(f, context ?? "SEEKING_PLACE"));
  const done = (f: Field) => isAnswered(f, answers[f.key]);
  const required = applicable.filter((f) => f.required);
  return {
    answered: applicable.filter(done).length,
    total: applicable.length,
    requiredAnswered: required.filter(done).length,
    requiredTotal: required.length,
    sections: SECTIONS.map((section) => {
      const fields = applicable.filter((f) => f.section === section.id);
      return {
        id: section.id,
        title: section.title,
        answered: fields.filter(done).length,
        total: fields.length,
      };
    }),
  };
}

/** Today's calendar date in the market time zone (IST), YYYY-MM-DD. */
export function todayInMarket(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: market.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Rupees (form input) ⇄ paise (API/DB). */
export const rupeesToMinor = (rupees: number) => Math.round(rupees * 100);
export const minorToRupees = (minor: number) => minor / 100;
