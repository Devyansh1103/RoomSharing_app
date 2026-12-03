# Listings API (Phase 6)

The [Phase 2 conventions](../phase-2/api.md#conventions) apply:

- JSON bodies (≤ 32 KiB);
- the `{ error: { code, message, fieldErrors? } }` envelope;
- Origin checks on every write;
- `no-store` caching;
- 503 on a database outage.

**Every endpoint requires a signed-in session.** The owner is always the session user. **No endpoint accepts an owner or user id**; unknown body keys (for example `ownerUserId`, `status`, `genderPreference`) are rejected with 400. A listing that isn't yours, or doesn't exist, is **404** for every method, so ids can't be probed.

| Endpoint                                 | Method | Purpose                                                                  |
| ---------------------------------------- | ------ | ------------------------------------------------------------------------ |
| `/api/listings`                          | POST   | Create a draft (requires a profile)                                      |
| `/api/listings/me`                       | GET    | My listings: summaries, counts per status, cursor pages                  |
| `/api/listings/:id`                      | GET    | Owner: full view. Others: public view of an **active** listing, else 404 |
| `/api/listings/:id`                      | PATCH  | Partial, versioned update by the owner                                   |
| `/api/listings/:id`                      | DELETE | Delete a draft that was never submitted (D62)                            |
| `/api/listings/:id/submit`               | POST   | Draft → pending review. Body `{ "confirmAuthority": true }`              |
| `/api/listings/:id/withdraw`             | POST   | Pending review → draft                                                   |
| `/api/listings/:id/pause`                | POST   | Active → paused                                                          |
| `/api/listings/:id/resume`               | POST   | Paused → active                                                          |
| `/api/listings/:id/archive`              | POST   | Any state except archived → archived                                     |
| `/api/listings/:id/restore`              | POST   | Archived or rejected → draft                                             |
| `/api/listings/:id/confirm-availability` | POST   | Active/paused: stamp "availability confirmed"                            |
| `/api/listings/:id/photos?category=`     | POST   | Upload one photo (raw bytes, not multipart)                              |
| `/api/listings/:id/photos`               | PATCH  | Reorder: `{ "order": [photoId, …] }`, first = cover                      |
| `/api/listings/:id/photos/:photoId`      | PATCH  | Change category: `{ "category": "KITCHEN" }`                             |
| `/api/listings/:id/photos/:photoId`      | DELETE | Remove a photo (bytes deleted too)                                       |
| `/api/listing-photos/:photoId`           | GET    | Image bytes after an access check                                        |

There is **no moderation endpoint** (D68). Approve/reject are server functions only, plus a development script.

## Bodies

```jsonc
// POST /api/listings — only listingType is required; any other detail may be sent too.
{ "details": { "listingType": "PRIVATE_ROOM", "title": "Sunny room in a quiet flat" } }

// PATCH /api/listings/:id — only what changed; `null` clears an optional value.
{
  "version": 3,
  "details": { "rentMinor": 1900000, "maintenance": "SEPARATE", "maintenanceMinor": 150000 },
  "acknowledgeReview": true   // required when the listing is ACTIVE or PAUSED (D59)
}
```

Money is integer **paise**, whole rupees only. Dates are `YYYY-MM-DD` in India time. The full list of detail keys and values is in the [data dictionary](data-dictionary.md).

## Responses

- **Owner view** (`{ "listing": OwnerListing }` from create, update, lifecycle and photo endpoints; `{ "view": "owner", "listing": … }` from GET): `id`, `status`, `version`, `currency`, `details` (every key, `null` when unanswered), `photos` (`id`, `url`, `category`, `position`, `width`, `height`, `moderationStatus`), `rejectionReason`, `actions` (allowed lifecycle actions), `editable`, `deletable`, `submissionProblems` (key → message), `providerName`, timestamps.
- **Public view** (`{ "view": "public", "listing": PublicListing }`): title, description, type, area (locality, city, state label, landmark), rent with basis, charges, space, amenities, "good fit for", house rules, availability, **approved** photos, provider display name (null when their profile is Hidden) and self-declared role, the date availability was last confirmed. **Never**: owner/user id, profile private fields, lifestyle answers, status, version, review notes, timestamps of the lifecycle, storage keys.
- **`GET /api/listings/me`** → `{ "listings": ListingSummary[], "counts": { "DRAFT": 2, … }, "nextCursor": string | null }`. 20 per page, most recently changed first. `?status=ACTIVE` filters; `?cursor=` continues.
- **Photo upload** → 201 `{ "listing": OwnerListing, "photoId": "…" }`.

## Errors

| Status          | Code                                                             | When                                                                                                  |
| --------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 400             | `VALIDATION_ERROR`                                               | Invalid or unknown fields (`fieldErrors` keyed by detail name), contradictory values, bad photo order |
| 401             | `UNAUTHENTICATED`                                                | No session                                                                                            |
| 403             | `FORBIDDEN_ORIGIN`                                               | Write from another origin                                                                             |
| 404             | `LISTING_NOT_FOUND` / `PROFILE_NOT_FOUND` / `NOT_FOUND`          | Not yours or doesn't exist / no profile yet / photo                                                   |
| 409             | `LISTING_VERSION_CONFLICT`                                       | Stale `version` (body includes the current `listing`)                                                 |
| 409             | `LISTING_REVIEW_ACK_REQUIRED`                                    | Editing a live listing without `acknowledgeReview`                                                    |
| 409             | `LISTING_NOT_EDITABLE`                                           | Pending review or archived; or removing the last photo of a live listing                              |
| 409             | `LISTING_INVALID_TRANSITION`                                     | Action not allowed from the current status                                                            |
| 409             | `LISTING_NOT_DELETABLE`                                          | Delete of anything but a never-submitted draft                                                        |
| 409             | `LISTING_LIMIT_REACHED` / `PHOTO_LIMIT_REACHED`                  | 10 open listings / 12 photos                                                                          |
| 413 / 415 / 422 | `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` / `INVALID_IMAGE` | Photo > 8 MB / not JPEG, PNG or WebP (checked from the bytes) / unreadable, too small or too narrow   |
| 422             | `LISTING_INCOMPLETE`                                             | Submit (or live edit) with required details missing (`fieldErrors`)                                   |
| 429             | `RATE_LIMITED`                                                   | 10 creations, 10 submissions or 60 photo uploads per user per hour                                    |

409 bodies other than photo errors carry the current `listing`, so the client can catch up without another request.

## Photo bytes

`GET /api/listing-photos/:photoId` serves the image to its owner always, and to other signed-in members only when the photo is **approved** and the listing is **active** on an active account; otherwise 404. Headers: `Cache-Control: private, max-age=300`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-origin`. Uploads are re-encoded to WebP without metadata; storage keys are random (`listing-photos/<32 hex>.webp`) and never returned.
