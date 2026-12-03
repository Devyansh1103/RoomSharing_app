import { afterEach, describe, expect, it } from "vitest";
import {
  allowedVisibilities,
  QUESTION_BY_KEY,
  QUESTIONS,
  REQUIRED_KEYS,
  SECTIONS,
} from "@/lib/lifestyle/catalog";
import { createLifestyleSchema, updateLifestyleSchema } from "@/lib/lifestyle/validation";
import {
  answerText,
  buildLifestyleSummary,
  computeProgress,
  defaultSetting,
  emptyAnswers,
  isValidTime,
  minutesToTime,
  timeToMinutes,
} from "@/lib/lifestyle/values";
import { rowToAnswers } from "@/server/lifestyle/service";

const REQUIRED = {
  sleepSchedule: "EARLY_BIRD",
  cleaningFrequency: "WEEKLY",
  noiseTolerance: "MOSTLY_QUIET",
  socialPreference: "BALANCED",
};

describe("catalog invariants", () => {
  it("keys, columns and option values are unique", () => {
    expect(new Set(QUESTIONS.map((q) => q.key)).size).toBe(QUESTIONS.length);
    expect(new Set(QUESTIONS.map((q) => q.column)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) {
      if (q.kind === "timeRange") continue;
      expect(new Set(q.options.map((o) => o.value)).size, q.key).toBe(q.options.length);
      for (const o of q.options) expect(o.value, q.key).toMatch(/^[A-Z][A-Z_]{1,31}$/);
    }
  });

  it("every question belongs to a section, and every section has questions", () => {
    const ids = new Set<string>(SECTIONS.map((s) => s.id));
    for (const q of QUESTIONS) expect(ids.has(q.section), q.key).toBe(true);
    for (const s of SECTIONS)
      expect(
        QUESTIONS.some((q) => q.section === s.id),
        s.id,
      ).toBe(true);
  });

  it("sensitive questions are optional and private by default; health is locked private", () => {
    for (const q of QUESTIONS.filter((x) => x.sensitive)) {
      expect(q.required, q.key).toBeFalsy();
      expect(q.defaultVisibility, q.key).toBe("PRIVATE");
    }
    for (const q of QUESTIONS.filter((x) => x.health)) {
      expect(allowedVisibilities(q), q.key).toEqual(["PRIVATE"]);
    }
    expect(
      QUESTION_BY_KEY.smoking.sensitive &&
        QUESTION_BY_KEY.alcohol.sensitive &&
        QUESTION_BY_KEY.diet.sensitive,
    ).toBe(true);
  });

  it("diet carries no importance (dietary choice must not become an exclusion filter)", () => {
    expect(QUESTION_BY_KEY.diet.importance).toBeFalsy();
  });

  it("exactly four required questions, each with a neutral choice", () => {
    expect(REQUIRED_KEYS.sort()).toEqual(Object.keys(REQUIRED).sort());
    for (const key of REQUIRED_KEYS) {
      const q = QUESTION_BY_KEY[key];
      if (q.kind === "timeRange") throw new Error("unexpected");
      const neutral = q.options.some((o) =>
        ["PREFER_NOT_TO_SAY", "FLEXIBLE", "BALANCED", "MODERATE"].includes(o.value),
      );
      expect(neutral, key).toBe(true);
    }
  });
});

describe("times", () => {
  it("validates 24-hour HH:MM and converts both ways", () => {
    for (const ok of ["00:00", "07:05", "23:59"]) expect(isValidTime(ok)).toBe(true);
    for (const bad of ["24:00", "7:05", "07:5", "7pm", "", "12:60"])
      expect(isValidTime(bad)).toBe(false);
    expect(timeToMinutes("23:30")).toBe(1410);
    expect(minutesToTime(30)).toBe("00:30");
    expect(minutesToTime(timeToMinutes("06:45"))).toBe("06:45");
  });

  it("describes ranges, including 'around' a single time", () => {
    expect(answerText(QUESTION_BY_KEY.bedtime, { from: "23:30", to: "00:30" })).toBe("23:30–00:30");
    expect(answerText(QUESTION_BY_KEY.bedtime, { from: "22:00", to: "22:00" })).toBe(
      "Around 22:00",
    );
  });
});

describe("validation", () => {
  it("accepts a minimal questionnaire and rejects a missing required answer", () => {
    expect(createLifestyleSchema.safeParse({ answers: REQUIRED }).success).toBe(true);
    const { cleaningFrequency: _skip, ...missing } = REQUIRED;
    void _skip;
    expect(createLifestyleSchema.safeParse({ answers: missing }).success).toBe(false);
  });

  it("allows skipping (null) optional answers but not required ones on update", () => {
    expect(updateLifestyleSchema.safeParse({ version: 1, answers: { diet: null } }).success).toBe(
      true,
    );
    expect(
      updateLifestyleSchema.safeParse({ version: 1, answers: { sleepSchedule: null } }).success,
    ).toBe(false);
  });

  it("enforces multi-select rules", () => {
    const ok = (petComfort: unknown) =>
      createLifestyleSchema.safeParse({ answers: { ...REQUIRED, petComfort } }).success;
    expect(ok(["DOGS", "CATS"])).toBe(true);
    expect(ok(["NONE"])).toBe(true);
    expect(ok(["NONE", "DOGS"])).toBe(false);
    expect(ok([])).toBe(false);
    expect(ok(["DOGS", "DOGS"])).toBe(false);
    expect(ok("DOGS")).toBe(false);
  });

  it("rejects importance where not offered and disallowed visibility", () => {
    const parse = (settings: object) =>
      createLifestyleSchema.safeParse({
        answers: { ...REQUIRED, diet: "VEGAN", petAllergy: "NO" },
        settings,
      }).success;
    expect(parse({ sleepSchedule: { importance: "MUST_HAVE" } })).toBe(true);
    expect(parse({ diet: { importance: "MUST_HAVE" } })).toBe(false);
    expect(parse({ petAllergy: { visibility: "MATCHES" } })).toBe(false);
    expect(parse({ petAllergy: { visibility: "PRIVATE" } })).toBe(true);
  });
});

describe("buildLifestyleSummary (public view rule)", () => {
  const answers = {
    ...emptyAnswers(),
    ...REQUIRED,
    guestFrequency: "PREFER_NOT_TO_SAY",
    smoking: "YES",
    petComfort: ["DOGS", "CATS"],
    bedtime: { from: "22:00", to: "23:00" },
  };
  const settings = Object.fromEntries(QUESTIONS.map((q) => [q.key, defaultSetting(q)]));

  it("includes only DISCOVERY answers that were answered and not declined", () => {
    const summary = buildLifestyleSummary(answers, settings, "DISCOVERABLE");
    const keys = summary.items.map((i) => i.key);
    expect(keys).toEqual([
      "sleepSchedule",
      "cleaningFrequency",
      "noiseTolerance",
      "socialPreference",
      "petComfort",
    ]);
    expect(keys).not.toContain("guestFrequency"); // prefer not to say
    expect(keys).not.toContain("smoking"); // sensitive, private by default
    expect(keys).not.toContain("bedtime"); // matches-only by default
    expect(summary.tags).toEqual(
      expect.arrayContaining(["Early bird", "Comfortable with dogs", "Comfortable with cats"]),
    );
  });

  it("is empty for Limited and Hidden profiles", () => {
    expect(buildLifestyleSummary(answers, settings, "LIMITED")).toEqual({ items: [], tags: [] });
    expect(buildLifestyleSummary(answers, settings, "HIDDEN")).toEqual({ items: [], tags: [] });
  });

  it("never publishes a health answer even if a bad setting slipped through", () => {
    const forced = {
      ...settings,
      petAllergy: { visibility: "DISCOVERY" as const, importance: null },
    };
    const summary = buildLifestyleSummary(
      { ...answers, petAllergy: "YES" },
      forced,
      "DISCOVERABLE",
    );
    expect(summary.items.map((i) => i.key)).not.toContain("petAllergy");
  });

  describe("for a match (Phase 8)", () => {
    const shared = {
      ...settings,
      smoking: { visibility: "MATCHES" as const, importance: "MUST_HAVE" as const },
      cleaningFrequency: { visibility: "PRIVATE" as const, importance: null },
    };

    it("adds “Matches only” answers; “Only me” and declined answers stay out", () => {
      const keys = buildLifestyleSummary(answers, shared, "DISCOVERABLE", "match").items.map(
        (i) => i.key,
      );
      expect(keys).toEqual(expect.arrayContaining(["smoking", "bedtime", "sleepSchedule"]));
      expect(keys).not.toContain("cleaningFrequency"); // only me
      expect(keys).not.toContain("guestFrequency"); // prefer not to say
      // Discovery still sees neither the matches-only nor the private answers.
      const publicKeys = buildLifestyleSummary(answers, shared, "DISCOVERABLE").items.map(
        (i) => i.key,
      );
      expect(publicKeys).not.toContain("smoking");
      expect(publicKeys).not.toContain("bedtime");
    });

    it("shows a Limited profile's answers to a match, never a Hidden one's", () => {
      expect(
        buildLifestyleSummary(answers, shared, "LIMITED", "match").items.length,
      ).toBeGreaterThan(0);
      expect(buildLifestyleSummary(answers, shared, "HIDDEN", "match")).toEqual({
        items: [],
        tags: [],
      });
    });

    it("never includes importance, and never a health answer even if forced", () => {
      const forced = {
        ...shared,
        petAllergy: { visibility: "MATCHES" as const, importance: null },
      };
      const summary = buildLifestyleSummary(
        { ...answers, petAllergy: "YES" },
        forced,
        "DISCOVERABLE",
        "match",
      );
      expect(summary.items.map((i) => i.key)).not.toContain("petAllergy");
      expect(JSON.stringify(summary)).not.toMatch(/MUST_HAVE|importance/i);
    });
  });
});

describe("missing data", () => {
  it("progress counts only real answers; null is never counted as a negative", () => {
    const progress = computeProgress({ ...emptyAnswers(), ...REQUIRED, diet: "PREFER_NOT_TO_SAY" });
    expect(progress).toMatchObject({
      answered: 5,
      requiredAnswered: 4,
      requiredTotal: 4,
      total: QUESTIONS.length,
    });
  });

  describe("retired options", () => {
    const option = (
      QUESTION_BY_KEY.cookingHabit as { options: { value: string; retired?: boolean }[] }
    ).options[0];
    afterEach(() => {
      delete option.retired;
    });

    it("are read back as unanswered rather than shown or guessed", () => {
      const row = {
        cookingHabit: option.value,
        petComfort: [],
        bedtimeFrom: null,
        bedtimeTo: null,
      };
      expect(rowToAnswers(row).cookingHabit).toBe(option.value);
      option.retired = true;
      expect(rowToAnswers(row).cookingHabit).toBeNull();
    });
  });
});
