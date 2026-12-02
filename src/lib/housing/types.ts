import type { HousingContext, Importance, SectionId, Visibility } from "./catalog";

/** Money values are integers in minor units (paise, TRD §6), whole rupees only. */
export interface LocationAnswer {
  /** Region slug from REGIONS (state / union territory). */
  region: string;
  city: string;
  /** Up to 8 locality names in that city. Areas only — never an address. */
  localities: string[];
}

export interface RentAnswer {
  /** Optional lower bound. */
  min: number | null;
  max: number;
  /** Whether the amount is the person's share or the total rent (KB §8). */
  basis: "PER_PERSON" | "TOTAL";
}

export interface MoveInAnswer {
  mode: "IMMEDIATE" | "FROM_DATE" | "FLEXIBLE";
  /** YYYY-MM-DD, calendar date in the market time zone (IST). Required for FROM_DATE. */
  earliest: string | null;
  latest: string | null;
}

export interface AmenitiesAnswer {
  /** True = "no particular requirements" (an answer, not a negative preference). */
  noPreference: boolean;
  items: { amenity: string; importance: Importance | null }[];
}

export type HousingValue =
  string | number | string[] | LocationAnswer | RentAnswer | MoveInAnswer | AmenitiesAnswer;

/** Every field key present; `null` = not answered (or not applicable to the context). */
export type HousingAnswers = Record<string, HousingValue | null>;

export interface FieldSetting {
  visibility: Visibility;
  importance: Importance | null;
}

export interface HousingSummaryItem {
  key: string;
  question: string;
  answer: string;
}

/** What other members may see (fields set to "On my profile", Discoverable profiles only). */
export interface HousingSummary {
  context: HousingContext | null;
  items: HousingSummaryItem[];
  tags: string[];
  /** Structured parts for the shared discovery card. */
  card: {
    localities: { name: string; city: string }[];
    budget: {
      minMinor: number | null;
      maxMinor: number;
      basis: "PER_PERSON" | "TOTAL";
      currency: string;
    } | null;
    moveInFrom: string | null;
  };
}

export interface HousingProgress {
  answered: number;
  total: number;
  requiredAnswered: number;
  requiredTotal: number;
  sections: { id: SectionId; title: string; answered: number; total: number }[];
}

/** Owner view: GET/POST/PATCH /api/housing-preferences/me. */
export interface OwnerHousing {
  answers: HousingAnswers;
  settings: Record<string, FieldSetting>;
  currency: string;
  version: number;
  progress: HousingProgress;
  publicSummary: HousingSummary;
  createdAt: string;
  updatedAt: string;
}
