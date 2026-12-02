# Phase 5: Housing preferences and accommodation requirements — completion report

Date: 2026-12-03 · **Phase 6 (listings) has not been started.**

Companion documents:

- [Data dictionary](data-dictionary.md)
- [API](api.md)
- [Database](database.md)
- [Decision log](../decision-log.md), D47–D54

## 1. Repository audit findings

| Area             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| State            | Phases 0–4 committed (`408a5c0`), clean tree. The last full run before this phase: 116 unit, 147 integration, 36 e2e tests passing                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Requirements     | **PRD §8.3:** locality/areas + optional radius, no live location; monthly budget min/max, currency, rent-sharing assumptions; accommodation type, furnishing, amenities, deposit, move-in, duration, occupancy. Gender preferences only "where lawful … review legal requirements". **PRD §16:** India, INR, "locality names are user-entered or geocoded". **KB §8:** budget must say share vs. total; deposit, maintenance and utilities are separate. **TRD §5/§6:** `HousingPreferences`; money in paise; normalized localities or provider ids |
| Housing data     | None stored. Phase 1 had demo-only types (`Money`, `BudgetRange`, `RentBasis`, `RoomType`, `Furnishing`) and card components (`LocationDisplay`, `BudgetDisplay`, `MoveInDisplay`) fed by sample data                                                                                                                                                                                                                                                                                                                                               |
| Gaps / conflicts | **No geocoding vendor** (TRD §16), so localities are user-entered (PRD §16). **`formatMoney` hard-coded INR**, so a market config was added. **User modes / roles were never collected**, so a _situation_ field was added (see 9). **Gender preferences:** legal review pending (D9), so not implemented. **TRD and KB are PDFs:** decisions are recorded in the decision log rather than editing them                                                                                                                                             |

## 2. Existing functionality reused

- **Session and ownership:** `requireApiUser`, `apiRoute`, `checkSameOrigin`, `readJsonBody`, error envelope.
- **Patterns:** the version compare-and-swap, the frozen-visibility settings rows, and the catalog-driven validation with **generated CHECK constraints** (Phase 4).
- **Enums:** Phase 4's `AnswerVisibility` and `PreferenceImportance`, so the importance vocabulary is not duplicated.
- **Questionnaire UI:** `QuestionField` (made structural so both catalogs fit), `ImportanceControl` (now with a configurable prompt), the questionnaire shell layout (section nav, progress meter, review, conflict, delete), `FormAlert`, `Spinner`, `useUnsavedChangesWarning`, the API client.
- **Phase 1 primitives:** RadioGroup, Checkbox, Input, Select, Meter, Modal, Badge, Card; the discovery card's location, budget and move-in rows (now fed by real shared data); `formatMoney`/`formatDate`.
- **Profile layer:** `buildPublicProfile` is still the single public-view rule, and completion still comes from one function (`computeCompletion`).

## 3. Features implemented

- A guided **8-section flow plus review**: Your situation, Location, Budget and rent, Accommodation type, Room and property, Amenities and facilities, Move-in and lease, Additional requirements.
- **Two situations:**
  - _Looking for a place_: all 19 fields.
  - _Have a place, looking for a flatmate_: situation, area of the place, expected rent share, deposit asked, arrangement offered, move-in, stay length, accessibility.

  Property details are deliberately **not** collected for the second situation; they belong in a Phase 6 listing.

- **Multiple localities:** add with Enter or the button, remove via chips, case-insensitive duplicates refused with a message, 8 maximum, area names only.
- **Budget:** optional minimum, maximum, per-person vs. total, deposit, maintenance and utilities, all whole rupees, displayed as e.g. "₹8,000–₹15,000 per person / month".
- **Choices:** accommodation types (multi), property type, room sharing, minimum bedrooms and bathrooms, and furnishing (with an exclusive "No preference").
- **Amenities:** 22 in 4 groups, with an **importance per amenity** and an explicit "No particular requirements".
- **Move-in:** As soon as possible / From a date (earliest and optional latest) / Flexible. **Lease:** 6 options including Flexible.
- **Importance:** on 10 fields and per amenity, settable and changeable, and preserved through edits.
- **Per-field visibility** on the review screen, plus a live "What other members will see" panel.
- **Save, edit, delete;** version-conflict handling ("Load latest"); unsaved-changes warning.
- **Profile integration:**
  - a Housing card on My profile (the owner's full summary, with locks on unshared items);
  - shared area, budget and move-in on the discovery card in "How others see you";
  - a "Looking for / Their place" block;
  - completion item 7, "Set your housing preferences".

## 4. Frontend routes and components

| Route / file                                              | Role                                                                                                                               |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `/profile/housing` → `app/(app)/profile/housing/page.tsx` | Server page; redirects to `/profile/setup` without a profile                                                                       |
| `features/housing/housing-preferences-flow.tsx`           | Guided flow, section navigation (locked until a situation is chosen), review, save/edit/delete                                     |
| `features/housing/housing-fields.tsx`                     | `FieldFrame`, `LocationInput`, `RentInput`, `MoneyInput`, `CountInput`, `TextInput`, `MoveInInput`, **`AmenityPicker`** (reusable) |
| `features/profile/components/housing-card.tsx`            | My profile summary                                                                                                                 |
| `features/profile/components/public-profile-preview.tsx`  | Maps shared housing onto the existing card rows; "Looking for / Their place" block                                                 |
| `components/product/details.tsx`                          | `BudgetDisplay` shows "Up to ₹X" for open-ended budgets (min 0)                                                                    |

## 5. Backend APIs

`POST /api/housing-preferences`; `GET`/`PATCH`/`DELETE /api/housing-preferences/me`. There is no public endpoint (D50). Full request and response reference: [api.md](api.md).

## 6. Database models and migrations

Migration `20261205000000_housing` adds four tables: `housing_preferences`, `housing_preferred_localities`, `housing_amenity_preferences` and `housing_preference_settings`. It is additive with generated CHECK constraints. See [database.md](database.md).

## 7. Housing preference data structure

Every field, its allowed values, the situation it applies to, whether it is required, its visibility, importance and unanswered representation are in the [data dictionary](data-dictionary.md). It is generated from [`src/lib/housing/catalog.ts`](../../src/lib/housing/catalog.ts).

## 8. Validation rules (client and server share the Zod schema; the database enforces the same lists)

- **Required:** situation, state/UT and city. Everything else is optional.
- **Location:** state from the list. City 2–60 letters. Localities 2–60 characters (letters in any script, digits, simple punctuation), ≤ 8, unique case-insensitively. **Address-like input is rejected:** `#`, "flat/house/plot/door/apt/room no. N", 6-digit PIN codes.
- **Money:** integer paise, ≥ 0, whole rupees, capped. The rent minimum must not exceed the maximum. Rent needs a basis (forced to per-person for hosts).
- **Counts:** commute 1–50 km, bedrooms 1–6, bathrooms 1–5.
- **Dates:** real calendar dates. FROM_DATE needs an earliest date, which can't be in the past (IST); latest ≥ earliest; ≤ 2 years ahead. Other modes carry no dates.
- **Choices:**
  - only catalog values (retired ones refused), with no duplicates;
  - exclusive "No preference" options can't be combined with others;
  - amenities can't be both chosen and "no particular requirements".
- **Applicability:** values for fields that don't apply to the situation → 400.
- **Settings:** visibility must be allowed for the field (accessibility: PRIVATE only); importance only where offered.
- **Unknown fields** → 400.

## 9. Privacy and visibility decisions

- **No exact address or coordinates** are requested or stored. Localities are area names, and address patterns are rejected. The landmark field ("somewhere you'd like to be near") is private by default. Country comes from config.
- **Default visibility (D49):**
  - _On my profile:_ situation, location (area level), accommodation type / arrangement offered, move-in, stay length.
  - _Matches only:_ rent, deposit, room and property details, amenities.
  - _Only me:_ landmark, commute distance, maintenance and utilities budgets, and **accessibility needs (locked)**.

  Every setting is visible and changeable on the review screen before saving, and defaults are frozen per field.

- **Profile rule:** housing details are shared only while the profile is **Discoverable**. Limited shows none; Hidden returns 404.
- **No public endpoint (D50).** Shared fields appear only within the existing public profile. Importance, visibility settings and private fields are never returned. Tests check this by string matching (no landmark, accessibility, budget amounts, amenities or "MUST_HAVE" in a member's view).
- **Not implemented, pending legal review:** gender-related preferences (PRD §8.3, D9). A unit test asserts that no such field exists.
- **Lifestyle data is not duplicated:** pets, smoking and so on stay in Phase 4. "Pets allowed" here is a _property rule_ wish.

## 10. Tests executed and actual results

Environment: Windows 11, Node 22.18.0, PostgreSQL 18.7 (embedded), Microsoft Edge. Run on 2026-12-03 against the final code; results copied from the logs.

| Command                    | Result                                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`        | **Pass**                                                                                                                                                              |
| `npm run lint`             | **Pass**, no warnings                                                                                                                                                 |
| `npm run format:check`     | **Pass** (the first run flagged only the line-wrapping of the edited `tsconfig.json`; formatted and re-run)                                                           |
| `npm run test:unit`        | **8 files, 129 tests passed** (116 earlier + 13 new)                                                                                                                  |
| `npm run test:integration` | **8 files, 197 tests passed** (147 earlier + 50 new), PostgreSQL 18.7, all four migrations                                                                            |
| `npm run build`            | **Pass**, 37 entries; `/api/housing-preferences*` dynamic; `/profile/housing` partial prerender                                                                       |
| `npm run test:e2e`         | **40 tests passed** (36 earlier + 4 new); no server errors; no leftover processes                                                                                     |
| `npm audit`                | 0 vulnerabilities                                                                                                                                                     |
| Visual check               | Location, budget, amenities, My profile (desktop) and budget (375px) screenshots reviewed. Found and fixed: importance wording said "in a roommate" for accommodation |

**Coverage:**

- **Creation:** minimal and full; host rent forced to per-person; **29 invalid payloads** (every validation rule above); inapplicable fields; one-per-profile race.
- **Updates:** partial keeps values; relation replacement; clearing; importance preserved; situation switch clears fields; invalid updates change nothing; version conflict and concurrent saves; another user's id rejected; cross-site blocked.
- **Privacy:** member view contents; budget opt-in; Limited/Hidden; owner summary equals member view.
- **Integrity:** delete, cascade, completion item, and 16 direct-SQL rejections.
- **Unit:** catalog invariants (unique ids; health locked; no gender field; budgets not public by default; property fields don't apply to hosts), money, addresses vs. areas, dates in IST, summary rules, progress.
- **E2e:** profile prerequisite; locked sections; locality add/duplicate/remove; importance; budget min>max caught and corrected; exclusive furnishing; amenity toggles and per-amenity importance; dates; accessibility "Always private"; review and member preview; save, reload; My profile and preview card; another member's view without leaks; host flow with fewer sections; conflict; delete; no overflow at 320/375px.

**Changed by design:** the profile completion denominator went from 6 to 7 items, and `housing` is a new public-profile key. The Phase 3/4 expectations were updated accordingly (4 test files).

## 11. Known limitations

- **One primary city per record,** with localities within it. People considering two cities can't express that yet; the schema allows localities to carry a city later.
- **Localities are free text** with no geocoding, so spelling variants of one area won't match until a provider is chosen (TRD §16). There is no radius search; the commute distance is stored only as a wish.
- **Move-in dates are validated when saved.** A saved date later falls into the past and is still shown as entered. Discovery should treat past "from" dates as "now".
- **Single market:** India/INR only; other markets need config, a region list and CHECK updates.
- **Not verified:** only Edge was tested, no screen reader, and the unsaved-changes dialog isn't automated.

## 12. Unresolved architectural decisions

- **Geocoding / locality provider** (TRD §16).
- **Gender-related accommodation preferences** (PRD §8.3, legal review).
- **Whether people may keep several search profiles.** One per profile is enforced; the PRD doesn't require several.
- **User roles / modes** beyond the housing situation (PRD §7 "Role" story; a provider role arrives with listings).
- **Confirmation of D47–D54,** especially the visibility defaults (D49).

## 13. Manual setup

No new environment variables or dependencies. After pulling:

```bash
npm install                 # regenerates the Prisma client
npm run db:dev              # local PostgreSQL (separate terminal)
npm run db:migrate          # applies 20261205000000_housing
npm run dev
```

## 14. Testing the complete workflow by hand

1. Sign up, then create a profile (`/profile/setup`) with visibility **Discoverable**.
2. On My profile, choose **Set housing preferences**. The other sections stay locked until you pick **I'm looking for a place**.
3. **Location:** choose a state, enter a city, add 2–3 localities. Try adding one twice (refused) and "Flat 4 Rose Apartments" (rejected at save). Remove one chip.
4. **Budget:** enter a minimum above the maximum and continue. At **Review → Save** you're taken back with an error. Fix it, then add a deposit.
5. Pick accommodation types, furnishing ("No preference" clears the others), amenities with a Must-have, a move-in date range, a lease length, and optionally an accessibility need (marked "Always private").
6. **Review:** check the answers, change a visibility, read "What other members will see", then **Save preferences**. Reload: everything persists.
7. **My profile:** the Housing card lists everything (locks on private items), and completion includes the housing item. In **How others see you**, the card shows your localities and move-in.
8. **Edit** and save a change. Switch to **I have a place…**: the amenities and room sections disappear, and the rent becomes "the flatmate's share".
9. **Delete** your preferences from the review screen (with confirmation).
10. **Optional:** as a second user, call `GET /api/profiles/<first profile id>`. You see only area-level shared fields: no budget unless shared, and no landmark or accessibility needs.

## 15. Phase 6 readiness (listing management)

**Ready.** Listings can build on:

- the **amenity catalog** and the accommodation, furnishing and occupancy vocabularies (`src/lib/housing/catalog.ts`). In a listing they mean _has_, here they mean _wants_;
- the **market config** and money/date conventions (paise, IST calendar dates);
- the **region list** and the locality normalization (`localityKey`);
- the catalog → Zod → generated-CHECK pattern;
- the **profile** as the owner anchor;
- the public-view rule;
- the "Have a place" situation, which is the natural bridge to "create a listing for your place". Preferences stay separate; listings must not be written into these tables.

Before Phase 6:

1. Confirm D47–D54.
2. Decide the listing locality model. Ideally a shared locality reference, with a geocoding provider if one is chosen.
3. Define the listing roles (owner vs. authorized representative, KB §8) and the moderation lifecycle (KB §12).
4. Decide image storage for listings (Phase 3 D33 is interim).

**Phase 6 has not been started.**
