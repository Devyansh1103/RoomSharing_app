# Lifestyle API reference (Phase 4)

The [Phase 2 conventions](../phase-2/api.md#conventions) apply:

- JSON bodies (capped at 32 KiB here);
- the `{ error: { code, message, fieldErrors? } }` envelope;
- an Origin check on writes;
- `Cache-Control: no-store`;
- 503 on a database outage.

**Every endpoint requires a signed-in session** (401 otherwise). Writes always target the session user's own lifestyle record, found through their own profile; **no endpoint accepts a user id or profile id for a write.**

| Endpoint                    | Method | Purpose                                            |
| --------------------------- | ------ | -------------------------------------------------- |
| `/api/lifestyle`            | POST   | Save my answers for the first time                 |
| `/api/lifestyle/me`         | GET    | My answers, visibility and importance (owner view) |
| `/api/lifestyle/me`         | PATCH  | Partial update (versioned)                         |
| `/api/lifestyle/me`         | DELETE | Delete all my lifestyle answers                    |
| `/api/lifestyle/:profileId` | GET    | Another member's shared lifestyle summary          |

Lifestyle tags also appear in `GET /api/profiles/:profileId` as `lifestyleTags` (Phase 3 endpoint). They are empty unless the profile is Discoverable.

The question catalog is code shared by client and server ([`catalog.ts`](../../src/lib/lifestyle/catalog.ts)), so there is no catalog endpoint. All field names and values are in the [data dictionary](data-dictionary.md).

## Request bodies

```jsonc
// POST /api/lifestyle
{
  "answers": {
    "sleepSchedule": "EARLY_BIRD",            // required
    "cleaningFrequency": "WEEKLY",            // required
    "noiseTolerance": "MOSTLY_QUIET",         // required
    "socialPreference": "BALANCED",           // required
    "bedtime": { "from": "23:30", "to": "00:30" },
    "petComfort": ["DOGS", "CATS"],
    "smoking": "PREFER_NOT_TO_SAY"
  },
  "settings": {                               // optional
    "sleepSchedule": { "importance": "MUST_HAVE" },
    "smokingComfort": { "visibility": "DISCOVERY", "importance": "IMPORTANT" }
  }
}

// PATCH /api/lifestyle/me: only what changes, plus the version last read
{ "version": 3, "answers": { "diet": null, "sleepSchedule": "NIGHT_OWL" }, "settings": { "noiseTolerance": { "visibility": "PRIVATE" } } }
```

**Answers:**

- Omitted keys keep their stored values.
- `null` clears an optional answer ("skip"); required answers can be changed but not cleared.
- Unknown question keys, unknown or retired option values, malformed times, half-filled ranges, empty or duplicate multi-selects, and an exclusive option combined with others all → **400**.

**Settings** (`visibility`, `importance`):

- Apply only to answered questions; settings for unanswered questions are ignored.
- Visibility must be one the question allows (`petAllergy` only allows `PRIVATE`).
- Importance only on importance-eligible questions; `null` unsets it.
- Each answered question gets a settings row that freezes its visibility at answer time. Clearing an answer deletes that row.

**Unknown top-level fields** (e.g. `profileId`, `userId`) → **400**.

## Responses

**OwnerLifestyle** (`GET/PATCH /api/lifestyle/me`; `POST` → 201):

```jsonc
{
  "lifestyle": {
    "answers": {
      "sleepSchedule": "EARLY_BIRD",
      "bedtime": { "from": "23:30", "to": "00:30" },
      "diet": null /* …every key present… */,
    },
    "settings": {
      "sleepSchedule": { "visibility": "DISCOVERY", "importance": "MUST_HAVE" },
      "smoking": { "visibility": "PRIVATE", "importance": null } /* …every key… */,
    },
    "version": 1,
    "progress": {
      "answered": 7,
      "total": 38,
      "requiredAnswered": 4,
      "requiredTotal": 4,
      "sections": [
        { "id": "sleep", "title": "Sleep and daily routine", "answered": 2, "total": 5 },
      ],
    },
    "publicSummary": {
      "items": [
        {
          "key": "sleepSchedule",
          "question": "What best describes your sleep schedule?",
          "answer": "Early bird",
        },
      ],
      "tags": ["Early bird"],
    },
    "createdAt": "2026-12-03T10:00:00.000Z",
    "updatedAt": "2026-12-03T10:00:00.000Z",
  },
}
```

`publicSummary` is exactly what members see right now: empty unless the profile is Discoverable.

**Public summary** (`GET /api/lifestyle/:profileId`): `{ "lifestyle": { "items": [...], "tags": [...] }, "restricted": false }`.

- Contains only answers set to `DISCOVERY` that were actually answered and not "Prefer not to say".
- **Never** includes importance, visibility settings, `MATCHES`/`PRIVATE` answers, the health answer, or any id.
- **Limited** profile → `{ "lifestyle": { "items": [], "tags": [] }, "restricted": true }`.

## Status codes

| Status  | Code                         | When                                                                                                                                |
| ------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 200/201 | —                            | Success                                                                                                                             |
| 400     | `VALIDATION_ERROR`           | `fieldErrors` keyed `answers.<key>` / `settings.<key>` (or `answers` for unknown keys, `form` for an empty PATCH). Nothing is saved |
| 401     | `UNAUTHENTICATED`            | No valid session                                                                                                                    |
| 403     | `FORBIDDEN_ORIGIN`           | Cross-site write                                                                                                                    |
| 404     | `PROFILE_NOT_FOUND`          | The user has no profile yet: create it first                                                                                        |
| 404     | `LIFESTYLE_NOT_FOUND`        | `GET`/`PATCH` before the first `POST`                                                                                               |
| 404     | `NOT_FOUND`                  | Public endpoint: unknown, Hidden or suspended/deactivated profile (identical body for all)                                          |
| 409     | `LIFESTYLE_EXISTS`           | `POST` when answers already exist (unique per profile; concurrent POSTs → exactly one 201)                                          |
| 409     | `LIFESTYLE_VERSION_CONFLICT` | Stale `version`. The body includes `lifestyle`, the current version                                                                 |
| 415     | `UNSUPPORTED_MEDIA_TYPE`     | Not JSON                                                                                                                            |

`DELETE /api/lifestyle/me` returns 200 `{ "deleted": true | false }` (idempotent), or 404 `PROFILE_NOT_FOUND`.
