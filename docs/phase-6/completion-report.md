# Phase 6: Listing management — completion report

Date: 2026-12-03 · **Phase 7 (discovery) has not been started.**

Companion documents:

- [Data dictionary](data-dictionary.md)
- [API](api.md)
- [Database](database.md)
- [Decision log](../decision-log.md), D55–D71

## 1. Repository audit findings

| Area             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| State            | Phases 0–5 committed (`3116c82`). Baseline before any change: `typecheck` and `lint` clean, `npm test` 16 files / 326 tests passing (129 unit, 197 integration).                                                                                                                                                                                                                                                                                                                             |
| Requirements     | **PRD §8.7:** room type, rent per person or total, deposit, maintenance, utilities, furnishing, availability, occupancy, house rules, photos, provider role. **KB §8:** charges listed separately; availability time-stamped and reconfirmed; exact address shared later; role stated honestly. **KB §12:** draft → pending → active → paused/rejected/archived. **TRD §5:** `Listing.ownerUserId`. **PRD §8.3 / D9 / D52:** no gender (or other identity) preferences without legal review. |
| Listing data     | None stored. Phase 1 had a demo "My listings" page fed by `demoOwnListings`, with disabled "later phase" actions and a lower-case demo `ListingStatus`. Discovery's demo listings (Phase 7 scope) are separate.                                                                                                                                                                                                                                                                              |
| Reusable         | Session guard and API helpers, version compare-and-swap, catalog → Zod → generated CHECK pattern, `PhotoStorage` (database driver) + `processProfileImage`, photo moderation status (D34), market config, region list and `localityKey`, amenity catalog, Phase 1 UI primitives, the housing section-flow layout.                                                                                                                                                                            |
| Gaps / conflicts | **No moderation tool** (admin is Phase 15): approval can't happen in-app (D68). **No geocoding** (TRD §16): no address or coordinates (D56). **Shared amenity catalog** lacked a geyser and contained the preference-only "Pets allowed" (D63). **The image pipeline** was profile-specific. **TRD/KB are PDFs:** decisions go to the decision log.                                                                                                                                          |

## 2. Existing functionality reused

- **Auth and HTTP:** `apiRoute`, `requireApiUser` (+ `finalize`), `checkSameOrigin`, `readJsonBody`, `readUpload`, the error envelope, `limiters`.
- **Data patterns:** version compare-and-swap, generated CHECK constraints, money in paise, IST calendar dates (`todayInMarket`/`addDays`), market config, the region list and `localityKey` from Phase 5, Phase 5 validation helpers (`placeName`, `citySchema`, `moneySchema`, `isoDate`, now exported), the shared amenity and stay-length vocabularies.
- **Media:** `PhotoStorage` and its delete-trigger function; the image processor was generalized to `processImage(input, rules)` (`processProfileImage` keeps its behaviour); storage keys now allow a `listing-photos/` prefix; `checkPhotoFile` accepts limits.
- **UI:** `PageContainer`/`PageHeader`, Tabs, DropdownMenu, Modal, RadioGroup, Checkbox, Select, Input, Textarea, Field, Meter, Badge, Card, EmptyState, Toast, `FormAlert`, `Spinner`, `useUnsavedChangesWarning`, `MoneyInput`, the API client, `ListingStatusBadge` (now on real statuses), the housing flow's section-nav layout.

## 3. Features implemented

- **Create** a draft by choosing the type (private room, shared room, entire flat/house). A profile is required.
- **Edit** in 8 sections plus review: Basics, Location (area only), Rent and charges, Rooms and occupancy, Amenities, House rules, Availability, Photos. Only changed fields are saved; an unsaved-changes warning; conflict handling with "Load latest version".
- **Validation** on the client and the server with the same schemas: types, ranges, whole-rupee money, contradictions (rooms > bedrooms, occupants over capacity, maintenance amount without "charged separately", …) on every save; completeness on submit; content rules for title/description (contact details, discriminatory phrasing, profanity, all-caps — D61).
- **Photos:** multi-file upload with per-file progress, client pre-checks, category per photo, reorder, cover (first photo), replace, remove with confirmation, server re-encoding without metadata, per-photo moderation status.
- **Review and submit:** a checklist of what's missing with "Fix" links, a preview built by the public-view rule, submission with an authority confirmation (D65).
- **Lifecycle:** submit, withdraw, pause, resume, archive, restore, confirm availability, delete never-submitted drafts. Editing a live listing asks first and sends it back for review (D59).
- **My listings:** real data, status filters with counts, cover photo, rent, place, last update, photo count, rejection reason, per-listing actions, "show more" pagination, the open-listing limit.
- **Management page:** status meaning and next step, rejection reason, what's still to do, actions, a "private to you" timeline, and the members' preview.

## 4. Frontend routes and components

| Route                        | Component                                                        | Notes                                                                              |
| ---------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `/listings`                  | `features/listings/my-listings.tsx` (rewritten)                  | Server page loads `listOwnerListings`; demo data and "later phase" notices removed |
| `/listings/new`              | `create-listing.tsx`                                             | Redirects to `/profile/setup` without a profile                                    |
| `/listings/[listingId]/edit` | `listing-editor.tsx`, `listing-fields.tsx`, `listing-photos.tsx` | 404 for non-owners; redirects to the management page when not editable             |
| `/listings/[listingId]`      | `listing-management.tsx`                                         | Owner only (D71); 404 for everyone else                                            |

Shared: `listing-actions.tsx` (lifecycle commands, confirmations, authority checkbox), `public-listing-view.tsx` (renders a `PublicListing`; reusable by discovery), `listing-image.tsx`.

Modified: `components/product/details.tsx` (`ListingStatusBadge` uses real statuses), `features/auth/api-client.ts` (error body kept; `uploadFile` with progress via XHR), `features/profile/components/photo-picker.tsx` (`checkPhotoFile` limits parameter). Removed: `demoOwnListings`, the `OwnListing` demo type and `listingStatusMeta`, which only the old page used.

## 5. Backend endpoints

17 endpoints under `/api/listings` and `/api/listing-photos`; see [api.md](api.md). Code: `src/server/listings/` (`service.ts`, `photos.ts`, `moderation.ts`, `http.ts`), `src/lib/listings/` (`catalog.ts`, `validation.ts`, `values.ts`, `types.ts`). New error codes in `src/lib/auth/types.ts`; three limiters in `src/server/auth/rate-limit.ts`.

## 6. Database models and migrations

Migration `20261206000000_listings`: `listings`, `listing_amenities`, `listing_rules`, `listing_photos`, `listing_status_changes`; enums `ListingStatus`, `ListingActor`; 54 generated CHECK constraints; a media-cleanup trigger; `GEYSER` added to the housing amenity CHECK. Reversible — the rollback SQL in [database.md](database.md) was run on a throwaway database (migrate → seed a listing with a photo → rollback: tables and photo bytes gone → re-migrate: succeeds).

## 7. Listing lifecycle and status transitions

```
            submit                 approve (moderator)
  DRAFT ───────────▶ PENDING_REVIEW ─────────────▶ ACTIVE ◀──resume── PAUSED
    ▲  ◀──withdraw──┘      │ reject                 │ pause ──────────▲
    │                      ▼                        │ edit (ack) → PENDING_REVIEW
    │◀──edit / restore── REJECTED ◀──── reject ─────┘ (also from PAUSED)
    │◀──restore── ARCHIVED ◀── archive (from any other state)
```

- Owner actions are server-side, conditional on the current status, and logged in `listing_status_changes` (D58, D69). Invalid or stale requests get 409 with the current listing.
- **Visible to members only while ACTIVE** and the owner's account is active.
- Submitting needs every required detail and at least one photo; the database enforces completeness for pending, active and paused listings.
- **Moderation (approve/reject) has no endpoint** (D68). In development and tests, `node scripts/dev-moderate-listing.mjs <id> approve|reject "reason"` applies the same guarded transitions; it refuses `NODE_ENV=production` and non-local databases.

## 8. Image storage

- Upload: raw bytes (`POST`, no multipart), type checked from the bytes, max 8 MB, at least 320 px, aspect ratio ≤ 3:1.
- Processing: re-encoded to WebP, at most 1600 px, **all metadata (EXIF/GPS) removed** (tested).
- Storage: the existing `PhotoStorage` database driver (`media_objects`) under a random key `listing-photos/<32 hex>.webp`, validated against a strict pattern (no path traversal). Keys are never returned.
- Access: `GET /api/listing-photos/:id` for the owner, or for others only if approved and the listing is active; sandboxing headers.
- Cleanup: a trigger deletes the bytes when a photo row is deleted, including cascades from listing or account deletion (tested).
- No paid provider; moving to object storage is a driver change (TRD §16).

## 9. Security and privacy

- **Ownership from the session only;** strict schemas reject `ownerUserId`, `status` and any unknown key; non-owners get 404 on every route and page (IDOR tests for read, edit, actions, delete and photos).
- **One public-view rule** (D60): no owner id, account data, lifecycle internals, review notes, storage keys or lifestyle answers (tested by key whitelist and string search). Provider name hidden when the profile is Hidden (D67).
- **No address or coordinates collected** (D56); localities reject house numbers and PIN codes (Phase 5 rule).
- No gender, religion, caste, diet or marital-status fields (D70, guarded by a unit test); discriminatory phrasing rejected in text (D61); contact details rejected (anti-scam).
- Origin checks on writes; rate limits and open-listing/photo caps (D66); row locks for photo changes; compare-and-swap on edits.

## 10. Tests executed and actual results

Environment: Windows 11, Node 22.18.0, PostgreSQL 18.7 (embedded), Microsoft Edge. Run on 2026-12-03 against the final code; results copied from the logs.

| Command                    | Result                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`        | **Pass**                                                                                                |
| `npm run lint`             | **Pass**, no warnings (one unused import in the SQL generator was flagged on the first run and removed) |
| `npm run format:check`     | **Pass**                                                                                                |
| `npm run test:unit`        | **9 files, 186 tests passed** (129 earlier + 57 new)                                                    |
| `npm run test:integration` | **9 files, 254 tests passed** (197 earlier + 57 new), all five migrations                               |
| `npm run build`            | **Pass**; `/api/listings*` dynamic; the four listing pages partial prerender                            |
| `npm run test:e2e`         | **46 tests passed** (40 earlier + 6 new, desktop and mobile projects)                                   |
| `npm audit`                | 0 vulnerabilities                                                                                       |
| Rollback                   | Verified on a throwaway database (section 6)                                                            |
| Visual check               | Editor (photos, review), management page at 1440 px and 375 px reviewed                                 |

A `pg` "client.query() while already executing" deprecation warning appears in the integration logs; it also appears when only the Phase 3 profile tests run, so it predates this phase.

**Defects found by the new tests and fixed:** the photo picker emptied its file list before reading it (no upload happened); the section nav's screen-reader labels overflowed the page at 320 px; a Zod intersection silently stripped unknown fields (now strict); photo reordering hit the position CHECK (relaxed to ≥ 0, cap enforced under a lock).

**Coverage:**

- **Integration (57):** session and profile prerequisites; draft owned by the session user; forged owner/status rejected; 26 invalid payloads; limits and rate limit; ownership/IDOR on every operation; `/me` pagination and counts; partial versioned edits and conflicts; type change clears fields; incomplete submit and missing authority; the full lifecycle with history; withdraw; live edit with acknowledgement; rejection flow; delete rules; suspended owner; public view whitelist and leak checks (including lifestyle); hidden-profile provider; EXIF/GPS stripped and WebP output; invalid uploads; reorder/category/remove; 12-photo cap; approved-only public photos; last photo of a live listing; **24 direct-SQL statements rejected by constraints**; account deletion cascades to photos and bytes.
- **Unit (57):** lifecycle table, no identity fields, schemas, consistency rules, submission rules, content rules, public view.
- **E2e (6):** profile prerequisite; full owner flow by UI (create, validation errors shown, save, all sections, two uploads, cover change, checklist, authority confirmation, dev approval, pause, resume, confirm availability, archive, restore, dashboard filters); live edit acknowledgement; delete from the dashboard; another member gets 404 on pages and API and sees only the public view; no horizontal overflow at 320/375 px on dashboard, management and five editor sections.

## 11. Known limitations

- **No moderator yet:** in a real deployment, submitted listings stay pending until the admin phase (or until someone runs the dev script against a local database). Decide before launch.
- **Members can't open listings in the UI yet** (D71); the public API view exists for discovery.
- **Content checks are pattern-based** (D61) and will miss things or occasionally over-match; moderation is the real control.
- **Availability reminders** are not sent (notifications are Phase 11); the owner confirms manually and the date is shown.
- **Status history** is recorded but not shown to anyone.
- Photo replacement is three requests (upload, reorder, remove); if the last one fails, both photos remain and the owner can remove one.
- Rate limits are in memory (single instance), as in Phase 2.
- Only Edge was tested; no screen-reader pass.

## 12. Unresolved decisions

- **Moderation before the admin phase** (D68): who approves listings, and how.
- **Gender and other household preferences** (D70, legal review).
- **Studio / PG types** (D57) and multi-unit listings.
- **Retention** for archived and rejected listings and their photos (KB §15; D62 assumes keep).
- **Object storage provider** for photos (TRD §16) and **geocoding** (D56).
- Confirmation of D55–D71.

## 13. Manual setup

No new environment variables or dependencies. After pulling:

```bash
npm install                 # regenerates the Prisma client
npm run db:dev              # local PostgreSQL (separate terminal)
npm run db:migrate          # applies 20261206000000_listings
npm run dev
```

## 14. Testing listing creation and management by hand

1. Sign up and create a profile (`/profile/setup`).
2. **My listings → Create listing**, choose **Private room**, **Create draft**.
3. **Basics:** pick your role, enter a title containing a phone number and **Save draft** — the error appears under the title. Fix it and save.
4. Fill **Location**, **Rent and charges** (try "Charged separately" maintenance without an amount), **Rooms and occupancy** (try more rooms available than bedrooms), **Amenities**, **House rules**, **Availability**. Save; each contradiction is pointed out.
5. **Photos:** add two or three images (watch the progress), change a category, make the second one the cover, move one, replace and remove one.
6. **Review and submit:** check the list, look at the preview, **Submit for review**, tick the confirmation. You land on the management page: _Pending review_, no editing.
7. Approve it locally: `node scripts/dev-moderate-listing.mjs <listing id from the URL> approve`. Reload: _Active_, photos approved.
8. **Pause**, **Resume**, **Confirm it's still available**. Then **Edit listing**, change the title, **Save changes** — confirm, and it's back to _Pending review_.
9. Reject it: `node scripts/dev-moderate-listing.mjs <id> reject "Photos are unclear"`. The reason shows on the management page and dashboard; edit and save → _Draft_.
10. **Archive**, then **Move back to drafts**. Create a second draft and **Delete draft** from the dashboard's **More** menu.
11. As a second user, open `/listings/<id>` (404) and `GET /api/listings/<id>` (404 unless active; then only the public view).

## 15. Phase 7 readiness (discovery)

**Phase 7 can begin once the product owner confirms it** — Phase 6 is complete and verified. Discovery can build on:

- active listings (`status = 'ACTIVE'`, owner active) with the `(status, region, city)` index and `locality_key`;
- `buildPublicListing` / `PublicListingView` for cards and detail pages, and `GET /api/listing-photos/:id` for approved photos;
- listing types, amenities and stay lengths that share codes with Phase 5 housing preferences;
- rent with basis and occupancy for budget comparisons.

Before Phase 7:

1. Confirm D55–D71, and decide how listings get approved before the admin phase (D68) — otherwise discovery has nothing real to show.
2. Decide whether discovery replaces the Phase 1 sample rooms entirely.

**Phase 7 has not been started.**
