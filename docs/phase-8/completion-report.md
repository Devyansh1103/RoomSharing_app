# Phase 8 completion report: matching and compatibility

Date: 2026-12-03 · Branch `phase-8-matching` · **Phase 9 has not been started.**

Related documents:

- [API](api.md)
- [Database](database.md) (with rollback)
- [Decision log](../decision-log.md): entries D87–D100

## 1. Audit findings

| Area              | Finding at the start of Phase 8                                                                                                                                                                                                                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Likes             | Phase 7 stores one decision per pair of **accounts** in `roommate_discovery_actions` (unique, with a CHECK against self), with an index on `(target, action)`. No match model existed. Liked people leave the feed, so a match could only ever be detected when the second like arrives                                            |
| Matches page      | Still the Phase 1 demo: sample people, "Message" buttons into sample chats, disabled Unmatch, Report and Block. Home's "Recent matches" was also sample data                                                                                                                                                                       |
| Compatibility UI  | `CompatibilityRing` and `CompatibilityBreakdown` existed with nearest-5 rounding and tiers (D8), fed by hand-written samples (`isSample: true` was a type-level literal)                                                                                                                                                           |
| Answer visibility | Every lifestyle and housing answer already has a visibility ("On my profile", "Matches only", "Only me") and optional importance. "Matches only" is the KB §6 match-only data class, but its copy said "Matching isn't live yet". "Only me" said it "may be used privately by future matching"                                     |
| Constraints       | D41: importance is never shown to others. D44: diet is never used for ranking. Pet allergy and accessibility needs are locked to "Only me". Limited profiles share no details in discovery. There is no blocking yet (Phase 13)                                                                                                    |
| Specifications    | The weights 25/25/20/10/10/10 are given in PRD §9, TRD §8 and KB §10, always as **provisional**. TRD: renormalize over evaluated categories, store the algorithm version, scores are advisory. KB §16: mutual-like race → transactional unique pair; missing budget → omit and renormalize; no division by zero on empty interests |
| Conflict          | The Phase 7 report and D83 (following the KB) placed compatibility in Phase 9. This prompt places it in Phase 8, with inquiries in Phase 9. I followed the prompt (D87)                                                                                                                                                            |
| Baseline          | Before any change: typecheck and lint clean; `npm test` 507/507                                                                                                                                                                                                                                                                    |

## 2. Reused functionality

- **Likes and passes:** `roommate_discovery_actions` from Phase 7. No second "likes" table was added. Matching is decided inside the existing `setRoommateAction`.
- **Eligibility:** the matchable rule is the discovery rule (D72): active account, Discoverable or Limited profile, housing preferences. Blocking (Phase 13) belongs in both places.
- **The public-view rule:** `buildPublicProfile` (D32) builds the matched person's profile too, so the two views can't drift.
  - `buildLifestyleSummary` and `buildHousingSummary` gained an `audience` parameter (`"discovery"` by default, or `"match"`), so one function per data type still decides what anyone sees.
- **Answer decoding:**
  - `rowToAnswers` and `effectiveSettings` from the lifestyle and housing services (the settings helpers are now exported);
  - `localityKey`;
  - `profileSelect` and `toViewSource`.
- **HTTP plumbing:**
  - `apiRoute`, `requireApiUser`, `checkSameOrigin`;
  - `jsonOk` and `jsonError`;
  - the `FixedWindowLimiter` limiters;
  - keyset cursors (`encodeCursor`, `decodeCursor`, `keysetAfter`).
- **UI:**
  - `CompatibilityRing`, `RoommateProfileCard`, `PublicProfileDetails`;
  - `Modal`, `Tabs`, `EmptyState`, `LoadMore`, `Avatar`;
  - the discovery skeleton.
- **Tests:** the integration helpers (`newSignedInUser`, `apiRequest`, the shared embedded PostgreSQL) and the e2e support helpers.

## 3. Match creation workflow

All of it happens on the server. The browser only reports what the server answered.

1. `POST /api/discovery/roommates/:profileId/action { action: "LIKE" }` runs the Phase 7 checks:
   - the viewer has a profile;
   - the target is a UUID, is not the viewer, and is eligible.
2. One interactive transaction:
   1. `pg_advisory_xact_lock` on the canonical pair, so like, undo and unmatch for a pair are serialized.
   2. If the action is PASS and the pair has an active match → **409 `MATCH_EXISTS`**.
   3. Upsert the decision, if it changed.
   4. For a LIKE, `matchIfMutual`:
      - the other person's decision about the viewer must be LIKE;
      - both people must be matchable (counted in one query);
      - then: an existing ACTIVE row → `{ id, isNew: false }`; an UNMATCHED row → re-activate it (`matchedAt` = now, unmatch fields cleared) → `isNew: true`; otherwise insert `(low, high)` → `isNew: true`.
3. The response carries `match` (or `null`). The deck, the profile modal and the profile page open **"It's a match"** only when `match.isNew` is true.

**Concurrency:**

- Two people liking each other at the same moment take the same lock. Whichever runs second sees the first like and creates the match.
- The integration test runs both likes with `Promise.all` in 4 separate pairs. Each time there was exactly one match per pair, and exactly one response with `isNew: true`.
- Five identical racing likes also produced one match.
- The unique `(low, high)` constraint is the backstop.

**A pass never creates a match.** Undoing or flipping a like while matched → 409 (D91).

**Earlier likes:** mutual likes recorded before Phase 8 are turned into matches by the migration's backfill, under the same rule (D98).

## 4. Database models and migrations

- Migration `20261208000000_matches` (additive only) creates:
  - enum `MatchStatus` (`ACTIVE`, `UNMATCHED`);
  - table `matches`:
    - the pair, in canonical order (`user_low_id < user_high_id`, which also rules out matching yourself);
    - status, `created_at`, `matched_at`, `unmatched_at`, `unmatched_by_user_id`;
    - a unique pair;
    - CHECKs tying the status to the unmatch fields;
    - two indexes for "my matches" (one per side, `(user, status, matched_at)`);
    - foreign keys that cascade on account deletion;
  - the mutual-like backfill.
- **No compatibility score is stored** (D92). Full details: [database.md](database.md).

**Rollback, verified on a throwaway database** (`p8-verify-rollback.mjs`, run in the session scratchpad):

1. Migrate a fresh database. Seed four users with profiles and housing (one Hidden) and one match. Check what the database itself refuses:

   | Attempt                     | Refused by                             |
   | --------------------------- | -------------------------------------- |
   | A self match                | `matches_pair_order_chk`               |
   | A pair in reversed order    | `matches_pair_order_chk`               |
   | A duplicate pair            | `matches_user_low_id_user_high_id_key` |
   | UNMATCHED without a time    | `matches_status_chk`                   |
   | ACTIVE with an unmatch time | `matches_status_chk`                   |

2. Add likes:
   - mutual between A and B;
   - mutual between A and the Hidden user;
   - one-sided from A to C.
3. Run the rollback. Result: the `matches` table and the `MatchStatus` enum are gone and the migration row is deleted, while all 4 users and all 5 likes remain.
4. Re-run `prisma migrate deploy`. The Phase 8 migration runs again, and its **backfill creates exactly one match (A–B)**: the Hidden pair and the one-sided like get none. `prisma migrate status` reports "Database schema is up to date!".

## 5. Scoring formula

Engine: `src/lib/compatibility/`. It is pure and deterministic: the same inputs and `today` give the same output, with no I/O and no LLM or ML. Version `compat-v1`.

```
score     = Σ weightᵢ × scoreᵢ ÷ Σ weightᵢ     over evaluated categories (scoreᵢ ∈ [0, 1])
coverage  = Σ weightᵢ (evaluated) ÷ Σ weightᵢ (all)
displayed = min(95, round(score × 100 to the nearest 5))      — only if coverage ≥ 50% and ≥ 2 categories
```

| Category       | Weight (provisional, D93) |
| -------------- | ------------------------- |
| Budget         | 25                        |
| Location       | 25                        |
| Lifestyle      | 20                        |
| Interests      | 10                        |
| Accommodation  | 10                        |
| Move-in timing | 10                        |

**Inside a category:**

- Each comparison has a weight of 1 × the **importance multiplier**: must-have 3, important 2, nice-to-have 1, flexible 0.5. The higher of the two people's settings applies, so the result is symmetric.
- The category score is the weighted mean of its comparisons.
- A comparison that someone marked **must-have** and that clearly conflicts (≤ 0.2) caps the category at 0.3, with status "worth discussing".

**Category status:**

| Status (UI label)                  | Condition                      |
| ---------------------------------- | ------------------------------ |
| `aligned` ("Lines up")             | ≥ 0.75                         |
| `partial` ("Partly")               | ≥ 0.40                         |
| `different` ("Worth discussing")   | below that, or a hard conflict |
| `insufficient` ("Not enough info") | not enough shared to compare   |

**Symmetry:**

- The numbers are identical whichever person asks; the unit and integration tests check this.
- Only the explanation text changes ("you…" / "Riya…").

The weights are validated (finite, ≥ 0) and can be passed in. `DEFAULT_WEIGHTS` sum to 100.

## 6. Category rules

**Budget:** the monthly rent ranges are compared as intervals; no minimum means from zero.

- If they overlap: 0.7 + 0.3 × (overlap ÷ the narrower range).
- If they don't: 0.5 − 2.5 × (gap ÷ the higher maximum), floored at 0. So it reaches 0 once the gap is 20% of the higher maximum.
- Seeker vs host: compares the seeker's budget with the rent share the host expects.
- Not compared (insufficient) when:
  - either budget isn't shared;
  - both people have a place;
  - one is per person and the other a total.

**Location:** city plus the areas named; there is no geocoding (D56).

| Situation                       | Score |
| ------------------------------- | ----- |
| Shared area                     | 1     |
| Same city, one open to any area | 0.8   |
| Same city, different areas      | 0.55  |
| Different city                  | 0     |

City names are compared ignoring case and spacing; areas by `localityKey`.

**Lifestyle:** 22 rules. Each is compared only when both people shared that answer, and **at least 3** comparable answers are needed.

- Ordered scales: same 1, one step apart 0.6, two steps 0.2, further 0. "Flexible" or "depends" answers score 0.8. This covers:
  - sleep environment, cleaning, tidiness of shared spaces, clutter;
  - noise, time at home, doing things together;
  - guests, overnight guests, notice before guests, guests in shared spaces;
  - sharing kitchen supplies.
- Sleep schedule: early bird vs night owl 0; irregular 0.5; flexible 0.8.
- Chores approach and cooking arrangement: same 1, flexible 0.8, otherwise 0.5 and 0.3 respectively.
- Seven household expectations (kitchen, bathroom, quiet hours, appliances, belongings, groceries, communication): same 1, flexible 0.9, otherwise 0.7. These are milder differences.
- **Pets:** each person's pet is checked against the other's pet comfort. Comfortable → 1; not → 0, with an explanation.
- Text:
  - score 1 → "you both said …";
  - ≥ 0.8 → "… these usually work together";
  - ≤ 0.5 → a difference quoting both answers.

**Interests:** shared ÷ the smaller list (overlap coefficient), matched by slug.

- Insufficient if either list is empty.
- Zero in common is described neutrally ("No interests in common yet — …").

**Accommodation:**

| Pair          | Rule                                                                                                                        |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Seeker + host | Is the space offered one the seeker would consider? Yes 1, no 0                                                             |
| Two seekers   | Do their accommodation types, building types and furnishing overlap? Each comparison 1 or 0; "No preference" meets anything |
| Two hosts     | 0.25, with the note that neither of them is looking for a room                                                              |

**Move-in timing:**

- Move-in windows:
  - "Immediately" means the next 30 days, and past dates start today.
  - Windows that overlap score 1.
  - Up to 30 days apart 0.6; up to 90 days 0.3; further 0.
  - "Flexible" scores 0.85.
- Stay length: on the ordered scale (< 1 month … > 12 months); same 1, one step 0.6, two steps 0.2; flexible 0.85.

**Never used** (D97):

- diet (D44), smoking, alcohol, pet allergy, accessibility needs;
- work and cooking routines, bedtime and wake-time ranges;
- landmarks and commute distance, deposit and other budgets, amenities.

A unit test asserts that no rule reads a sensitive or health question, and that adding such answers doesn't change the result.

## 7. Missing-data handling

- Each person's answers come from `toCompatibilityProfile`, which **only includes what the person shares with matches**. Unanswered, "Prefer not to say", "Only me", sensitive and health answers are simply absent. So **missing and private are treated the same**: neither can lower a score or appear in an explanation.
- A category without enough shared data is `insufficient` (score `null`). Its `missing` list says why, from the viewer's side, for example:
  - "Riya hasn't shared a budget with matches."
  - "Only 2 lifestyle answers shared by both of you — not enough to compare yet."
- Insufficient categories are **left out and the weights renormalized** (D95). Example: identical people with one budget kept private score the same as with it, at 75% coverage. This is tested.
- With coverage below 50%, or fewer than 2 evaluated categories, there is **no overall score**. The UI says "Not enough shared to estimate yet" and still shows each category.
- Inside a category, comparisons that can't be made are skipped, not scored low (for example a lease length only one person shared).
- Empty interests are insufficient, so there is no division by zero. A weight of 0 removes a category from both the score and the coverage.

## 8. Coverage calculation

`coverage = Σ weight of evaluated categories ÷ Σ all weights`, as a whole percentage (0–100), over the six categories with their configured weights.

It is shown next to every score ("Based on 75% of what we compare"):

- on the list;
- on the match page;
- in the API, even when there is no score.

Example: lifestyle (20) and budget (25) insufficient → coverage 55%, and the score uses the other four categories.

## 9. API endpoints

| Method | Path                                         | Purpose                                                                                                    |
| ------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| POST   | `/api/discovery/roommates/:profileId/action` | (Changed) like/pass; returns `match` when the like was mutual; 409 `MATCH_EXISTS` for a pass while matched |
| DELETE | `/api/discovery/roommates/:profileId/action` | (Changed) undo; 409 while matched                                                                          |
| GET    | `/api/matches?cursor=&limit=`                | Active matches, newest first, keyset-paginated (1–50, default 20), with score and coverage                 |
| GET    | `/api/matches/:matchId`                      | The other person as a match sees them, plus the explained compatibility                                    |
| GET    | `/api/matches/:matchId/compatibility`        | The explained compatibility only                                                                           |
| POST   | `/api/matches/:matchId/unmatch`              | Either person ends the match; idempotent; same-origin                                                      |

Everything requires a session. Non-members get 404 `MATCH_NOT_FOUND`, the same response as for an unknown or ended match. Rate limits per user per hour: 600 reads and 30 unmatches. Details: [api.md](api.md).

## 10. Frontend routes and components

| Route / component                                          | What it does                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/matches` (`features/matches/matches-view.tsx`)           | Real "Roommate matches" tab:<br>• first page rendered on the server, "Show more" for the rest<br>• each card: photo or initials, name, role, match date, the ring (or "Not enough shared to estimate"), coverage, "View match"<br>• unavailable members appear as "Member unavailable"<br>• empty state links to discovery; no-profile state<br>• "Room inquiries" stays a **labelled sample** (Phase 9) |
| `/matches/[matchId]` (`features/matches/match-detail.tsx`) | "You and Riya":<br>• the profile card, about-me, housing (including "Matches only" fields) and lifestyle answers<br>• the **compatibility panel**: ring, coverage and, per category, its weight, status badge, positives, differences and "not compared because…"<br>• **Unmatch** with a confirmation dialog<br>• "This match isn't available" for an unknown, ended or someone else's match            |
| `MatchDialog` (`features/matches/match-dialog.tsx`)        | "It's a match", with the photo, "View match" and "Keep browsing". Opened from the deck, grid, profile modal and discovery profile page **only when the server returns `match.isNew`**                                                                                                                                                                                                                    |
| Loading states                                             | `matches/loading.tsx` (card skeletons) and `matches/[matchId]/loading.tsx`. Errors fall back to the existing `(app)/error.tsx`                                                                                                                                                                                                                                                                           |
| Home                                                       | "Recent matches" now shows up to 3 real matches (it was sample data)                                                                                                                                                                                                                                                                                                                                     |
| Copy                                                       | Updated:<br>• "Matches only" and "Only me" descriptions (lifestyle catalog, housing flow)<br>• the Discoverable, Limited and Hidden explanations<br>• discovery toasts and "How this works"<br>• the preview notices (navigation, preview modal, profile page)                                                                                                                                           |
| `use-roommate-actions`                                     | Now returns `match` and `matched` (409) from the server response                                                                                                                                                                                                                                                                                                                                         |

The "Message" button was removed from match cards: chat is Phase 10. Report and Block are not shown (Phase 13).

## 11. Privacy and authorization

- **Authentication** on every endpoint and page (`requireApiUser` / `requirePageUserId`). Same-origin checks on all writes. Rate limits on reads and unmatches.
- **Authorization:** membership is part of every match query (`OR user_low_id / user_high_id = viewer`). A non-member, an unknown id, an ended match and a malformed id all get the same 404, so match ids can't be probed. Tested for detail, compatibility and unmatch.
- **Matched data** (D89): "Only me" answers are never shown, and neither is importance.
- **Scoring inputs** (D88):
  - only answers shared with matches, and only levels the question allows;
  - sensitive and health questions are **never used, even when shared**.
  - An integration test sets a private answer, a sensitive answer shared with matches, and a health answer. It checks that none of them appears in the compatibility output, and that a private budget yields "not enough info".
- **Never returned:** raw or per-category scores, importance, email, account ids, or any detail of a member who is hidden or suspended. Tested.
- **Unavailable members:** hiding your profile or being suspended turns your existing matches into "Member unavailable" for the other person, with no name.
- **No inference:** the browser never computes or guesses a match or a score.
- **Logs** contain only events (`matching.match_created { rematch }`, `matching.unmatched`), no ids or personal data.

## 12. Tests and actual results

All results below are from actual runs on 2026-12-03.

| Check                             | Result                                                                                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`               | Passed (no errors)                                                                                                                                             |
| `npm run lint`                    | Passed (0 problems)                                                                                                                                            |
| `npm run format:check`            | Passed                                                                                                                                                         |
| `npm test` (unit + integration)   | **22 files, 566/566 passed** (baseline 507; +59 new). This run took 330 s, against 138 s for an earlier full run the same day: environmental, with no timeouts |
| `npm run build`                   | Compiled successfully; `/matches` and `/matches/[matchId]` built                                                                                               |
| `npx playwright test` (e2e, Edge) | **56/56 passed** (11.4 min), including the 3 new matching tests (desktop and mobile)                                                                           |
| `npm audit`                       | 0 vulnerabilities                                                                                                                                              |
| Rollback                          | Verified (section 4)                                                                                                                                           |

**New tests:**

- `tests/unit/compatibility.test.ts`, 33 tests:
  - every scorer, with its missing-data and insufficient cases;
  - host vs seeker;
  - importance and the must-have cap; pets;
  - sensitive inputs never used (and ignored even if passed in);
  - renormalization and coverage; no score below the thresholds;
  - the 95 cap and rounding; determinism and symmetry;
  - weight validation; no raw numbers in the browser summary.
- `tests/unit/lifestyle.test.ts` and `tests/unit/housing.test.ts`, +4 tests for the match audience:
  - "Matches only" is included, "Only me" and declined answers are not;
  - Limited profiles are shown to matches, Hidden ones never;
  - health answers are never included, even with a forced setting.
- `tests/integration/matching.test.ts`, 22 tests:
  - one-sided vs mutual likes; canonical order;
  - repeated likes; a pass never matches;
  - **concurrent mutual likes** (4 pairs) and 5 identical racing likes;
  - self-matching blocked by the API and the database;
  - a match only once both people are matchable;
  - the **migration backfill**;
  - 409 on undoing or passing while matched; matched people stay out of each other's feed;
  - pagination and its validation;
  - no profile → 404;
  - **non-members get the same 404** on detail, compatibility and unmatch (and the match is unchanged);
  - compatibility identical for both people and explained;
  - privacy: "Matches only" visible to the match; private, sensitive and health answers and importance not exposed; sensitive answers not used; a private budget → "not enough info";
  - Limited shown in full only to matches;
  - Hidden or suspended → unavailable;
  - unmatch by either person, the row kept, like → pass, idempotent;
  - re-matching reuses the row;
  - same-origin and rate limit;
  - cascades on account deletion.
- `tests/e2e/matching.spec.ts`, 3 tests:
  - a one-sided like shows no dialog, while a mutual like opens "It's a match" → the match page shows explanations and the matches-only budget → the list → unmatch with confirmation → empty state, for both people;
  - someone else's or an unknown match shows "not available";
  - mobile: no horizontal overflow on the list and the match page.

**Existing tests changed because behaviour changed on purpose:**

- `discovery.test.ts` "a like is interest only" became "a one-sided like is interest only", since mutual likes now match.
- The like response now includes `match: null`.
- The "database fails mid-request" test now injects the failure inside the transaction. The write moved into it, and the test now also proves the rollback.

**Failures fixed during the phase, not hidden:**

- An e2e run showed `/matches` still listing a match after unmatching. Cause: Next keeps visited routes mounted, and the list kept its old state. Fix: key the view by its data.
- A privacy assertion of mine used `/Budget/i`, which matched the JSON key `"budget":null`. I replaced it with precise checks; there was no leak.

## 13. Known limitations

- **No notifications** (Phase 11). The person who liked first only learns about the match by visiting Matches or Home.
- **No chat** (Phase 10). A match page can't start a conversation.
- **No blocking or reporting** (Phase 13). Unmatch is the only safety action.
- **The weights and thresholds are untested hypotheses** (D93–D95). There is no outcome data yet to validate them.
- **Location** compares only named areas: neighbouring areas count as "different areas". There is no geocoding (D56).
- **Scores are computed on every read.** That is fine at this scale (O(page size) with three queries per page), but large match lists may later want caching keyed on both profiles' `updatedAt` and the version.
- **Rate limiters are in memory** (single instance), as in earlier phases.
- **A pre-existing `pg` deprecation warning** ("client.query() when the client is already executing a query") prints during integration and e2e runs. It also appears in Phase 5 housing tests that don't use matching code, so it predates Phase 8. It comes from the Prisma `pg` adapter during interactive transactions. It is not an error, but it should be revisited before `pg@9`.
- **A Hidden viewer still sees their own matches**, while the other person sees them as unavailable. This was a deliberate asymmetry; confirm it.

## 14. Unresolved decisions

1. **D89: Limited profiles shown in full to matches.** This changes what Limited means for people who chose it before Phase 8; the copy now explains it. The alternative (Limited stays limited even for matches) is a one-line change in the two summary builders and `toMatchedPerson`.
2. **D93–D96: weights, status thresholds, importance multipliers, the hard-conflict cap, coverage minimums, and the 95% cap.** All of these are provisional.
3. **D90: unmatch semantics.** The unmatching person's like becomes a pass, and only that person can bring the match back. Also, should the other person ever be told why a match disappeared?
4. **D97: inputs left out of scoring.** Should any of them return, for example smoking, if both people explicitly share it with matches?
5. **D87: phase numbering.** Compatibility was done in Phase 8; confirm that inquiries are Phase 9.

## 15. Manual testing

You need two browsers (or a normal and a private window), and two accounts A and B.

1. Sign up as **A**. Create a profile (Discoverable), housing preferences (looking, city "Testpur", area "Koramangala", a budget) and a few lifestyle answers.
2. In the other browser, do the same as **B**, in the same city.
3. As A, open Discover → People, filter by City = Testpur, and press **Interested** on B. You get the toast "Interest in B saved — It stays private unless they're interested in you too". There is **no** match dialog, and B's Matches page is still empty.
4. As B, press **Interested** on A. **"It's a match"** opens. Choose **View match**.
5. On the match page, check:
   - the ring, "Based on N% of what we compare", and six categories with statuses and explanations;
   - B's budget appears under "Looking for" (it is "Matches only" by default);
   - A's "Only me" answers appear nowhere.
6. As A, open **Matches**: B is listed with a score. Home → "Recent matches" shows B too.
7. As A, go back to B's discovery page (`/discover/roommates/<id>`) and press **Undo**. You get "You're matched with this person. To change that, unmatch…".
8. As A, set the budget's visibility to "Only me" (Profile → Housing). Reload the match: Budget shows "Not enough info", and the coverage drops by 25 points.
9. As B, open the match and choose **Unmatch A**, then confirm with **Unmatch**. The match disappears for both. B no longer sees A in discovery.
10. Paste the old match URL in either browser: "This match isn't available".
11. As B, open discovery → **Show people I passed**, then press Interested on A. "It's a match" opens again, with the same match restored.
12. Phone width (375 px): repeat steps 5–6. Nothing scrolls sideways.

## 16. Phase 9 readiness

**Phase 9 has not been started, and must wait for explicit instruction.**

When it starts, Phase 9 (listing inquiries, per D87) can build on:

- the `/matches` page, which already has a **"Room inquiries" tab**, still a labelled sample, ready to be replaced. The page is server-rendered, with the `Tabs` pattern;
- `listingEligibility` (Phase 7) and `buildPublicListing` (Phase 6) for "which listing can be asked about", and the same 404 membership pattern used by matches;
- the advisory-lock pattern (`lockPair`) for anything needing one row per pair under concurrency;
- the response, limiter and `apiRoute` plumbing, and the same-origin check.

Inquiries must stay **separate from matches** (KB §11). Nothing in Phase 8 couples them: no shared table, and a match is never created from a listing.

Before Phase 9, the product owner should confirm D87–D100, especially D89 and D93.
