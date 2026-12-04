# Phase 12: trust and verification — completion report

Date: 2026-12-04. Status: **implemented and tested with test providers. On this server, nobody can verify a phone or identity for real yet:** there is no SMS provider and no identity provider. Email confirmation works when an email provider is configured, and none is integrated yet (Phase 11, D136). Listing review works end to end, but the human-review policy behind it is a Proposed draft. Decisions D144–D155 in the [decision log](../decision-log.md) are Proposed. **No legal compliance is claimed.**

Related: [API and webhook](api.md) · [database, retention and rollback](database.md).

## Status at a glance

| Area                                                                                                                                    | Status                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Separate checks (email, phone, identity, listing review), statuses, server-enforced transitions, audit trail                            | **Implemented and tested** (unit and integration)                                                                                                                                                                                                                           |
| Email verification (link, single use, 24 h, resend, gate on email notifications)                                                        | **Implemented and tested** with a test email transport (integration), plus the confirm page (e2e). **Awaiting provider configuration:** no real email provider is integrated (Phase 11, D136), so on a default server it shows "not available". No real email has been sent |
| Phone verification (OTP: hashed, expiry, attempts, cooldown, per-number cap, one account per number)                                    | **Implemented and tested** with a test SMS transport (integration). **Awaiting provider configuration:** no SMS provider is integrated. The default is `none`, which shows "not available" (checked in e2e). No real text message has been sent                             |
| Identity verification (consent, provider sessions, signed webhooks, replay protection, status refresh, cancel, withdraw, expiry)        | **Implemented and tested against a fake provider** (integration). **Blocked by legal approval and a provider decision:** no provider is chosen, configured or approved, so it shows "not available yet" (checked in e2e). Nobody's identity has been verified               |
| Aadhaar-based verification                                                                                                              | **Not implemented and blocked by legal approval.** Nothing collects, stores or authenticates Aadhaar numbers or documents                                                                                                                                                   |
| Listing review (the "property" check: owner request, consent, reviewer queue, approve or decline, badge, ends on edit, 12-month expiry) | **Implemented and tested** (integration and e2e). The checklist and the review policy are **Proposed** (D151, D152)                                                                                                                                                         |
| Property ownership or document verification                                                                                             | **Not implemented**: there is no approved process for handling property documents. The badge says "Listing reviewed" and says what it doesn't confirm                                                                                                                       |
| Evidence or document storage                                                                                                            | **Not implemented, by design.** No documents are uploaded or stored anywhere (section 10)                                                                                                                                                                                   |
| Badges on profiles, discovery, matches, inquiries and listings                                                                          | **Implemented and tested** (unit, integration, e2e for "Listing reviewed")                                                                                                                                                                                                  |
| `/settings/verification` page, email confirm page, listing review card, reviewer queue                                                  | **Implemented and tested** (e2e for the main paths and the mobile layout)                                                                                                                                                                                                   |
| Notifications for results (9 new types)                                                                                                 | **Implemented and tested** (unit and integration)                                                                                                                                                                                                                           |
| Admin console for granting roles                                                                                                        | **Not implemented** (later phase). Roles are granted with a development script or a reviewed SQL change                                                                                                                                                                     |

## 1. Repository audit summary

Before building, I checked what already existed for verification:

- `users.email_verified_at` (Phase 2) existed, but **nothing ever set it**. There was no email confirmation flow.
- Display only: the `VerificationCheck` type, `VerificationBadges` and `VerificationExplainer` components, and `verificationMeta` wording in `src/lib/labels.ts` (Phase 1/6). They showed only checks with status `verified`. No API ever returned one, so no badge was ever shown. The Phase 1 demo data has `verification: []` everywhere, so it shows no fake badges.
- No phone field, OTP, identity provider, document storage, consent records, staff roles or review workflow.
- Settings had a "Phone" row and an "Add phone number" button that were placeholders for a later phase.
- Phase 11 email notifications could be turned on with an **unconfirmed** address.
- Infrastructure that could be reused: the API helpers, the rate limiters, the redacting logger, Phase 11 notifications (transactional creation, the email transport, the outbox) and `instrumentation.ts` for background work.

## 2. Existing infrastructure reused

- **API conventions:** `apiRoute`, `requireApiUser`, `checkSameOrigin`, `readJsonBody`, `jsonOk` / `jsonError`, `validationError`, the uniform 404s, `FixedWindowLimiter` and `clientAddress`.
- **Email:** the Phase 11 `EmailTransport` (`none` / `dev`) sends the confirmation link. No second email system was added.
- **Notifications:** `createNotifications` inside the same transaction as each result, `announceNotifications` after commit, and the outbox for email and push copies.
- **Listings:** `updateListing`'s transaction now also ends a listing review when a live listing is edited. Public listing and profile DTOs gained a `verification` field.
- **UI:** design-system primitives (`Card`, `Badge`, `Modal` on native `<dialog>`, `Switch`, `EmptyState`, `FormAlert`, toasts) and the existing `VerificationBadges` / `VerificationExplainer`.
- **Logger:** the deny list now also redacts phone, OTP, Aadhaar, document and signature fields.
- **Background work:** the expiry sweep starts from `instrumentation.ts` next to the Phase 11 delivery worker.
- **Scripts:** `dev-grant-role.mjs` follows `dev-moderate-listing.mjs` (it refuses production and non-local databases).

No new runtime dependency was added. Hashing, HMAC and random tokens use `node:crypto`.

## 3. Files created

- **Migrations:** `prisma/migrations/20261212000000_verification_notification_types/`, `prisma/migrations/20261212000100_verification/`
- **`src/lib/verification/`:**
  - `states.ts`: statuses, transitions per actor, `effectiveStatus`
  - `catalog.ts`: consent texts and versions, limits, status wording
  - `types.ts`, `validation.ts`, `phone.ts` (Indian mobile normalisation and masking)
  - `badges.ts`: what other members see
- **`src/server/verification/`:**
  - `records.ts`: `transition()`, `createCheck`, audit events
  - `email.ts`, `phone.ts`, `sms.ts`, `identity.ts`, `providers.ts`
  - `property.ts`, `review.ts`, `roles.ts`
  - `expiry.ts`, `overview.ts`, `http.ts`, `review-http.ts`
- **Routes:**
  - `src/app/api/verification/me`
  - `src/app/api/verification/email/{request,confirm}`
  - `src/app/api/verification/phone/{request,confirm,cancel}`
  - `src/app/api/verification/identity/{start,status,cancel}`
  - `src/app/api/listings/[listingId]/verification` and `…/cancel`
  - `src/app/api/review/verifications` with `[verificationId]/{start,decision}`
  - `src/app/api/webhooks/verification/[provider]`
- **Pages:** `src/app/(app)/settings/verification/page.tsx`, `src/app/(app)/settings/verification/review/page.tsx`, `src/app/(auth)/verify-email/page.tsx`
- **UI:** `src/features/verification/`: `verification-center.tsx`, `verify-email.tsx`, `listing-verification-card.tsx`, `review-queue.tsx`, `shared.tsx`
- **Script:** `scripts/dev-grant-role.mjs`
- **Tests:** `tests/unit/verification.test.ts`, `tests/integration/verification.test.ts`, `tests/e2e/verification.spec.ts`, `tests/support/verification-fakes.ts`
- **Docs:** `docs/phase-12/` (this report, `api.md`, `database.md`)

## 4. Files modified

- **Schema:** `prisma/schema.prisma` (new models and enums).
- **Notifications (Phase 11):**
  - `src/lib/notifications/{types,catalog,copy}.ts`: nine types, the `account` category, `topicEnabled`, destinations.
  - `src/server/notifications/{service,delivery,preferences,settings,http}.ts`: account notices are always on in-app; email copies need a confirmed address.
  - `src/app/api/notifications/preferences/route.ts`: `409 EMAIL_NOT_VERIFIED`.
  - `src/features/notifications/{notification-settings,shared}.tsx`: the email switch explains it needs a confirmed address; icon for account notices.
- **Listings:**
  - `src/server/listings/service.ts`: completed listing reviews in public listings; editing a live listing ends its review.
  - `src/lib/listings/{types,values}.ts`, `src/components/product/listing-card.tsx`, `src/features/listings/{public-listing-view,listing-management}.tsx`, `src/app/(app)/listings/[listingId]/page.tsx`: badge and the owner's review card.
- **Profiles:** `src/server/profile/service.ts`, `src/lib/profile/{types,public-view}.ts`, `src/features/profile/components/public-profile-preview.tsx`: completed person checks in public profiles.
- **Settings:** `src/features/settings/settings-view.tsx`: the placeholder phone row and button became links to Verification.
- **Shared:**
  - `src/lib/labels.ts`: badge wording, meaning and limitation.
  - `src/lib/auth/types.ts`: new error codes.
  - `src/server/env.ts`: `SMS_TRANSPORT`, `DEV_SMS_DIR`, `VERIFICATION_SECRET`.
  - `src/server/auth/rate-limit.ts`: new limiters.
  - `src/server/logger.ts`: redaction.
  - `src/instrumentation.ts`: expiry sweep.
- **Tests (expected API-shape updates only):**
  - `tests/integration/{listings,discovery,profile}.test.ts`: the public key sets include `verification`.
  - `tests/integration/notifications.test.ts`: the address is confirmed before email is turned on; the settings shape includes `email.verified`.
  - `tests/unit/notifications.test.ts`: the `account` category.
- **Docs:** `README.md`, `.env.example`, `docs/decision-log.md` (D144–D155), `docs/phase-11/api.md` (notes on the Phase 12 changes to email preferences).

## 5. Database changes and migrations

Two migrations. The full table list, constraints, retention and rollback SQL are in [database.md](database.md). In short:

- New tables: `verifications`, `verification_consents`, `verification_audit_events`, `verification_webhook_events`, `email_verification_tokens`, `phone_otp_challenges` and `user_roles`.
- The database enforces:
  - one check per person per type, and one per listing;
  - a number verified on one account only (partial unique index);
  - a phone number only on phone checks and only in `+91` E.164 form;
  - VERIFIED needs `verified_at`;
  - a reviewer is never the subject;
  - a listing review and its consent belong to the listing's owner (trigger).
- The notification CHECK and recipient trigger were widened for the nine new types.
- Everything cascades with the account. A reviewer's id becomes `NULL` if the reviewer's account is deleted.

## 6. Verification categories implemented

Each is separate, with its own status, record and badge. There is no generic "verified" flag anywhere (D144).

| Check          | How it completes                                                                              | Who can complete it                                                    | Validity                                   |
| -------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------ |
| Email          | The person opens the link sent to their sign-in address and presses **Confirm my email**      | The system, on a valid unused token                                    | Until the address changes                  |
| Phone          | The person enters the 6-digit code sent by text                                               | The system, on a correct code                                          | Until removed                              |
| Identity       | An identity verification provider checks the document on its own pages and reports the result | The provider only (signed webhook, or a server-to-server status query) | 12 months, or the provider's date          |
| Listing review | A team member with the reviewer role reviews the live listing                                 | A reviewer only, never on their own listing                            | 12 months, ends when the listing is edited |

**Statuses and transitions (D145).** NOT_STARTED, PENDING, IN_REVIEW, VERIFIED, REJECTED, EXPIRED, CANCELLED, FAILED. The allowed changes are listed per actor in `src/lib/verification/states.ts`:

- **USER** (the person the check is about): start or retry from NOT_STARTED, REJECTED, EXPIRED, CANCELLED or FAILED → PENDING; cancel PENDING, IN_REVIEW or VERIFIED → CANCELLED. **Never** VERIFIED, REJECTED or IN_REVIEW.
- **SYSTEM**: PENDING → VERIFIED (phone only), FAILED, EXPIRED or CANCELLED; IN_REVIEW → CANCELLED or EXPIRED; VERIFIED → EXPIRED.
- **PROVIDER** (identity only): PENDING or IN_REVIEW → IN_REVIEW, VERIFIED, REJECTED, FAILED, EXPIRED or CANCELLED; VERIFIED → REJECTED or EXPIRED.
- **REVIEWER** (listing review only): PENDING → IN_REVIEW, VERIFIED or REJECTED; IN_REVIEW → VERIFIED or REJECTED.

Every change goes through `transition()`. It is a compare-and-swap on the current status, so concurrent changes can't both apply, and it writes an audit event in the same transaction. No API accepts a status from the client. Request bodies are strict, so a `status` field is rejected.

## 7. Provider integrations implemented

- **Email:** the Phase 11 email transports. `dev` writes the email to a file (development only). No real provider.
- **SMS:** `SMS_TRANSPORT=none` (default) or `dev`. `dev` writes the code to a file and sends nothing. Production refuses it.
- **Identity:** the `IdentityProvider` interface (`createSession`, `getStatus`, `cancelSession`, `verifyWebhook`). Built-in helpers:
  - a generic HMAC-SHA256 webhook scheme (`t=<unix>,v1=<hex>` over `"<t>.<raw body>"`), with a 5-minute tolerance, constant-time comparison and several valid signatures accepted during secret rotation;
  - a redirect check (https only; http only on localhost outside production).
- **Test doubles** (`tests/support/verification-fakes.ts`): an SMS capture, an email capture and a fake identity provider. They are installed with `set…ForTests`, which **throws in production**, so a test provider can never mark a real account verified. Nothing in the app imports them.

**No real third-party provider is integrated.** No credentials were invented.

## 8. Provider integrations still awaiting configuration

| Provider                       | Needed for                              | What's needed                                                                                                                                                | Where it plugs in                                                                                                                                         |
| ------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email (SES, Postmark, Resend…) | Email confirmation, email notifications | Product decision (D136), account, verified sending domain, credentials in env vars                                                                           | A transport in `src/server/notifications/email.ts`                                                                                                        |
| SMS (an Indian SMS gateway)    | Phone verification                      | Provider choice, account, **DLT registration** of the sender id and the code template (Indian telecom rules), credentials in env vars, `VERIFICATION_SECRET` | A transport in `src/server/verification/sms.ts` (the `SmsTransport` interface)                                                                            |
| Identity verification          | Identity check                          | Provider choice, contract (data processing terms, where data is kept and for how long), legal review (section 17), webhook secret, credentials in env vars   | An adapter returned by `getIdentityProvider()` in `src/server/verification/providers.ts`; the webhook URL is `/api/webhooks/verification/<provider name>` |

## 9. Consent workflow

- Identity and listing review need explicit consent. Email and phone don't: those checks only confirm a contact detail the person entered themselves, and they collect nothing new.
- Before anything is asked, the identity card has a **What will it involve?** button. It shows the full text: what happens, what we keep, why, how long, that it's optional, how to withdraw, and what the badge doesn't mean.
- Starting a check opens a dialog with the same points. **Continue** stays disabled until the agreement box is ticked.
- The request sends `{ consent: true, consentVersion }`. The server refuses a missing consent or a version other than the current text (`CONSENT_VERSIONS`). Each consent is recorded with the version, time, check and listing.
- **Withdrawing:** cancelling or removing a check marks the consent withdrawn and removes the badge at once. For identity, the provider session is also cancelled.
- **If no identity provider is configured, nothing is recorded**, not even a consent.
- The texts are **drafts** (D150). The identity text must name the provider and its data handling, and a lawyer must review it, before identity checks go live.

## 10. Secure storage implementation, if applicable

**No identity or property documents are stored, because none are collected.** There is no upload endpoint for verification, no storage bucket, and no URL to any document. Identity documents and selfies go only to the provider, on its own pages. The listing review doesn't ask for documents (D151). So there is no evidence to protect, and "Never generate public URLs for identity documents" holds trivially.

What is stored, and how:

| Data                     | Stored as                                                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email confirmation token | SHA-256 only; the token exists only in the email                                                                                                                        |
| Phone code               | HMAC-SHA256 keyed by `VERIFICATION_SECRET` and salted with the challenge id; never the code                                                                             |
| Phone number             | E.164 on the phone check, only while in progress or verified (cleared on cancel), and on code challenges. Shown to its owner masked (`+91 ••••••3210`), never to others |
| Identity                 | Outcome, dates, provider name and the provider's reference. No names, document numbers, Aadhaar, images or provider payloads                                            |
| Webhooks                 | Only `(provider, event id)` for replay protection. The body is never stored or logged                                                                                   |
| Secrets                  | Only in environment variables (`VERIFICATION_SECRET`, provider credentials). Never in the database or logs                                                              |

If evidence upload is ever added (for example ownership documents), it needs an approved policy first. The proposed design: a private bucket, files encrypted at rest, access only to the assigned reviewer through short-lived signed URLs, every access audited, and deletion after the decision.

## 11. Verification badge behavior

- Other members see **only completed checks**, each named separately: "Email verified", "Phone verified", "Identity verified", "Listing reviewed". Identity and listing badges show the date completed.
- Each badge has a plain meaning and limitation, shown in the explainer. For example:
  - "Identity verified": "An identity verification provider reported a successful check… It says who someone is, not how they'll behave, and can't guarantee safety."
  - "Listing reviewed": "It doesn't confirm ownership, the right to let the room, or the property's condition."
- No checks in progress, declined, failed or cancelled are ever shown to others. An expired check disappears the moment it expires: `effectiveStatus` applies at read time, before the sweep runs.
- Badges never include phone numbers, addresses, provider names, references, reviewer identity or notes.
- Badges show at every profile visibility level. They only say that a check was completed.
- No "safe", "guaranteed", "100%", "trusted" or "background checked" wording. A unit test checks the badge texts for these phrases.
- The person's own page (`/settings/verification`) shows all statuses in plain words ("In progress", "Being reviewed", "Not verified", "Couldn't finish", "Expired"…), with no alarming language.

## 12. API endpoints implemented

All are documented in [api.md](api.md):

- **Own checks:** `GET /api/verification/me`.
- **Email:** `POST /api/verification/email/request`, `POST /api/verification/email/confirm`.
- **Phone:** `POST /api/verification/phone/{request,confirm,cancel}`.
- **Identity:** `POST /api/verification/identity/start`, `GET /api/verification/identity/status`, `POST /api/verification/identity/cancel`.
- **Provider webhook:** `POST /api/webhooks/verification/:provider`.
- **Listing review (owner):** `GET|POST /api/listings/:listingId/verification`, `POST /api/listings/:listingId/verification/cancel`.
- **Reviewers:** `GET /api/review/verifications`, `POST /api/review/verifications/:id/start`, `POST /api/review/verifications/:id/decision`.

"Resend" has no separate route: asking again sends a new link or code and replaces the earlier one, subject to the cooldown and limits.

## 13. Notification integration

Nine new types, each with generic copy that never includes notes, numbers or provider details:

- **Account category** (D155): `EMAIL_VERIFIED`, `PHONE_VERIFIED`, `IDENTITY_VERIFIED`, `IDENTITY_NOT_VERIFIED`, `IDENTITY_EXPIRED`.
  - Always on in-app; topic switches don't affect them.
  - They open `/settings/verification`.
  - Results of the person's own action (email and phone confirmed) are recorded already read, and they aren't pushed or emailed.
- **Listings topic:** `LISTING_VERIFICATION_SUBMITTED`, `LISTING_VERIFIED`, `LISTING_VERIFICATION_DECLINED`, `LISTING_VERIFICATION_EXPIRED`. They open the listing.
- **Created and sent:** each notification is created in the same transaction as the result and announced live after commit. Email and push copies go through the Phase 11 outbox.
- **Change to Phase 11:** email notifications can only be turned on while the account's address is confirmed (`409 EMAIL_NOT_VERIFIED`). Queued email copies are skipped if the address is no longer confirmed when they are due. The Settings email switch explains this.

## 14. Security and privacy measures

- **No self-verification:** clients can't set a status anywhere. Transitions are checked per actor on the server. Every change is a compare-and-swap with an audit event.
- **Authorization:**
  - all routes need sign-in except email confirm (token-based) and the provider webhook (signature-based);
  - a listing review is only for the listing's owner (404 otherwise; also enforced by a database trigger);
  - review routes return 404 to non-reviewers;
  - reviewers can't act on their own listings (403, plus a database CHECK);
  - a review started by one reviewer can't be decided by another;
  - reviewer roles need an active account.
- **CSRF:** all state-changing routes except the webhook need the same-origin check and a JSON content type.
- **Email tokens:** 256-bit, hashed, single use, 24 h, tied to the address. The same answer for every failure. The page confirms only on a button press, removes the token from the address bar and sends no referrer.
- **OTP:**
  - HMAC with a server secret, constant-time comparison;
  - 10-minute expiry, 5 wrong tries counted atomically in the database, 60 s cooldown;
  - 5 codes per number per day whoever asks, which stops the app being used to spam a number;
  - "number in use" revealed only after a correct code;
  - no OTP is ever simulated in production.
- **Webhooks:**
  - provider name pattern and a 64 KB body cap;
  - signature and timestamp checked over the raw body, constant time, 5-minute tolerance;
  - replay protection by event id in the same transaction;
  - outcomes that don't fit the current state are ignored (for example after a cancel);
  - always `200 { received: true }`, never echoing input;
  - rate-limited per client address.
- **No test providers in production:** both `set…ForTests` functions throw, the dev SMS transport is refused by env validation and again at send time, and `VERIFICATION_SECRET` is required in production when SMS is configured.
- **Data minimisation:** see section 10. No Aadhaar, documents, selfies or provider payloads. The provider receives only an opaque id and a return URL, never name, email or phone (tested).
- **Logs:** the deny list redacts phone, OTP, token, secret, email, Aadhaar, document and signature fields. Logged events carry ids and codes, not personal details.
- **Rate limits:** see D148 and [api.md](api.md).
- **Mutation check:** I disabled the webhook signature check in the code and ran the integration test. It failed (200 instead of 401). I restored the file and confirmed the change was gone.

## 15. Tests actually executed and results

All runs are on this machine on 2026-12-04.

**Unit and integration** (`node scripts/vitest.mjs run`, the same as `npm test`): **30 files, 811 tests, all passed** (297 s).

- Unit: 15 files, 382 tests. `tests/unit/verification.test.ts` has **47**:
  - transitions per actor and `effectiveStatus`;
  - Indian number normalisation and masking;
  - strict request schemas (no status field accepted);
  - badges (completed only; no over-promising wording);
  - consent text coverage;
  - notification catalog and copy;
  - HMAC webhook signatures (tampering, wrong secret, replayed or future timestamps, rotation);
  - redirect safety;
  - test providers refused in production;
  - env validation (`SMS_TRANSPORT`, `VERIFICATION_SECRET`).
- Integration: 15 files against a real PostgreSQL with the real migrations. `tests/integration/verification.test.ts` has **30**:
  - **Email:** unavailable without a provider; only a hash stored; confirms once without a session; one identical error for unknown, malformed, replaced, expired and changed-address links; cross-site and rate limits; a failed send leaves no link; sign-in needed; email notifications gated; queued copies skipped.
  - **Phone:** unavailable without SMS; only an HMAC stored; confirms once; locks after 5 wrong tries; 10-minute expiry and cooldown; per-number daily cap; one account per number, revealed only after a correct code; the public badge never shows the number; client-sent status rejected.
  - **Identity:** unavailable with nothing recorded; consent to the current text needed; no personal details sent to the provider; only signed fresh webhooks apply; replays ignored; generic decline wording; a late webhook can't revive a cancelled check; withdrawal removes the badge; status asked of the provider, not the browser; expiry hides the badge at once, then the sweep records it and notifies.
  - **Listing review:** owner-only, live listing, confirmed email and consent; queue and actions only for reviewers, never on their own listing; decline with a private note, then approve, with badge, notices and audit trail; editing ends the review; owner withdraw and remove.
  - **Overview:** sign-in only, separate statuses per check.
- **Earlier phases' integration tests were updated only for the intended API-shape changes** (section 4). The first full run after the Phase 12 changes had 10 failures, all from those shape changes. They were fixed, and the suite now passes.

**End to end** (`npm run test:e2e`, Playwright on Microsoft Edge against the production build): 73 tests. The first full run gave **71 passed, 2 failed**:

1. `verification.spec.ts`, "each check is separate…": the assertion matched the consent text twice, because the closed `<dialog>` stays in the page. **Test fix:** the assertion now matches only the visible copy. The app behaved correctly.
2. `messaging.spec.ts` (Phase 10), "two matched members chat live…": `read ECONNRESET` on an API request near the end of the test, a dropped connection rather than a wrong answer. Phase 12 changed no messaging code.

I then re-ran `verification.spec.ts` and `messaging.spec.ts` together: **8 passed, 0 failed**. These include the failed messaging test, all 3 desktop verification tests and the mobile one. I did not re-run the whole e2e suite after the fix.

Phase 12 e2e coverage:

- the four separate checks, and the honest "not available" states, with the API refusing too;
- the email confirm page (button press, token removed from the address bar, invalid and incomplete links);
- the full listing review: blocked before email confirmation, consent dialog, non-reviewer gets 404, role granted by the dev script, start and approve, visitor sees "Listing reviewed" with its limitation, owner sees "Verified";
- the verification page on a phone-sized screen with no horizontal overflow.

**Not tested in a browser:** the declined and expired states in the UI (they are covered at API level), and a real SMS, email or identity provider (none exists).

## 16. Build, lint, and type-check results

| Command                                              | Result                                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` (`next typegen && tsc --noEmit`) | Passed, no errors                                                                                                                           |
| `npm run lint` (ESLint)                              | Passed, no warnings or errors                                                                                                               |
| `npx prettier --check .`                             | All files formatted                                                                                                                         |
| `npm run build`                                      | Passed. New routes: `/settings/verification`, `/settings/verification/review`, `/verify-email` (partial prerender) and the API routes above |

## 17. Legal or provider dependencies still pending

These need people outside engineering. **Technical controls aren't legal compliance, and none is claimed.**

- **Identity provider (blocked):** choosing a provider, the contract and data processing terms, and where and for how long it keeps data. The legal basis and notice under India's **Digital Personal Data Protection Act, 2023** (and its rules) need a lawyer's review.
- **Aadhaar (blocked):** nothing Aadhaar-related may be built without legal review. Only entities and processes permitted by **UIDAI** under the Aadhaar Act and its regulations can authenticate or do offline verification. Storing Aadhaar numbers is restricted. This codebase stores none and doesn't integrate Aadhaar.
- **SMS:** a provider, plus **DLT** registration of the sender id and the code template under TRAI's commercial-communication rules.
- **Email:** a provider and sending domain (D136).
- **Consent texts (D150):** draft. They need legal review, and the provider's details for identity.
- **Human-review policy (D151, D152):** who may review, their training, the checklist, how declines are explained and appealed, conflicts of interest, and how reviewer access is granted and removed in production. **No approved policy exists.** The code and UI follow a Proposed checklist and say so.
- **Retention (D154):** periods for verification records, consents, audit events, OTP challenges and webhook ids. Also how deletion requests interact with audit records.
- **Badge wording:** the meanings and limitations should be confirmed by product and legal, so they don't over-promise.

## 18. Known limitations

- No real email, SMS or identity provider: on a default server, email, phone and identity all show "not available".
- No ownership or document check for listings. "Listing reviewed" is a review of the listing's details only.
- No admin console: roles are granted by script locally or SQL in production. There is no reviewer audit UI, although the audit events are recorded.
- Rate limits other than the per-number cap and attempts are in memory per instance, as in earlier phases.
- There is no appeal flow for a declined listing review. The owner can edit and ask again.
- Changing the email address isn't possible in the app yet. If it changes, pending links stop working, because a link is tied to the address it was sent to.
- No time-based clean-up of expired tokens, old OTP challenges or webhook ids (D154).
- The expiry sweep runs in-process every 5 minutes on each instance with `NOTIFICATION_WORKER=on`. It is idempotent: compare-and-swap, with notification dedupe keys. Badges hide expired checks at read time regardless.
- **Startup race:** in the e2e logs, the sweep and the Phase 11 delivery worker each logged one warning (`*_failed`) at server start, before the test database was ready. Both recover on the next run.
- The UI's declined and expired states aren't covered by browser tests (API tests cover them).
- Only Indian mobile numbers are accepted.

## 19. Manual verification instructions

1. `npm run db:dev`, then `npm run db:migrate`. In `.env`, set `EMAIL_TRANSPORT=dev` and `SMS_TRANSPORT=dev`, then run `npm run dev`.
2. Sign up, then open **Settings → Verification**. Four sections appear, each "Not started". Identity says it isn't available yet; **What will it involve?** shows the consent points.
3. **Email:** press **Send confirmation email**. Open the newest file in `.data/dev-mail/` and open the link. The token leaves the address bar. Press **Confirm my email**: the status is "Verified", and Notifications has "Your email address is confirmed". Opening the same link again shows "This link isn't valid any more".
4. **Notifications:** in Settings → Notifications, the Email switch can now be turned on. Before step 3 it was disabled with an explanation.
5. **Phone:** enter `98765 43210` and press **Send code**. Read the code from the newest file in `.data/dev-sms/`. Enter it and press **Confirm**. A wrong code shows the tries left; the right code gives "Verified". **Remove this number** clears it.
6. **Listing review:** create a listing, then approve it with `node scripts/dev-moderate-listing.mjs <id> approve`. On the listing's page, use **Ask for a review**: the box must be ticked before **Continue** works. The status is "In progress".
7. **Reviewer:** sign up a second account, then run `node scripts/dev-grant-role.mjs <second email> grant`. As that account, open Settings → Verification → **Open the review queue**, then **Start review**, then **Decline** with a note, or **Approve**.
8. As a third account, open the listing in Discover:
   - after an approval, it shows "Listing reviewed" with its limitation;
   - after a decline, it shows nothing, and only the owner sees the note.
9. As the owner, edit the listing: the review ends and the badge disappears.
10. **Never** use `dev` transports or the script against production. Both refuse to run there.

## 20. Confirmation that Phases 0–11 remain functional

- All 811 unit and integration tests pass, covering every phase.
- 71 of 73 e2e tests passed in the full run. The two failures are explained in section 15, and both passed when re-run.
- Intended behaviour changes to earlier phases:
  - **Public profile and listing DTOs** gained a `verification` array (only completed checks).
  - **Phase 11:** email notifications need a confirmed address, and the settings response has `email.verified`.
  - **Settings:** the placeholder phone row and button now link to Verification.
  - **Listings:** editing a live listing ends its review. The edit itself is never blocked: if a reviewer changes the review at the same moment, the edit still goes through.

## 21. Readiness assessment for Phase 13

- **Ready to build on:**
  - separate check records with statuses, transitions and audit events;
  - a role table and server-side role checks;
  - a reviewer workflow pattern: queue, start, decide, note, audit;
  - badge DTOs on profiles and listings;
  - account notifications.
- **For trust and safety features:** they can read completed checks through `personChecks` / `listingChecks` (for example to weigh reports), and can reuse `user_roles` for new staff roles.
- **An admin console** (later phase) should add role management with audit, a view of verification audit events, and the retention clean-up jobs.
- **Before identity or phone go live:** a provider decision, legal review and configuration (sections 8 and 17). The code needs only an adapter or transport and env vars. No schema change is expected.
- Phase 13 was not started.
