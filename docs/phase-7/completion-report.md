# Phase 7: Discovery — completion report

Date: 2026-12-03 · **Phase 8 (matching) has not been started.**

Companion documents:

- [API](api.md)
- [Database](database.md) (with rollback)
- [Decision log](../decision-log.md), D72–D86

## 1. Repository audit findings

| Area                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| State                    | Phases 0–6 committed (`9ca8e34`, branch `phase-6-listing-management`). Baseline before any change: `typecheck` and `lint` clean; `npm test` 18 files / 440 tests passing (186 unit, 254 integration).                                                                                                                                                                                                                                      |
| Discovery before Phase 7 | `/discover/roommates` and `/discover/rooms` existed as **Phase 1 demo pages**: synthetic people and rooms from `src/data/demo`, decisions kept in the in-memory demo session, and a swipe deck and cards with no persistence.                                                                                                                                                                                                              |
| Reusable                 | Session guard and API helpers, the error envelope, `limiters`. The public-view rules `buildPublicProfile` (D32) and `buildPublicListing` (D60). Housing and lifestyle **per-field visibility settings** (Phases 4–5), `localityKey`, money in paise. The `RoommateProfileCard`, `PropertyListingCard`, `SwipeDeck`, `Modal`, `SegmentedControl`, `EmptyState`, `Toast` and `ResponsiveGrid` components. The dev moderation script for e2e. |
| Gaps                     | No table for decisions or saved rooms. No listing indexes for sort columns. The profile public view had no "details" component that could be reused outside the profile preview. The listing card took demo types only.                                                                                                                                                                                                                    |
| Boundaries               | Matching, chat and inquiries are Phase 8 and later; compatibility scoring is Phase 9; blocking and reporting are Phase 13. The TRD and KB are PDFs, so decisions go to the decision log.                                                                                                                                                                                                                                                   |

## 2. Existing functionality reused

- **Auth and HTTP:**
  - `apiRoute`, `requireApiUser`, `checkSameOrigin`, `readJsonBody`, `jsonOk`/`jsonError`/`errors`
  - `FixedWindowLimiter` (three new limiters)
  - the page guard `requirePageUserId`
- **Public views:**
  - People in discovery use `buildPublicProfile` unchanged, so discovery shows exactly what the profile preview shows.
  - Rooms use `buildPublicListing`. It now also builds a small `card` summary from facts it already exposes.
  - `profileSelect`/`toViewSource` were exported from the profile service rather than copied.
- **Components:**
  - `RoommateProfileCard` gained `actionsDisabled` and `data-profile-id`.
  - `PropertyListingCard` was rewritten to take `ListingCardData`, with adapters for demo and real listings. It is still one component for both.
  - `SwipeDeck` was rewritten for real data. `PublicListingView` is used on the room detail page.
  - `PublicProfileDetails` was extracted from `PublicProfilePreview` and reused in the person modal and person page.
  - `ListingImage` moved to `components/product`.
- **Data:** `localityKey` (area filter), housing/lifestyle settings tables (privacy-aware filters), listing catalogs (filter options), the interest catalog (`listInterests`).

## 3. Features implemented

**Roommate discovery (`/discover/roommates`):**

- Real people, **one at a time** or **browse all**.
- **Interested / Not for me** by:
  - button;
  - drag or touch swipe;
  - ← / → keys.
    A card leaves only after its decision is saved; a failed request springs back with a message.
- A "Your choices" panel with **Undo**, and **Show people I passed** (clears passes).
- A full-profile modal and a person page (`/discover/roommates/:profileId`) with decision state and Undo.
- Filters, sort, chips, empty states, prefetching and "load more".
- Pages for "create your profile first" and "your profile is hidden".

**Room discovery (`/discover/rooms`):**

- Active listings in a grid with **Save** (bookmark), filters, sort, chips, "load more" and empty or invalid-link states.
- A room page (`/discover/rooms/:listingId`) with Save. The owner sees a "this is your listing" note and a manage link.

**Saved rooms (`/discover/rooms/saved`):**

- Newest first, with remove and "load more".
- Offline rooms are shown as "No longer available".

**Separation:** the two modes share filter infrastructure only. A room save is never a like, and person cards and room cards look and behave differently.

## 4. Frontend routes and components

| Route                             | Component                                                      | Notes                                                                                                       |
| --------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `/discover/roommates`             | `features/roommates/discover-roommates.tsx` (rewritten)        | Server page parses the URL, loads the first page and the interest options; `NeedsProfile` without a profile |
| `/discover/roommates/[profileId]` | `roommate-detail.tsx`                                          | 404 if not eligible; your own id redirects to `/profile`                                                    |
| `/discover/rooms`                 | `features/rooms/discover-rooms.tsx` (rewritten)                | Server page loads the first page with saved state                                                           |
| `/discover/rooms/[listingId]`     | `room-detail.tsx`                                              | 404 unless active (or your own)                                                                             |
| `/discover/rooms/saved`           | `saved-rooms.tsx`                                              | Saved list                                                                                                  |
| loading states                    | `discover/roommates/loading.tsx`, `discover/rooms/loading.tsx` | Deck or grid skeletons                                                                                      |

**New components:**

- `features/discovery/filters.tsx`: filter modal, filter button, chips, sort select, URL navigation hook
- `features/discovery/load-more.tsx`
- `features/discovery/skeletons.tsx`
- `features/roommates/person-modal.tsx`
- `features/roommates/use-roommate-actions.ts`
- `features/rooms/use-save-listing.ts`: optimistic, with rollback

**Modified components:**

- `components/product/listing-card.tsx`, `roommate-card.tsx`, `details.tsx` (`RentDisplay` accepts plain money)
- `lib/format.ts`
- the home and landing previews (adapter only; the copy no longer refers to sample people)
- `demo-session.tsx`: demo decisions removed (D86)
- `public-profile-preview.tsx`: extracted details
- `preview-info.tsx`, `app-navigation.tsx`, `landing-page.tsx`: the "sample data" copy now says only matches and messages are samples

The page URL holds filters and sort, so they survive reload, back and forward, and sharing.

## 5. Backend APIs

Eight route files, ten handlers; see [api.md](api.md):

- `GET /api/discovery/roommates`
- `GET /api/discovery/roommates/:profileId`
- `POST` and `DELETE /api/discovery/roommates/:profileId/action`
- `DELETE /api/discovery/roommates/passes`
- `GET /api/discovery/listings`
- `GET /api/discovery/listings/:listingId`
- `GET /api/saved-listings`
- `POST` and `DELETE /api/saved-listings/:listingId`

**Code:**

- `src/server/discovery/`: `roommates.ts`, `listings.ts`, `cursor.ts`, `http.ts`
- `src/lib/discovery/`: `catalog.ts`, `query.ts`, `types.ts`, `validation.ts`

**Other changes:**

- three new error codes (`CANNOT_ACT_ON_SELF`, `CANNOT_SAVE_OWN_LISTING`, `SAVED_LIMIT_REACHED`)
- three limiters

## 6. Database models and migrations

Migration `20261207000000_discovery`. It is **additive only**:

- enum `RoommateAction`;
- tables `roommate_discovery_actions` (unique actor+target, CHECK actor ≠ target) and `saved_listings` (primary key user+listing);
- three listing indexes for the sorts and the area filter.

All foreign keys cascade on account or listing deletion. See [database.md](database.md).

**Rollback** was run on a throwaway database:

1. Migrate and seed two users, a listing, a like and a save.
2. Confirm that a self-action and a duplicate action are refused by the database.
3. Run the rollback. The two tables, enum, indexes and migration row are gone; users and listings remain.
4. Re-run `migrate deploy`. It succeeds, and `migrate status` reports up to date.

## 7. Discovery filtering behavior

- **All filters are applied by the database query**, combined with AND; values inside one list filter are combined with OR, except amenities, which must all be present. Nothing is filtered in the browser.
- **The filter definitions** (`catalog.ts`) drive the server parser, the filter panel, the chips and the URL. The panel validates with the server's parser, so it can't submit what the API would reject.
- **Range checks:** money is whole rupees up to ₹10,00,000, and a lower bound above an upper bound is an error on the upper field. Dates must be real; lists hold at most 25 values; text is at most 60 characters.
- **Errors:** invalid values give a 400 from the API. The page instead shows "Some filters in this link aren't valid" with **Clear filters**, so a broken link never shows unfiltered results as if they were filtered.
- **People: privacy-aware (D74):**
  - Housing filters match only fields shared at "On my profile":
    - situation;
    - city and area (location);
    - budget overlap (rent);
    - accommodation (wanted types or space offered);
    - move-in by.
  - Lifestyle filters work the same way (D75 whitelist).
  - Using any of them restricts results to Discoverable profiles.
  - Occupation and interests are public profile fields.
- **Rooms:**
  - city, area, rent range, maximum deposit, type, building, furnishing, minimum bedrooms, amenities (all), available by (immediate always matches), ideal stay.
- **Sorts:**
  - People: recently updated (default) or newest members.
  - Rooms: newest (default), recently updated, rent ascending or descending.
  - No ranking or compatibility (D83).
- **Clearing filters:** chips remove one value; "Clear all" removes everything.

## 8. Pagination implementation

- **Keyset pagination** on (sort column, id), in the sort direction (D82). The cursor is opaque base64url JSON `{s: sort, v: value, i: id}`.
- **Cursor checks:** a cursor is accepted only for the sort it was made for and only with a UUID id. It is at most 300 characters. Anything else gives 400 "This page of results has expired".
- **Page size:** 12 by default (1–30 via `limit`). The server fetches `limit + 1` rows to know whether there's a next page.
- **Queries:**
  - People: one query per page.
  - Rooms: one query per page plus one batched lookup of the viewer's saved ids for that page. Relations are loaded per relation, not per row, so there is **no N+1**.
- **Client:** de-duplicates by id when appending. The deck prefetches when three or fewer people remain. The grid and saved list use "Load more", which reports errors and offers a retry.

## 9. Like/pass action behavior

- **One row per pair:**
  - POST `LIKE`/`PASS` upserts.
  - Repeating the same action is a no-op (`changed:false`).
  - The opposite action replaces it.
  - Concurrent requests leave exactly one row (unique constraint; a unique-violation retry becomes an update). This is tested with five parallel likes.
- **Undo:** `DELETE` undoes. Undo is allowed for any existing profile, even one that has since become hidden, so people can always take a choice back.
- **Who can be acted on:** only eligible people. Hidden, deactivated, profile-less and housing-less accounts give 404. Acting on yourself gives 422, and the database CHECK enforces the same.
- **Feed:** decided people leave the feed. "Show people I passed" deletes the viewer's passes only (D77).
- **Inert in Phase 7 (D78):** a like notifies nobody and creates no match, chat or inquiry. The UI says "They aren't notified. Matching opens in a later update."
- **Server logs:** IDs and the action only, with no names or content.

## 10. Saved listing implementation

- **Saving** (D79):
  - An active listing of an active owner can be saved; saving is idempotent.
  - Your own listing → 422.
  - Not active → 404.
  - At most 500 saved → 409.
- **Removing** is idempotent and works for a listing in any state.
- **Saved list:** newest first, keyset-paginated on (saved time, listing id). `listing` is `null` when the room is no longer public, and the UI shows "No longer available" with no details.
- **Optimistic UI:** the bookmark flips immediately and rolls back on failure with a message. Repeated clicks are ignored while a request is in flight.
- **Privacy:** the owner never sees who saved their listing. A save is never treated as a roommate like.

## 11. Privacy and security measures

- **Signed-in sessions** on every endpoint; same-origin checks on writes; Zod `.strict()` bodies; UUID checks on path ids.
- **Public views only:**
  - People: no account id, email, age, unapproved photos or answers that aren't shared.
  - Rooms: no owner id, status internals, review notes or unapproved photos.
  - Integration tests compare exact key lists and search response bodies for private values.
- **Filters can't reveal hidden answers** (D74/D75).
- **Excluded:** you, hidden or suspended accounts, and non-active listings are excluded everywhere, including detail pages and saves.
- **Rate limits** on reads, decisions and saves (D84).
- **Database outages** return 503 without internal details. This is tested by forcing a connection failure, and a retry succeeds.
- **Phase 13 hook:** `roommateEligibility()` and `listingEligibility()` are the single places where blocking will be added.

## 12. Tests executed and actual results

Environment: Windows 11, Node 22.18.0, PostgreSQL 18.7 (embedded), Microsoft Edge. Results are copied from the logs of the final run.

| Command                      | Result                                                                                                                                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`          | **Pass**                                                                                                                                                                                                              |
| `npm run lint`               | **Pass**, no warnings                                                                                                                                                                                                 |
| `npm run format:check`       | **Pass** (23 Phase 7 files were reformatted on the first check)                                                                                                                                                       |
| `npm run test:unit`          | **10 files, 221 tests passed** (186 earlier + 35 new)                                                                                                                                                                 |
| `npm run test:integration`   | **10 files, 286 tests passed** (254 earlier + 32 new), all six migrations                                                                                                                                             |
| `npm test` (both, final run) | **20 files, 507 tests passed**, 130 s                                                                                                                                                                                 |
| `npm run build`              | **Pass**. The 8 new API routes are dynamic; the 5 discovery pages partially prerender                                                                                                                                 |
| `npm run test:e2e`           | **53 tests passed** (46 earlier + 7 new; desktop and mobile projects) in each of the last two full runs, the second on the final build. The first full run had 52 passed and 1 failed (profile photo test, see below) |
| `npm audit`                  | 0 vulnerabilities                                                                                                                                                                                                     |
| Rollback                     | Verified on a throwaway database (section 6)                                                                                                                                                                          |
| Visual check                 | Roommate deck, filter panel and room grid at 375, 768 and 1440 px; room page, saved rooms, finished deck and grid at 1440 px. Reviewed from screenshots                                                               |

A `pg` "client.query() while already executing" deprecation warning appears in the logs. It predates this phase (see the Phase 6 report).

**Failures seen during this phase and what was done:**

- **Phase 6 whitelist test** (`listings.test.ts`, public-view keys) failed because Phase 7 adds a `card` summary to the public listing view. This was intended: the test now lists `card` and pins its four keys exactly.
- **First full `npm test` run:** 2 hook timeouts in `listings.test.ts`, and the run took 1,976 s instead of about 150 s. It overlapped other heavy local work. Reruns took 164 s and 130 s with no timeouts.
- **`profile.spec.ts` "photo upload, server failure message, replace and remove"** (Phase 3) failed once in the first full e2e run and 3 times out of 3 in one `--repeat-each=3` run. The page showed neither the photo nor an error.
  - It then passed alone, in its own spec file, in a debug copy (both with and without waiting for the network to settle), and in two later full runs.
  - Phase 7 doesn't touch the photo picker, upload route or image code.
  - It is recorded as **intermittent with an unknown cause** (section 13), not as fixed.

**Defects found by the new tests and fixed:**

- The filter button's accessible name read "Filters , 1 active".
- With a filter active, the deck said "No one matches these filters" after you had decided on everyone.
- "Prefer not to say" was offered as a smoking filter value.
- The sidebar, the preview dialog and the landing page still said other people and rooms were samples.

**Coverage:**

- **Integration (32):**
  - Sign-in and profile prerequisites.
  - Eligibility exclusions (self, hidden, suspended, no housing, already decided).
  - The exact public-profile key list and private-value leak checks.
  - Each roommate filter, including the budget and lifestyle filters only matching when shared, and changing after a settings PATCH.
  - Filter validation (400s), pagination and sorts, bad and cross-sort cursors.
  - Like, repeat, pass and undo; five concurrent likes leave one row; mutual likes create no match.
  - Self via the API (422) and via a direct SQL insert (CHECK); invalid bodies; 404s; cross-origin 403; clearing passes; rate limit 429; database outage 503 with retry; cascades.
  - Listing statuses (draft, pending, paused, archived, rejected, own, suspended owner), detail 404s, public-view leak checks, combined listing filters, rent sorts and paging.
  - Saving: idempotency, persistence, privacy between users, refusals, offline entries as `listing:null`, saved-list paging, cascade.
- **Unit (35):**
  - catalog integrity (unique keys; lifestyle and housing filter fields can be shared in discovery; no diet, alcohol, health or "Prefer not to say");
  - the query parser (defaults, every filter kind, 15 rejection cases, Next `searchParams`);
  - the URL round trip and stable ordering;
  - chips and chip removal;
  - cursor encoding, tampering and keyset conditions.
- **E2e (7):**
  - Roommates need a profile; rooms don't.
  - Filter by panel; chips; like and pass with buttons, persisted after reload; undo from the person page; show passed again; removing a chip.
  - Short drag springs back; drag right and left decide; the → key decides; grid view toggling.
  - A like is invisible to the other person; acting on yourself → 422.
  - Rooms: filter, sort both ways, a money filter that survives reload, save, saved state after reload, room page, saved page after reload, paused room shown as "No longer available", remove, unsave, and the paused room leaving discovery.
  - Empty and invalid-filter states.
  - Mobile: no horizontal overflow at 320 and 375 px on all three pages, and a real touch swipe.

## 13. Known limitations

- **Interest isn't visible to anyone yet.** Mutual likes don't become matches until Phase 8; the matches and messages pages remain Phase 1 previews.
- **Privacy trade-off (D74):** people who keep their budget, location or lifestyle answers private don't appear when those filters are used. This is the intended trade-off.
- **"Recently updated" ordering** reflects the profile's own update time; editing housing or lifestyle answers alone doesn't move someone up.
- **No relevance ranking** or "distance" (no geocoding, D56). City matching is exact text (case-insensitive) and the area uses the locality key, so spelling variants don't match.
- **Saves on long-archived listings** are kept indefinitely (retention open).
- **Rate limits are in memory** (single instance), as in earlier phases.
- **Listings still need the dev moderation script** to become active (D68).
- **Testing:** only Edge was tested; there was no screen-reader pass. Touch swipe was tested with emulated touch events, not on a device.
- **An existing e2e test is intermittent:** the Phase 3 profile photo upload test failed in 4 runs and passed in 4 (section 12). The cause is unknown; it should be investigated before relying on CI.

## 14. Unresolved decisions

- Confirmation of D72–D86, especially:
  - privacy-aware filtering and its effect on results (D74);
  - the lifestyle filter whitelist, including smoking (D75);
  - the saved-room rules for offline listings (D79);
  - rate-limit values (D84).
- Whether **Limited** profiles should appear in the deck at all (currently yes, without details) (D72).
- **Retention** of decisions and saves for deleted or archived content.
- Moderation before the admin phase (D68, carried over from Phase 6).

## 15. Manual testing instructions

1. **Set up two people.** Run `npm run db:migrate`, then `npm run dev`. Sign up as **A** and create a profile and housing preferences (`/profile/setup`, `/profile/housing`). Choose a city and set Budget to "On my profile". In a private window, sign up as **B** and do the same with the same city.
2. **Like.** As A, open **Discover → Roommates**. B appears. Click **Interested**. B leaves the deck and appears under "Your choices". Reload: B doesn't come back.
3. **Undo.** Click **Undo** in "Your choices" (or open B's page). B is back.
4. **Pass.** Drag the card left, or press ← with focus in the deck. Then use **Show people I passed**.
5. **Filters.** Use **Filters**: set B's city and a budget range that overlaps B's. B matches. Now, as B, set Budget to "Matches only" and filter again as A: B no longer matches. Remove filters with the chips or **Clear all**.
6. **Create a room.** As B, create and submit a listing in **My listings**, then approve it: `node scripts/dev-moderate-listing.mjs <listing id> approve`.
7. **Save it.** As A, open **Discover → Rooms**. The room appears. Try sort **Rent: high to low** and filter **Rent up to**. Click the bookmark, then open **Saved rooms**. Reload; it's still saved.
8. **Take it offline.** As B, **Pause** the listing. As A, reload Saved rooms: "No longer available", no details. **Remove from saved**.
9. **Edge cases.**
   - Open `/discover/rooms?minRent=50000&maxRent=100`: the invalid-filter notice appears.
   - Open your own profile id under `/discover/roommates/…`: it redirects to `/profile`.
   - Sign up a third user with no profile: roommates asks for a profile, rooms work.

## 16. Phase 8 integration readiness

**Phase 8 can begin once the product owner confirms it.** Phase 7 is complete and verified; Phase 8 has not been started.

Phase 8 can build on:

- **The data:** `roommate_discovery_actions` with `(target_user_id, action)` indexed. A mutual like is `A→B LIKE` and `B→A LIKE`, keyed on accounts (D76). Matching can be computed on write in `setRoommateAction` or by a job, without schema changes to this table.
- **Write points:**
  - `setRoommateAction` returns `changed`, so a match is only attempted when the decision actually changed.
  - `clearRoommateAction` and `clearPasses` are the points to handle un-liking after a match exists (a Phase 8 decision).
- **Display:** the public views (`buildPublicProfile`, `buildPublicListing`) are ready for match and inquiry screens. `PublicProfileDetails` and `PublicListingView` are reusable.
- **Eligibility:** `roommateEligibility` and `listingEligibility` are the shared rules. Phase 8 should use them so matches never include hidden or suspended accounts.

Before Phase 8:

1. Confirm D72–D86.
2. Decide what happens to a match when one side undoes a like, and whether matched people leave the like list.
3. Decide notification behaviour, which depends on Phase 11.

**Phase 8 has not been started.**
