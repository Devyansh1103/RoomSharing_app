# Auth API reference (Phase 2)

Base path: `/api/auth`. Implemented as Next.js Route Handlers in [`src/app/api/auth/`](../../src/app/api/auth/). The business logic lives in [`src/server/auth/`](../../src/server/auth/), which has no Next.js dependencies.

TRD §7 calls its endpoint list "illustrative" and leaves naming open. These paths follow the TRD names under the app's `/api` prefix. The `verify-email` and `verify-phone` endpoints are later phases.

## Conventions

| Topic          | Rule                                                                                                                                                                                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transport      | JSON only. `POST` bodies must be sent with `Content-Type: application/json` (otherwise **415**). Bodies are capped at 16 KiB.                                                                                                                                        |
| Authentication | An HttpOnly session cookie: `__Host-rs_session` over https, `rs_session` on plain-http local development. There are no bearer tokens, and nothing is readable by JavaScript.                                                                                         |
| CSRF           | State-changing endpoints check `Origin` against `APP_ORIGIN` (or the request's own origin in development). If `Origin` is absent, they use `Sec-Fetch-Site` instead. Cross-site requests get **403 `FORBIDDEN_ORIGIN`**. See [security.md](security.md#csrf).        |
| Caching        | Every response has `Cache-Control: no-store`.                                                                                                                                                                                                                        |
| Errors         | `{ "error": { "code": string, "message": string, "fieldErrors"?: { [field]: string } } }`. `message` is safe to show to users. Codes are listed in [`src/lib/auth/types.ts`](../../src/lib/auth/types.ts). Stack traces, SQL and Prisma messages are never returned. |
| Rate limits    | **429 `RATE_LIMITED`** with a `Retry-After` header (seconds).                                                                                                                                                                                                        |
| Outages        | If the database is unreachable or configuration is invalid: **503 `SERVICE_UNAVAILABLE`** with `Retry-After: 10`. Any other unexpected error: **500 `INTERNAL_ERROR`**.                                                                                              |

### The user object

The only user representation that leaves the server. It is built field by field (a DTO) in [`user-dto.ts`](../../src/server/auth/user-dto.ts).

```json
{
  "id": "3f0e0b1c-5a7e-4a43-9a51-2a8f2d2d3b10",
  "fullName": "Meera Iyer",
  "email": "meera@example.com",
  "emailVerified": false,
  "accountStatus": "ACTIVE",
  "createdAt": "2026-12-02T15:30:00.000Z"
}
```

`email` appears only because this is the signed-in user's own account. Future endpoints that show other people must not reuse this shape.

---

## `POST /api/auth/register`

Creates an account and signs it in. Email verification is not available yet (decision D19), so the new session starts straight away and `emailVerified` is `false`.

**Auth:** none. **CSRF check:** yes. **Rate limit:** 10 sign-ups per client address per hour.

Request:

```json
{
  "fullName": "Meera Iyer",
  "email": "Meera@Example.com",
  "password": "tea on the balcony at six",
  "acceptTerms": true,
  "confirmAge": true
}
```

| Field         | Rules                                                                                                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fullName`    | Trimmed, with internal whitespace collapsed. 1–100 characters, at least one letter, no control characters.                                                                          |
| `email`       | Valid address, ≤ 254 characters. Normalized: trimmed and lower-cased.                                                                                                               |
| `password`    | 10–128 characters, not only spaces, at least 4 distinct characters, not on the common-password list, and must not contain the email's local part (≥ 4 chars). No composition rules. |
| `acceptTerms` | Must be the boolean `true`.                                                                                                                                                         |
| `confirmAge`  | Must be the boolean `true` (self-attested 18+, PRD §8.1).                                                                                                                           |

Unknown fields are ignored and never stored.

| Status                       | Body                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| **201**                      | `{ "user": User }` plus `Set-Cookie` with the session.                                      |
| 400 `VALIDATION_ERROR`       | `fieldErrors` holds one message per invalid field. All field problems are reported at once. |
| 400 `INVALID_JSON`           | The body isn't valid JSON or is too large.                                                  |
| 403 `FORBIDDEN_ORIGIN`       | Cross-site request.                                                                         |
| 409 `EMAIL_TAKEN`            | `fieldErrors.email` is set. Case-insensitive, and also enforced by the DB unique index.     |
| 415 `UNSUPPORTED_MEDIA_TYPE` | Not `application/json`.                                                                     |
| 429 `RATE_LIMITED`           | Too many sign-ups from this client address.                                                 |
| 503 / 500                    | Outage or unexpected error.                                                                 |

Example 409:

```json
{
  "error": {
    "code": "EMAIL_TAKEN",
    "message": "An account with this email already exists. Try signing in instead.",
    "fieldErrors": { "email": "An account with this email already exists." }
  }
}
```

---

## `POST /api/auth/login`

Verifies the credentials and starts a **new** session. Any session cookie the browser already had is invalidated, which prevents session fixation.

**Auth:** none. **CSRF check:** yes.

**Rate limits:**

- 30 attempts per client address per 15 minutes.
- 5 **failed** attempts per account (email) per 15 minutes. After that, the account answers 429 even with the right password until the window ends. The lockout is temporary, and a successful login resets the counter.

Request: `{ "email": "meera@example.com", "password": "…" }`. The password is not checked against strength rules here: 1–1024 characters.

| Status                      | Body                                                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **200**                     | `{ "user": User }` plus `Set-Cookie`.                                                                                                                     |
| 400 `VALIDATION_ERROR`      | Missing or invalid fields.                                                                                                                                |
| 401 `INVALID_CREDENTIALS`   | `"The email or password is incorrect."`: an identical body for an unknown email and a wrong password. Response time is equalized with a dummy hash check. |
| 403 `ACCOUNT_SUSPENDED`     | Returned only **after** the password is verified, so the account's status is never revealed to someone without the password.                              |
| 403 `ACCOUNT_DEACTIVATED`   | Same rule.                                                                                                                                                |
| 403 / 415 / 429 / 503 / 500 | As above.                                                                                                                                                 |

---

## `POST /api/auth/logout`

Deletes the current session on the server and clears the cookie. It is **idempotent**: it returns 200 even when already signed out. Other devices' sessions are not affected.

**Auth:** optional. **CSRF check:** yes, so a third-party page cannot sign people out. Request body: `{}`.

| Status                 | Body                                                        |
| ---------------------- | ----------------------------------------------------------- |
| **200**                | `{ "ok": true }` plus `Set-Cookie: rs_session=; Max-Age=0`. |
| 403 `FORBIDDEN_ORIGIN` | Cross-site request. The session stays valid.                |

---

## `GET /api/auth/me`

Returns the signed-in user. The frontend uses it to check the session again on load, on focus and every 5 minutes. It is also the **sliding-renewal** point: once a session is past half its 7-day idle lifetime, the expiry is extended (never beyond the 30-day absolute cap) and the cookie is sent again.

**Auth:** required. This is the template for all future protected endpoints: call `requireApiUser(request)` from [`src/server/auth/guard.ts`](../../src/server/auth/guard.ts) first.

| Status                | Body                                                                                                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **200**               | `{ "user": User }`, plus `Set-Cookie` only when the session was renewed.                                                                                                                        |
| 401 `UNAUTHENTICATED` | Missing, malformed, unknown or expired session, or the account is no longer active. If a cookie was sent, it is cleared. Suspended or deactivated accounts have **all** their sessions deleted. |
| 503 / 500             | Outage or unexpected error.                                                                                                                                                                     |

## Protecting a new endpoint (for later phases)

```ts
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { checkSameOrigin } from "@/server/http/request";

export const POST = apiRoute("likes.create", async (request) => {
  const blocked = checkSameOrigin(request); // every state-changing endpoint
  if (blocked) return blocked;
  const auth = await requireApiUser(request); // every protected endpoint
  if (!auth.ok) return auth.response;
  // …authorize the specific object for auth.user.id (TRD §9), then act…
  return auth.finalize(jsonOk({ ok: true }));
});
```
