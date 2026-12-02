# Phase 3: User profiles and profile management — implementation report

Date: 2026-12-03 · Scope:

- profile creation, editing, preview and visibility;
- interests;
- the profile photo;
- profile completion.

**Phase 4 (lifestyle compatibility) has not been started.**

Companion documents:

- [API](api.md)
- [Database](database.md)
- [Privacy](privacy.md)
- [Decision log](../decision-log.md), D30–D38

## Starting point (audit)

| Area                   | Found                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 2 baseline       | Verified by running it before any change: 86 unit + 48 integration tests passed; typecheck clean                                                                    |
| User model             | `users` (account data only) + `sessions`. No profile fields → a separate `profiles` table, 1:1 (TRD §5 lists Profile separately from User)                          |
| Profile UI             | `/profile` was a Phase 1 page driven by the fictional `demoCurrentUser`, with "Edit profile" as a later-phase placeholder                                           |
| Reusable UI            | `RoommateProfileCard`, `ProfileCompletion`, `TagList`, `Avatar`, `PortraitPlaceholder`, form primitives, `Modal`, `Tabs`, `RadioGroup`, toasts, Phase 2 `FormAlert` |
| Media / storage        | None configured. TRD §2/§12 asks for private storage, back-end-mediated or signed access, type and size checks, EXIF stripping and moderation; no provider chosen   |
| Image library          | `sharp` 0.35.6 was already installed (as Next.js's image dependency). Now listed as a direct dependency                                                             |
| Constraining decisions | D10 (age vs age band) open → no age. PRD §8.3 gender filters need legal review → no gender. KB §16: photos pending moderation must show a placeholder               |

## A. What was implemented

### Profile architecture

- **`profiles` is separate from `users`.** `user_id` is UNIQUE, which enforces one profile per account in the database. Public APIs use `profiles.id`; the account id is never exposed.
- **Shared rules** in `src/lib/profile/*`, used by both the API and the forms, so they can't disagree:
  - field limits, prompt and occupation vocabularies;
  - Zod validation;
  - the completion calculation;
  - `buildPublicProfile`, the single visibility rule.
- **Server use cases** in `src/server/profile/*` (`service.ts` for profiles, `photos.ts` for photos), and media handling in `src/server/media/*`:
  - `image.ts`: validate and re-encode;
  - `storage.ts`: the `PhotoStorage` interface and the database driver.

  Route handlers are thin: origin check → `requireApiUser` → Zod → service → DTO.

- **Server-rendered pages:**
  - `/profile`, `/profile/setup` and `/profile/edit` load data on the server (within the Phase 2 `AuthGate`);
  - `AuthGate` also loads a profile summary for the nav avatar and Home.

### Creation flow (`/profile/setup`)

Six steps with a progress bar, "Step N of 6" text and `aria-current="step"`:

1. **Basics:** display name (prefilled with the account's first name), occupation category (required), role or field (optional).
2. **About:** bio plus three optional prompts, with character counters.
3. **Interests.**
4. **Photo:** optional; select and preview locally.
5. **Privacy:** visibility, with each rule spelled out.
6. **Preview:** rendered with the discovery card, plus the completion checklist.

How the flow behaves:

- "Continue" validates only the current step. Required fields block it, and the error appears inline.
- "Back" and the completed-step buttons return to earlier steps. All input lives in one draft, so nothing is lost.
- A browser warning appears when closing or reloading with unsaved input.
- **Save** creates the profile, then uploads the photo, with a progress label for each stage. If the photo upload fails, the profile is still saved and the person is told how to add the photo later.
- People who already have a profile are redirected to edit.

### Editing flow (`/profile/edit`)

- One prefilled page, organized as Photo, Basics, About, Interests and Privacy.
- Only **changed** fields are sent (`PATCH`), along with the `version` last read. If another tab saved first, the server answers 409: the page shows "changed somewhere else" and offers to load the latest version. Nothing is overwritten silently.
- "Save changes" is disabled when nothing has changed and while saving, which also prevents double submits. A toast confirms success; failures appear in a focused alert.
- **Preview** opens a modal showing the unsaved draft exactly as members would see it.
- Photo changes save immediately, through their own endpoint.

### Interests

- Catalog table seeded with 31 interests in 4 categories: the prompt's examples plus a few from KB §7. It can be expanded with rows and retired with `is_active`.
- **Picker:**
  - grouped toggle chips (`aria-pressed`, with a check mark and a filled style when selected);
  - a "chosen" summary with remove buttons;
  - a "N chosen · up to 12" counter;
  - unselected chips are disabled once the maximum is reached.
- **Duplicates are impossible** at three levels: selection is a set in the UI, the API returns 400 for duplicates, and the database has a composite primary key.
- Unknown or retired slugs get 400. Retired interests disappear from every view.
- Interests are displayed with the same `TagList` / `InterestTag` used by discovery cards.

### Photo handling

The full detail is in [privacy.md](privacy.md#photos-decisions-d33-d34). In short:

- **Upload:** raw-body `PUT` (no multipart).
- **Checks:**
  - 5 MB cap, enforced while streaming;
  - real-format sniffing: JPEG, PNG and WebP only;
  - decode with a pixel limit;
  - minimum 200×200 and aspect ratio ≤ 3:1.
- **Processing:** re-encoded to WebP, at most 1024 px, with all metadata stripped (GPS included).
- **Storage:** random storage keys, bytes in PostgreSQL behind a swappable interface.
- **Serving:** only through an authenticated, access-checked route.
- **Moderation:** new photos are pending; others see a placeholder until approval.
- **Client-side checks:** type, size, dimensions and decodability are checked before upload, for fast feedback. A local preview uses an object URL, revoked afterwards.
- **Replace and remove:** replacing issues a new photo id and URL; the old one returns 404 and its bytes are deleted. Removing asks for confirmation first.
- **Where the photo appears:** the nav avatar (sidebar and mobile), My profile, the edit page, and the discovery-card preview (when visible to others). If an image fails to load, the initials or the illustration show instead.

### Privacy behaviour

Discoverable / **Limited (default)** / Hidden, as defined in [privacy.md](privacy.md#visibility-settings-decision-d32). There are three separate response shapes (owner, public, preview), and ownership is resolved only from the session.

### Profile completion

Five items at 20% each: basics, bio, 3+ interests, photo, and one about-me answer. A single function (`computeCompletion`) feeds the API, the forms, My profile and the Home card. It is labelled as suggestions, not a rating or trust score.

### Phase 1 / 2 integration

| File                                                  | Change                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/profile/my-profile.tsx`                     | Rewritten: real data, an empty state with "Create your profile", "How others see you" built on the discovery card, completion, visibility, and the account's verification status. The demo lifestyle and housing sections are replaced by an honest "Coming next" card (Phase 4+) |
| `app/(app)/profile/page.tsx`                          | Server page loading the owner profile and preview                                                                                                                                                                                                                                 |
| `components/product/roommate-card.tsx`                | Prop type widened (`RoommateCardData`): housing, lifestyle, verification and fit sections render only when present; adds a photo via `ProfilePortrait`. Discovery data is unchanged, and so is the discovery rendering (interest limit kept at 4)                                 |
| `components/ui/avatar.tsx`                            | Optional `src` photo over the initials (they remain visible if the image fails)                                                                                                                                                                                                   |
| `components/layout/app-navigation.tsx`                | Avatar uses the profile name and photo. Preview-notice copy corrected ("Other people and rooms are samples")                                                                                                                                                                      |
| `features/home/home-dashboard.tsx`                    | Real completion card, or "Create your profile"; the greeting uses the display name                                                                                                                                                                                                |
| `features/auth/session-provider.tsx`, `auth-gate.tsx` | Profile summary in the session context, refreshed after edits                                                                                                                                                                                                                     |
| `features/auth/api-client.ts`                         | `patchJson`, `deleteJson`, `putFile` (60s timeout)                                                                                                                                                                                                                                |
| `server/auth/rate-limit.ts`                           | Photo-upload limiter                                                                                                                                                                                                                                                              |
| `lib/auth/types.ts`                                   | New error codes                                                                                                                                                                                                                                                                   |
| `prisma/schema.prisma`                                | Profile models (additive)                                                                                                                                                                                                                                                         |

Discovery, matches, messages and listings still use Phase 1 sample data. That is unchanged, and still labelled.

### Files created

- **Database:** `prisma/migrations/20261203000000_profiles/migration.sql`
- **Shared:** `src/lib/profile/{catalog,completion,public-view,types,validation}.ts`
- **Server:**
  - `src/server/profile/{service,photos,http,page-data}.ts`
  - `src/server/media/{image,storage}.ts`
  - `src/server/http/upload.ts`
- **API:**
  - `src/app/api/profile/route.ts`
  - `src/app/api/profile/me/route.ts`
  - `src/app/api/profile/me/preview/route.ts`
  - `src/app/api/profile/me/photo/route.ts`
  - `src/app/api/profiles/[profileId]/route.ts`
  - `src/app/api/profile-photos/[photoId]/route.ts`
  - `src/app/api/interests/route.ts`
- **Pages:** `src/app/(app)/profile/{setup,edit}/page.tsx`
- **UI:**
  - `src/components/product/profile-portrait.tsx`
  - `src/features/profile/{draft.ts,use-unsaved-changes.ts,profile-setup-wizard.tsx,profile-edit-form.tsx}`
  - `src/features/profile/components/{interest-picker,photo-picker,photo-manager,profile-fields,public-profile-preview}.tsx`
- **Tests:**
  - `tests/unit/profile.test.ts`
  - `tests/integration/{profile,profile-photos}.test.ts`
  - `tests/e2e/{profile.spec,support}.ts`
- **Docs:** `docs/phase-3/{implementation-report,api,database,privacy}.md`

### Files modified

- The table above.
- `package.json` / `package-lock.json`: `sharp` 0.35.6 listed explicitly, the version Next already installed.
- `tests/integration/helpers.ts`: binary bodies, `newSignedInUser`, and truncating `media_objects`.
- `README.md`, `docs/decision-log.md`.

## E. Testing report

Environment: Windows 11, Node 22.18.0, PostgreSQL 18.7 (embedded), Microsoft Edge. Every command was run on 2026-12-03 against the final code, and the results below are copied from the logs.

| Command                    | Executed | Result                                                                                                                                                                                                    |
| -------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm install`              | Yes      | Success. `npm audit`: **found 0 vulnerabilities**                                                                                                                                                         |
| `npm run typecheck`        | Yes      | **Pass**, exit 0                                                                                                                                                                                          |
| `npm run lint`             | Yes      | **Pass**, no errors or warnings                                                                                                                                                                           |
| `npm run format:check`     | Yes      | **Pass**                                                                                                                                                                                                  |
| `npm run test:unit`        | Yes      | **6 files, 100 tests passed** (86 Phase 2 + 14 new)                                                                                                                                                       |
| `npm run test:integration` | Yes      | **6 files, 107 tests passed** (48 Phase 2 + 59 new), against PostgreSQL 18.7 with both migrations applied                                                                                                 |
| `npm run build`            | Yes      | **Pass**. 31 entries; the 7 new APIs are dynamic (ƒ); `/profile`, `/profile/setup` and `/profile/edit` are partial prerenders                                                                             |
| `npm run test:e2e`         | Yes      | **32 tests passed**: all 21 Phase 2 tests + 11 new. No server errors in the log; no leftover database processes                                                                                           |
| Visual check               | Yes      | Screenshots of the setup steps, the preview, My profile (desktop and 375px) and Edit were reviewed. Found and fixed: interest ordering ignored category; the sidebar notice still said "Nothing is saved" |

### Coverage against the requested list

| Area       | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Creation   | Valid (201, owner shape, no private fields); minimal body with defaults; 13 invalid cases (missing or blank name, missing or unknown occupation or visibility, too long, unknown prompt, duplicate, too many, malformed or unknown interests); a retired interest; a duplicate profile, including a 3-way race → exactly one 201; client-sent `userId`/`id`/`version` ignored                                                                                                                                                               |
| Editing    | Partial update keeps other fields; clearing with null or ""; text normalization; add and remove interests (the stored set matches exactly); 6 invalid updates leave the profile unchanged; stale version → 409 with the current profile; concurrent saves → one 200 and one 409; no profile → 404; **user B sending user A's ids edits only B**; no write endpoint by id exists; cross-site PATCH → 403                                                                                                                                     |
| Interests  | Catalog order, retired interests omitted, dedupe, invalid ids, retired interests hidden from existing profiles; UI select, deselect, remove and counter (e2e)                                                                                                                                                                                                                                                                                                                                                                               |
| Photos     | JPEG, PNG and WebP accepted and re-encoded to WebP ≤ 1024; **GPS EXIF stripped**; SVG, GIF and HTML disguised as images → 415; text/svg declared types → 415; corrupt → 422; > 5 MB → 413; too small, odd shape or empty → 422; replace (old URL 404, old bytes deleted); **storage failure keeps the old photo** (500, no leak); cross-site → 403; rate limit → 429; delete is idempotent; account deletion removes the bytes (trigger). E2e: browser-side type, size and decode errors; upload, simulated server failure, replace, remove |
| Privacy    | Exact public key set; no email, account id, status, version, visibility, timestamps or completion; Limited withholds bio, role and answers; Hidden, unknown, malformed and suspended all give an identical 404; preview equals the public view; photo access matrix (owner vs others × pending, approved, rejected × visibility × suspended); 401 without a session on all endpoints                                                                                                                                                        |
| Completion | Unit: 5 items, the 3-interest threshold, rejected photos and blank bios don't count, extra optional data doesn't change the result. Integration: the percentage after each edit                                                                                                                                                                                                                                                                                                                                                             |
| Frontend   | Empty state and create invitation; step validation; full wizard with Back preserving data; local photo preview; accurate preview; save → 100%; refresh persists; setup → edit redirect; prefilled edit; disabled no-op save; unsaved-change preview; invalid edit not saved; stale-tab conflict and "Load latest"; Hidden preview; no horizontal overflow at 320 and 375px; no console errors                                                                                                                                               |

### Not verified / remaining

- Only the Chromium engine (Edge) was tested. Native mobile pickers such as the iOS photo library and HEIC conversion are untested; the server rejects HEIC.
- No screen-reader session. Accessible names and states were checked through role queries.
- The `beforeunload` warning wasn't automated (browsers restrict scripted unload dialogs).
- Large real-world photos (12–48 MP phone images) weren't benchmarked. The pixel limit is 40 MP, so some very high-resolution originals will be rejected with "couldn't be read".
- No load or performance testing of serving images from PostgreSQL.

## F. Phase 4 readiness (lifestyle compatibility)

**Ready.** The profile foundation can carry lifestyle data:

- **Data model:** lifestyle answers can live in a `lifestyle_preferences` table (TRD §5) keyed by `profiles.id`, with the same cascade pattern.
- **Visibility:** per-answer visibility (PRD §8.2: private, matches-only, discovery) can reuse the visibility vocabulary, and should extend the single `buildPublicProfile` rule rather than adding a second one.
- **Completion:** add items to `computeCompletion`; the API, forms and Home pick them up automatically.
- **Forms:** the wizard and edit form are sectioned, so a "Lifestyle" step and section slot in. The Phase 1 lifestyle option vocabularies already exist in `src/types/domain.ts` and `src/lib/labels.ts`.
- **Preview:** the discovery card already renders lifestyle tags whenever they are provided.

Before or at the start of Phase 4:

1. **Confirm D30–D38.** Most important are **D34**, photos owner-only until moderated (with no moderation tool, nobody else sees photos yet), and **D33**, PostgreSQL as interim photo storage. Choose the production object storage before real launch.
2. **Decide D10 (age vs age band)** and user modes (seeking a room, seeking a flatmate, listing). Neither is collected yet, and discovery will need both.
3. **Define which lifestyle answers are sensitive** (KB §7 notes smoking and alcohol) and their default visibility.
4. **Plan free-text moderation and contact-detail scanning** for bios and answers, alongside reporting.

Phase 4 has **not** been started.
