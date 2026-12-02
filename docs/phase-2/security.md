# Security design (Phase 2: authentication)

This describes what is implemented and tested, and where its limits are. It is not a claim that the application is secure, and it is not a substitute for the pre-launch security review in TRD §9.

## Architecture in one picture

```
Browser ──(HttpOnly cookie, same-origin fetch)──▶ Next.js app
  │                                                 │
  │  page request                                   ├─ src/proxy.ts            optimistic: is a well-formed cookie present?
  │                                                 │                           no → 307 /login?next=…
  │                                                 ├─ (app)/layout → AuthGate  authoritative: DB session lookup
  │                                                 │                           invalid → redirect to /login?reason=expired
  │  /api/auth/* request                            └─ route handler
  │                                                      ├─ checkSameOrigin  (CSRF)
  │                                                      ├─ rate limits
  │                                                      ├─ zod validation
  │                                                      └─ requireApiUser / service → Prisma → PostgreSQL
```

Frontend state ([`SessionProvider`](../../src/features/auth/session-provider.tsx)) is only used for rendering. Every page render and every protected API call checks the session against the database again.

## Passwords

- **Algorithm:** argon2id via [`@node-rs/argon2`](https://github.com/napi-rs/node-rs) 2.2.2. It is maintained, ships prebuilt binaries and needs no native toolchain.
- **Parameters:** m = 19 456 KiB, t = 2, p = 1, the OWASP Password Storage Cheat Sheet minimum for argon2id. Salt and parameters are stored in the PHC string. `needsRehash()` upgrades hashes when someone logs in, if the parameters are raised later.
- **Policy** (decision D20, following NIST SP 800-63B):
  - 10–128 characters, with no composition rules.
  - Rejects whitespace-only and highly repetitive passwords.
  - Rejects a small list of common passwords and passwords containing the email's local part.
  - Checked identically in the browser (instant feedback) and on the server (authoritative), with the same Zod schema.
- **Handling:**
  - Plaintext is never stored, logged or returned.
  - The password lives only in React component state while the form is open. Nothing is written to localStorage or sessionStorage; an e2e test checks storage after sign-up.
  - Responses never include the hash. Queries for responses select `userPublicSelect`, which has no hash column, and the DTO maps fields explicitly.
- **Enumeration resistance on login:**
  - Unknown email and wrong password return the identical 401 body.
  - For unknown emails the server verifies against a dummy hash, so timing is similar.
  - Account status (suspended or deactivated) is revealed only after the correct password.

## Sessions (decision D18)

- **Token:** 32 bytes from `crypto.randomBytes` (256 bits), base64url. It is opaque: not a JWT, and it carries no data.
- **Storage:** the database stores only `SHA-256(token)`. A leaked `sessions` table cannot be replayed as cookies. Lookup uses the unique index on the hash.
- **Lifetimes** (decision D23):
  - Idle expiry: 7 days.
  - Sliding renewal once less than 3.5 days remain. It happens on `GET /api/auth/me`, which the app calls on load, on focus and every 5 minutes.
  - Absolute cap: 30 days after sign-in, whatever the activity.
  - There is no "remember me" option. Every session uses the same lifetimes.
- **Rotation:** every login and registration issues a new token, and login deletes the session behind any cookie the browser already had. This prevents session fixation.
- **Invalidation:**
  - Logout deletes the row.
  - An expired row is deleted when it is next used.
  - If an account is found SUSPENDED or DEACTIVATED during validation, **all** of its sessions are deleted.
- **Expiry while the app is open:** the client's periodic check gets a 401 and shows a "Your session has ended" dialog. Its button leads to `/login?next=<current page>&reason=expired`. A network failure during the check does **not** sign the person out.

### Cookie

| Attribute | Value                                                                                                      | Why                                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Name      | `__Host-rs_session` over https · `rs_session` on http (local only)                                         | `__Host-` makes the browser enforce Secure, `Path=/` and no `Domain`, so subdomains can't plant or read it |
| HttpOnly  | yes                                                                                                        | Page JavaScript (including injected script) can't read the token                                           |
| Secure    | when `APP_ORIGIN` is https. Production refuses to start without an https `APP_ORIGIN` (localhost excepted) |                                                                                                            |
| SameSite  | `Lax`                                                                                                      | Not sent on cross-site POST/fetch. Still sent on top-level GET navigations, so links into the app work     |
| Path      | `/`                                                                                                        |                                                                                                            |
| Domain    | not set (host-only)                                                                                        |                                                                                                            |
| Expires   | the session's server-side `expires_at`                                                                     | Refreshed when the session slides                                                                          |

## CSRF

Cookie-authenticated, state-changing endpoints (`register`, `login`, `logout`) apply three layers. All are tested:

1. **SameSite=Lax** cookie.
2. **Origin check.** `Origin` must equal `APP_ORIGIN` (in development: the request's own origin). When `Origin` is absent, `Sec-Fetch-Site` must be `same-origin` or `none`. Requests with neither header (non-browser clients) are allowed: they can't carry a victim's cookies.
3. **JSON-only bodies.** `application/json` can't be sent cross-site without a CORS preflight, and the app never sends CORS headers.

Logout is POST-only, so a third-party page can't sign people out. `GET /api/auth/me` has no side effects beyond extending the session.

## CORS

No CORS headers are set anywhere. The API is same-origin only.

## Rate limiting (decision D22)

| Limit                     | Rule        | Key              |
| ------------------------- | ----------- | ---------------- |
| Failed logins per account | 5 / 15 min  | normalized email |
| Login attempts per client | 30 / 15 min | client address   |
| Registrations per client  | 10 / hour   | client address   |

- Lockouts last one window (temporary, never permanent). A successful login resets the account's failure counter.
- A locked account answers 429 even for the right password, so guessing can't continue in the background. The trade-off: anyone who knows an email can make that account wait 15 minutes.

## Input validation and injection

- Every request body is parsed with Zod; unknown fields are dropped. The schemas are in [`src/lib/auth/validation.ts`](../../src/lib/auth/validation.ts).
- Database access only goes through Prisma's parameterized queries. There is no raw SQL in application code; the only raw statement is a `TRUNCATE` in test setup.
- React escapes all output.
- `?next=` redirect targets pass through [`safeNextPath`](../../src/lib/auth/redirect.ts). It allows only same-site relative paths and rejects:
  - `//host`, `/\host`, schemes, control characters and backslashes;
  - auth and API paths;
  - dot-segment tricks such as `/..//evil`. A unit test found that case during this phase; it is now blocked and covered by tests.

## Error handling and logging

- [`apiRoute`](../../src/server/http/handler.ts) wraps every handler:
  - a database outage → 503;
  - anything else → generic 500;
  - no stack, SQL, Prisma or host details in responses (tested by pointing the app at a dead database);
  - Next.js control-flow errors are re-thrown with `unstable_rethrow`.
- A root `error.tsx` catches a session-gate failure in the `(app)` layout. People see "We couldn't load this page", not internals; this was verified in a browser with the database down.
- [`logger.ts`](../../src/server/logger.ts) writes one JSON line per event:
  - only event names, user ids, status codes and error class/code — never messages, emails, names, passwords, tokens or cookies;
  - keys matching a deny-list are redacted as a second safeguard;
  - Prisma query logging is off.

## Configuration and secrets (decision D24)

- The app has **no auth secret**, because opaque tokens are hashed, not signed. Credentials are confined to `DATABASE_URL`.
- `.env.example` lists variable names only. `.env*` is git-ignored except for the example.
- [`src/server/env.ts`](../../src/server/env.ts) validates configuration at server start (via `instrumentation.ts`) and on first use. Errors name the variable, never its value; a unit test checks this.

| Variable       | Required           | Purpose                                         |
| -------------- | ------------------ | ----------------------------------------------- |
| `DATABASE_URL` | always             | PostgreSQL connection string                    |
| `APP_ORIGIN`   | production (https) | CSRF origin, Secure / `__Host-` cookie decision |

## Known limitations

1. **Rate-limit state is in process memory.** It resets on restart and isn't shared between instances. Move it to Redis (TRD §2) before running more than one instance.
2. **Client address for per-IP limits comes from `X-Forwarded-For`.** Next only fills it in when it's absent, so without a trusted proxy that overwrites it, a client can spoof it and dodge per-IP limits. The e2e suite does exactly this to isolate tests. Per-account limits are unaffected. In production, deploy behind a proxy that sets the header.
3. **Registration reveals whether an email is registered** (409). That's unavoidable with immediate sign-in and no email channel. It is bounded by the per-IP limit. Once email verification exists, switch to "check your inbox" responses.
4. **No email verification, password reset or "sign out other devices" yet.** The data model supports them: `email_verified_at`, and per-user session deletion.
5. **The common-password list is small.** A breached-password check (k-anonymity range API) is a later hardening step.
6. **The age gate is a self-attested checkbox**, as the PRD proposes, subject to legal review.
7. **The Terms and Privacy pages are placeholders** pending legal review. Accepted consent is versioned (`draft-2026-12`), so it can be collected again.
8. **No security headers yet** (CSP, HSTS, frame-ancestors). They should be set at deployment or in `next.config.ts` once the hosting setup is chosen.
9. **Client-side navigation between app pages doesn't re-run the layout gate.** Layouts persist across navigations. The proxy still checks the cookie on every navigation, the client re-checks the session periodically, and every API call validates on the server. Pages that fetch real data in later phases must call the data-access layer (`getCurrentUser` / `requireApiUser`) themselves.
10. **Not yet done:** dependency scanning in CI and an independent security review.
