# Phase 11: notifications — completion report

Date: 2026-12-04. Status: **implemented; in-app notifications are tested end to end. Email has no real provider. Browser push is implemented and tested against a simulated push service, but has not been tried with a real browser and push service.** Decisions D129–D143 in the [decision log](../decision-log.md) are Proposed.

Related: [API, realtime events and service worker](api.md) · [database, outbox, retention and rollback](database.md).

## Status at a glance

| Area                                                                                 | Status                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In-app notifications (records, list, unread count, mark read, mark all read, paging) | **Implemented and tested** (integration and e2e)                                                                                                                                                                                                                                                                    |
| Event integration: match, message, inquiry (5 events), listing approved/rejected     | **Implemented and tested** (integration; match and inquiry also e2e)                                                                                                                                                                                                                                                |
| Live updates (badge, list, pop-up) over the Phase 10 stream                          | **Implemented and tested** (integration and e2e)                                                                                                                                                                                                                                                                    |
| Preferences (4 topics + email)                                                       | **Implemented and tested** (integration and e2e)                                                                                                                                                                                                                                                                    |
| Outbox, retries, dedupe, skip rules                                                  | **Implemented and tested** (integration, with fake transports)                                                                                                                                                                                                                                                      |
| Email channel                                                                        | **Implemented, but no provider is configured or integrated.** Default `none`: email can't be turned on. `dev` writes files (unit-tested). **No email has ever been sent to a real inbox**                                                                                                                           |
| Browser push (VAPID, encryption, service worker, subscribe/unsubscribe)              | **Implemented, but not configured externally.** Encryption matches the RFC 8291 test vector; the send path is tested with a fake push service that decrypts the payload. **Not verified with a real browser and push service:** the e2e server has no VAPID keys, and Playwright can't grant or receive real pushes |
| Security, verification, safety and admin notifications                               | **Not implemented**: those features don't exist yet (Phase 12+)                                                                                                                                                                                                                                                     |
| Real email provider (SES, Postmark, Resend…)                                         | **Blocked**: needs a product decision, an account and credentials                                                                                                                                                                                                                                                   |
| Multi-instance live delivery                                                         | **Blocked by infrastructure**: same as Phase 10 (D121). The outbox itself is multi-instance safe                                                                                                                                                                                                                    |

## 1. Repository audit summary

Before building, I checked for any existing notification, email, push, queue or job infrastructure. There was none: no email library or provider, no service worker, no job queue or cron, and no notification tables. The Settings page had a Phase 1 **demo** Notifications section (local switches that saved nothing), and the README said "no email, push or in-app notifications yet (Phase 11)".

What existed and could carry notifications:

- the Phase 10 realtime stream (Server-Sent Events, `GET /api/realtime`) with an in-process per-user bus;
- the API pipeline: `apiRoute`, `requireApiUser`, `checkSameOrigin`, `readJsonBody`, `jsonOk` and `jsonError`, rate limiters, the redacting logger, and keyset cursors;
- transactional services for every event source: `setRoommateAction` (matches), `createInquiry` and `applyInquiryAction`, `sendMessage` and `markRead`, `approveListing` and `rejectListing`, and the development moderation script;
- `instrumentation.ts`, for start-up work;
- the toast system and the navigation badge (Phase 10 unread messages).

## 2. Existing infrastructure reused

- **Realtime:** the same stream and bus, with two new event types (`notification`, `notifications-read`). No new connection.
- **API conventions:** every new route uses the existing helpers, error shape, same-origin check, rate-limit mechanism and uniform 404s.
- **Paging:** the Phase 7 keyset cursor helpers.
- **Transactions:** notifications are created inside the existing transactions of the source events, so an event and its notifications commit together.
- **Visibility rules:** the in-app text uses the same "Hidden or inactive person → a member" and "listing public?" rules as Matches, Messages and Inquiries.
- **UI:** design-system primitives (`Switch`, `Button`, `EmptyState`, `ErrorState`, `Avatar`, `LoadMore`, `Toast`), the navigation config and the Settings page.
- **Sessions:** push subscriptions cascade with the session row, so sign-out stops push with no new code.

No new runtime dependency was added. Web Push uses `node:crypto` (D137).

## 3. Files created

- `prisma/migrations/20261211000000_notifications/migration.sql`
- `src/lib/notifications/`: `types.ts`, `catalog.ts` (types, topics, generic copy, delays, defaults), `copy.ts` (in-app wording, destinations, `isSafeAppPath`), `validation.ts`
- `src/server/notifications/`:
  - `service.ts`: create, group, list, mark read, announce
  - `render.ts`: text and avatar at read time
  - `delivery.ts`: outbox worker
  - `email.ts`: transport interface, dev transport, email content
  - `web-push.ts`: RFC 8291 and RFC 8292
  - `push.ts`: subscriptions and VAPID config
  - `preferences.ts`, `settings.ts`, `http.ts`
- `src/app/api/notifications/`: `route.ts`, `unread-count/`, `[notificationId]/read/`, `read-all/`, `preferences/`, `push-subscriptions/`, `push-subscriptions/check/`
- `src/app/(app)/notifications/`: `page.tsx`, `loading.tsx`, `[notificationId]/page.tsx`
- `src/features/notifications/`: `notification-center.tsx`, `open-notification.tsx`, `notification-toasts.tsx`, `notification-settings.tsx`, `push-client.ts`, `shared.tsx`
- `public/sw.js`: the service worker
- `scripts/generate-vapid-keys.mjs`
- `tests/unit/notifications.test.ts`, `tests/integration/notifications.test.ts`, `tests/e2e/notifications.spec.ts`
- `docs/phase-11/`: `api.md`, `database.md`, this report

## 4. Files modified

| File                                                                         | Change                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `prisma/schema.prisma`                                                       | 4 models, 3 enums, relations on User, Session, Listing, Match, Conversation, ListingInquiry                                                                        |
| `src/server/env.ts`                                                          | `EMAIL_TRANSPORT`, `EMAIL_FROM`, `DEV_MAIL_DIR`, `VAPID_*` (all or none), `NOTIFICATION_WORKER`; dev email refused in production                                   |
| `src/server/discovery/roommates.ts`                                          | Mutual like → match notifications for both people                                                                                                                  |
| `src/server/inquiries/service.ts`                                            | Inquiry created → owner. Accept, decline, close → sender. Withdraw → owner. The owner acting reads their "received" notification. Actions now run in a transaction |
| `src/server/messaging/service.ts`                                            | Message → grouped notification for the recipient. Reading or replying marks it read                                                                                |
| `src/server/listings/moderation.ts`, `scripts/dev-moderate-listing.mjs`      | Approve and reject → owner                                                                                                                                         |
| `src/lib/messaging/types.ts`                                                 | Realtime event union includes notification events                                                                                                                  |
| `src/features/messages/realtime-provider.tsx`                                | Notification unread count, new events, refresh on reconnect and when the tab becomes visible                                                                       |
| `src/features/messages/messages-shell.tsx`, `conversation-view.tsx`          | Type guards for the wider event union                                                                                                                              |
| `src/components/layout/nav-config.ts`, `app-navigation.tsx`                  | Notifications nav item with badge; mobile top-bar bell; the "Preview" pill is icon-only below 360 px so the bar fits 320 px                                        |
| `src/components/ui/toast.tsx`                                                | `notification` tone and an action link                                                                                                                             |
| `src/app/(app)/layout.tsx`                                                   | Mounts the notification pop-ups                                                                                                                                    |
| `src/app/(app)/settings/page.tsx`, `src/features/settings/settings-view.tsx` | Real notification settings replace the demo section                                                                                                                |
| `src/features/auth/api-client.ts`                                            | `deleteJson`                                                                                                                                                       |
| `src/lib/auth/routes.ts`                                                     | `/notifications` protected                                                                                                                                         |
| `src/lib/auth/types.ts`                                                      | `NOTIFICATION_NOT_FOUND`, `EMAIL_UNAVAILABLE`, `PUSH_UNAVAILABLE`                                                                                                  |
| `src/server/auth/rate-limit.ts`                                              | 3 limiters                                                                                                                                                         |
| `src/instrumentation.ts`                                                     | Starts the delivery worker (only when the environment is valid)                                                                                                    |
| `next.config.ts`                                                             | `/sw.js` headers: no-cache, JS content type, `Service-Worker-Allowed: /`                                                                                           |
| `tests/integration/messaging.test.ts`                                        | The read-receipt test now also expects the new `notifications-read` event                                                                                          |
| `tests/unit/proxy-and-env.test.ts`                                           | `/notifications` protected, `/sw.js` public                                                                                                                        |
| `README.md`, `.env.example`, `docs/decision-log.md`                          | Phase 11 state, variables, docs, D129–D143                                                                                                                         |

## 5. Database changes

Additive only (details, constraints and rollback SQL in [database.md](database.md)):

- `notifications`: recipient, type and typed target foreign keys, `dedupe_key` unique per user, `item_count`, `event_at`, `read_at`. **No text is stored.**
- `notification_preferences`: 4 topics plus `email_enabled`. No row = defaults.
- `push_subscriptions`: endpoint, keys and **session** (cascade on sign-out).
- `notification_deliveries`: the outbox. One row per notification per channel, with status, attempts, next attempt, failure code and provider id.
- Database backstops:
  - type ↔ target CHECK;
  - recipient-is-a-party trigger;
  - subscription-session trigger;
  - partial unique "one unread message notification per conversation";
  - https-only endpoints.

## 6. APIs implemented

| Method and path                                    | Purpose                                                                    |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| `GET /api/notifications?cursor=&limit=`            | Own notifications, newest first, with `unread` and `nextCursor`            |
| `GET /api/notifications/unread-count`              | `{ unread }`                                                               |
| `POST /api/notifications/:id/read`                 | Mark one read; returns it with its `href`. 404 for anyone else's           |
| `POST /api/notifications/read-all`                 | Mark all read                                                              |
| `GET /api/notifications/preferences`               | Topics, email switch, channel availability, public VAPID key, device count |
| `PATCH /api/notifications/preferences`             | Partial update. 409 for email without a provider                           |
| `POST /api/notifications/push-subscriptions`       | Register this browser (allowlisted push services). 409 without VAPID       |
| `DELETE /api/notifications/push-subscriptions`     | This browser, or `{ all: true }`                                           |
| `POST /api/notifications/push-subscriptions/check` | Is this browser registered for me?                                         |

All are authenticated. The recipient is always the session user. Writes need a same-site origin and are rate limited. See [api.md](api.md).

## 7. Supported notification events

| Event                                  | Recipient                                                        | In-app | Email (if on)                   | Push (if on)                  |
| -------------------------------------- | ---------------------------------------------------------------- | ------ | ------------------------------- | ----------------------------- |
| Mutual match                           | first liker (unread); the person who completed it (already read) | ✓      | ✓                               | ✓                             |
| New message (grouped per conversation) | the other person                                                 | ✓      | ✓ after 15 min, if still unread | ✓ after 30 s, if still unread |
| Inquiry received                       | listing owner                                                    | ✓      | ✓                               | ✓                             |
| Inquiry accepted                       | sender                                                           | ✓      | ✓                               | ✓                             |
| Inquiry declined                       | sender                                                           | ✓      | ✓                               | – (not lock-screen news)      |
| Inquiry closed                         | sender                                                           | ✓      | –                               | –                             |
| Inquiry withdrawn                      | owner                                                            | ✓      | –                               | –                             |
| Listing approved                       | owner                                                            | ✓      | ✓                               | ✓                             |
| Listing rejected                       | owner (no reason in the notification)                            | ✓      | ✓                               | ✓                             |

**No notification** (deliberately): one-sided likes and passes, unmatch, the owner opening an inquiry, your own actions.

**Not implemented, because the feature doesn't exist yet:** new sign-in or password change, verification results, safety reports and admin actions. "Security-critical notifications that can't be turned off" therefore has **no events to apply to yet**. The policy for Phase 12+ is in §20.

## 8. In-app notification features

- **Navigation:** "Notifications" with an unread badge in the sidebar and rail. On phones, a **bell in the top bar** whose label includes the count ("Notifications, 3 unread"); the five-item bottom bar is unchanged.
- **`/notifications`:**
  - newest first, unread highlighted, with an "Unread" label for screen readers;
  - relative times on `<time datetime>`;
  - avatar or topic icon;
  - "Mark all as read", "Load more", and a link to settings;
  - an empty state, a loading skeleton, and error messages for paging and mark-all failures;
  - live updates; after a reconnect the first page is re-read and merged in.
- **Opening a notification** marks it read and goes to its page (match, conversation, inquiry or listing). Notifications whose target is gone (for example an ended match) open `/notifications/:id`, which says so.
- **`/notifications/:id`** is the landing page for pop-ups, push and email. It marks the notification read on the server, then goes to the server-built link, checked again in the browser. It explains a missing or foreign notification ("check you're signed in to the right account") and has a retry for errors.
- **Pop-ups:** a toast with "View" for each new unread notification. They don't appear on the notifications page, for messages while in Messages, or for a grouped message count going up. Announced politely, and never the only place information appears.

## 9. Email integration status

**Implemented but not externally configured: no real email provider exists in this project.**

- The `EmailTransport` interface (`send(message) → { ok, providerMessageId } | { ok: false, retry, code }`) takes an idempotency key per delivery.
- `EMAIL_TRANSPORT=none` (default): the Email switch is disabled with "aren't available yet". The API refuses to turn it on (409). Any queued email is skipped as `email-not-configured`.
- `EMAIL_TRANSPORT=dev`: writes `<deliveryId>.json` to `DEV_MAIL_DIR` (git-ignored `.data/dev-mail`). Refused in production. Unit-tested against a real temporary folder.
- **Content:** generic subject and body, link to `/notifications/:id` (sign-in required), link to the settings. No names, listing titles, message text or account data (integration-tested).
- **Not done:** a real provider, bounce and complaint handling, unsubscribe headers (`List-Unsubscribe`), and email address verification (Phase 12). Email is opt-in (off by default) partly because addresses aren't verified yet.

**No email has been delivered to any inbox.** `SENT` in the outbox means the transport accepted it: with `dev`, that the file was written.

## 10. Browser push integration status

**Implemented but not externally configured.**

- **Server:** RFC 8291 encryption and RFC 8292 VAPID with `node:crypto`.
  - The unit test reproduces the **RFC 8291 Appendix A test vector byte for byte**.
  - The VAPID JWT verifies with the public key (unit test).
  - The integration test sends a push to a fake push service, then **decrypts it with an independent RFC 8291 decryptor** and checks the payload.
  - During development, the output was also checked against the reference `http_ece` and `web-push` libraries (installed outside the project only).
- **Responses:** 404/410 → subscription deleted; 429/5xx/network → retry with backoff; other 4xx → failed; 5 consecutive failures → subscription deleted. Requests refuse redirects and time out after 10 s.
- **SSRF protection:** endpoints are restricted to FCM, Mozilla autopush, Apple and Windows push hosts (https, no port, no credentials).
- **Browser:**
  - the permission prompt appears **only after pressing "Turn on"** in Settings;
  - after "Block" it is never requested again, and the UI explains how to allow it in the browser;
  - "unsupported" states cover browsers without push (for iPhone and iPad, the UI says to add the app to the Home Screen first);
  - turning off works for this browser or for every browser.
- **Service worker:** shows the generic title and text. On click it opens only a safe same-site path (falls back to `/notifications`). It caches nothing.
- **Payload:** `{ title, body, url: "/notifications/:id", tag }`, generic and encrypted.
- **Not verified:** a real subscription in a real browser receiving a real push from FCM, Mozilla, Apple or WNS. The e2e server has no VAPID keys, and the e2e test checks the "not available" state and that no permission prompt or service worker appears.

## 11. Real-time updates implemented

- `notification` (new, or a grouped message notification with a new count) and `notifications-read` (with the new unread count) go to the recipient's own streams, **after commit**.
- The badge, list and pop-ups update live. Marking read in one tab updates the others.
- Reading a conversation updates the notification badge too.
- On reconnect and when the tab becomes visible, counts and the first page are re-read, so a missed event changes nothing.
- Same single-instance limit as Phase 10 (D121). Notifications are always saved first, so on a second instance they still appear on the next fetch.

## 12. User preference behavior

- **Topics** (matches, messages, inquiries, listings) are **on** by default. Off means **no notification about that topic in any channel, in-app included**, from then on. The feature pages still show everything (D135, to confirm).
- **Email** is **off** by default and can only be turned on when a provider is configured.
- **Browser push** is per browser, off until "Turn on". Turning a topic off also skips queued push and email copies for it.
- Each switch saves at once, with a "saved" toast. A failed save reverts the switch and shows why.
- Changes apply to future notifications. Existing ones stay.

## 13. Security and privacy measures

- **Authentication** on every endpoint. **The recipient is always the session user**; no endpoint takes a user id. Body schemas are strict, so unknown keys such as `userId` are rejected.
- **IDOR:** the same 404 for someone else's, unknown and malformed ids. Mark-read and mark-all only touch your own rows (tested).
- **Ownership in the database:**
  - a notification's recipient must be a party to its target (trigger);
  - a push subscription must match its session's user (trigger);
  - push DELETE and check only see your own rows.
- **Safe destinations:** links are built on the server from type and UUID, and checked again with `isSafeAppPath` in the browser and the service worker. Nothing navigates to a URL taken from a request or payload.
- **Minimal payloads:**
  - email and push are generic;
  - in-app text never includes message text, introductions or rejection reasons;
  - responses include no ids beyond the notification's own, no emails and no dedupe keys (tested);
  - names and photos follow current visibility.
- **Secrets:**
  - VAPID and email settings come from the environment, are validated at start-up, and errors never echo values;
  - the private key never leaves the server (the settings endpoint returns only the public key);
  - push endpoints and keys are never returned or logged;
  - the key generator prints to stdout only.
- **SSRF:** the push endpoint allowlist; no redirects; timeouts.
- **Provider errors:** stored as short codes, never raw text. Failures never affect the in-app notification or the user's request.
- **Logs:** only ids, types and codes.
- **CSRF:** same-origin check on all writes (tested). **Rate limits** on reads, writes and push changes.
- **Shared devices:** push stops at sign-out (session cascade, tested).

## 14. Tests actually executed and results

All run on 2026-12-04 on Windows 11, Node 22.

| Command                                                                                  | Result                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test` (unit + integration, real PostgreSQL 18 with the real migrations), final code | **28 files, 734 tests passed** (616 s)                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run test:unit`, final code                                                          | **14 files, 335 tests passed**                                                                                                                                                                                                                                                                                                                                                                            |
| `tests/unit/notifications.test.ts`                                                       | **53 passed**                                                                                                                                                                                                                                                                                                                                                                                             |
| `tests/integration/notifications.test.ts`                                                | **34 passed**                                                                                                                                                                                                                                                                                                                                                                                             |
| `npm run test:e2e` (Playwright, Edge, production build), first run                       | **64 passed, 5 failed.** Two real Phase 11 bugs, both fixed: "Mark all as read" returned 500 (see "Found during testing" in §17), and the mobile top bar overflowed by 46 px at 320 px wide after the bell was added (4 older phone-width tests caught it). The "Preview" pill is now icon-only below 360 px                                                                                              |
| `npm run test:e2e`, after the fixes (rebuilt)                                            | **68 passed, 1 failed.** The failure is in a Phase 9 test (`inquiries.spec.ts`, "the owner sees received inquiries…"): `getByText("New")` briefly matched a second, hidden copy of the card while the page streamed in (strict-mode violation). It passed in the first run, and **6 of 6** times when repeated alone (`--repeat-each 6`). Treated as an intermittent timing issue in that test, not fixed |

The regression test for the 500 was confirmed to **fail without the fix** and pass with it.

New tests:

- **Unit** (`tests/unit/notifications.test.ts`, 53):
  - catalog and defaults;
  - in-app copy;
  - destinations, built only from UUIDs;
  - `isSafeAppPath` (15 cases including `//`, schemes, `..`, backslash and control characters);
  - preference and subscription validation;
  - the push endpoint allowlist (14 cases including the metadata IP, localhost, look-alike hosts, ports and credentials);
  - email content;
  - the dev email transport (writes one file, sends nothing);
  - the RFC 8291 test vector;
  - bad keys and oversized payloads;
  - VAPID JWT claims and signature verification;
  - `sendPush` status mapping (201, 404, 410, 429, 503, 400, 403, 413, network error, invalid keys);
  - env validation (all-or-none VAPID without echoing the key, the subject format, dev email refused in production).
- **Integration** (`tests/integration/notifications.test.ts`, 34):
  - **Events:**
    - a one-sided like notifies nobody;
    - a mutual like notifies the first liker (unread) and the person who completed it (read);
    - repeated likes change nothing;
    - an unmatch notifies nobody and the old notification loses its link;
    - a re-match notifies again;
    - a hidden person is shown as "a member";
    - an inquiry reaches the owner, not the sender, and the introduction isn't included;
    - "viewed" reads the owner's notification and tells the sender nothing;
    - accept, decline and close reach the sender; withdraw reaches the owner;
    - approve and reject reach the owner, without the reason.
  - **Messages:** grouped (count 3), the recipient only, no text, read when the conversation is read, a new one after that, read on reply; reading only part of the conversation keeps it unread.
  - **API:**
    - 401 everywhere without a session;
    - paging: 25 notifications in 3 pages, no overlap, newest first;
    - bad cursor or limit → 400;
    - mark one read (idempotent, returns `href`) and mark all read;
    - IDOR: someone else's notification → 404 and stays unread; a malformed or unknown id → 404;
    - mark-all touches only your own;
    - CSRF → 403;
    - live events reach the recipient's streams only;
    - no private data in responses.
  - **Preferences:** defaults, partial save, validation (empty, wrong type, unknown key), email → 409 without a provider, a topic off creates nothing.
  - **Email delivery:**
    - queued only when on;
    - sent with generic content and an idempotency key;
    - processed once;
    - skipped safely without a provider;
    - retried with backoff and failed after 5 attempts, with the notification kept;
    - message email delayed and skipped once read;
    - skipped after email is turned off.
  - **Push:**
    - 409 without VAPID;
    - 6 bad endpoints and bad keys → 400;
    - registers without echoing keys; `devices` and the public key in settings;
    - only the owner can see or remove a browser;
    - sign-out removes it;
    - an encrypted, generic push is decrypted and checked;
    - 410 forgets the browser and keeps the notification;
    - 503 retries;
    - no browser → skipped.
  - **Reliability:** the same event twice creates one notification; marking read works even when `created_at` is ahead of the app clock (every path, regression test for the e2e 500); the database refuses a notification for a non-party and a notification without a target; deleting the target deletes the notification.
- **E2E** (`tests/e2e/notifications.spec.ts`, 5):
  - a live match pop-up and badge → View → the match page, with the badge cleared;
  - an inquiry appears live in the owner's list (no pop-up there, no introduction text) → opens the inquiry → mark all read;
  - settings persist after a reload; email and push "not available"; no permission prompt or service worker;
  - someone else's or an unknown notification isn't available, and the owner's stays unread;
  - mobile: the top-bar bell with its count opens the center, with no horizontal scroll.

**Not run:** real email delivery, real browser push, Safari and Firefox, and a multi-instance deployment.

## 15. Build, lint, and type-check results

| Command                                              | Result                                                                                                                 |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` (`next typegen && tsc --noEmit`) | Passed, no errors                                                                                                      |
| `npm run lint`                                       | Passed, no warnings or errors                                                                                          |
| `npm run format:check`                               | Passed ("All matched files use Prettier code style!")                                                                  |
| `npm run build`                                      | Passed. `/notifications` and `/notifications/[notificationId]` are partially prerendered; the 7 API routes are dynamic |

## 16. Provider configuration still required

1. **Email:** choose a provider (D136) and add it as a transport in `src/server/notifications/email.ts`, with its credentials in env vars. Set `EMAIL_FROM` to a verified sender, set up SPF, DKIM and DMARC for the sending domain, and handle bounces, complaints and `List-Unsubscribe`. Verify email addresses first (Phase 12).
2. **Web Push:** run `node scripts/generate-vapid-keys.mjs mailto:ops@<your-domain>` once per environment. Put the three values in the host's secret store (not in git), and keep them stable, because changing keys makes every browser turn push on again. Serve over https.
3. **`APP_ORIGIN`** must be the public https origin, because email links use it.
4. **Worker:** runs inside the app process by default. On serverless hosting without a long-lived process, set `NOTIFICATION_WORKER=off` and call `processDueDeliveries()` from a scheduled job instead.

## 17. Known limitations

### Found during testing: database session time zone (pre-existing, not fixed here)

The first full e2e run failed with a 500 from "Mark all as read". The cause:

- The app's database connections (`src/server/db.ts`, since Phase 2) don't set a session time zone. The local, test and e2e PostgreSQL (`embedded-postgres`) uses the machine's zone, `Asia/Calcutta` here.
- In that setup the Prisma pg adapter writes and reads `timestamptz` values without an offset. Times written by the app are stored 5 h 30 min **earlier** than the real instant. They read back unchanged, so the app is consistent with itself.
- They disagree with anything the database computes. Measured: SQL `now()` reads back 19,800,003 ms ahead of `Date.now()`.
- The development moderation script writes `now()`, so its approval notification looked 5.5 h newer than the app's "read" time, and the `read_at >= created_at` CHECK refused the update.

What Phase 11 changes:

- Every "mark read" now sets `read_at = GREATEST(app time, created_at)`.
- No notification code uses SQL `now()`.
- A regression test covers it: it fails without the fix and passes with it.

This is also right in production, where app instances' clocks can differ slightly.

**Not changed:** the connection time zone. A PostgreSQL server running in UTC (the usual production setup) is not affected. On a non-UTC server:

- the dev moderation script's listing and notification timestamps (from `now()`) display 5.5 h ahead;
- Phase 9's "20 inquiries per rolling 24 hours" counts timestamps all written by the app, so it is unaffected;
- any future SQL that compares against `now()` would be wrong.

**Recommended fix:** add `options: "-c TimeZone=UTC"` to the `PrismaPg` config. It touches every phase's timestamps, and in an existing non-UTC local database it shifts already-stored times by the offset. That is why it is left for a decision instead of being slipped into Phase 11.

### Other limitations

- No real email provider (above). No email address verification.
- Push isn't verified with a real browser and push service. Safari push needs the site installed to the Home Screen on iOS. Notification icons use `/icon.svg`, which some platforms may not render.
- Live updates are single-instance (D121). Rate limits are in memory per instance.
- No time-based retention clean-up (D142).
- Topic switches only; no per-channel-per-topic matrix, quiet hours or digests.
- Preferences only affect future notifications.
- No security, verification, safety or admin notifications (the features don't exist).
- Read receipts still can't be turned off (D123); not part of this phase's settings.
- The notification list is capped at 50 per page; there is no delete or archive.

## 18. Manual verification instructions

1. `npm run db:dev`, then `npm run db:migrate`, then `npm run dev`. Sign up two people (two browsers or one private window) and give both a profile, housing preferences in the same city, and lifestyle answers.
2. **Match:** A likes B in Discover. B likes A. B sees "It's a match"; A gets a pop-up and a badge on Notifications without reloading. Click **View**: A lands on the match and the badge clears.
3. **Messages:** B sends A three messages while A is on Home. A's Notifications shows one "3 new messages from …". Open Messages and read the conversation: the notification is read.
4. **Inquiry:** A creates a listing and submits it; approve it with `node scripts/dev-moderate-listing.mjs <id> approve` ("Your listing has been approved"). B asks about the room: A sees "New inquiry about …". A accepts: B sees "accepted".
5. **Settings:** Settings → Notifications. Turn Messages off, reload: still off. Messages from now on create no notification. Email shows "not available".
6. **Email (dev):** set `EMAIL_TRANSPORT=dev` in `.env` and restart. Turn Email on, trigger an event, and look in `.data/dev-mail/`: one JSON file per email, with generic text. Messages take 15 minutes and are skipped if read first.
7. **Push (local):**
   - generate keys and put them in `.env`, then restart;
   - on `http://localhost:3000` in Chrome or Edge, Settings → Browser notifications → **Turn on** → allow;
   - trigger a match from the other account; a system notification "You have a new roommate match" appears;
   - click it: the app opens at the match;
   - Turn off. Also try **Block** in the prompt: the UI explains how to re-allow and doesn't ask again.
8. **Isolation:** copy a `/notifications/<id>` link from A and open it as B: "This notification isn't available", and A's stays unread.

## 19. Confirmation that Phases 0–10 remain functional

- The full unit and integration suite passes (**734 tests**, including every Phase 2–10 test). One Phase 10 test was updated, because reading a conversation now also sends a `notifications-read` event; its existing assertions are unchanged.
- The e2e suite for all phases, after the fixes: **68 of 69 passed.** The one failure was a Phase 9 test hitting an intermittent timing issue; it passed 6 of 6 times when repeated (§14). All Phase 2–10 phone-width tests pass again after the top-bar fix.
- Behaviour changes to earlier phases:
  - inquiry actions now run in a transaction (same results);
  - the Settings Notifications section is real instead of a demo;
  - the navigation has one more item (in the sidebar and rail) and a bell on phones;
  - the dev moderation script also writes a notification.
- No existing API response shape changed. The migration is additive.

## 20. Readiness assessment for Phase 12

Ready.

- Phase 12 (identity and verification) can add notification types in **one place each**: a value in the `NotificationType` enum (new migration), a catalog entry (category, channels, generic copy), in-app copy, a destination, and the target CHECK and trigger branch if it needs a new target column. Then it calls `createNotifications(tx, …)` inside its own transaction and `announceNotifications` after commit.
- **Proposed policy for security-critical notifications** (new sign-in, password or email change, verification result): add an `account` category that **can't be turned off in-app**, with email on regardless of the email switch once the address is verified. Copy stays generic. Not implemented here; needs confirmation.
- **Email address verification** should come before email is promoted beyond opt-in.
- **Open items to confirm:** D135, D136, D137, D142.
