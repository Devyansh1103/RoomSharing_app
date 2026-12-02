# Housing preferences API (Phase 5)

The [Phase 2 conventions](../phase-2/api.md#conventions) apply:

- JSON bodies (≤ 32 KiB);
- the `{ error: { code, message, fieldErrors? } }` envelope;
- Origin checks on writes;
- `no-store` caching;
- 503 on a database outage.

**Every endpoint requires a signed-in session.** The record is always the session user's own, found through their own profile. **No endpoint accepts a user id or profile id.**

| Endpoint                      | Method | Purpose                                    |
| ----------------------------- | ------ | ------------------------------------------ |
| `/api/housing-preferences`    | POST   | Create my preferences                      |
| `/api/housing-preferences/me` | GET    | My preferences (owner view)                |
| `/api/housing-preferences/me` | PATCH  | Partial, versioned update                  |
| `/api/housing-preferences/me` | DELETE | Delete my preferences (KB §15; idempotent) |

**There is deliberately no public housing endpoint** (D50). The prompt says not to add one "merely for convenience". Fields a person sets to _On my profile_ reach other members only through the existing `GET /api/profiles/:profileId`, as `housing`, and only while the profile is Discoverable.

## Bodies

```jsonc
// POST /api/housing-preferences  (money in paise, dates YYYY-MM-DD)
{
  "answers": {
    "context": "SEEKING_PLACE",                                                  // required
    "location": { "region": "karnataka", "city": "Bengaluru", "localities": ["Koramangala", "HSR Layout"] }, // required
    "rent": { "min": 800000, "max": 1500000, "basis": "PER_PERSON" },
    "maxDeposit": 2500000,
    "accommodationTypes": ["PRIVATE_ROOM", "ENTIRE_FLAT"],
    "furnishing": ["NO_PREFERENCE"],
    "amenities": { "noPreference": false, "items": [{ "amenity": "WIFI", "importance": "MUST_HAVE" }] },
    "moveIn": { "mode": "FROM_DATE", "earliest": "2027-01-05", "latest": null },
    "leaseDuration": "M6_12"
  },
  "settings": { "rent": { "importance": "MUST_HAVE" }, "location": { "visibility": "DISCOVERY" } }
}

// PATCH /api/housing-preferences/me
{ "version": 2, "answers": { "maintenanceBudget": null, "leaseDuration": "GT_12M" }, "settings": { "rent": { "visibility": "DISCOVERY" } } }
```

- **Omitted fields** keep their stored values.
- **`null` clears** an optional field. The required `context` and `location` can be changed but not cleared.
- **Sending `location`** replaces the whole locality list. **Sending `amenities`** replaces the whole amenity set, including per-amenity importance.
- **Changing `context`** clears every field that doesn't apply to the new situation. For `HAVE_PLACE`, rent is stored as `PER_PERSON`.
- **Settings for unanswered fields** are ignored. Each answered field gets a settings row (visibility frozen); clearing a field removes it.
- **Unknown fields** (e.g. `userId`, `gender`) → 400.

## Responses

`OwnerHousing` (`{ "housing": … }`; POST → 201):

- **`answers`:** all 19 keys present, `null` = not answered.
- **`settings`:** all keys, `{ visibility, importance }`.
- **`currency`**, **`version`**.
- **`progress`:** `{ answered, total, requiredAnswered, requiredTotal, sections[] }`, counting only fields that apply.
- **`publicSummary`:** exactly what members see now. It is empty unless Discoverable and is identical to `profile.housing` on the public profile. Shape: `{ context, items[{key,question,answer}], tags[], card{localities, budget, moveInFrom} }`.
- **`createdAt`**, **`updatedAt`**.

Public profile (`GET /api/profiles/:id`) → `profile.housing`:

- `null` for Limited profiles or when nothing is shared;
- otherwise the summary above, which never contains importance, visibility, private or matches-only fields, landmarks, commute distance, accessibility needs, or coordinates.

## Status codes

| Status  | Code                       | When                                                                                                                                                                                            |
| ------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200/201 | —                          | Success                                                                                                                                                                                         |
| 400     | `VALIDATION_ERROR`         | `fieldErrors` keyed `answers.<key>` / `settings.<key>` (or `answers` for unknown keys, `form` for an empty PATCH). Also returned for fields that don't apply to the situation. Nothing is saved |
| 401     | `UNAUTHENTICATED`          | No valid session                                                                                                                                                                                |
| 403     | `FORBIDDEN_ORIGIN`         | Cross-site write                                                                                                                                                                                |
| 404     | `PROFILE_NOT_FOUND`        | Create a profile first                                                                                                                                                                          |
| 404     | `HOUSING_NOT_FOUND`        | GET/PATCH before POST                                                                                                                                                                           |
| 409     | `HOUSING_EXISTS`           | One record per profile (concurrent POSTs → exactly one 201)                                                                                                                                     |
| 409     | `HOUSING_VERSION_CONFLICT` | Stale `version`. The body includes `housing` (the current version)                                                                                                                              |
| 415     | `UNSUPPORTED_MEDIA_TYPE`   | Not JSON                                                                                                                                                                                        |

DELETE returns `{ "deleted": true | false }`.
