# Phase 12 — Verification API

All routes return JSON with `Cache-Control: no-store`. Errors use the usual envelope
`{ "error": { "code", "message", "fieldErrors?" } }`. State-changing routes require the same-origin
check (`Origin` = `APP_ORIGIN`) and `Content-Type: application/json`, except the provider webhook.
Unknown body fields are rejected. No request can set a status: the person a check is about can
start, retry, cancel or withdraw it, never complete it.

Each check is separate. There is no single "verified" field anywhere.

## The signed-in person's own checks

### `GET /api/verification/me`

Signed in. Returns `VerificationOverview` (`src/lib/verification/types.ts`):

```json
{
  "email": { "status": "NOT_STARTED | PENDING | VERIFIED", "verifiedAt": null, "available": false },
  "phone": {
    "status": "NOT_STARTED",
    "maskedNumber": null,
    "verifiedAt": null,
    "available": false,
    "codeExpiresAt": null,
    "resendAvailableAt": null,
    "attemptsLeft": null,
    "reason": null
  },
  "identity": {
    "status": "NOT_STARTED",
    "verifiedAt": null,
    "expiresAt": null,
    "available": false,
    "consented": false,
    "reason": null
  },
  "listings": [
    {
      "listingId": "…",
      "listingTitle": "…",
      "status": "NOT_STARTED",
      "submittedAt": null,
      "reviewedAt": null,
      "verifiedAt": null,
      "expiresAt": null,
      "decisionNote": null,
      "reason": null,
      "canRequest": false,
      "blockedBy": "listing-not-live"
    }
  ],
  "reviewer": false
}
```

`available` says whether the provider for that check is configured on this server. The phone
number is only ever returned masked (`+91 ••••••3210`). `decisionNote` is the reviewer's note on a
declined listing review, returned only to the owner. Limit: 600 reads per hour per user.

## Email

| Route                                  | Body        | Success                         | Errors                                                                                                                                                                                         |
| -------------------------------------- | ----------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/verification/email/request` | none        | `200 { email: EmailCheckView }` | 401; 403 origin; 409 `EMAIL_ALREADY_VERIFIED`; 409 `EMAIL_UNAVAILABLE` (no email provider); 429 (5 per hour per user); 503 if the send failed (no link is left behind)                         |
| `POST /api/verification/email/confirm` | `{ token }` | `200 { confirmed: true }`       | 403 origin; 400 `VERIFICATION_LINK_INVALID` for **every** failure (malformed, unknown, expired, already used, address changed, account not active); 429 (30 per 15 minutes per client address) |

- `request` sends to the account's own address only. Asking again is "resend": it replaces the
  earlier link.
- `confirm` needs no session (the link may be opened on another device). The page at
  `/verify-email?token=…` never confirms on load, because email scanners open links. The person
  presses **Confirm my email**. The page removes the token from the address bar and sends no referrer.
- On success, `users.email_verified_at` is set and an `EMAIL_VERIFIED` notification is recorded,
  already read.

## Phone

| Route                                  | Body        | Success                         | Errors                                                                                                                                                                                                                                                                                                             |
| -------------------------------------- | ----------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/verification/phone/request` | `{ phone }` | `200 { phone: PhoneCheckView }` | 400 (not a 10-digit Indian mobile number); 409 `PHONE_UNAVAILABLE` (no SMS provider); 409 `PHONE_ALREADY_VERIFIED`; 429 `RESEND_TOO_SOON` (within 60 s of the last code, with `Retry-After`); 429 `RATE_LIMITED` (5 requests per hour per user, or 5 codes to that number in 24 h, whoever asked); 503 send failed |
| `POST /api/verification/phone/confirm` | `{ code }`  | `200 { phone }`                 | 400 `CODE_INVALID` (with tries left); 409 `CODE_INVALID` (locked after 5 wrong tries); 410 `CODE_EXPIRED` (after 10 minutes); 409 `NO_CODE_PENDING`; 409 `PHONE_IN_USE` (only after a **correct** code, when the number is verified on another account); 429 (20 checks per hour per user)                         |
| `POST /api/verification/phone/cancel`  | none        | `200 { phone }`                 | 409 `VERIFICATION_INVALID_TRANSITION` (nothing to cancel)                                                                                                                                                                                                                                                          |

- Accepted input: `98765 43210`, `+91 98765-43210`, `09876543210` and similar. The number is stored
  in E.164 form (`+919876543210`) on the check, and only while the check is in progress or verified.
  Cancelling or removing a number deletes it from the check.
- Asking for a code never reveals whether the number is in use elsewhere.

## Identity

| Route                                    | Body                                | Success               | Errors                                                                                                                                                                                               |
| ---------------------------------------- | ----------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/verification/identity/start`  | `{ consent: true, consentVersion }` | `200 { redirectUrl }` | 409 `IDENTITY_UNAVAILABLE` (no provider; **nothing is recorded**); 400 (no consent, or consent to an old text version); 409 already verified or being reviewed; 503 provider error; 429 (10 per day) |
| `GET /api/verification/identity/status`  | —                                   | `200 { identity }`    | 429                                                                                                                                                                                                  |
| `POST /api/verification/identity/cancel` | none                                | `200 { identity }`    | 409 nothing to cancel                                                                                                                                                                                |

- `consentVersion` must equal `CONSENT_VERSIONS.IDENTITY` (currently `identity-2026-12-draft`).
- `redirectUrl` is the provider's page. It is followed only if it is `https:`, or `http:` on
  localhost outside production.
- `status` asks the provider for the result of a check in progress, server to server. It never
  trusts the browser.
- `cancel` stops a check in progress or withdraws a verified one. The badge goes at once and the
  consent is marked withdrawn.

## Provider webhook

### `POST /api/webhooks/verification/:provider`

Called by the provider, server to server, with no cookies and no same-origin check.

1. The provider name must match `[a-z0-9-]{2,40}`, and the body must be at most 64 KB (413 otherwise).
2. 404 for a provider that isn't configured. None is configured yet.
3. The provider adapter checks the signature and timestamp over the **raw body**. A failure gives
   401 and changes nothing. The built-in scheme `verifyHmacSignature` expects
   `t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>`, with a 5-minute tolerance and
   constant-time comparison.
4. Replay protection: `(provider, event id)` is recorded in `verification_webhook_events` in the
   same transaction. A repeated event gets 200 and is not applied again.
5. The event is matched to a check by `(provider, provider_reference)`. Outcomes that don't fit the
   current status, such as anything after the person cancelled, are ignored.
6. The response is always `200 { received: true }`. It never echoes the body.

Limit: 600 per minute per client address.

## Listing review (owner)

| Route                                               | Body                                | Success         | Errors                                                                                                                                                                   |
| --------------------------------------------------- | ----------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/listings/:listingId/verification`         | —                                   | `200 { check }` | 404 `LISTING_NOT_FOUND` if not the owner's listing                                                                                                                       |
| `POST /api/listings/:listingId/verification`        | `{ consent: true, consentVersion }` | `200 { check }` | 404; 400 (no or old consent); 409 `VERIFICATION_NOT_ELIGIBLE` (listing not live, email not confirmed, review already in progress or already reviewed); 429 (20 per hour) |
| `POST /api/listings/:listingId/verification/cancel` | none                                | `200 { check }` | 404; 409 nothing to cancel                                                                                                                                               |

- `consentVersion` must equal `CONSENT_VERSIONS.PROPERTY` (`listing-review-2026-12`).
- Editing a live listing ends its review. A completed review becomes `EXPIRED` and one in
  progress becomes `CANCELLED`, both with reason `listing-edited`.

## Review queue (reviewers only)

Every route here returns **404** unless the caller has the `VERIFICATION_REVIEWER` role and an
active account. Limit: 300 per hour.

| Route                                         | Body                                            | Success         | Errors                                                                                                                                                                      |
| --------------------------------------------- | ----------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/review/verifications`               | —                                               | `200 { queue }` |                                                                                                                                                                             |
| `POST /api/review/verifications/:id/start`    | none                                            | `200 { queue }` | 403 `FORBIDDEN` (own listing); 409 (not pending)                                                                                                                            |
| `POST /api/review/verifications/:id/decision` | `{ decision: "VERIFIED" \| "REJECTED", note? }` | `200 { queue }` | 400 (declining needs a note, up to 500 characters); 403 own listing; 409 another reviewer started it; 409 `VERIFICATION_NOT_ELIGIBLE` (approving a listing that isn't live) |

- The queue shows pending and in-review listing reviews, oldest first, at most 50, and never the
  reviewer's own listings.
- Each item has the verification id, status, request date, the listing's id, title, city and
  status, and whether the reviewer started it. Nothing about the owner's account.

## What other members see

- `PublicProfile.verification` (profiles, discovery, matches, inquiries) holds completed checks
  only, for example `[{ "type": "email", "status": "verified" }, { "type": "identity", "status": "verified", "completedOn": "2027-02-14" }]`.
- `PublicListing.verification` is `[{ "type": "property", "status": "verified", "completedOn": "…" }]`
  or `[]`.
- Neither includes a phone number, an email address, a provider, a reference, a reviewer, a note or
  any status other than completed. An expired check disappears the moment it expires.
