/**
 * Lifestyle questionnaire catalog (Phase 4) — the single source of truth for every
 * lifestyle question: its options, whether it is required, sensitive, which visibility
 * levels are allowed, its default visibility and whether an importance can be attached.
 *
 * Used by: Zod validation (client + server), the questionnaire UI, the review screen,
 * public summaries/tags, the DB CHECK constraints (scripts/generate-lifestyle-sql.mts)
 * and the data dictionary (docs/phase-4/data-dictionary.md).
 *
 * Deliberately import-free so Node can load it directly in the generator scripts.
 * Changing a value key is a data migration; changing labels is safe. To retire an option,
 * set `retired: true` — stored answers stay valid in the DB but are treated as unanswered
 * and the option can no longer be chosen.
 */

export type AnswerVisibility = "DISCOVERY" | "MATCHES" | "PRIVATE";
export type Importance = "MUST_HAVE" | "IMPORTANT" | "NICE_TO_HAVE" | "FLEXIBLE";

export const ANSWER_VISIBILITIES: AnswerVisibility[] = ["DISCOVERY", "MATCHES", "PRIVATE"];
export const IMPORTANCE_LEVELS: Importance[] = [
  "MUST_HAVE",
  "IMPORTANT",
  "NICE_TO_HAVE",
  "FLEXIBLE",
];

export const visibilityLabel: Record<AnswerVisibility, { label: string; description: string }> = {
  DISCOVERY: {
    label: "On my profile",
    description: "Shown to signed-in members if your profile is Discoverable, and to your matches.",
  },
  MATCHES: {
    label: "Matches only",
    description:
      "Shown only to people you've matched with (you're both interested), and used for your compatibility with them.",
  },
  PRIVATE: {
    label: "Only me",
    description: "Never shown to anyone, and not used for compatibility.",
  },
};

export const importanceLabel: Record<Importance, { label: string; description: string }> = {
  MUST_HAVE: { label: "Must-have", description: "A roommate needs to match this." },
  IMPORTANT: { label: "Important", description: "Matters a lot, but I can talk about it." },
  NICE_TO_HAVE: { label: "Nice to have", description: "A bonus, not a deal-breaker." },
  FLEXIBLE: { label: "Flexible", description: "I'm easy either way." },
};

export interface Option {
  value: string;
  label: string;
  /** Short neutral tag for profile summaries (only for DISCOVERY-visible answers). */
  tag?: string;
  /** Multi-select: choosing this clears the others (e.g. "I'd prefer a pet-free home"). */
  exclusive?: boolean;
  retired?: boolean;
}

interface QuestionBase {
  key: string;
  /** Database column (snake_case). */
  column: string;
  section: SectionId;
  question: string;
  help?: string;
  required?: boolean;
  /** Privacy-sensitive (KB §7/§15): optional, private by default, never counted in completion. */
  sensitive?: boolean;
  /** Health-related: locked to PRIVATE. */
  health?: boolean;
  defaultVisibility: AnswerVisibility;
  allowedVisibilities?: AnswerVisibility[];
  /** Whether the person can say how much this matters in a roommate. */
  importance?: boolean;
}

export interface SingleQuestion extends QuestionBase {
  kind: "single";
  options: Option[];
}
export interface MultiQuestion extends QuestionBase {
  kind: "multi";
  options: Option[];
}
export interface TimeRangeQuestion extends QuestionBase {
  kind: "timeRange";
  /** Columns hold minutes after midnight (0–1439): `${column}_from` / `${column}_to`. */
}
/** "How much do you expect this?" — answered on the Must-have / Preferred / Flexible scale. */
export interface ExpectationQuestion extends QuestionBase {
  kind: "expectation";
  options: Option[];
}
export type Question = SingleQuestion | MultiQuestion | TimeRangeQuestion | ExpectationQuestion;

export const SECTIONS = [
  {
    id: "sleep",
    title: "Sleep and daily routine",
    intro: "When you wind down and wake up — no schedule is better than another.",
  },
  {
    id: "cleanliness",
    title: "Cleanliness and organisation",
    intro: "How you like shared spaces kept. Every answer is a fair way to live.",
  },
  { id: "noise", title: "Noise and social life", intro: "The atmosphere you'd like at home." },
  {
    id: "guests",
    title: "Guests and visitors",
    intro: "Your boundaries around visitors. We never ask about the visitors themselves.",
  },
  {
    id: "food",
    title: "Food and cooking",
    intro: "Practical kitchen habits. Diet is optional and private by default.",
  },
  { id: "pets", title: "Pets", intro: "Living with animals — yours or someone else's." },
  {
    id: "work",
    title: "Work and study routine",
    intro: "How your days are structured at home. What you do is already on your profile.",
  },
  { id: "spaces", title: "Shared spaces", intro: "What you expect from shared parts of the home." },
  {
    id: "personal",
    title: "Smoking and alcohol",
    intro: "Entirely optional and private unless you choose otherwise.",
  },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

const PNTS: Option = { value: "PREFER_NOT_TO_SAY", label: "Prefer not to say" };
const EXPECTATION: Option[] = [
  { value: "MUST_HAVE", label: "Must-have" },
  { value: "PREFERRED", label: "Preferred" },
  { value: "FLEXIBLE", label: "Flexible" },
];

function expectation(key: string, column: string, question: string): ExpectationQuestion {
  return {
    key,
    column,
    section: "spaces",
    kind: "expectation",
    question,
    options: EXPECTATION,
    defaultVisibility: "MATCHES",
  };
}

export const QUESTIONS: Question[] = [
  // ── Sleep and daily routine ──
  {
    key: "sleepSchedule",
    column: "sleep_schedule",
    section: "sleep",
    kind: "single",
    required: true,
    question: "What best describes your sleep schedule?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "EARLY_BIRD", label: "Early bird", tag: "Early bird" },
      { value: "NIGHT_OWL", label: "Night owl", tag: "Night owl" },
      { value: "FLEXIBLE", label: "Flexible", tag: "Flexible sleep schedule" },
      { value: "IRREGULAR", label: "Irregular schedule", tag: "Irregular hours" },
      PNTS,
    ],
  },
  {
    key: "bedtime",
    column: "bedtime",
    section: "sleep",
    kind: "timeRange",
    question: "When do you usually go to sleep?",
    help: "A rough range is fine, e.g. 22:30 to 23:30.",
    defaultVisibility: "MATCHES",
  },
  {
    key: "wakeTime",
    column: "wake_time",
    section: "sleep",
    kind: "timeRange",
    question: "When do you usually wake up?",
    defaultVisibility: "MATCHES",
  },
  {
    key: "routineFlexibility",
    column: "routine_flexibility",
    section: "sleep",
    kind: "single",
    question: "How consistent is your daily routine?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "VERY_CONSISTENT", label: "Very consistent" },
      { value: "SOMEWHAT_FLEXIBLE", label: "Somewhat flexible" },
      { value: "HIGHLY_FLEXIBLE", label: "Highly flexible" },
    ],
  },
  {
    key: "sleepEnvironment",
    column: "sleep_environment",
    section: "sleep",
    kind: "single",
    question: "What do you need to sleep well?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "COMPLETE_QUIET", label: "Complete quiet", tag: "Needs quiet to sleep" },
      { value: "MODERATE_NOISE", label: "Some background noise is fine" },
      { value: "HOUSEHOLD_ACTIVITY", label: "Normal household activity is fine" },
    ],
  },

  // ── Cleanliness and organisation ──
  {
    key: "cleaningFrequency",
    column: "cleaning_frequency",
    section: "cleanliness",
    kind: "single",
    required: true,
    question: "How often do you like to clean?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "DAILY", label: "Daily", tag: "Cleans daily" },
      { value: "FEW_TIMES_WEEK", label: "A few times a week", tag: "Cleans a few times a week" },
      { value: "WEEKLY", label: "Weekly", tag: "Weekly clean" },
      { value: "FLEXIBLE", label: "Flexible", tag: "Flexible about cleaning" },
    ],
  },
  {
    key: "commonAreaTidiness",
    column: "common_area_tidiness",
    section: "cleanliness",
    kind: "single",
    question: "How tidy should common areas be?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "SPOTLESS", label: "Spotless", tag: "Likes spotless common areas" },
      { value: "TIDY", label: "Generally tidy", tag: "Tidy common areas" },
      { value: "RELAXED", label: "Lived-in is fine", tag: "Relaxed about tidiness" },
    ],
  },
  {
    key: "choresApproach",
    column: "chores_approach",
    section: "cleanliness",
    kind: "single",
    question: "How would you like shared chores to work?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "ROTA", label: "A fixed rota" },
      { value: "SPLIT_BY_TASK", label: "Each person owns certain tasks" },
      { value: "AS_NEEDED", label: "Whoever notices, does it" },
      { value: "FLEXIBLE", label: "Whatever we agree on" },
    ],
  },
  {
    key: "clutterComfort",
    column: "clutter_comfort",
    section: "cleanliness",
    kind: "single",
    question: "How do you feel about occasional clutter?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "PREFER_NONE", label: "I prefer no clutter" },
      { value: "OCCASIONAL_OK", label: "Occasional clutter is fine" },
      { value: "COMFORTABLE", label: "It doesn't bother me" },
    ],
  },

  // ── Noise and social life ──
  {
    key: "noiseTolerance",
    column: "noise_tolerance",
    section: "noise",
    kind: "single",
    required: true,
    question: "What noise level suits you at home?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "VERY_QUIET", label: "Very quiet", tag: "Very quiet home" },
      { value: "MOSTLY_QUIET", label: "Mostly quiet", tag: "Quiet environment" },
      { value: "MODERATE", label: "Moderate activity is fine", tag: "Moderate noise is fine" },
      { value: "LIVELY", label: "A lively home is fine", tag: "Lively home is fine" },
    ],
  },
  {
    key: "socialPreference",
    column: "social_preference",
    section: "noise",
    kind: "single",
    required: true,
    question: "How social do you like home to be?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "PERSONAL_SPACE", label: "I value my personal space", tag: "Values personal space" },
      { value: "BALANCED", label: "A balance of both", tag: "Balanced social life" },
      { value: "SOCIAL", label: "I enjoy socialising at home", tag: "Social at home" },
    ],
  },
  {
    key: "sharedActivities",
    column: "shared_activities",
    section: "noise",
    kind: "single",
    question: "Would you like to do things together?",
    defaultVisibility: "DISCOVERY",
    options: [
      { value: "INDEPENDENT", label: "I prefer independent routines" },
      { value: "OCCASIONALLY", label: "Occasionally spend time together" },
      { value: "OPEN", label: "Open to shared activities", tag: "Open to shared activities" },
    ],
  },

  // ── Guests and visitors ──
  {
    key: "guestFrequency",
    column: "guest_frequency",
    section: "guests",
    kind: "single",
    question: "How often are guests at home okay with you?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "RARELY", label: "Rarely", tag: "Prefers few guests" },
      { value: "OCCASIONALLY", label: "Occasionally", tag: "Occasional guests are fine" },
      { value: "FREQUENTLY", label: "Frequently", tag: "Guests welcome" },
      { value: "DEPENDS", label: "Depends — let's talk first" },
      PNTS,
    ],
  },
  {
    key: "overnightGuests",
    column: "overnight_guests",
    section: "guests",
    kind: "single",
    question: "Are overnight guests okay?",
    defaultVisibility: "MATCHES",
    importance: true,
    options: [
      { value: "NOT_OK", label: "I'd rather not" },
      { value: "OCCASIONALLY_OK", label: "Occasionally" },
      { value: "OK", label: "Yes" },
      { value: "DISCUSS_FIRST", label: "If we discuss it first" },
      PNTS,
    ],
  },
  {
    key: "guestNotice",
    column: "guest_notice",
    section: "guests",
    kind: "single",
    question: "Do you prefer notice before someone visits?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "NOT_NEEDED", label: "No notice needed" },
      { value: "SAME_DAY", label: "A heads-up the same day" },
      { value: "IN_ADVANCE", label: "Let me know in advance" },
    ],
  },
  {
    key: "guestsInCommonAreas",
    column: "guests_in_common_areas",
    section: "guests",
    kind: "single",
    question: "Are you comfortable with friends in common areas?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "COMFORTABLE", label: "Yes" },
      { value: "SOMETIMES", label: "Sometimes" },
      { value: "PREFER_NOT", label: "I'd rather they weren't" },
    ],
  },

  // ── Food and cooking ──
  {
    key: "diet",
    column: "diet",
    section: "food",
    kind: "single",
    sensitive: true,
    question: "Your food preference",
    help: "Optional and private by default. It is never used to rank people.",
    defaultVisibility: "PRIVATE",
    options: [
      { value: "VEGETARIAN", label: "Vegetarian" },
      { value: "NON_VEGETARIAN", label: "Non-vegetarian" },
      { value: "VEGAN", label: "Vegan" },
      { value: "EGGETARIAN", label: "Eggetarian" },
      { value: "NO_PREFERENCE", label: "No particular preference" },
      PNTS,
    ],
  },
  {
    key: "cookingHabit",
    column: "cooking_habit",
    section: "food",
    kind: "single",
    question: "How often do you cook?",
    defaultVisibility: "DISCOVERY",
    options: [
      { value: "DAILY", label: "Most days", tag: "Enjoys cooking" },
      { value: "OCCASIONALLY", label: "Sometimes", tag: "Cooks sometimes" },
      { value: "MOSTLY_ORDER", label: "Mostly order in or eat out", tag: "Mostly eats out" },
    ],
  },
  {
    key: "kitchenArrangement",
    column: "kitchen_arrangement",
    section: "food",
    kind: "single",
    question: "How would you like cooking to work at home?",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "SHARED", label: "Happy to cook and share meals", tag: "Likes shared meals" },
      { value: "SEPARATE", label: "Prefer separate cooking", tag: "Prefers separate cooking" },
      { value: "FLEXIBLE", label: "Flexible" },
    ],
  },
  {
    key: "kitchenSharing",
    column: "kitchen_sharing",
    section: "food",
    kind: "single",
    question: "Sharing kitchen supplies and equipment?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "SHARE_ALL", label: "Happy to share supplies and equipment" },
      { value: "EQUIPMENT_ONLY", label: "Share equipment, keep food separate" },
      { value: "SEPARATE", label: "Keep everything separate" },
      { value: "FLEXIBLE", label: "Flexible" },
    ],
  },

  // ── Pets ──
  {
    key: "hasPet",
    column: "has_pet",
    section: "pets",
    kind: "single",
    question: "Do you have a pet?",
    defaultVisibility: "DISCOVERY",
    options: [
      { value: "NO", label: "No" },
      { value: "DOG", label: "Yes — a dog", tag: "Has a dog" },
      { value: "CAT", label: "Yes — a cat", tag: "Has a cat" },
      { value: "OTHER", label: "Yes — another pet", tag: "Has a pet" },
    ],
  },
  {
    key: "petComfort",
    column: "pet_comfort",
    section: "pets",
    kind: "multi",
    question: "Which pets would you be comfortable living with?",
    help: "Choose any that apply.",
    defaultVisibility: "DISCOVERY",
    importance: true,
    options: [
      { value: "DOGS", label: "Dogs", tag: "Comfortable with dogs" },
      { value: "CATS", label: "Cats", tag: "Comfortable with cats" },
      { value: "OTHER_PETS", label: "Other small pets", tag: "Comfortable with small pets" },
      {
        value: "NONE",
        label: "I'd prefer a pet-free home",
        tag: "Prefers a pet-free home",
        exclusive: true,
      },
    ],
  },
  {
    key: "petAllergy",
    column: "pet_allergy",
    section: "pets",
    kind: "single",
    sensitive: true,
    health: true,
    question: "Do you have pet allergies?",
    help: "Only if you want to say. Always private — it's never shown to anyone.",
    defaultVisibility: "PRIVATE",
    allowedVisibilities: ["PRIVATE"],
    options: [{ value: "YES", label: "Yes" }, { value: "NO", label: "No" }, PNTS],
  },

  // ── Work and study routine ──
  {
    key: "workRoutine",
    column: "work_routine",
    section: "work",
    kind: "single",
    question: "What does your usual week look like?",
    defaultVisibility: "DISCOVERY",
    options: [
      { value: "STUDENT", label: "Classes or study", tag: "Student routine" },
      { value: "WFH", label: "Working from home", tag: "Works from home" },
      { value: "OFFICE", label: "Office-based work", tag: "Office-based" },
      { value: "HYBRID", label: "Hybrid work", tag: "Hybrid worker" },
      { value: "SHIFTS", label: "Shift-based work", tag: "Shift work" },
      { value: "FLEXIBLE", label: "Flexible schedule", tag: "Flexible schedule" },
    ],
  },
  {
    key: "homeWorkFrequency",
    column: "home_work_frequency",
    section: "work",
    kind: "single",
    question: "How often do you work or study from home?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "RARELY", label: "Rarely or never" },
      { value: "SOME_DAYS", label: "Some days" },
      { value: "MOST_DAYS", label: "Most days" },
    ],
  },
  {
    key: "quietWorkHours",
    column: "quiet_work_hours",
    section: "work",
    kind: "single",
    question: "Do you need quiet while you work or study?",
    defaultVisibility: "MATCHES",
    importance: true,
    options: [
      { value: "YES", label: "Yes", tag: "Needs quiet while working" },
      { value: "SOMETIMES", label: "Sometimes" },
      { value: "NO", label: "No" },
    ],
  },
  {
    key: "predictableSchedule",
    column: "predictable_schedule",
    section: "work",
    kind: "single",
    question: "Is your daily schedule predictable?",
    defaultVisibility: "MATCHES",
    options: [
      { value: "YES", label: "Yes" },
      { value: "MOSTLY", label: "Mostly" },
      { value: "NO", label: "Not really" },
    ],
  },

  // ── Shared spaces (Must-have / Preferred / Flexible) ──
  expectation(
    "kitchenCleanAfterUse",
    "space_kitchen_clean",
    "Kitchen cleaned up soon after cooking",
  ),
  expectation("bathroomCleanliness", "space_bathroom_clean", "Bathroom kept clean"),
  expectation("commonAreaQuietHours", "space_quiet_hours", "Common areas quiet late at night"),
  expectation(
    "sharedAppliancesCare",
    "space_appliances",
    "Shared appliances used with care and by agreement",
  ),
  expectation("personalBelongings", "space_belongings", "Asking before borrowing personal things"),
  expectation("sharedGroceries", "space_groceries", "Buying basic groceries together"),
  expectation(
    "householdCommunication",
    "space_communication",
    "Raising household issues early and directly",
  ),

  // ── Smoking and alcohol (sensitive) ──
  {
    key: "smoking",
    column: "smoking",
    section: "personal",
    kind: "single",
    sensitive: true,
    question: "Do you smoke?",
    defaultVisibility: "PRIVATE",
    options: [
      { value: "NO", label: "No" },
      { value: "OUTSIDE_ONLY", label: "Yes, outside only" },
      { value: "YES", label: "Yes" },
      PNTS,
    ],
  },
  {
    key: "smokingComfort",
    column: "smoking_comfort",
    section: "personal",
    kind: "single",
    sensitive: true,
    question: "Living with someone who smokes?",
    defaultVisibility: "PRIVATE",
    importance: true,
    options: [
      {
        value: "SMOKE_FREE",
        label: "I'd prefer a smoke-free home",
        tag: "Prefers a smoke-free home",
      },
      { value: "OUTSIDE_OK", label: "Fine if it's outside" },
      { value: "COMFORTABLE", label: "Fine either way" },
      PNTS,
    ],
  },
  {
    key: "alcohol",
    column: "alcohol",
    section: "personal",
    kind: "single",
    sensitive: true,
    question: "Do you drink alcohol?",
    defaultVisibility: "PRIVATE",
    options: [
      { value: "NO", label: "No" },
      { value: "OCCASIONALLY", label: "Occasionally" },
      { value: "REGULARLY", label: "Regularly" },
      PNTS,
    ],
  },
  {
    key: "alcoholComfort",
    column: "alcohol_comfort",
    section: "personal",
    kind: "single",
    sensitive: true,
    question: "Alcohol in shared spaces?",
    defaultVisibility: "PRIVATE",
    importance: true,
    options: [
      {
        value: "NOT_COMFORTABLE",
        label: "I'd prefer none at home",
        tag: "Prefers an alcohol-free home",
      },
      { value: "OCCASIONALLY_OK", label: "Occasionally is fine" },
      { value: "COMFORTABLE", label: "Fine either way" },
      PNTS,
    ],
  },
];

export const QUESTION_BY_KEY: Record<string, Question> = Object.fromEntries(
  QUESTIONS.map((question) => [question.key, question]),
);

export const REQUIRED_KEYS = QUESTIONS.filter((q) => q.required).map((q) => q.key);

export function allowedVisibilities(question: Question): AnswerVisibility[] {
  return question.allowedVisibilities ?? ANSWER_VISIBILITIES;
}

export const TIME_RANGE_LIMITS = { min: 0, max: 1439 } as const;
