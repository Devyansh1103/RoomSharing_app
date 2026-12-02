# Phase 2: Authentication and user management — implementation report

Date: 2026-12-02 · Scope: email/password registration, login, logout, sessions, protected routes, and the account-model foundation. Phase 3 (profiles) has **not** been started.

Companion documents:

- [API reference](api.md)
- [Database](database.md)
- [Security design](security.md)
- [Decision log](../decision-log.md), D16–D29

## Starting point (audit)

| Area                         | Found                                                                                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend                     | Next.js 16.4 (App Router, Cache Components), React 19.3, TypeScript strict, Tailwind 4. Phase 1 UI on synthetic data                                                   |
| Backend / API                | None                                                                                                                                                                   |
| Database / ORM / migrations  | None                                                                                                                                                                   |
| User model                   | None. Only a front-end `CurrentUserProfile` sample type for the UI preview                                                                                             |
| Auth packages / partial auth | None                                                                                                                                                                   |
| Env handling                 | None ("No environment variables are needed in Phase 1")                                                                                                                |
| Tests                        | No framework. Phase 1 used throw-away browser scripts outside the repo                                                                                                 |
| Pages to protect             | All 8 routes in the `(app)` group: home, discover roommates/rooms, matches, messages(+id), listings, profile, settings                                                 |
| TRD decisions                | PostgreSQL + Prisma proposed. Backend (NestJS vs Next API) and auth vendor **pending** (TRD §16). "Secure session/cookie auth or vetted provider", no home-made crypto |
| Git                          | `main` was one commit behind `phase-1-ui-foundation`. It was fast-forwarded before this work (nothing rewritten)                                                       |

The open choices were resolved as documented, reversible **Proposed** decisions (D16–D29). Nothing irreversible exists yet: no production database and no users.

## A. What was implemented

### Authentication architecture

- **Backend:** Next.js Route Handlers under `/api/auth/*` (D16). The logic is in `src/server/auth/*` (service, session, password, rate limits). It is plain TypeScript plus Prisma, with no Next.js dependency, so it can be unit-tested directly and moved to another backend framework if one is chosen.
- **Sessions:** server-managed and database-backed (D18).
  - A 256-bit opaque token in an HttpOnly, SameSite=Lax cookie. The cookie is Secure and `__Host-`-prefixed over https.
  - Only `SHA-256(token)` is stored.
  - 7-day sliding idle expiry, 30-day absolute cap (D23).
- **Passwords:** argon2id with OWASP parameters (D20).
- **Three layers of protection:**
  1. `src/proxy.ts` makes an **optimistic** check: is a well-formed cookie present? If not, it redirects to `/login?next=…`. It never touches the database, per Next.js guidance.
  2. `AuthGate` in `src/app/(app)/layout.tsx` makes the **authoritative** page check: a database lookup inside `<Suspense>`. Nothing inside the app shell renders until it passes. The prerendered static shell of every protected page contains only a "Checking your session" fallback; this was verified in the build output.
  3. `requireApiUser()` is the **authoritative** API check, used by `GET /api/auth/me` and the template for every future endpoint.

### Registration workflow

1. `/signup` (Phase 1 primitives: `Field`, `Input`, `Checkbox`, `Button`) collects:
   - full name;
   - email;
   - password, with a show/hide toggle and a live rules checklist;
   - confirm password;
   - "I confirm I am 18 or older";
   - "I agree to the Terms of Use and Privacy Policy".

   Nothing else is collected.

2. The form validates inline with the same Zod schema as the server:
   - a field is checked on blur, then on every change after it has been visited;
   - every error is shown on submit, and focus moves to the first invalid field;
   - while submitting, the button shows a loading state and the form is disabled (no double submits);
   - server errors appear in a focused `role="alert"`. For "email taken" it adds a "Go to sign in" link.
3. `POST /api/auth/register`, in order:
   - Origin check, then per-IP rate limit, then JSON and size limits, then Zod validation (the email is normalized);
   - duplicate check, then argon2id hash, then `INSERT` with status ACTIVE and consent timestamps plus version;
   - a unique-violation race is turned into a 409;
   - create a session, set the cookie, return **201** `{ user }` (the safe DTO).
4. Account-verification policy (D19): the user is signed in at once with `emailVerified: false`, because no email provider exists yet.
5. The browser does a full navigation to `next`, or `/home` by default.

### Login workflow

1. `/login`: email; password with a toggle; "Forgot password?", which shows an inline note that reset arrives with email verification; and a link to sign-up. People who are already signed in are redirected onward (checked against the database, so a stale cookie can't cause a loop).
2. `POST /api/auth/login`:
   - Origin check, then per-IP limit, then validation, then the per-account failure limit (5 in 15 min, checked before any hashing);
   - user lookup, or a dummy-hash verify when the email is unknown;
   - password verification;
   - status check (suspended or deactivated → 403, but only after the correct password);
   - update `last_login_at` (and rehash if the parameters were raised);
   - delete the browser's previous session, create a new one, set the cookie, return **200** `{ user }`.
3. Unknown emails and wrong passwords get the identical 401 response.
4. `?next=` destinations are sanitized by `safeNextPath`, so `/login?next=//evil.example` lands on `/home`; this is tested end to end.

### Logout workflow

- **Desktop:** a sign-out button at the foot of the sidebar or rail, with the user's name and email.
- **Mobile:** "Sign out" in the account menu, which shows the email as a hint.
- `POST /api/auth/logout` deletes the session row and clears the cookie. It is idempotent and CSRF-protected.
- The client then does a full `location.replace("/login?reason=signed-out")`, which discards all in-memory state and the router cache. The login page confirms "You've signed out."
- Afterwards, protected pages redirect to login, and replaying the old cookie gets a 401 from the API; both are e2e-tested.
- If the request fails (for example, offline), the user stays signed in and a toast says so.

### Session behaviour

| Situation                               | Behaviour                                                                                                                                             |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page refresh                            | The cookie is re-validated on the server and the user is restored from the database. No client storage involved                                       |
| Active use                              | Past half its idle lifetime, the session slides forward (never past 30 days)                                                                          |
| Expired / revoked while the app is open | Checks on focus, on visibility and every 5 minutes get a 401 → "Your session has ended" dialog → "Sign in again" returns to the same page after login |
| Expired cookie on a full page load      | The gate redirects to `/login?next=<page>&reason=expired` with an info message                                                                        |
| Account suspended or deactivated        | The next validation deletes **all** that user's sessions. Login is refused with a clear 403                                                           |
| Database unreachable                    | API: 503 with a friendly message. Pages: the root error boundary shows "We couldn't load this page" (verified in a browser)                           |
| Network failure in the browser          | Forms show "We couldn't reach the server…". Background checks never sign the person out                                                               |

### Protected routes

- **Protected** (proxy + server gate): `/home`, `/discover/*`, `/matches`, `/messages/*`, `/listings`, `/profile`, `/settings`. The list lives in [`src/lib/auth/routes.ts`](../../src/lib/auth/routes.ts).
- **Public:** `/`, `/login`, `/signup`, `/terms`, `/privacy`.
- **API:** `/api/*` is excluded from the proxy, so protected endpoints answer **401 JSON**, never a redirect.

### Account model changes

New `users` and `sessions` tables in the first migration. See [database.md](database.md). Phase 1 domain types and sample data are unchanged.

### Phase 1 integration (UI preserved)

| File                                     | Change                                                                                                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(app)/layout.tsx`               | The shell is wrapped in `<Suspense><AuthGate>`, with a neutral fallback that mirrors the shell                                                                                         |
| `components/layout/app-navigation.tsx`   | Real name and avatar initials; sign-out in the sidebar, rail and mobile menu. `demoCurrentUser` is no longer used here                                                                 |
| `features/home/home-dashboard.tsx`       | The greeting uses the real first name                                                                                                                                                  |
| `features/settings/settings-view.tsx`    | Account section shows the real name, email, a "Verified / Not verified yet" badge, password status and member-since date. Phone, password change and devices stay labelled later-phase |
| `features/landing/landing-page.tsx`      | CTAs → "Sign up" / "Sign in" / "Create an account". The "Sign-up isn't open yet" copy is replaced by an honest early-access note                                                       |
| `features/demo-session/preview-info.tsx` | Copy updated: the account is real; people, rooms and interactions are still samples                                                                                                    |

Everything else in Phase 1 (pages, sample data, the demo-session state from D14) is untouched. All 9 app routes render without console errors after sign-in and without horizontal overflow at 1440px; this is e2e-tested.

### Files created

- **Config:**
  - `.env.example`
  - `.gitattributes`
  - `prisma.config.ts`
  - `vitest.config.mts`
  - `playwright.config.ts`
- **Database:**
  - `prisma/schema.prisma`
  - `prisma/migrations/20261202000000_auth_foundation/migration.sql`
  - `prisma/migrations/migration_lock.toml`
- **Scripts:**
  - `scripts/local-postgres.mjs`
  - `scripts/db-dev.mjs`
  - `scripts/e2e-server.mjs`
  - `scripts/vitest.mjs`
- **Server:**
  - `src/server/env.ts`
  - `src/server/db.ts`
  - `src/server/logger.ts`
  - `src/server/http/{errors,handler,request,responses}.ts`
  - `src/server/auth/{cookies,current-user,guard,password,rate-limit,service,session,session-config,user-dto}.ts`
- **Shared:** `src/lib/auth/{redirect,routes,types,validation}.ts`
- **Routes:**
  - `src/proxy.ts`
  - `src/instrumentation.ts`
  - `src/app/error.tsx`
  - `src/app/api/auth/{register,login,logout,me}/route.ts`
  - `src/app/(auth)/{layout.tsx,login/page.tsx,signup/page.tsx}`
  - `src/app/(marketing)/{terms,privacy}/page.tsx`
- **UI:**
  - `src/features/auth/{api-client.ts,auth-card.tsx,auth-gate.tsx,form-alert.tsx,login-form.tsx,password-input.tsx,redirect-if-signed-in.ts,session-provider.tsx,signup-form.tsx,spinner.tsx}`
  - `src/features/legal/legal-placeholder.tsx`
- **Tests:**
  - `tests/unit/*` (5 files)
  - `tests/integration/*` (4 test files + `global-setup.ts`, `helpers.ts`)
  - `tests/e2e/auth.spec.ts`
  - `tests/support/server-only-stub.ts`
- **Docs:**
  - `docs/phase-2/{implementation-report,api,database,security}.md`

### Files modified

- `.gitignore`: generated client, `.data/`, test output; `.env.example` un-ignored.
- `.prettierignore`.
- `package.json` and `package-lock.json`: dependencies, scripts, engines, `overrides`.
- `README.md`.
- `docs/decision-log.md`.
- The six Phase 1 files listed above.

### Dependencies added

| Package                                                           | Type    | Why                                                                                                         |
| ----------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| `@prisma/client` 7.10.1, `@prisma/adapter-pg` 7.10.1, `pg` 8.23.1 | runtime | ORM + PostgreSQL driver (TRD §2)                                                                            |
| `@node-rs/argon2` 2.2.2                                           | runtime | argon2id password hashing                                                                                   |
| `zod` 4.6.7                                                       | runtime | Shared validation schemas                                                                                   |
| `server-only`                                                     | runtime | Build-time guard: server modules can't be imported into client bundles                                      |
| `prisma` 7.10.1                                                   | dev     | CLI and migrations                                                                                          |
| `vitest` 5.1.2, `@playwright/test` 1.65.2                         | dev     | Tests                                                                                                       |
| `embedded-postgres` 18.7.0-beta.19                                | dev     | Local and test PostgreSQL without Docker (D25). The upstream package only publishes `-beta`-tagged versions |
| `dotenv`, `@types/pg`; `@types/node` ^20 → ^22                    | dev     | Prisma config `.env` loading; types for the Node 22 runtime                                                 |

`npm audit` reports **0 vulnerabilities**, after pinning `effect` to 3.22.6 via `overrides` (D28).

## E. Testing report

Environment: Windows 11, Node 22.18.0, npm 10.9.3, PostgreSQL 18.7 (embedded), Microsoft Edge (Chromium). All commands below were run on 2026-12-02 against the final code. Logs were captured; the results are copied from them, not summarized from memory.

| Command                    | Executed | Result                                                                                                                                                                                                     |
| -------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm install`              | Yes      | Success. `npm audit`: **found 0 vulnerabilities**                                                                                                                                                          |
| `npm run typecheck`        | Yes      | **Pass**, exit 0 (`next typegen` + `tsc --noEmit`)                                                                                                                                                         |
| `npm run lint`             | Yes      | **Pass**, exit 0, no errors or warnings                                                                                                                                                                    |
| `npm run format:check`     | Yes      | **Pass**: "All matched files use Prettier code style!"                                                                                                                                                     |
| `npm run test:unit`        | Yes      | **5 files, 86 tests passed**                                                                                                                                                                               |
| `npm run test:integration` | Yes      | **4 files, 48 tests passed**, against a throwaway PostgreSQL 18.7 with the real migration applied by `prisma migrate deploy`. Clean shutdown, no leftover processes                                        |
| `npm run build`            | Yes      | **Pass**, exit 0. 24 static/partial entries. `/api/auth/*` dynamic (ƒ). All protected pages are partial prerenders whose static shell holds only the session fallback                                      |
| `npm run test:e2e`         | Yes      | **21 tests passed** (19 desktop at 1440px, 2 mobile at 375px). Production build, Edge                                                                                                                      |
| Manual: database down      | Yes      | `next start` with an unreachable `DATABASE_URL`: login API → 503 `SERVICE_UNAVAILABLE` with no internals; server log has no credentials; `/home` in Edge shows "We couldn't load this page" with no app UI |

### Coverage against the requested test list

| Area           | Covered by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Registration   | **Integration:** valid (201, safe keys only, cookie attributes); argon2id hash stored and consent recorded; duplicate (case-insensitive) → 409; **concurrent duplicates → exactly one 201**; invalid email, short, common or email-containing password, blank name, missing fields, wrong types, consent false → 400 with field errors; empty body; bad JSON → 400; form-encoded → 415; cross-origin → 403; per-IP limit → 429. **Unit:** schemas                                                                        |
| Login          | **Integration:** valid (case-insensitive email), new token per login and the old one invalidated, identical 401 for wrong password and unknown email, suspended and deactivated → 403 only with the right password, invalid payloads → 400, per-account lockout after 5 failures (even with the right password), reset after success, per-IP limit                                                                                                                                                                       |
| Sessions       | **Integration:** valid → 200; missing → 401; forged or malformed → 401 and cookie cleared; idle expiry → 401 and row deleted; absolute expiry; sliding renewal; renewal capped at the absolute limit; suspension mid-session ends all sessions; logout deletes the row and clears the cookie; old cookie rejected after logout; other devices unaffected; idempotent logout; cross-site logout blocked; DB outage → 503 without leaks. **E2E:** restore after refresh, expiry while open (dialog → back to page)         |
| Authorization  | **Unit:** proxy redirects, preserves `next`, passes valid cookies, never redirects public pages; route list. **E2E:** all 9 app routes redirect when signed out; API returns 401 JSON, not a redirect; a forged cookie doesn't pass the server gate; public pages stay public; signed-in users skip `/login`; open-redirect attempt ignored                                                                                                                                                                              |
| Frontend       | **E2E:** inline validation and focus on the first error, password-rule messages, confirm mismatch, consent errors, visibility toggle (`aria-pressed`), loading state and disabled form during submit, duplicate-email alert with link, generic login error focused, network failure message, reset placeholder, desktop sidebar logout, mobile account-menu logout, no overflow at 320 and 375px on `/`, `/login`, `/signup`, HttpOnly cookie, nothing sensitive in storage. Phase 1 pages render without console errors |
| Security units | argon2id format and salt uniqueness, verify true and false, malformed hash, rehash detection; token entropy, format and hashing; open-redirect cases; rate-limiter windows; env validation (production needs an https `APP_ORIGIN`; errors don't echo values)                                                                                                                                                                                                                                                            |

### Issues found by the tests and fixed

1. **Open redirect.** `safeNextPath("/..//evil.example")` returned `//evil.example`: URL dot-segment normalization produced a protocol-relative URL. Fixed with a post-parse check; a unit test covers it.
2. **Swallowed framework errors.** The API error wrapper caught Next.js's internal prerender bail-out for `GET /api/auth/me`, which would have produced a static 500. Fixed with `unstable_rethrow` (also in the login-page session check).
3. **`new Date()` during runtime prerender of `/login` and `/signup`.** Fixed: `getCurrentUser` calls `connection()` first, so session checks are always request-time.
4. **Password rules appeared only after other fields were valid.** Zod skips object-level refinements while any field fails. The rules moved to field level, so all problems are reported at once.
5. **Junk session cookies weren't cleared.** A malformed cookie value now gets an expiring `Set-Cookie`.
6. **Orphaned PostgreSQL 18 I/O workers on Windows** after a test run. The dev/test server now stops gracefully via `pg_ctl` and runs with `io_method=sync`.
7. **Tooling (no product impact):**
   - Vitest failed every suite when the shell's cwd used a lower-case drive letter; worked around in `scripts/vitest.mjs`.
   - CRLF checkouts broke `format:check`; fixed with `.gitattributes`.

### Not verified / remaining

- Only the Chromium engine (Edge) was tested. No Safari, Firefox or real iOS/Android devices.
- No screen-reader session (NVDA/VoiceOver). Semantics were checked through accessible-name queries in the e2e tests.
- Mobile e2e runs at a 375px viewport in desktop Edge with touch enabled, not a device emulator.
- No load testing, no independent security review, and no dependency scanning in CI (there is no CI yet).
- The 15-minute lockout window and the 30-day absolute expiry were tested by manipulating time and database rows, not by waiting.

## F. Phase 3 readiness (User profiles)

**Ready.** What Phase 3 can build on:

- A stable `users.id` (UUID) to hang `profiles`, `lifestyle_preferences` and `housing_preferences` off (TRD §5), with `ON DELETE CASCADE` conventions already established by `sessions`.
- Server-side identity everywhere:
  - `getCurrentUser()` in Server Components;
  - `requireApiUser()` plus `apiRoute()` and `checkSameOrigin()` in route handlers, as in the template in [api.md](api.md#protecting-a-new-endpoint-for-later-phases);
  - `useSession()` in Client Components, for display only.
- Patterns for validation (shared Zod schemas), error envelopes, PII-safe logging and DTOs.
- Real integration and e2e test harnesses with a disposable PostgreSQL, ready for profile tests.

Before or at the start of Phase 3:

1. **Confirm D16–D29**, especially D16 (Next API, not NestJS) and D18 (in-house sessions). Changing either later costs more.
2. **Retire demo data page by page.** `MyProfile` still renders `demoCurrentUser`. Replace it with the real profile and remove the `DemoNotice` as each page goes live (D14).
3. **Profile data needs its own DTOs and visibility rules.** Public, match-only and private data must stay separate (KB §5). Don't reuse the account `PublicUser`: it includes the email.
4. **Pages that load user data** must call the data-access layer themselves (see security.md, limitation 9).
5. **Pick an email provider.** Verification, password reset and the "check your inbox" sign-up flow all depend on it (D19).
6. **Move rate limits to Redis** before running more than one instance (D22). Add security headers at deployment.

Phase 3 has **not** been started.
