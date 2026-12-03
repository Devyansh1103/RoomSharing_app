# Phase 9: listing inquiries API

All endpoints:

- **require a signed-in session**: 401 `UNAUTHENTICATED` otherwise, never a redirect;
- answer JSON with the usual error envelope `{ error: { code, message, fieldErrors? } }`;
- on writes (`POST`), also need a **same-origin** request (403 `FORBIDDEN_ORIGIN`), and a JSON body where there is one (415 otherwise).

Database outages return 503 `SERVICE_UNAVAILABLE`, and the request can be retried.

Code lives here:

- route handlers: `src/app/api/listings/[listingId]/inquiries/route.ts` and `src/app/api/inquiries/**`;
- service: `src/server/inquiries/service.ts` (create, reads, status changes) and `http.ts` (errors, rate limits);
- `src/lib/inquiries/`: the lifecycle table and status copy (`lifecycle.ts`), message rules (`validation.ts`), response types (`types.ts`). Pure; shared by server and UI.

**Who is who.** The **sender** is the signed-in user who created the inquiry. The **owner** is the owner of the inquiry's listing, read from `listings.owner_user_id` on every request. No endpoint accepts an owner or recipient id.

**Membership.** Every read and change checks, inside the query, that the viewer is the sender or the listing's owner. Any of these gets the same **404 `INQUIRY_NOT_FOUND`** ("This inquiry isn't available."):

- an inquiry you didn't send, about a listing you don't own;
- one that doesn't exist;
- an id that isn't a UUID.

So ids can't be probed. A participant who tries the **other side's** action gets **403 `INQUIRY_ACTION_FORBIDDEN`**: they already know the inquiry exists.

**Rate limits**, per user, in memory as in earlier phases:

| Limit                                                               | Over the limit                          |
| ------------------------------------------------------------------- | --------------------------------------- |
| 10 sends per hour                                                   | 429 `RATE_LIMITED` with `Retry-After`   |
| **20 new inquiries per rolling 24 hours** (counted in the database) | 429 `RATE_LIMITED`, `Retry-After: 3600` |
| 200 status changes per hour                                         | 429                                     |
| 600 reads per hour (sent, received, detail)                         | 429                                     |

## The inquiry object

Both sides get the same base fields. `role` says which side the viewer is on.

```json
{
  "id": "…",
  "role": "requester",
  "status": "PENDING",
  "message": "Hi! I work nearby and would like to move in next month.",
  "createdAt": "2026-12-03T10:15:00.000Z",
  "viewedAt": null,
  "respondedAt": null,
  "withdrawnAt": null,
  "closedAt": null,
  "actions": ["withdraw"],
  "listing": {
    "id": "…",
    "title": "Balcony room in Indiranagar",
    "typeLabel": "Private room",
    "locality": "Indiranagar",
    "city": "Bengaluru",
    "rent": { "amountMinor": 1800000, "currency": "INR", "basisLabel": "per person / month" },
    "coverPhoto": {
      "url": "/api/listing-photos/…",
      "alt": "Bedroom photo of this private room listing"
    },
    "providerName": "Hema",
    "active": true,
    "statusLabel": null
  }
}
```

- `actions` are what the viewer may do **now**. The server decides them from the lifecycle; the UI only shows them.
- **Sender (`role: "requester"`):** `listing` is the listing's public view, area level only, approved photos only. It is **`null` once the listing isn't public** (paused, archived, under review, rejected, or the owner's account isn't active). The inquiry itself stays.
- **Owner (`role: "owner"`):** `listing` is always their own listing, with `active: false` and a `statusLabel` such as `"Paused"` when it isn't public. `providerName` is null. There is also `requester`:

```json
"requester": {
  "available": true,
  "profile": {
    "id": "…",
    "displayName": "Ravi",
    "occupationCategory": "WORKING_PROFESSIONAL",
    "occupationTitle": "Nurse",
    "bio": "…",
    "prompts": [],
    "interests": [{ "…": "…" }],
    "photo": null,
    "lifestyleTags": [],
    "housing": null,
    "detailsRestricted": false
  }
}
```

- `profile` is the sender's **discovery-level public profile** (`buildPublicProfile`, D32). A Limited profile shows no bio, prompts or details. `id` is the public profile id used across discovery, not the account id.
- `{ "available": false, "profile": null }` when the sender hid their profile, deleted it, or their account isn't active.
- When the sender's account isn't active, `message` is `null` too.
- **Never returned to either side:** emails, phone numbers, account (user) ids, exact addresses, private answers, importance, moderation or verification data.

## `POST /api/listings/:listingId/inquiries`

Send an inquiry about an active listing.

```json
{ "message": "Hi! I work nearby and would like to move in next month." }
```

- `message` is optional (`{}`, `null` and blank all mean "no message"). It is trimmed and normalised, at most **500** characters, and must pass the content rules: no phone numbers, emails, links or messenger names; no religion, caste or community preferences; no profanity; no all-caps.
- **Any other field is rejected** (400), including `ownerUserId`, `recipientUserId` and `status`.

**201** with `{ "inquiry": { …the sender's view… } }`.

| Status | Code                         | When                                                                                                                     |
| ------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR`           | Message too long, breaks a content rule, not text, or an extra field. `fieldErrors.message` says why                     |
| 404    | `PROFILE_NOT_FOUND`          | You have no profile                                                                                                      |
| 422    | `PROFILE_HIDDEN`             | Your profile is Hidden, so the provider couldn't see who's asking (D105)                                                 |
| 404    | `LISTING_NOT_FOUND`          | The listing doesn't exist, isn't active, its owner's account isn't active, or the id is malformed. Same response for all |
| 422    | `CANNOT_INQUIRE_OWN_LISTING` | It's your own listing                                                                                                    |
| 409    | `INQUIRY_EXISTS`             | You already have an active inquiry about it. The body also has `inquiryId` (yours)                                       |
| 409    | `INQUIRY_NOT_ALLOWED`        | The owner declined your earlier inquiry about it, or you've sent 3 about it already (D104)                               |
| 429    | `RATE_LIMITED`               | Hourly or daily limit                                                                                                    |

```json
{
  "error": {
    "code": "INQUIRY_EXISTS",
    "message": "You've already asked about this room. You can follow it in Sent inquiries."
  },
  "inquiryId": "…"
}
```

**Re-inquiry policy (D104).** One active (PENDING, VIEWED or ACCEPTED) inquiry per person per listing. After a withdraw or close, you may ask again, up to **3 inquiries per listing in total**. After a **decline**, you can't ask about that listing again.

## `GET /api/inquiries/sent?cursor=&limit=`

Inquiries you sent, newest first.

```json
{ "inquiries": [{ "role": "requester", "…": "…" }], "nextCursor": "…" }
```

## `GET /api/inquiries/received?cursor=&limit=`

Inquiries about your own listings (any status), newest first. Each has `role: "owner"` and `requester`.

For both lists:

| Parameter | Rule                                                                           |
| --------- | ------------------------------------------------------------------------------ |
| `limit`   | 1–50, default 20. Anything else → 400 `VALIDATION_ERROR`                       |
| `cursor`  | Opaque, from `nextCursor`. A tampered cursor, or one from the other list → 400 |

Two database round trips per page, whatever its size (Prisma loads the listings, photos and profiles for the whole page in batched queries). No per-row queries.

## `GET /api/inquiries/:inquiryId`

`{ "inquiry": { … } }` from your side. 404 `INQUIRY_NOT_FOUND` as described above. **Reading never changes the status.**

## Status changes

`POST /api/inquiries/:inquiryId/{view,accept,decline,withdraw,close}`. No body.

```json
{ "inquiryId": "…", "status": "ACCEPTED", "changed": true }
```

| Endpoint    | Who    | From            | To        | Notes                                                                                       |
| ----------- | ------ | --------------- | --------- | ------------------------------------------------------------------------------------------- |
| `/view`     | owner  | PENDING         | VIEWED    | The owner's inquiry page calls it when opened. A no-op once the inquiry has moved on        |
| `/accept`   | owner  | PENDING, VIEWED | ACCEPTED  | The listing must still be active and the sender's account active. Sets `viewed_at` if unset |
| `/decline`  | owner  | PENDING, VIEWED | DECLINED  | Final. The sender can't ask about this listing again                                        |
| `/withdraw` | sender | PENDING, VIEWED | WITHDRAWN | Final for this inquiry                                                                      |
| `/close`    | owner  | ACCEPTED        | CLOSED    | Final                                                                                       |

- **Idempotent:** repeating an action that already happened returns `changed: false`.
- **Accepting is not** a reservation, booking, tenant selection, lease, payment or roommate match. It shares no contact details and creates **no match, like, saved listing or conversation** (D102).
- Nobody is notified by email, push or SMS (notifications are Phase 11).

| Status | Code                         | When                                                                                                                                                                |
| ------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 404    | `INQUIRY_NOT_FOUND`          | Not your inquiry, unknown, or malformed id                                                                                                                          |
| 403    | `INQUIRY_ACTION_FORBIDDEN`   | You're the other side (e.g. the sender trying to accept, or the owner trying to withdraw)                                                                           |
| 409    | `INQUIRY_INVALID_TRANSITION` | The lifecycle doesn't allow it from the current status; or accepting while the listing isn't active or the sender's account isn't; or it changed at the same moment |
