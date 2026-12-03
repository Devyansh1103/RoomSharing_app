import {
  allowedVisibilities,
  QUESTIONS,
  SECTIONS,
  type AnswerVisibility,
  type Question,
} from "./catalog";
import type {
  AnswerSetting,
  AnswerValue,
  LifestyleAnswers,
  LifestyleProgress,
  LifestyleSummary,
  TimeRange,
} from "./types";

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime(value: string): boolean {
  return HHMM.test(value);
}

export function timeToMinutes(value: string): number {
  const match = HHMM.exec(value);
  if (!match) throw new Error("Invalid time");
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function isTimeRange(value: unknown): value is TimeRange {
  return typeof value === "object" && value !== null && !Array.isArray(value) && "from" in value;
}

/** An empty answer set: every key present with null (= not answered). */
export function emptyAnswers(): LifestyleAnswers {
  return Object.fromEntries(QUESTIONS.map((q) => [q.key, null]));
}

export function defaultSetting(question: Question): AnswerSetting {
  return { visibility: question.defaultVisibility, importance: null };
}

export function isAnswered(value: AnswerValue | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** "Prefer not to say" is an answer the person gave, but shares nothing. */
export function isDeclined(value: AnswerValue | null | undefined): boolean {
  return value === "PREFER_NOT_TO_SAY";
}

function optionLabel(question: Question, value: string): string {
  if (question.kind === "timeRange") return value;
  return question.options.find((option) => option.value === value)?.label ?? value;
}

/** Human-readable answer text. */
export function answerText(question: Question, value: AnswerValue): string {
  if (question.kind === "timeRange" && isTimeRange(value)) {
    return value.from === value.to ? `Around ${value.from}` : `${value.from}–${value.to}`;
  }
  if (Array.isArray(value)) return value.map((v) => optionLabel(question, v)).join(", ");
  return optionLabel(question, value as string);
}

/**
 * Who a summary is for. "discovery": any signed-in member (answers "On my profile" only).
 * "match": someone the person has mutually matched with (Phase 8), who may also see
 * "Matches only" answers, and sees them even when the profile is Limited (D89).
 */
export type SummaryAudience = "discovery" | "match";

/** Visibility levels an audience may see. "Only me" is never in either list. */
export const AUDIENCE_VISIBILITIES: Record<SummaryAudience, readonly AnswerVisibility[]> = {
  discovery: ["DISCOVERY"],
  match: ["DISCOVERY", "MATCHES"],
};

/**
 * Lifestyle summary for another person (decision D40). For discovery: only when the profile is
 * Discoverable, and only answers set to "On my profile" (DISCOVERY). For a match: also
 * "Matches only" answers, Limited profiles included. Unanswered and "Prefer not to say" are
 * skipped; importance is never included; a visibility the question doesn't allow counts as
 * private.
 */
export function buildLifestyleSummary(
  answers: LifestyleAnswers,
  settings: Record<string, AnswerSetting>,
  profileVisibility: "DISCOVERABLE" | "LIMITED" | "HIDDEN",
  audience: SummaryAudience = "discovery",
): LifestyleSummary {
  const summary: LifestyleSummary = { items: [], tags: [] };
  if (profileVisibility === "HIDDEN") return summary;
  if (audience === "discovery" && profileVisibility !== "DISCOVERABLE") return summary;
  const visible = AUDIENCE_VISIBILITIES[audience];
  for (const question of QUESTIONS) {
    const value = answers[question.key];
    if (!isAnswered(value) || isDeclined(value)) continue;
    const setting = settings[question.key] ?? defaultSetting(question);
    // Defence in depth: a visibility the question doesn't allow is treated as private.
    if (!visible.includes(setting.visibility)) continue;
    if (!allowedVisibilities(question).includes(setting.visibility)) continue;
    summary.items.push({
      key: question.key,
      question: question.question,
      answer: answerText(question, value!),
    });
    if (question.kind === "single" || question.kind === "multi") {
      const values = Array.isArray(value) ? value : [value as string];
      for (const v of values) {
        const tag = question.options.find((option) => option.value === v)?.tag;
        if (tag) summary.tags.push(tag);
      }
    }
  }
  return summary;
}

export function computeProgress(answers: LifestyleAnswers): LifestyleProgress {
  const answered = (q: Question) => isAnswered(answers[q.key]);
  const required = QUESTIONS.filter((q) => q.required);
  return {
    answered: QUESTIONS.filter(answered).length,
    total: QUESTIONS.length,
    requiredAnswered: required.filter(answered).length,
    requiredTotal: required.length,
    sections: SECTIONS.map((section) => {
      const questions = QUESTIONS.filter((q) => q.section === section.id);
      return {
        id: section.id,
        title: section.title,
        answered: questions.filter(answered).length,
        total: questions.length,
      };
    }),
  };
}

export function visibilityAllowed(question: Question, visibility: AnswerVisibility): boolean {
  return allowedVisibilities(question).includes(visibility);
}
