# Phase 8: matches API

All endpoints:

- **require a signed-in session**: 401 `UNAUTHENTICATED` otherwise, never a redirect;
- answer JSON with the usual error envelope `{ error: { code, message, fieldErrors? } }`;
- on writes, also need a **same-origin** request: 403 `FORBIDDEN_ORIGIN` otherwise.

Database outages return 503 `SERVICE_UNAVAILABLE`, and the request can be retried.

Code lives here:

- route handlers: `src/app/api/matches/**`, plus the changed `src/app/api/discovery/roommates/[profileId]/action/route.ts`;
- service: `src/server/matching/`:
  - `service.ts`: matching, reads, unmatch;
  - `compatibility-input.ts`: the privacy rule for scoring inputs;
  - `http.ts`;
- `src/lib/compatibility/`: the scoring engine. It is pure and has no I/O;
- `src/lib/matching/types.ts`: response shapes.

**Membership.** Every match endpoint checks, inside the query, that the viewer is one of the two people. Any of these gets the same **404 `MATCH_NOT_FOUND`** ("This match isn't available any more."):

- a match id that isn't yours;
- one that doesn't exist;
- one that has ended (unmatched);
- an id that isn't a UUID.

So ids can't be probed.

**Rate limits**, per user per hour, in memory as in earlier phases:

- **600 reads** across list, detail and compatibility;
- **30 unmatches**.

Over the limit → 429 `RATE_LIMITED` with `Retry-After`.

## Changed: `POST /api/discovery/roommates/:profileId/action`

The Phase 7 like/pass endpoint, and the **only** place a match is created. The request body is unchanged: `{ "action": "LIKE" | "PASS" }`.

```json
{ "profileId": "…", "action": "LIKE", "changed": true, "match": { "id": "…", "isNew": true } }
```

- `match` is `null` unless the server found this like to be mutual. That requires the other person's current decision about you to be LIKE, and both of you to be matchable (active account, Discoverable or Limited profile, housing preferences).
- `isNew: true` means this like created the match, or re-activated an ended one. `false` means the pair was already matched, for example after a repeated like.
- A **pass never creates a match**.
- The decision and the match are written in one transaction under a lock on the pair. See [database.md](database.md#concurrency).
- **409 `MATCH_EXISTS`**: you're matched with this person, so the like can't become a pass. Unmatch first.

## Changed: `DELETE /api/discovery/roommates/:profileId/action`

Undo, as in Phase 7. **409 `MATCH_EXISTS`** while the pair is matched, so a match never outlives one of its likes.

## `GET /api/matches?cursor=&limit=`

Your active matches, most recent first.

| Parameter | Rule                                                     |
| --------- | -------------------------------------------------------- |
| `limit`   | 1–50, default 20. Anything else → 400 `VALIDATION_ERROR` |
| `cursor`  | Opaque, from `nextCursor`. A tampered cursor → 400       |

```json
{
  "matches": [
    {
      "id": "…",
      "matchedAt": "2026-12-03T10:15:00.000Z",
      "counterpart": {
        "available": true,
        "profile": {
          "id": "…",
          "displayName": "…",
          "photo": null,
          "housing": { "…": "…" },
          "…": "…"
        },
        "compatibility": { "score": 80, "coverage": 75 }
      }
    },
    {
      "id": "…",
      "matchedAt": "…",
      "counterpart": { "available": false, "profile": null, "compatibility": null }
    }
  ],
  "nextCursor": null
}
```

- `profile` is the other person **as a match sees them**. See "What a match can see" below.
- `compatibility.score` is rounded to 5 and at most 95. It is `null` when too little is shared to give one; `coverage` (0–100) is still given.
- `available: false`: the other person has hidden their profile, their account isn't active, or their profile is gone. Nothing about them is returned.
- 404 `PROFILE_NOT_FOUND` if you have no profile.
- Three queries per page, whatever its size: matches, the other people's profiles, and your own profile.

## `GET /api/matches/:matchId`

```json
{
  "match": {
    "id": "…",
    "status": "ACTIVE",
    "matchedAt": "…",
    "counterpart": {
      "available": true,
      "person": {
        "profile": { "…": "…" },
        "lifestyle": {
          "items": [{ "key": "sleepSchedule", "question": "…", "answer": "Early bird" }],
          "tags": ["…"]
        }
      }
    },
    "compatibility": { "…": "same as below" }
  }
}
```

When the other person is unavailable: `counterpart: { available: false, person: null }` and `compatibility: null`.

## `GET /api/matches/:matchId/compatibility`

The explained estimate on its own, computed now:

```json
{
  "compatibility": {
    "version": "compat-v1",
    "score": 75,
    "coverage": 100,
    "categories": [
      {
        "key": "location",
        "label": "Location",
        "weight": 25,
        "status": "partial",
        "positives": ["You're both in Bengaluru."],
        "differences": ["Different areas: you chose Koramangala; Riya is looking in HSR Layout."],
        "missing": []
      }
    ]
  }
}
```

- Categories always come in the same order: budget, location, lifestyle, interests, accommodation, timing.
- `status` is one of:
  - `aligned`: ≥ 0.75;
  - `partial`: ≥ 0.40;
  - `different`;
  - `insufficient`: not enough shared to compare. It is left out of the score, and `missing` says why.
- Explanations are written from the **viewer's** side ("you…", "Riya…"). The numbers are identical for both people.
- **Never returned:**
  - the unrounded score or per-category scores;
  - importance levels;
  - "Only me" answers;
  - sensitive answers (diet, smoking, alcohol, health). These are never used, even if shared.

`compatibility` is `null` when the other person is unavailable.

## `POST /api/matches/:matchId/unmatch`

No body.

```json
{ "matchId": "…", "status": "UNMATCHED", "changed": true }
```

- Either person can call it.
- The row is kept, with `status = UNMATCHED`, `unmatched_at` and `unmatched_by_user_id` set.
- In the same transaction, **your like becomes a pass**. Neither of you sees the other in discovery again, and the match can't re-form unless you undo that pass and like again.
- **Idempotent:** `changed: false` if the match had already ended, from either side.
- The other person isn't notified (there are no notifications yet). The match disappears from their list.

## What a match can see

This is the "match" audience of `buildLifestyleSummary` and `buildHousingSummary` (D89).

| Data                                          | Discovery (any member)     | A match                          |
| --------------------------------------------- | -------------------------- | -------------------------------- |
| Name, photo (approved), occupation, interests | ✓                          | ✓                                |
| Bio, role, about-me answers                   | Discoverable profiles only | ✓ (Limited profiles too)         |
| Answers set to "On my profile"                | Discoverable profiles only | ✓ (Limited profiles too)         |
| Answers set to "Matches only"                 | —                          | ✓                                |
| Answers set to "Only me"                      | —                          | —                                |
| Importance ("must-have" …)                    | —                          | —                                |
| Email, account id, exact address              | —                          | —                                |
| Hidden profile / inactive account             | 404                        | "Member unavailable", no details |
