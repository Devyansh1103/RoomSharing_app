# Phase 7: discovery API

All endpoints:

- **require a signed-in session** (401 `UNAUTHENTICATED` otherwise; never a redirect);
- answer JSON with the usual error envelope `{ error: { code, message, fieldErrors? } }`;
- on writes, also need a **same-origin** request (403 otherwise).

Database outages return 503 `SERVICE_UNAVAILABLE`, and the request can be retried.

Code lives here:

- `src/app/api/discovery/**` and `src/app/api/saved-listings/**` (route handlers)
- `src/server/discovery/` (`roommates.ts`, `listings.ts`, `cursor.ts`, `http.ts`)
- `src/lib/discovery/` (`catalog.ts`, `query.ts`, `types.ts`, `validation.ts`)

## Query strings (list endpoints)

The page URL and the API use the same parameters, parsed by `parseDiscoveryQuery`, so a link to a filtered page and the API agree.

| Rule         | Detail                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Money        | **Whole rupees** (`maxRent=15000`), at most 1,000,000. The server converts to paise                                       |
| Lists        | Comma-separated (`amenities=WIFI,PARKING`), at most 25 values, deduplicated                                               |
| Dates        | `YYYY-MM-DD`, must be a real date                                                                                         |
| Text         | Trimmed, whitespace collapsed, at most 60 characters. City matches exactly (case-insensitive); area uses the locality key |
| Ranges       | A lower bound above its upper bound gives an error on the upper field                                                     |
| Unknown keys | Ignored                                                                                                                   |
| Empty values | Treated as absent                                                                                                         |
| `sort`       | Must be one of the mode's sorts                                                                                           |
| `limit`      | 1–30, default 12                                                                                                          |
| `cursor`     | Opaque, from `nextCursor`. A cursor from another sort, or a tampered one, gives 400                                       |

Invalid input → **400 `VALIDATION_ERROR`** with `fieldErrors` keyed by parameter.

**Roommate filters:**

- `situation` (`SEEKING_PLACE` / `HAVE_PLACE` / …), `city`, `locality`
- `minBudget`, `maxBudget`: overlap with the person's rent range
- `occupation`: list
- `accommodation`: list. Seekers match on wanted types; people with a place match on the space offered
- `moveInBy`: date
- `interests`: list of slugs; matches any
- `sleepSchedule`, `cleaningFrequency`, `socialPreference`, `guestFrequency`, `smoking`: lists

Sorts: `recent` (default; recently updated) and `newest` (newest members).

**Listing filters:**

- `city`, `locality`
- `minRent`, `maxRent`, `maxDeposit`
- `type`, `property`, `furnishing`: lists
- `minBedrooms`: 1–10
- `amenities`: list; must have **all**
- `availableBy`: date; "available now" always matches
- `stay`: list

Sorts: `newest` (default), `recent`, `rent_asc`, `rent_desc`.

### What roommate filters can match

A housing or lifestyle filter only matches a value the person chose to show in discovery (visibility "On my profile"). A value shown only to matches, or kept private, never matches, so nobody can be found by something they hid.

Using any of these filters also limits results to **Discoverable** profiles. Limited profiles share no details, so they can't be filtered on them.

Occupation and interests are always public profile fields.

## Roommates

| Method & path                                       | Purpose                                        | Success                                       |
| --------------------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| `GET /api/discovery/roommates`                      | Feed: eligible people **not yet decided on**   | 200 `{ people: PublicProfile[], nextCursor }` |
| `GET /api/discovery/roommates/:profileId`           | One person, plus your current decision         | 200 `{ profile, action, own }`                |
| `POST /api/discovery/roommates/:profileId/action`   | Body `{ "action": "LIKE" \| "PASS" }` (strict) | 200 `{ profileId, action, changed }`          |
| `DELETE /api/discovery/roommates/:profileId/action` | Undo your decision                             | 200 `{ profileId, action: null, changed }`    |
| `DELETE /api/discovery/roommates/passes`            | Forget all your passes; likes stay             | 200 `{ cleared }`                             |

**Eligible person:**

- not you;
- profile visibility Discoverable or Limited;
- account active;
- has housing preferences.

Hidden profiles never appear and can't be acted on. `profile` is the Phase 3 public view (`buildPublicProfile`, D32): no account id, email, age, photos still under review, or private answers.

**You need a profile** for the feed and for decisions: 404 `PROFILE_NOT_FOUND`. People you show interest in should be able to see who you are. Your own profile id returns `own: true` (the page redirects to `/profile`).

**Decisions:**

- POST is an **idempotent upsert**. Repeating the same action returns `changed: false`; a different action replaces the old one.
- Concurrent requests leave one row (the unique constraint plus a conflict fallback).

**Errors:**

| Code                 | Status | When                                             |
| -------------------- | ------ | ------------------------------------------------ |
| `VALIDATION_ERROR`   | 400    | Bad body                                         |
| `NOT_FOUND`          | 404    | Unknown or ineligible profile                    |
| `CANNOT_ACT_ON_SELF` | 422    | Acting on yourself (the database refuses it too) |
| `RATE_LIMITED`       | 429    | Too many decisions                               |

A like is **private and inert in this phase**. The other person isn't told; no match, chat or inquiry is created.

## Rooms

| Method & path                            | Purpose                                | Success                                            |
| ---------------------------------------- | -------------------------------------- | -------------------------------------------------- |
| `GET /api/discovery/listings`            | Active listings, with your saved state | 200 `{ listings: DiscoveryListing[], nextCursor }` |
| `GET /api/discovery/listings/:listingId` | One active listing                     | 200 `{ listing, own }`                             |

**Eligible listing:** status `ACTIVE`, owner account active, and not your own (your own appears only on the detail endpoint, with `own: true`).

`DiscoveryListing` is the Phase 6 public view (`buildPublicListing`, D60) plus `saved: boolean` and a `card` summary (deposit, furnishing, availability, bedrooms). It has no owner id, status internals, review notes or unapproved photos. Rooms don't need a profile.

## Saved listings

| Method & path                           | Purpose                        | Success                                          |
| --------------------------------------- | ------------------------------ | ------------------------------------------------ |
| `GET /api/saved-listings`               | Your saved rooms, newest first | 200 `{ saved: SavedListingEntry[], nextCursor }` |
| `POST /api/saved-listings/:listingId`   | Save (idempotent)              | 200 `{ listingId, saved: true, changed }`        |
| `DELETE /api/saved-listings/:listingId` | Remove (idempotent)            | 200 `{ listingId, saved: false, changed }`       |

`SavedListingEntry` is `{ listingId, savedAt, listing }`. `listing` is `null` when the room is no longer public (paused, archived, rejected, owner suspended). Its details are hidden, but you can still remove it.

**Errors:**

| Code                      | Status | When                               |
| ------------------------- | ------ | ---------------------------------- |
| `LISTING_NOT_FOUND`       | 404    | Saving a listing that isn't active |
| `CANNOT_SAVE_OWN_LISTING` | 422    | Saving your own listing            |
| `SAVED_LIMIT_REACHED`     | 409    | Already at 500 saved               |
| `RATE_LIMITED`            | 429    | Too many saves and removals        |

Removing works for a listing in any state.

## Rate limits (per user, per hour, in memory as in earlier phases)

| Limiter                      | Limit | Counts                                 |
| ---------------------------- | ----- | -------------------------------------- |
| `discoveryReadsPerUser`      | 600   | Every feed, detail and saved-list read |
| `roommateActionsPerUser`     | 300   | Like, pass, undo, clear passes         |
| `savedListingChangesPerUser` | 300   | Save and remove                        |
