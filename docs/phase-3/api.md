# Profile API reference (Phase 3)

All conventions from the [Phase 2 API reference](../phase-2/api.md#conventions) apply:

- JSON bodies.
- The `{ error: { code, message, fieldErrors? } }` envelope.
- `Cache-Control: no-store`.
- 503 when the database is down.
- Origin (CSRF) check on every state-changing request.
- Sliding session renewal via `auth.finalize`.

**Every endpoint below requires a signed-in session** (401 `UNAUTHENTICATED` otherwise). **No endpoint accepts a user id or profile id as proof of ownership.** Every write targets the profile that belongs to the session's user, a rule enforced in [`src/server/profile/service.ts`](../../src/server/profile/service.ts).

| Endpoint                       | Method | Purpose                                            |
| ------------------------------ | ------ | -------------------------------------------------- |
| `/api/interests`               | GET    | Active interest catalog                            |
| `/api/profile`                 | POST   | Create my profile                                  |
| `/api/profile/me`              | GET    | My profile (owner view)                            |
| `/api/profile/me`              | PATCH  | Partial update, including interests and visibility |
| `/api/profile/me/preview`      | GET    | How other members currently see my profile         |
| `/api/profile/me/photo`        | PUT    | Upload or replace my main photo                    |
| `/api/profile/me/photo`        | DELETE | Remove my main photo                               |
| `/api/profiles/:profileId`     | GET    | Another member's public profile                    |
| `/api/profile-photos/:photoId` | GET    | Image bytes, access-checked                        |

Not added, to avoid duplicate endpoints: `PATCH /api/profile/me/interests` and `PATCH /api/profile/me/visibility`. Send `interests` or `visibility` to `PATCH /api/profile/me` instead.

## Response shapes

Three separate types, defined in [`src/lib/profile/types.ts`](../../src/lib/profile/types.ts). None of them contains the email, account id, account status, password or session data.

**OwnerProfile** (`GET/PATCH /api/profile/me`, `POST /api/profile`):

```json
{
  "id": "6b1f…",
  "displayName": "Kabir",
  "occupationCategory": "WORKING_PROFESSIONAL",
  "occupationTitle": "Data analyst",
  "bio": "Early riser, keeps the kitchen tidy.",
  "prompts": [{ "key": "enjoy", "question": "What do you enjoy doing?", "answer": "Treks." }],
  "interests": [{ "slug": "badminton", "label": "Badminton", "category": "SPORTS" }],
  "photo": {
    "id": "9c…",
    "url": "/api/profile-photos/9c…",
    "width": 1024,
    "height": 768,
    "moderationStatus": "PENDING"
  },
  "visibility": "DISCOVERABLE",
  "version": 3,
  "completion": {
    "items": [{ "id": "basics", "label": "Add your name and what you do", "done": true }],
    "done": 5,
    "total": 5,
    "percent": 100
  },
  "createdAt": "2026-12-03T10:00:00.000Z",
  "updatedAt": "2026-12-03T10:05:00.000Z"
}
```

**PublicProfile** (`GET /api/profiles/:id`, and inside the preview):

```json
{
  "id": "6b1f…",
  "displayName": "Kabir",
  "occupationCategory": "WORKING_PROFESSIONAL",
  "occupationTitle": "Data analyst",
  "bio": "Early riser…",
  "prompts": [{ "key": "enjoy", "question": "What do you enjoy doing?", "answer": "Treks." }],
  "interests": [{ "slug": "badminton", "label": "Badminton", "category": "SPORTS" }],
  "photo": { "url": "/api/profile-photos/9c…", "width": 1024, "height": 768 },
  "detailsRestricted": false
}
```

For a **Limited** profile:

- `occupationTitle` and `bio` are `null`;
- `prompts` is `[]`;
- `detailsRestricted` is `true`.

`photo` is `null` unless the photo is **approved**.

**ProfilePreview** (`GET /api/profile/me/preview`): `{ "preview": { "visibility": "LIMITED", "asSeenByMembers": PublicProfile | null, "photoNotice": "none" | "visible" | "pending-review" | "rejected" } }`. `asSeenByMembers` is `null` when the profile is Hidden.

## Field rules (create and update)

| Field                | Rule                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `displayName`        | **Required on create.** Trimmed, with whitespace collapsed. 1–40 characters, at least one letter, no control characters.                                           |
| `occupationCategory` | **Required on create.** `STUDENT` · `WORKING_PROFESSIONAL` · `RELOCATING` · `OTHER`.                                                                               |
| `occupationTitle`    | Optional, ≤ 60 characters. `""`, whitespace or `null` clears it.                                                                                                   |
| `bio`                | Optional, ≤ 500 characters. Line breaks are kept and normalized; other control characters are removed. `""`/`null` clears it.                                      |
| `prompts`            | Optional object keyed by `enjoy`, `ideal_home` or `looking_for`. Each answer is ≤ 300 characters; `null`/`""` deletes it. Unknown keys → 400.                      |
| `interests`          | Optional array of slugs, ≤ 12, no duplicates (→ 400). Unknown or retired slugs → 400 with `fieldErrors.interests`. On PATCH, the array **replaces** the whole set. |
| `visibility`         | `DISCOVERABLE` · `LIMITED` · `HIDDEN`. Default on create: `LIMITED`.                                                                                               |
| `version`            | **Required on PATCH**: the `version` from the last read.                                                                                                           |

Unknown fields, such as `id`, `userId` or a client-sent `version` on create, are ignored.

---

## `POST /api/profile`

| Status                 | Meaning                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------- |
| **201**                | `{ profile: OwnerProfile }`                                                         |
| 400 `VALIDATION_ERROR` | `fieldErrors` per field                                                             |
| 409 `PROFILE_EXISTS`   | One profile per account. Enforced by a unique index, so concurrent creates are safe |
| 401 / 403 / 415 / 503  | Auth, cross-site, non-JSON, outage                                                  |

## `GET /api/profile/me`

**200** `{ profile }` · **404 `PROFILE_NOT_FOUND`** when no profile exists yet.

## `PATCH /api/profile/me`

Partial update: omitted fields keep their stored values. It increments `version`.

| Status                         | Meaning                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| **200**                        | `{ profile: OwnerProfile }`                                                                                               |
| 400 `VALIDATION_ERROR`         | Invalid field, missing `version`, or nothing to update. **Nothing is saved.**                                             |
| 404 `PROFILE_NOT_FOUND`        | Create the profile first                                                                                                  |
| 409 `PROFILE_VERSION_CONFLICT` | `version` is stale (the profile changed in another tab or device). The body also contains `profile`: the current version. |

```json
{
  "error": {
    "code": "PROFILE_VERSION_CONFLICT",
    "message": "Your profile was changed somewhere else (another tab or device). Review the latest version and try again."
  },
  "profile": { "...": "current OwnerProfile" }
}
```

## `GET /api/profile/me/preview`

**200** `{ preview }` · 404 `PROFILE_NOT_FOUND`.

## `PUT /api/profile/me/photo`

The body is the **raw image bytes** (not multipart), with `Content-Type: image/jpeg`, `image/png` or `image/webp`. It replaces any existing main photo; the new photo gets a new id and URL.

**Rate limit:** 20 uploads per user per hour.

| Status                       | Meaning                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **200**                      | `{ photo: OwnerPhoto }`, `moderationStatus: "PENDING"`                                                       |
| 404 `PROFILE_NOT_FOUND`      | Create the profile first                                                                                     |
| 413 `PAYLOAD_TOO_LARGE`      | Over 5 MB. The upload is cut off as soon as the limit is passed                                              |
| 415 `UNSUPPORTED_MEDIA_TYPE` | Declared type not allowed, **or** the actual bytes are not JPEG/PNG/WebP (e.g. an SVG or GIF renamed `.png`) |
| 422 `INVALID_IMAGE`          | Corrupt or undecodable, smaller than 200×200, aspect ratio beyond 3:1, or empty                              |
| 409                          | Two uploads raced; retry                                                                                     |
| 429 `RATE_LIMITED`           | Upload limit reached                                                                                         |
| 500                          | Storage failure. The previous photo is kept                                                                  |

## `DELETE /api/profile/me/photo`

**200** `{ removed: true | false }`. Idempotent. The stored bytes are deleted.

## `GET /api/profiles/:profileId`

**200** `{ profile: PublicProfile }`.

**404 `NOT_FOUND`**, with an identical body in every case, for:

- an unknown or malformed id;
- a **Hidden** profile (also when the owner requests it; owners use the preview instead);
- a profile whose account is suspended or deactivated.

A response never reveals that a hidden profile exists.

## `GET /api/profile-photos/:photoId`

Returns the image (`image/webp`) when the viewer may see it:

- **The owner:** always, whatever the moderation status.
- **Other members:** only an **APPROVED** main photo of an **ACTIVE** account whose profile is not **Hidden**.

Anything else → 404.

Response headers:

- `Cache-Control: private, max-age=300`
- `X-Content-Type-Options: nosniff`
- `Content-Security-Policy: default-src 'none'; sandbox`
- `Cross-Origin-Resource-Policy: same-origin`

## `GET /api/interests`

**200** `{ interests: InterestOption[] }`: active interests, ordered by category (Sports, Music and creativity, Entertainment, Lifestyle and activities) and then by catalog order.
