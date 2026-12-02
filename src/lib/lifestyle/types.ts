import type { AnswerVisibility, Importance, SectionId } from "./catalog";

/** "HH:MM", 24-hour. A range may cross midnight (e.g. 23:30 → 00:30). */
export interface TimeRange {
  from: string;
  to: string;
}

/** single/expectation: option value · multi: option values · timeRange: TimeRange. */
export type AnswerValue = string | string[] | TimeRange;

/** Every question key is present; `null` means "not answered" (never a negative answer). */
export type LifestyleAnswers = Record<string, AnswerValue | null>;

export interface AnswerSetting {
  visibility: AnswerVisibility;
  /** null = not specified. Only for importance-eligible questions. Never shown to others. */
  importance: Importance | null;
}

export interface LifestyleSummaryItem {
  key: string;
  question: string;
  answer: string;
}

/** What other members may see: answers marked "On my profile", as text and short tags. */
export interface LifestyleSummary {
  items: LifestyleSummaryItem[];
  tags: string[];
}

export interface LifestyleProgress {
  answered: number;
  total: number;
  requiredAnswered: number;
  requiredTotal: number;
  sections: { id: SectionId; title: string; answered: number; total: number }[];
}

/** The owner's private view (GET/POST/PATCH /api/lifestyle/me). */
export interface OwnerLifestyle {
  answers: LifestyleAnswers;
  settings: Record<string, AnswerSetting>;
  version: number;
  progress: LifestyleProgress;
  /** Exactly what members see right now (empty unless the profile is Discoverable). */
  publicSummary: LifestyleSummary;
  createdAt: string;
  updatedAt: string;
}
