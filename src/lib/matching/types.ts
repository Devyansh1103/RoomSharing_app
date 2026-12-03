import type { CompatibilitySummary } from "@/lib/compatibility";
import type { LifestyleSummary } from "@/lib/lifestyle/types";
import type { PublicProfile } from "@/lib/profile/types";

/**
 * Matches (Phase 8). A match exists only when two people have liked each other; the server
 * decides that, never the browser. Shapes shared by the API and the UI.
 */

/** The other person, as a match may see them (D89): full profile plus "Matches only" answers. */
export interface MatchedPerson {
  profile: PublicProfile;
  /** Lifestyle answers shared with matches (question and answer text). */
  lifestyle: LifestyleSummary;
}

/**
 * The other person is unavailable when they hid their profile, their account isn't active,
 * or their profile is gone. Nothing about them is returned then.
 */
export type MatchCounterpart =
  { available: true; person: MatchedPerson } | { available: false; person: null };

export interface MatchScore {
  /** Rounded to 5, at most 95; null when too little is shared to give a score. */
  score: number | null;
  /** Share of the scoring weight that could be evaluated, 0–100. */
  coverage: number;
}

export interface MatchListItem {
  id: string;
  matchedAt: string;
  counterpart:
    | { available: true; profile: PublicProfile; compatibility: MatchScore }
    | { available: false; profile: null; compatibility: null };
}

export interface MatchPage {
  matches: MatchListItem[];
  nextCursor: string | null;
}

export interface MatchDetail {
  id: string;
  status: "ACTIVE";
  matchedAt: string;
  counterpart: MatchCounterpart;
  /** Null when the other person is unavailable. */
  compatibility: CompatibilitySummary | null;
}

/** Returned with a like when — and only when — the server found the like to be mutual. */
export interface MatchOutcome {
  id: string;
  /** True when this like created (or re-created) the match; false if it already existed. */
  isNew: boolean;
}
