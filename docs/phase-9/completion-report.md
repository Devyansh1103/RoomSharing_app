# Phase 9 completion report: listing inquiries

A member can ask a listing's provider about a room, with an optional short introduction. Both sides follow the inquiry through a server-enforced lifecycle. Inquiries are a separate workflow from roommate likes, matches and saved listings, and they create none of those, nor any conversation.

- [API](api.md)
- [Database](database.md) (with rollback)
- [Decision log](../decision-log.md): entries D101–D113

## 1. Audit summary

| Area                  | Finding at the start of Phase 9                                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing inquiry code | **Demo only**, from Phase 1: the Matches page's "Room inquiries" sample tab (`InquiriesSample`, `demoInquiries`), the "Ask about this room" button and "preview only" modal on Home's fictional room previews, a notification toggle in demo Settings. No model, API or page                                                                                                                |
| Room page             | The real member room page (`/discover/rooms/:id`, Phase 7) had Save only; its comment said asking the provider was the Phase 9 inquiry flow                                                                                                                                                                                                                                                 |
| Specifications        | TRD §5: `ListingInquiry (id, listing_id, requester_id, status, message, created_at, moderation_state)`; TRD API `POST /listings/:id/inquiries`. KB §11: an inquiry is separate from a match; the UI says "Ask about this room". KB §12: an active listing is "discoverable and accepting inquiries". KB §16: when a listing becomes unavailable, disable new inquiries and preserve history |
| Lifecycle             | The specs name a `status` but no lifecycle. The prompt's lifecycle was used (D101)                                                                                                                                                                                                                                                                                                          |
| Conflicts             | (1) The TRD's `moderation_state`: not added (D112), as there is no moderation until Phase 15. (2) D15 placed inquiries in a tab on Matches; the prompt suggests `/inquiries/*` pages. The pages were added and the tab now links to them (D113). (3) KB §16 says "notify participants"; notifications are Phase 11 and out of scope                                                         |
| Baseline              | Phase 8 on `main` (`33ad428`): typecheck, lint and format clean; `npm test` 566/566; e2e 56/56                                                                                                                                                                                                                                                                                              |

## 2. Reused architecture

- **HTTP and auth:** `apiRoute`, `requireApiUser` / `auth.finalize`, `checkSameOrigin`, `readJsonBody`, `jsonOk` / `jsonError` / `errors.rateLimited`, `FixedWindowLimiter` (`limiters`), `isUniqueViolation`, `log` (no personal data).
- **Listing visibility:** `isPubliclyVisible`, `toPublic` (the D60 public view: area-level location, approved photos, provider display name), `listingInclude`, `listingPhotoUrl`, `isUuid`, `STATUS_META`, `typeLabel`, `rentBasisTag`. The "no longer available" treatment copies saved rooms (Phase 7).
- **Profile privacy:** `buildPublicProfile(toViewSource(row))` (D32) and `profileSelect`, so the owner sees exactly what any member sees in discovery.
- **Content rules:** the listing filter in `src/lib/listings/values.ts`. `contentIssue` was split out of `contentProblem` so inquiries can word their messages differently. Listing messages are unchanged (unit test).
- **Pagination:** `encodeCursor` / `decodeCursor` / `keysetAfter` (Phase 7) and `parseLimit` (Phase 8).
- **Concurrency:** the Phase 8 pattern of a transaction-scoped advisory lock with a unique index as the backstop, and conditional updates on the checked status (as in Phase 6 listing transitions).
- **UI:** Phase 1 design system only (`PageContainer`, `PageHeader`, `Card`, `Badge`, `Button` / `ButtonLink`, `Modal`, `Field`, `Textarea`, `EmptyState`, `ErrorState`, `Skeleton`, `Avatar`, `useToast`), plus `ListingImage`, `RoommateProfileCard`, `PublicProfileDetails` and `LoadMore`. The confirmation dialogs follow Phase 8's unmatch dialog.

## 3. Files created

| File                                                                                                 | Purpose                                                                 |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `prisma/migrations/20261209000000_listing_inquiries/migration.sql`                                   | Enum, table, indexes, partial unique index, CHECKs, own-listing trigger |
| `src/lib/inquiries/types.ts`                                                                         | Response shapes shared by API and UI                                    |
| `src/lib/inquiries/lifecycle.ts`                                                                     | Transition table, `checkTransition`, `availableActions`, status copy    |
| `src/lib/inquiries/validation.ts`                                                                    | Limits, message normalisation and rules, the create-body schema         |
| `src/server/inquiries/service.ts`                                                                    | Create, list sent and received, detail, status changes, room-page state |
| `src/server/inquiries/http.ts`                                                                       | Error responses and rate-limit helpers                                  |
| `src/app/api/listings/[listingId]/inquiries/route.ts`                                                | `POST` send                                                             |
| `src/app/api/inquiries/sent/route.ts`, `received/route.ts`                                           | Lists                                                                   |
| `src/app/api/inquiries/[inquiryId]/route.ts`                                                         | Detail                                                                  |
| `src/app/api/inquiries/[inquiryId]/{view,accept,decline,withdraw,close}/route.ts`                    | Status changes                                                          |
| `src/app/(app)/inquiries/page.tsx`                                                                   | Redirects to `/inquiries/sent`                                          |
| `src/app/(app)/inquiries/{sent,received}/page.tsx` + `loading.tsx`                                   | List pages                                                              |
| `src/app/(app)/inquiries/[inquiryId]/page.tsx` + `loading.tsx`                                       | Inquiry page                                                            |
| `src/features/inquiries/ask-about-room.tsx`                                                          | The room-page panel and the "Ask about this room" dialog                |
| `src/features/inquiries/inquiry-lists.tsx`                                                           | Sent and Received lists, the Sent/Received switch                       |
| `src/features/inquiries/inquiry-detail.tsx`                                                          | The inquiry page and "not available"                                    |
| `src/features/inquiries/inquiry-actions.tsx`                                                         | Action buttons with confirmation dialogs                                |
| `src/features/inquiries/inquiry-status.tsx`                                                          | Status badge (icon + text)                                              |
| `src/features/inquiries/skeletons.tsx`                                                               | Loading states                                                          |
| `tests/unit/inquiries.test.ts`, `tests/integration/inquiries.test.ts`, `tests/e2e/inquiries.spec.ts` | Tests                                                                   |
| `docs/phase-9/{completion-report,api,database}.md`                                                   | This documentation                                                      |

## 4. Files modified

| File                                                                                                                         | Change                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                                                                       | `InquiryStatus`, `ListingInquiry`; back-relations on `User` and `Listing`                                                                                                               |
| `src/lib/auth/types.ts`                                                                                                      | New error codes: `INQUIRY_NOT_FOUND`, `INQUIRY_EXISTS`, `INQUIRY_NOT_ALLOWED`, `INQUIRY_INVALID_TRANSITION`, `INQUIRY_ACTION_FORBIDDEN`, `CANNOT_INQUIRE_OWN_LISTING`, `PROFILE_HIDDEN` |
| `src/server/auth/rate-limit.ts`                                                                                              | `inquiryCreatesPerUser`, `inquiryActionsPerUser`, `inquiryReadsPerUser`                                                                                                                 |
| `src/lib/listings/values.ts`                                                                                                 | `contentIssue` split out of `contentProblem` (listing behaviour unchanged)                                                                                                              |
| `src/lib/auth/routes.ts`                                                                                                     | `/inquiries` is a protected prefix                                                                                                                                                      |
| `src/components/layout/nav-config.ts`                                                                                        | "Room inquiries" nav item (Connect group; in the account menu on phones)                                                                                                                |
| `src/app/(app)/discover/rooms/[listingId]/page.tsx`, `src/features/rooms/room-detail.tsx`                                    | The room page loads the viewer's inquiry state and shows `AskAboutRoom` (not for the owner)                                                                                             |
| `src/features/matches/matches-view.tsx`                                                                                      | The "Room inquiries" **sample** tab became links to the real pages; demo imports removed                                                                                                |
| `src/data/demo/connections.ts`, `src/data/demo/index.ts`, `src/types/domain.ts`                                              | Removed the now-unused `demoInquiries` and its demo types                                                                                                                               |
| `src/features/home/home-dashboard.tsx`                                                                                       | The sample "3 inquiries on your listing" item now links to Received inquiries without a made-up count                                                                                   |
| `src/features/demo-session/preview-info.tsx`, `src/features/profile/my-profile.tsx`, `src/features/rooms/discover-rooms.tsx` | Copy: inquiries are no longer called sample data                                                                                                                                        |
| `README.md`, `docs/decision-log.md`                                                                                          | Phase 9 state, D101–D113                                                                                                                                                                |

Phase 8 code paths (likes, matches, compatibility) were not changed.

## 5. Database and migrations

See [database.md](database.md). One additive migration:

- table `listing_inquiries` with FKs to `listings` and `users` (both cascade);
- **no recipient column**: the owner comes from the listing (D103);
- a partial unique index for one active inquiry per person per listing;
- CHECKs tying each status to its timestamps and bounding the message;
- a trigger refusing an inquiry from the listing's owner.

**Rollback, verified on a throwaway database** (`p9-verify-rollback.mjs` in the session scratchpad, actual output):

1. `prisma migrate deploy` on a fresh database; seed two users, one listing and one pending inquiry. What the database itself refused:

   | Attempt                                           | Refused by                                 |
   | ------------------------------------------------- | ------------------------------------------ |
   | An inquiry from the listing's owner               | the trigger ("requester owns the listing") |
   | A second active inquiry, same person and listing  | `listing_inquiries_one_active_key`         |
   | `WITHDRAWN` without `withdrawn_at`                | `listing_inquiries_status_chk`             |
   | A blank (`'   '`) message                         | `listing_inquiries_message_chk`            |
   | `PENDING` straight to `CLOSED` (no response time) | `listing_inquiries_status_chk`             |

2. Add a withdrawn inquiry (history rows are allowed beside an active one): 2 inquiries.
3. Run the rollback SQL. Result: the table, enum and trigger function are gone and the migration row is deleted; both users and the listing remain.
4. Re-run `prisma migrate deploy`: the table is recreated (empty) and `prisma migrate status` reports "Database schema is up to date!".

## 6. APIs

See [api.md](api.md) for bodies, examples and every error.

| Method and path                           | Who         | Purpose                                  |
| ----------------------------------------- | ----------- | ---------------------------------------- |
| `POST /api/listings/:listingId/inquiries` | any member  | Send, with an optional introduction      |
| `GET /api/inquiries/sent`                 | the sender  | Your sent inquiries, paginated           |
| `GET /api/inquiries/received`             | the owner   | Inquiries about your listings, paginated |
| `GET /api/inquiries/:inquiryId`           | either side | One inquiry from your side               |
| `POST /api/inquiries/:inquiryId/view`     | owner       | Mark viewed                              |
| `POST /api/inquiries/:inquiryId/accept`   | owner       | Accept                                   |
| `POST /api/inquiries/:inquiryId/decline`  | owner       | Decline                                  |
| `POST /api/inquiries/:inquiryId/withdraw` | sender      | Withdraw                                 |
| `POST /api/inquiries/:inquiryId/close`    | owner       | Close an accepted inquiry                |

## 7. Frontend

| Route                   | What it shows                                                                                                                                                                                                                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/discover/rooms/:id`   | For anyone but the owner, a panel: **"Ask about this room"** (dialog with an optional introduction, a character count, suggestions of what to mention, validation before sending, then an "Inquiry sent" confirmation linking to Sent inquiries); or "You asked about this room" with the status and a link; or why you can't ask again |
| `/inquiries`            | Redirects to `/inquiries/sent`                                                                                                                                                                                                                                                                                                          |
| `/inquiries/sent`       | Cover photo, title, type, area, rent, date sent, status badge and explanation, your message, links to the inquiry and the listing, **Withdraw** (confirmed). "Listing no longer available" when it isn't public. No owner contact details                                                                                               |
| `/inquiries/received`   | The sender's photo, name and occupation (public profile), which listing, date, status, their message, **Open inquiry**, **Mark as viewed**, **Accept**, **Decline**, **Close** (each confirmed except "mark viewed")                                                                                                                    |
| `/inquiries/:inquiryId` | Status, explanation and timeline; role-specific actions; the message; the listing card; for the owner, "Who's asking" with the public profile. Opening it as the owner marks it viewed. "This inquiry isn't available" for anyone else                                                                                                  |

- **States:** route-level loading skeletons; empty states for both lists; an error state if a list can't load; inline errors in dialogs; toasts on success; "Show more" with retry for further pages.
- **Responsive and accessible:** lists stack on phones; the dialog is a bottom sheet on small screens; status badges pair an icon with text; buttons have screen-reader context (e.g. "Accept: inquiry from Ravi"); the Sent/Received switch is a `nav` with `aria-current`; the e2e mobile test checks there is no horizontal overflow on the room page, the sent list and the inquiry page.
- **Navigation:** a "Room inquiries" item in the Connect group (sidebar and rail; in the account menu on phones, as the bottom bar is full). The Matches page's "Room inquiries" tab now links to the two lists.

## 8. Lifecycle

```
PENDING ──view──▶ VIEWED
PENDING | VIEWED ──accept──▶ ACCEPTED ──close──▶ CLOSED
PENDING | VIEWED ──decline──▶ DECLINED
PENDING | VIEWED ──withdraw──▶ WITHDRAWN
```

- The owner views, accepts, declines and closes; the sender withdraws. All on the server, from one table (`src/lib/inquiries/lifecycle.ts`). There is no endpoint that sets an arbitrary status.
- Repeating an action is a no-op; any other move is 409; the other side's action is 403.
- **What ACCEPTED means** (shown in the status explanation, the accept confirmation and on the accepted inquiry page): the provider is open to talking further. It is not a reservation, booking, tenant selection, lease, payment or roommate match. No contact details are shared, and messaging isn't available yet.
- **Listing no longer active:** no new inquiries; existing ones are kept; the owner can't accept but can decline or close; the sender can withdraw (D108).
- **Re-inquiry:** after withdraw or close, up to 3 per listing in total; never after a decline (D104).

## 9. Security and privacy

- **Authentication** on every endpoint and page (server-side session; `/inquiries` added to the protected prefixes).
- **Authorization from the database:** the owner is `listings.owner_user_id`; the viewer's role is derived per request; the create body accepts only `message` (`z.strictObject`), so a client can't name an owner, recipient or status.
- **IDOR:** every query is scoped to inquiries the viewer sent or received; anything else is the same 404, including malformed ids. Covered by integration and e2e tests (another member, another owner, unknown id).
- **CSRF:** same-origin check and JSON-only bodies on every write (tested).
- **Input:** message normalised, max 500, control characters refused, contact details / discrimination / profanity / shouting refused with inquiry wording; enforced again by a database CHECK on length. Rendered as React text (never HTML), with `white-space: pre-line`.
- **Rate limits:** 10 sends per hour and 20 per rolling day (database-counted), 200 changes and 600 reads per hour.
- **Race safety:** advisory lock + partial unique index for sends; conditional updates for status changes (tested with concurrent requests).
- **Privacy-aware serialization:** the sender sees the listing's public view only while it's public; the owner sees the sender's discovery-level public profile (Limited and Hidden respected); suspended senders appear as "Member unavailable" with their message hidden. No emails, phone numbers, account ids, addresses, private answers, importance, moderation or verification data in any response (asserted in tests).
- **Errors** are the standard envelope with fixed messages; no ids, SQL or stack traces leak. Logs record events with inquiry and listing ids only.
- **An accepted inquiry is not a trust signal:** no badge, and the copy says what it isn't.

## 10. Tests actually run

All on this branch after the final code change.

| Suite                            | Result                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `npm test` (unit + integration)  | **24 files, 605 / 605 passed** (566 before Phase 9; +11 unit, +28 integration)  |
| `npx playwright test` (full e2e) | **60 / 60 passed** (56 before Phase 9 + 4 new; desktop and `@mobile`), 17.0 min |
| Inquiry e2e alone                | 4 / 4 passed                                                                    |

New tests:

- **Unit (`tests/unit/inquiries.test.ts`, 11):**
  - every (role, action, status) combination against the documented transitions;
  - wrong side refused; repeats are no-ops;
  - available actions per status;
  - status copy for both sides, including what "accepted" isn't;
  - message normalisation, length, contact details, control characters;
  - the create body accepts only `message`;
  - listing content messages unchanged;
  - `/inquiries/*` is protected.
- **Integration (`tests/integration/inquiries.test.ts`, 28, real PostgreSQL):**
  - creation: unauthenticated; success with the owner taken from the database and no owner data in the response; missing / null / blank message; own listing; paused, draft, unknown and malformed listing ids (same 404); suspended owner; no profile / Hidden / Limited; duplicate (409 with your inquiry id); six concurrent sends → exactly one; oversized, contact details, email, link, shouting, control character, non-text; extra fields (`ownerUserId`, `recipientUserId`, `status`) rejected; cross-origin and non-JSON; the re-inquiry policy end to end; hourly and daily limits;
  - database: trigger, partial unique index, status and message CHECKs, cascades from either account;
  - access: sender, owner, unrelated member, another owner, unknown and malformed ids (identical 404 body), unauthenticated; no emails, account ids or moderation fields in any view; Limited, Hidden and suspended senders; history kept when the listing is paused; pagination with cursors, bad limits and cross-list cursors; only your own inquiries in each list;
  - status: view, accept and close with no-op repeats; **accepting creates no match, like or saved listing, and no conversation table exists**; declining from new records the view time; withdraw; wrong side 403 and outsiders 404 for every action; CSRF; invalid transitions; accept and withdraw racing → exactly one wins.
- **E2E (`tests/e2e/inquiries.spec.ts`, 4, Edge):**
  - ask about a room (form validation catches a phone number before sending; confirmation; Sent list shows title, area, status and message; the room page shows the inquiry; withdraw with confirmation; the owner sees it withdrawn without an email);
  - the owner's Received list; opening an inquiry marks it viewed (the sender sees VIEWED); accept with the "isn't a reservation…" confirmation; no match for either person; close;
  - another member's inquiry and an unknown id show "not available" (and the API says 404); empty Sent and Received states; `/inquiries` redirect;
  - `@mobile`: the room page, the sent list and the inquiry page fit a phone screen.

Two bugs were found by these tests and fixed before the final run: a non-text `message` got zod's generic "Invalid input" instead of the field message, and trailing spaces inside a multi-line message weren't trimmed.

## 11. Build, typecheck and lint

| Check                  | Result                                |
| ---------------------- | ------------------------------------- |
| `npm run typecheck`    | Passed                                |
| `npm run lint`         | Passed (no warnings)                  |
| `npm run format:check` | Passed                                |
| `npm run build`        | Passed; the inquiry routes are listed |
| `npm audit`            | 0 vulnerabilities                     |

## 12. Known issues and limitations

- **No notifications.** Neither side is told about a new inquiry or a response, except by visiting the pages (Phase 11). The demo Settings toggle "Replies to room inquiries" is still a Phase 1 preview.
- **No messaging.** Accepting doesn't open a conversation; the copy says messaging isn't available yet (Phase 10).
- **No moderation or reporting** of inquiry messages beyond the write-time content filter (Phase 15); no `moderation_state` column (D112). **No blocking** yet (Phase 13): a blocked-user rule will belong in `createInquiry` and the reads.
- **In-memory hourly rate limits** reset on restart and aren't shared between instances (as in earlier phases); the daily cap is in the database.
- The **received list has no filters** (by listing or status) and the owner's listing pages don't show an inquiry count yet.
- The sender **can't close an accepted inquiry** themselves; only the owner can (D101). They can see it, and it blocks nothing for them.
- Home's **fictional room previews** still have the Phase 1 "Ask about this room" preview modal, as they aren't real listings.
- The `pg` DeprecationWarning ("client.query() when the client is already executing a query") printed during integration runs is pre-existing: it also appeared in earlier phases' runs (for example the Phase 5 housing tests). It doesn't fail any test.

## 13. Manual verification

1. Sign up as **A**, create a profile, create a listing and submit it; approve it with `node scripts/dev-moderate-listing.mjs <listingId> approve`.
2. In another browser, sign up as **B** and create a profile. Open the room from **Discover rooms**.
3. Click **Ask about this room**. Type a phone number and press **Send inquiry**: an error explains why. Replace it with a short introduction and send. The confirmation says what accepting would and wouldn't mean.
4. **View sent inquiries**: the inquiry shows the cover, title, area, rent, date, "Sent" and your message. The room page now says "You asked about this room".
5. As **A**, open **Room inquiries → Received**: B's name, photo and occupation, the listing, "New" and the message. Open it: the status becomes "Viewed", and B's Sent list says "Seen".
6. Accept it (read the confirmation), then check **Matches** for both: nothing new. Close it.
7. As B, send another inquiry; as A, decline it. B's room page now says they can't ask again.
8. As a third member, open `/inquiries/<id>` for one of these: "This inquiry isn't available".
9. As A, pause the listing: B's Sent list shows "Listing no longer available" with the status; A can decline but not accept a pending inquiry.
10. Repeat 4–5 at a phone width.

## 14. Confirmation that Phases 0–8 still work

- `npm test`: all 566 earlier tests still pass alongside the 39 new ones (605 / 605). That includes the Phase 6 listing tests (content rules) and the Phase 7 / 8 discovery and matching tests.
- Full e2e: **60 / 60**, including every earlier spec (auth, profile, lifestyle, housing, listings, discovery, matching) on desktop and mobile.
- Phase 8 code paths (likes, matches, compatibility, unmatch) weren't modified. The only behaviour changes to earlier pages are deliberate and listed in section 4: the room page gains the inquiry panel; the Matches "Room inquiries" sample tab now links to the real pages; Home's sample next step and some "sample data" copy changed.

## 15. Phase 10 readiness

Phase 10 is not started. Notes for it:

- **Where chat may hook in:** an ACCEPTED inquiry is the natural point to offer a conversation between the sender and the listing's owner. That should be a **separate, explicit step** (D102 says accepting creates nothing), keyed by the inquiry id, with participants read from `listing_inquiries.requester_user_id` and `listings.owner_user_id`, never from the client.
- **Matches** are the other entry point (Phase 8). Conversations should record which one they came from.
- **Membership checks** for conversations can follow the same pattern: scope every query to participants, uniform 404.
- When a listing becomes inactive or an inquiry is declined, withdrawn or closed, decide whether an existing conversation stays readable (KB §16: preserve history).
- **Notifications (Phase 11):** the events are already logged (`inquiry.created`, `inquiry.accept`, …) and are the obvious triggers.
- **Blocking (Phase 13)** must be added to `createInquiry`, the lists and `getInquiry`, as for discovery and matching.
