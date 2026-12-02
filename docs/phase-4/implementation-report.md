# Phase 4: Lifestyle compatibility and preferences — implementation report

Date: 2026-12-03 · Scope:

- the lifestyle questionnaire;
- per-answer visibility and importance;
- a public lifestyle summary;
- profile integration.

**No compatibility score is computed, and housing preferences are not included. Phase 5 has not been started.**

Companion documents:

- [Data dictionary](data-dictionary.md)
- [API](api.md)
- [Database](database.md)
- [Decision log](../decision-log.md), D39–D46

## Starting point (audit)

| Area           | Found                                                                                                                                                                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline       | Phase 3 committed (3024f74), working tree clean                                                                                                                                                                                                                                                    |
| Lifestyle data | None stored. Only Phase 1 demo types and sample data (`Lifestyle`, `Visibility` in `src/types/domain.ts`), which are unchanged and still used by the demo screens                                                                                                                                  |
| Requirements   | PRD §8.2: the attributes, plus "mark answers as private, visible to matches only, or visible in discovery"; do not infer sensitive traits or rank on protected characteristics. KB §7: smoking and alcohol are sensitive; food must avoid exclusionary assumptions. TRD §5: `LifestylePreferences` |
| Reused         | Phase 3 profile (one per user; lifestyle hangs off it), session/ownership helpers, `apiRoute`, the version-conflict pattern, `buildPublicProfile`, design-system controls (RadioGroup, Checkbox, Input, Select, Meter, Modal, Badge, Card, TagList)                                                |
| Not duplicated | The occupation category stays on the profile; the work-routine section refers to it instead of asking again. Interests and hobbies stay in Phase 3 interests                                                                                                                                       |

## A. What was implemented

### Questionnaire structure

**38 questions in 9 sections**, plus review:

| Section                      | Questions | Highlights                                                                                                                  |
| ---------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------- |
| Sleep and daily routine      | 5         | Sleep schedule (**required**), bedtime and wake-time **ranges**, routine flexibility, sleep environment                     |
| Cleanliness and organisation | 4         | Cleaning frequency (**required**), common-area tidiness, chores approach, clutter                                           |
| Noise and social life        | 3         | Noise tolerance (**required**), social preference (**required**), shared activities                                         |
| Guests and visitors          | 4         | Frequency, overnight guests, notice, friends in common areas. No questions about the visitors themselves                    |
| Food and cooking             | 4         | Diet (sensitive, private, never ranked), cooking habit, shared or separate cooking, sharing supplies                        |
| Pets                         | 3         | Has a pet; comfortable with dogs/cats/small pets/none (multi-select, "none" exclusive); allergy (health, locked private)    |
| Work and study routine       | 4         | Weekly pattern (student/WFH/office/hybrid/shifts/flexible), home-working frequency, quiet needs, predictability             |
| Shared spaces                | 7         | Kitchen, bathroom, quiet hours, appliances, belongings, groceries, communication, each **Must-have / Preferred / Flexible** |
| Smoking and alcohol          | 4         | Habit and comfort for each. All sensitive, optional, private by default, with "Prefer not to say"                           |

How the questions are framed:

- **Neutral wording:** "no schedule is better than another"; "Every answer is a fair way to live".
- **Inclusive options:** e.g. "I smoke, outside only" rather than judgmental terms.
- **Only 4 questions are required,** and each has a neutral choice (Flexible / Balanced / Prefer not to say / Moderate). Everything else can be skipped or cleared.

### Importance model (D41)

- **Levels:** Must-have / Important / Nice to have / Flexible, or none (`null`), on 13 compatibility-relevant questions. The control appears only after the question is answered, and clicking a level again unsets it.
- **Storage:** kept for the future matching engine. It is never shown to other members and never used as a score here.
- **Exception:** diet deliberately has no importance (D44).

### Frontend experience (`/profile/lifestyle`)

- **Navigation:**
  - A section list with "answered/total" per section, a progress meter ("N of 38 answered", "Required: x of 4") and "Section N of 10".
  - The list is a sticky sidebar on desktop and a horizontal strip on mobile.
  - Any section can be opened at any time; Back/Next keep everything entered.
- **Question cards:**
  - A Required/Optional badge, plus a "Private by default" badge on sensitive questions.
  - Radio cards, checkbox groups, native time inputs for "from–to" ranges, and the importance chips.
  - "Clear answer" on answered optional questions.
- **Review step:**
  - Every answer by section, with "Skipped" for unanswered ones and an **Edit** link per section.
  - A **per-answer "Who can see" selector**, limited to what each question allows; the health answer shows "Only me (always)".
  - A "What other members will see" panel, explaining when the profile isn't Discoverable.
- **Saving:**
  - The first save is a POST. Later saves are PATCHes containing only changed answers and settings, with the version.
  - Client validation uses the same Zod schemas as the server. Errors jump to the first section with a problem and mark the question.
  - A version conflict offers "Load latest version".
- **Other behaviour:**
  - The browser warns before leaving with unsaved changes.
  - Delete-all requires confirmation.
  - Loading and "saved" states are shown throughout.
- **My profile:** a new **Lifestyle** card shows the answer count, what's shown on the profile (question → answer list) and how many answers stay private or matches-only, with Edit/Answer links. "Coming next" now mentions only housing.
- **Preview / discovery card:** shows lifestyle tags (from `PublicProfile.lifestyleTags`) in the existing card row.
- **Reusable summary:** `LifestyleSummary` (tags or full list) is a component discovery can reuse with `GET /api/lifestyle/:profileId`.
- **Profile completion:** a 6th item, "Answer the lifestyle questions", done once the record exists (the required 4). Sensitive questions never count.

### Backend implementation

- **Catalog-driven** ([`src/lib/lifestyle/catalog.ts`](../../src/lib/lifestyle/catalog.ts)). One import-free file defines every question, so the following can't disagree:
  - Zod validation (client and server);
  - the UI;
  - public tags;
  - the database CHECK constraints and the data dictionary, both generated by `scripts/generate-lifestyle-sql.mts`.
- **Service** [`src/server/lifestyle/service.ts`](../../src/server/lifestyle/service.ts):
  - ownership comes from the session (user → profile → lifestyle);
  - writes use a version compare-and-swap;
  - settings rows freeze the default visibility at answer time;
  - DB rows are mapped explicitly to `null`-for-missing API values;
  - retired options are read back as unanswered.
- **Routes:** POST `/api/lifestyle`; GET/PATCH/DELETE `/api/lifestyle/me`; GET `/api/lifestyle/:profileId`. See [api.md](api.md).

### Privacy behaviour (D40)

1. **Per-answer visibility** (PRD §8.2): On my profile / Matches only / Only me.
   - **Defaults:** core habits (sleep, cleaning, noise, social, guests frequency, cooking, pets, work pattern) default to _On my profile_. Detail answers (times, chores, notice, shared spaces…) default to _Matches only_. **Sensitive answers (diet, smoking, alcohol) default to _Only me_.** Pet allergy is **locked** to _Only me_.
   - Defaults are frozen per answer when it is saved.
   - Everything is shown and changeable on the review screen before saving.
2. **Matches only** is reserved for the matching phase. It shares with nobody today.
3. **The profile setting wins.** Lifestyle details are shown only on **Discoverable** profiles. Limited shows none (consistent with "basics only"); Hidden, unknown and suspended profiles answer 404.
4. **Never shared:**
   - importance;
   - visibility settings;
   - "Prefer not to say" answers;
   - unanswered questions;
   - the health answer (blocked in validation, in the summary builder and by a DB CHECK).
5. **One rule:** `buildLifestyleSummary` is used by the public endpoint, the public profile's tags, the owner's `publicSummary` and the review-screen preview. A test asserts the owner's preview equals the public response.
6. **No inference:** nothing is derived from other profile data, and no lifestyle value is used for ranking in this phase.

### Files

- **Created:**
  - `src/lib/lifestyle/{catalog,types,validation,values}.ts`
  - `src/server/lifestyle/{service,http}.ts`
  - `src/app/api/lifestyle/route.ts`
  - `src/app/api/lifestyle/me/route.ts`
  - `src/app/api/lifestyle/[profileId]/route.ts`
  - `src/app/(app)/profile/lifestyle/page.tsx`
  - `src/features/lifestyle/{lifestyle-questionnaire,question-field}.tsx`
  - `src/components/product/lifestyle-summary.tsx`
  - `src/features/profile/components/lifestyle-card.tsx`
  - `scripts/generate-lifestyle-sql.mts`
  - `prisma/migrations/20261204000000_lifestyle/migration.sql`
  - `tests/{unit/lifestyle.test.ts,integration/lifestyle.test.ts,e2e/lifestyle.spec.ts}`
  - `docs/phase-4/*`
- **Modified (integration only):**
  - `prisma/schema.prisma` (additive);
  - the profile completion, public view and types (lifestyle item and tags);
  - `server/profile/service.ts` (loads lifestyle for completion and tags);
  - `roommate-card.tsx` (an optional ready-made `lifestyleTags` prop; demo rendering unchanged);
  - `public-profile-preview.tsx`, `draft.ts`, `profile-edit-form.tsx`, `my-profile.tsx`, `app/(app)/profile/page.tsx`;
  - `lib/auth/types.ts` (error codes);
  - `tsconfig.json` (excludes the Node-run generator script);
  - three Phase 3 tests whose expected completion values (5 → 6 items) and public key set (`lifestyleTags`) changed by design.
  - `README.md`, `docs/decision-log.md`.

No dependencies were added.

## E. Testing report

Environment: Windows 11, Node 22.18.0, PostgreSQL 18.7 (embedded), Microsoft Edge. All commands were run on 2026-12-03 against the final code; the results are copied from the logs.

| Command                    | Result                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run typecheck`        | **Pass**, exit 0                                                                                   |
| `npm run lint`             | **Pass**, no errors or warnings                                                                    |
| `npm run format:check`     | **Pass**                                                                                           |
| `npm run test:unit`        | **7 files, 116 tests passed** (100 earlier + 16 new)                                               |
| `npm run test:integration` | **7 files, 147 tests passed** (107 earlier + 40 new), PostgreSQL 18.7 with all three migrations    |
| `npm run build`            | **Pass**. 34 entries; `/api/lifestyle*` dynamic; `/profile/lifestyle` partial prerender            |
| `npm run test:e2e`         | **36 tests passed** (32 earlier + 4 new). No server errors; no leftover processes                  |
| `npm audit`                | 0 vulnerabilities                                                                                  |
| Visual check               | Screenshots of a section, the review (desktop), My profile and Shared spaces (375px) were reviewed |

### Coverage against the requested list

| Area           | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Questionnaire  | Minimal (required only) and full submissions; skipped answers are `null`; 15 invalid payloads (unknown option or question, wrong type, invalid or 12-hour or half time, empty, duplicate or exclusive multi-select, importance or visibility not allowed, missing or cleared required); editing; progress counts                                                                                                                                                                                                                                                                              |
| Database       | Create, update, unique per profile (3-way race → one 201), cascade from account deletion, settings rows created and removed with answers, raw-SQL CHECK rejections (value, time range, half range, array, health visibility, importance), every catalog option accepted                                                                                                                                                                                                                                                                                                                       |
| API            | 401 on all 5 endpoints; 404 without a profile or record; partial PATCH; required answers can't be cleared; settings-only PATCH; stale version 409 and concurrent saves → one 200 and one 409; unknown fields (e.g. another profile's id) → 400; no write route addressed by id; cross-site → 403; DELETE idempotent                                                                                                                                                                                                                                                                           |
| Privacy        | Public summary contains only DISCOVERY answers. Sensitive, matches-only, "Prefer not to say", health and importance are absent (string checks). Sensitive answers are shared only after explicit opt-in. Limited → empty and restricted; Hidden, unknown, malformed and suspended give an identical 404. Profile `lifestyleTags` only while Discoverable. Owner preview equals the public view                                                                                                                                                                                                |
| Unit           | Catalog invariants (unique keys and columns, sensitive answers private by default, health locked, no importance on diet, 4 required with a neutral option); times; validation; summary rules; progress; retired options read back as unanswered                                                                                                                                                                                                                                                                                                                                               |
| Frontend (e2e) | Profile prerequisite; section navigation (nav, Next, Back) keeps answers; progress text; required badge; importance only after answering, with `aria-pressed`; clear answer; exclusive checkbox; save with missing required jumps to the section with the error; review visibility selector and locked health answer; preview panel; save, reload and persisted values; My profile card and 67% completion; preview card tags; another member's API view without leaks; half-filled time error; edit and save; conflict → load latest; delete with confirmation; no overflow at 320 and 375px |

### Found and fixed during testing

1. **Database (security-relevant).** The generated time-range CHECK accepted half a range, because a CHECK that evaluates to NULL passes. Fixed by requiring explicit `IS NOT NULL`; covered by a test.
2. **Mobile layout.** The section strip overflowed the page by 1352px at 320px. Screen-reader-only (`position: absolute`) spans escaped the non-positioned scroll container. Fixed by making it `relative`.
3. **Test expectation errors (mine).** Ambiguous locators and one wrong completion percentage. The application behaviour was correct.

### Not verified / remaining

- Only the Chromium engine (Edge) was tested. Native time pickers differ by browser; the API validates the `HH:MM` format regardless.
- No screen-reader session.
- The `beforeunload` warning wasn't automated.
- The "retired option" path is unit-tested by flipping a flag in memory, not by a real catalog change plus migration.

## F. Phase 5 readiness (housing preferences)

**Ready.** Housing preferences (TRD §5 `HousingPreferences`: localities, budget, move-in, duration, room type, amenities, occupancy) can follow the same pattern:

- a typed table keyed by `profiles.id`;
- a code catalog generating checks and a dictionary;
- per-answer visibility;
- a section in the questionnaire shell or a sibling page;
- a completion item.

Things to settle before Phase 5:

1. **Confirm D39–D46.** The most important are D40 (the visibility defaults, especially core habits defaulting to _On my profile_) and D44 (diet never ranked).
2. **Locality model and provider** (TRD §16: map/geocoding vendor is open; KB §6: approximate areas only).
3. **Budget basis:** per-person share vs. total rent (KB §8; Phase 1's `RentBasis`). Money is stored in paise (TRD §6).
4. **Gender-related housing preferences** need legal review before any field is added (PRD §8.3, D9).
5. **Age (D10)** and **user modes** (seeking a room, seeking a flatmate, listing) are still not collected; Phase 5 or discovery will need modes.

Phase 5 has **not** been started.
