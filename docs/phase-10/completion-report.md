# Phase 10 completion report: real-time messaging

Matched members can message each other. Messages are saved first, then arrive live for the other person. Unread counts, "Seen" and "typing…" follow. An unmatch ends the conversation for both, live, and keeps the history readable. Only a mutual roommate match can have a conversation.

- [API and realtime events](api.md)
- [Database](database.md) (with retention notes and rollback)
- [Decision log](../decision-log.md): entries D114–D128

## 1. Repository audit summary

| Area                    | Finding at the start of Phase 10                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Existing messaging code | **Demo only**, from Phase 1: `/messages` and `/messages/[id]` rendered fictional conversations (`demoConversations`, prerendered with `generateStaticParams`), "sent" messages were browser-only drafts (`addDraftMessage`), and the nav unread badge counted sample data. No model, API, websocket or realtime infrastructure existed                 |
| Specifications          | TRD: authenticate the realtime connection; authorize conversation membership; persist before broadcasting; cursor pagination for history; blocking and unmatching restrict communication; no message bodies in logs. PRD: only matched users can chat; text messages; read status optional. KB: messaging between blocked or unmatched users must stop |
| Open choices            | The TRD leaves the realtime technology open (decided in D120). The specs don't say what happens to history after an unmatch (D117) or how long messages are kept (D126)                                                                                                                                                                                |
| Matches (Phase 8)       | `matches` holds one row per pair (`user_low_id`, `user_high_id`, status ACTIVE / UNMATCHED). Unmatching updates that row under a pair lock, and re-matching reactivates the same row. That gives a stable anchor for one conversation per pair                                                                                                         |
| Baseline                | Phase 9 on `main` (`34c9204`): typecheck, lint and format clean; `npm test` 605/605; e2e 60/60                                                                                                                                                                                                                                                         |

## 2. Existing architecture reused

- **Auth:** the existing session cookie and `requireApiUser` on every endpoint, including the realtime stream. There is no second auth system: no tokens, no websocket handshake. The stream's periodic re-check is a new read-only helper, `isSessionStillValid`, in the existing `session.ts`.
- **HTTP:** `apiRoute` (no internal details in errors), `checkSameOrigin`, `readJsonBody`, `jsonOk` / `jsonError` / `errors.rateLimited`, `FixedWindowLimiter` (`limiters`), `isUniqueViolation`, `log` (ids and event names only).
- **Matching:** the `matches` table is the source of truth for who may talk. The match page gets the "Message" button. The unmatch route announces the end of the conversation after it succeeds.
- **Profiles:** the match-level view (D89): display name, approved photo through the access-checked photo route (`photoUrl`), occupation title. "Member unavailable" when Hidden or inactive.
- **Pagination:** `encodeCursor` / `decodeCursor` / `keysetAfter` (Phase 7) and `parseLimit` (Phase 8).
- **UI:** the Phase 1 messaging layout and visual design (two panes from md up, one at a time on phones, bubble styles, safety note, `[field-sizing:content]` composer), the design-system components (`Avatar`, `Button` / `ButtonLink`, `IconButton`, `DropdownMenu`, `EmptyState`, `Skeleton`) and `getJson` / `postJson`.

## 3. Files created

| File                                                                                                 | Purpose                                                                                      |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `prisma/migrations/20261210000000_messaging/migration.sql`                                           | Three tables, indexes, CHECKs, participant trigger                                           |
| `src/lib/messaging/types.ts`                                                                         | Response shapes and realtime event types                                                     |
| `src/lib/messaging/policy.ts`                                                                        | Limits, conversation state, `UNMATCHED_CONVERSATIONS`, state copy                            |
| `src/lib/messaging/validation.ts`                                                                    | Message normalisation and rules; send, read and typing schemas                               |
| `src/server/messaging/service.ts`                                                                    | Start, list, detail, history, send, mark read, typing, unmatch announcement                  |
| `src/server/messaging/http.ts`                                                                       | Error responses and rate-limit helpers                                                       |
| `src/server/realtime/bus.ts`                                                                         | In-process publish/subscribe addressed by user id                                            |
| `src/app/api/matches/[matchId]/conversation/route.ts`                                                | `POST` open or create the match's conversation                                               |
| `src/app/api/conversations/route.ts`, `unread/route.ts`                                              | List; unread total                                                                           |
| `src/app/api/conversations/[conversationId]/route.ts`                                                | Detail                                                                                       |
| `src/app/api/conversations/[conversationId]/{messages,read,typing}/route.ts`                         | History and send; read position; typing                                                      |
| `src/app/api/realtime/route.ts`                                                                      | The Server-Sent Events stream                                                                |
| `src/app/(app)/messages/[conversationId]/loading.tsx`                                                | Conversation loading skeleton                                                                |
| `src/features/messages/realtime-provider.tsx`                                                        | One `EventSource` per tab: connection status, reconnect epoch, unread total, event listeners |
| `src/features/messages/time.ts`                                                                      | List timestamps and day separators in the market time zone                                   |
| `tests/unit/messaging.test.ts`, `tests/integration/messaging.test.ts`, `tests/e2e/messaging.spec.ts` | Tests                                                                                        |
| `docs/phase-10/{completion-report,api,database}.md`                                                  | This documentation                                                                           |

## 4. Files modified

| File                                                                                                | Change                                                                                                                                   |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                                              | `Conversation`, `Message`, `ConversationRead`; back-relations on `User` and `Match`                                                      |
| `src/app/(app)/layout.tsx`                                                                          | Wraps the signed-in app in `RealtimeProvider` (after `AuthGate`)                                                                         |
| `src/app/(app)/messages/[conversationId]/page.tsx`                                                  | Real data: loads the conversation and its first page on the server; "not available" for non-participants; no more `generateStaticParams` |
| `src/features/messages/messages-shell.tsx`                                                          | Real conversation list: loading, empty, error, "show older", live updates, unread badges, state labels, connection notice                |
| `src/features/messages/conversation-view.tsx`                                                       | Real chat: history with "load earlier", sending / failed / retry, Seen, typing, ended and paused states, connection notice               |
| `src/app/api/matches/[matchId]/unmatch/route.ts`                                                    | Calls `announceMatchEnded` after a successful unmatch                                                                                    |
| `src/features/matches/match-detail.tsx`                                                             | "Message {name}" button; unmatch dialog says what happens to the conversation                                                            |
| `src/components/layout/app-navigation.tsx`                                                          | Real unread badge (capped "99+"); preview notice no longer says messages are samples                                                     |
| `src/features/demo-session/{demo-session,preview-info}.tsx`, `src/features/home/home-dashboard.tsx` | Removed demo draft messages; copy updated; Home's sample "Reply to…" items now point to Messages and Matches                             |
| `src/data/demo/connections.ts` (deleted), `src/data/demo/index.ts`, `src/types/domain.ts`           | Removed the sample matches and conversations and their types                                                                             |
| `src/lib/auth/types.ts`                                                                             | Error codes `CONVERSATION_NOT_FOUND`, `CONVERSATION_UNAVAILABLE`, `MESSAGING_NOT_ALLOWED`, `MESSAGE_NOT_FOUND`                           |
| `src/server/auth/rate-limit.ts`                                                                     | Messaging limiters (D127)                                                                                                                |
| `src/server/auth/session.ts`                                                                        | `isSessionStillValid(sessionId)`: read-only re-check for long-lived streams                                                              |
| `tests/integration/inquiries.test.ts`                                                               | The Phase 9 check "no chat tables exist" became "an accepted inquiry creates no conversation"                                            |
| `tests/e2e/profile.spec.ts`                                                                         | The photo test waits until the file input is hydrated before choosing a file (section 13)                                                |
| `tests/e2e/auth.spec.ts`                                                                            | The demo conversation URL became an unknown conversation id                                                                              |
| `docs/decision-log.md`, `README.md`                                                                 | D114–D128; current state and links                                                                                                       |

## 5. Database changes and migrations

See [database.md](database.md). One additive migration:

- `conversations`: one per match (unique `match_id`, cascade from `matches`); `last_activity_at` orders the list;
- `messages`: text up to 2,000 characters (CHECK: not blank), unique `(conversation_id, sender_user_id, client_id)` for idempotent retries, index `(conversation_id, created_at)` for history;
- `conversation_reads`: one forward-only read position per person per conversation;
- a trigger that refuses a message or read position from anyone but the match's two people.

Participants and state aren't stored. They come from the match (D115, D116).

**Rollback, verified on a throwaway database** (`p10-verify-rollback.mjs` in the session scratchpad, actual output):

1. `prisma migrate deploy` on a fresh database; seed three users, one match, its conversation, two messages and a read position. What the database itself refused:

   | Attempt                                       | Refused by                                              |
   | --------------------------------------------- | ------------------------------------------------------- |
   | A message from someone outside the match      | the trigger ("conversation: user is not a participant") |
   | A blank (`'   '`) message                     | `messages_body_chk`                                     |
   | A second conversation for the same match      | `conversations_match_id_key`                            |
   | A read position for someone outside the match | the trigger                                             |

2. Before rollback: 1 conversation, 2 messages, 1 read position.
3. Run the rollback SQL. Result: the three tables and the trigger function are gone and the migration row is deleted; all 3 users and the match remain.
4. Re-run `prisma migrate deploy`: the tables are recreated (empty), the match is still there, and `prisma migrate status` reports "Database schema is up to date!".

## 6. API endpoints implemented

See [api.md](api.md) for bodies, examples and every error.

| Method and path                           | Purpose                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| `POST /api/matches/:matchId/conversation` | Open the conversation for your active match (201 created / 200 existing)      |
| `GET /api/conversations`                  | Your conversations, most recent first, with preview, state and unread count   |
| `GET /api/conversations/unread`           | Total unread (navigation badge)                                               |
| `GET /api/conversations/:id`              | Header: the other person, state, their read position                          |
| `GET /api/conversations/:id/messages`     | History, newest page first, `cursor` for older                                |
| `POST /api/conversations/:id/messages`    | Send `{ clientId, body }` (201 saved / 200 duplicate retry / 409 not allowed) |
| `POST /api/conversations/:id/read`        | Mark read up to a message (forward only)                                      |
| `POST /api/conversations/:id/typing`      | Typing on or off (not stored)                                                 |
| `GET /api/realtime`                       | Server-Sent Events stream                                                     |

## 7. Real-time events implemented

| Event          | To                                                 | When                                                                  |
| -------------- | -------------------------------------------------- | --------------------------------------------------------------------- |
| `ready`        | the new stream                                     | Subscribed. The browser re-reads lists and history (catch-up)         |
| `message`      | both participants                                  | After a message is saved (never for a duplicate retry)                |
| `read`         | the other participant, and the reader's other tabs | A read position moved forward                                         |
| `typing`       | the other participant                              | Typing started or stopped                                             |
| `conversation` | both participants                                  | The match was unmatched (`state: "ended"`)                            |
| `session`      | the stream                                         | The session ended (signed out, expired, suspended); the stream closes |
| `replaced`     | the user's oldest stream                           | A sixth stream was opened; the oldest closes                          |

**Architecture.** The browser opens one `EventSource` per tab (`RealtimeProvider`), once the page is idle after loading. `GET /api/realtime` authenticates it with the session cookie and subscribes the **user id** to an in-process bus. Service functions publish to user ids that they read from the database after their own authorization, so a client can't subscribe to anything itself. Sends are ordinary `POST` requests, so the existing validation, origin check, rate limits and idempotency apply. Single-instance limitation and scaling path: D121.

## 8. Frontend routes and components

| Route / component                    | What it does                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/messages` (`MessagesShell`)        | Conversation list: photo or initials, name ("Member unavailable" in italics when unavailable), last message ("You: …"), time (today: time; earlier: date), unread badge with screen-reader text, "Conversation ended" / "Messaging paused" labels. Loading skeleton, empty state (links to Matches), error with "Try again", "Show older conversations"                                               |
| `/messages/:id` (`ConversationView`) | Header (back link on phones, avatar, name, occupation or "… is typing…" or state, "View match"), safety note, "Load earlier messages", day separators ("Today", "3 Dec"), times, "Sent" / "Seen" under your latest message, "Sending…" and "Not sent — Retry / Discard", composer (Enter sends, Shift+Enter new line, counter near the limit, errors), ended or paused banner instead of the composer |
| Connection notice                    | "Reconnecting…" or "Live updates have stopped in this tab", in the list and the chat. Sending still works while reconnecting                                                                                                                                                                                                                                                                          |
| Match page                           | "Message {name}" opens (or creates) the conversation                                                                                                                                                                                                                                                                                                                                                  |
| Navigation                           | Real unread total on Messages (sidebar, rail and bottom bar)                                                                                                                                                                                                                                                                                                                                          |

Phones: list and conversation take turns (`/messages` shows the list; a conversation shows with a back link). Accessibility:

- every control has a name;
- the message list is an `<ol>` labelled "Messages with …", and each bubble starts with "You:" or the sender's name for screen readers;
- new incoming messages are announced through a polite live region;
- failures use `role="alert"`;
- badges carry "unread" text, not colour alone.

## 9. Conversation eligibility and authorization rules

1. **Who can start one:** either person in an **active mutual match**, when both have an active account and a profile that isn't Hidden. Anything else gets 404 (not your match, ended, unknown) or 409 `CONVERSATION_UNAVAILABLE`.
2. **What never creates one:** a one-sided like, a pass, a saved listing, a listing inquiry (sent or accepted), or making a match by itself (D114, D115).
3. **One per match**, idempotent and safe under concurrent requests (unique `match_id`, `createMany … skipDuplicates`). Re-matching reopens the same one.
4. **Participants come from the match**, never from the client. Write bodies are strict: an extra field such as `senderUserId` is a 400.
5. **Every operation checks membership in the query**: list, detail, history, send, read, typing. A non-participant gets the same 404 as an id that doesn't exist.
6. **Sending re-checks inside the transaction**, with the match row locked, that the match is still active. A database trigger refuses a sender or reader who isn't one of the two people.
7. **Unmatch (D117):** new messages and typing stop (409 `MESSAGING_NOT_ALLOWED`, `state: "ended"`) through the API and so through every client. Both people's open chats switch to "Conversation ended" live, and history stays readable. Configurable to `"hidden"`.
8. **Hidden or inactive (D118):** paused for both (409, `state: "unavailable"`) until both are available again.

## 10. Message persistence and pagination behaviour

- **Persist before broadcast:** the message, the conversation's `last_activity_at` and the sender's read position are written in one transaction. Only after the commit does anyone hear of it. An integration test checks from inside the listener that the row already exists.
- **Idempotency:** the browser makes a UUID per message and reuses it for retries. A repeat returns the saved message with 200 and is not delivered again. Five concurrent identical sends store one message.
- **Never "Sent" early:** the UI shows "Sending…" until the server answers 201/200. A failure marks the bubble "Not sent", keeps the text in the composer, and offers Retry (same id) or Discard.
- **Validation:** 1–2,000 characters after trimming, no control characters, JSON only, 16 KB body cap. It is rendered as text (React escapes it), with line breaks kept.
- **History:** keyset on `(created_at, id)`, newest page first (30 per page, up to 50), oldest first within a page; `nextCursor` loads older pages. The scroll position is kept when older messages load. After a reconnect, the newest page is merged by id. If more than a page was missed, the view starts again from the newest page.

## 11. Read receipts, unread counts, typing and presence

- **Read position** per person per conversation, forward only (D123). The chat marks read **only while it is open and the page is visible**: on load, on each incoming message, and when the tab becomes visible or focused. It never marks from the list or a background tab.
- **Unread** = the other person's messages after your read position. Your own messages never count, and sending moves your position. Counts come from the database, so they're right after a refresh. They update live in the list and the nav badge, and the viewer's other tabs clear too (`read` with `reader: "me"`).
- **"Seen"** under your latest message once the other person's position passes it. Live via `read` events, and restored from `otherLastReadAt` on reload.
- **Typing:** ephemeral, to the other person only, throttled to every 3 s, hidden after 6 s, on a new message, or when the conversation ends.
- **Presence:** **not implemented** (D124). Showing "online" reliably needs heartbeat tracking shared across instances; a stale indicator would mislead.

## 12. Security and privacy measures

- **Session authentication everywhere**, including the stream. The stream re-validates every 30 s without renewing the session, and closes with a `session` event when the user signs out, the session expires or the account is suspended.
- **Authorization in every query**; uniform 404s stop id probing (IDOR). The client never names participants. The bus is addressed by user id, with no client-chosen channels.
- **Database backstops:** unique match → conversation, the participant trigger, the body CHECK, the idempotency unique key.
- **CSRF:** writes need a same-origin request and JSON. The stream is a `GET` with no side effects, and the browser's same-origin policy keeps other sites from reading it.
- **Rate limits (D127):** sends per minute and per hour, starts, reads, signals, connections and open streams.
- **No private data:** responses carry the match-level display name, approved photo and occupation title only. Integration tests check there is no email, account id or account full name. Unavailable people show as nulls.
- **Logs:** event names and ids only. A test turns logging on and checks the message text never appears.
- **Safe rendering:** text only, no HTML or Markdown, links are not made clickable.
- **Retention:** documented as assumptions with no legal claims ([database.md](database.md), D126).

## 13. Tests actually executed and their results

All numbers below are from runs in this session, on the final code.

**`npm test`** (Vitest, unit + integration against a throwaway PostgreSQL 18 with the real migrations): **26 files, 644 / 644 passed**. That is the 605 from Phase 9, plus 10 new unit tests and 29 new integration tests.

New unit tests (`tests/unit/messaging.test.ts`, 10):

- the conversation state table and `canSend`;
- the default unmatch policy and its copy;
- message normalisation;
- every `bodyProblem` case (empty, limit, exactly at the limit, control characters, emoji and Hindi allowed);
- the strict send schema (extra `senderUserId` refused);
- the read and typing schemas;
- list timestamps in the market time zone;
- the bus delivering only to the addressed user, surviving a broken listener, and unsubscribing cleanly.

New integration tests (`tests/integration/messaging.test.ts`, 29), through the real route handlers and database:

- **Eligibility:** a one-sided like and a pass create nothing; a match alone creates nothing; 5 concurrent starts from both people make exactly one conversation (one `created: true`); an outsider, a malformed id, no session and an ended match get 404 or 401; a Hidden person blocks starting (409); an extra `senderUserId` or `recipientUserId` field is refused.
- **Authorization:** 401 on all seven endpoints without a session. A non-participant gets the same 404 `CONVERSATION_NOT_FOUND` as an unknown or malformed id on detail, history, send, read and typing, and an empty list. Cross-origin is 403 and `text/plain` is 415.
- **Sending:** saved under the session user, normalised, and seen by the other person without `clientId`. Empty, blank, 2,001 characters, control characters, a non-string, a bad or missing `clientId` and `{}` are all 400; exactly 2,000 is accepted. Markup is stored as plain text. A same-`clientId` retry gets 200 with the same message; 5 concurrent identical sends store one; the other person's same `clientId` is separate. The 31st message in a minute gets 429 with `Retry-After`. With logging on, the event is logged but the text never is.
- **History:** 35 messages give a newest page of 30 (oldest first within it); the cursor gives the 5 older and then `null`; `limit` works; a bad cursor or `limit=500` is 400.
- **List:** ordered by latest activity, with previews, `mine`, state and unread counts. Replying counts as read, own messages never count, and the totals per person are right. Paging with `limit=1`.
- **Privacy:** list, detail and history responses contain no email, account id or account full name.
- **Read positions:** forward only (going back is `changed: false`); unread totals follow; `otherLastReadAt` is right after a reload. A message from another conversation is 404 `MESSAGE_NOT_FOUND`, and a malformed id is 400.
- **Unmatch:** both people's streams get `conversation: ended`. Sending (409, `state: "ended"`) and typing (409) stop for both, the history is still readable, detail shows `matchId: null`, and the list shows ended. Re-matching reopens the same conversation. Hidden, and then suspended, pause it for both (409 `unavailable`, counterpart all null), and it resumes when visible.
- **Realtime:** delivery goes to both participants and not to a third person. The row already exists when the listener runs (persist before broadcast). A retry isn't redelivered. Typing goes only to the other person. Read goes to the other person (`reader: "other"`) and to your own tabs (`"me"`), and an unchanged read tells nobody. The real `GET /api/realtime` stream returns `text/event-stream` with `no-transform`, sends `ready`, carries a message without the sender's account id, and unsubscribes when the client aborts. At most 5 streams per user. The session re-check fails after suspension, expiry and sign-out.
- **Database:** the trigger refuses an outsider's message and read position; the CHECK refuses a blank body; a second conversation for a match is refused; deleting an account cascades.

**Phase 9 test updated:** "accepting creates no … conversation" used to assert that no chat tables exist. It now asserts that no conversation or message is created, and the re-inquiry test also checks that accepting creates no conversation.

**End to end** (Playwright, Edge, production build on `next start`, fresh database): **64 / 64 passed** in the final run (6.1 min). That is Phase 9's 60 plus 4 new tests in `tests/e2e/messaging.spec.ts`, run in **two separate browser sessions**:

1. **"Message Riya"** from the match page; Enter and Shift+Enter. "Sent" only after saving, and the composer clears. The message reaches Riya's open list **live** as "1 unread", and the nav badge shows it. Riya opens it: Meera sees **"Seen" live**, and Riya's badge clears. "Riya is typing…" appears and disappears when her message arrives live. History survives a reload. Riya unmatches: Meera's chat shows **"Conversation ended" live**, the composer goes, the history stays, and the API answers 409.
2. **A failed send** (network aborted) shows "Not sent", never "Sent", and keeps the text in the composer. Retry sends it once (the other person's history has exactly 1 message).
3. **An outsider** gets "Conversation not available" for someone else's conversation and for an unknown id, never sees the text, gets 404 from the API, and has an empty Messages list.
4. **@mobile 375 px:** list → conversation → send → back. No horizontal overflow, and the list preview shows "You: Hello…".

**What the e2e runs found and how it was fixed** (earlier runs in this session, reported as they happened):

- Run 1: 63 / 64. The Phase 3 test "photo upload, server failure message, replace and remove" failed: no upload request was sent at all.
- Run 2: 61 / 64. That test again; the Phase 6 test "editing a live listing" (for a moment, two copies of the notice on the page during navigation, so a strict-mode locator error); and **the new messaging test**. Its failure was a real bug in this phase: after a reload, the chat's catch-up read (started when the stream connects) could finish after a newer live "ended" event and overwrite it with the older "open". **Fixed:** the chat and the list count live events, and a catch-up read that raced one no longer overwrites newer state (the list reads again instead).
- The photo test passed 3/3 and 5/5 on its own. The trace showed the file was chosen before React had attached the input's change handler, a race in the test itself. The new live connection at page load made that window a little longer. **Fixed both sides:** the browser now opens the live stream when idle after load, and the test waits until the input is hydrated.
- To rule out a server leak, a probe against `next start` kept one stream open and opened and aborted five more. The first stream was **not** displaced, so aborted streams are cleaned up.
- Run 3 (after the fixes, rebuilt): **64 / 64**. The listings test also passed 3/3 when repeated; it was not changed.

**Rollback:** verified (section 5).

## 14. Build, lint and type-check results

| Check                  | Result (final code)                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`    | Pass, no errors                                                                                                                                                                                  |
| `npm run lint`         | Pass, no errors or warnings                                                                                                                                                                      |
| `npm run format:check` | Pass                                                                                                                                                                                             |
| `npm run build`        | Pass. `/api/realtime`, `/api/conversations/**` and `/api/matches/[matchId]/conversation` are dynamic; `/messages/[conversationId]` is partially prerendered (no `generateStaticParams` any more) |
| `npm audit`            | 0 vulnerabilities                                                                                                                                                                                |

## 15. Known issues or incomplete work

- **Single instance for live delivery (D121).** The event bus is in process memory, so with several app instances a person connected to another instance gets new messages only on reconnect or refresh, not live. Nothing is lost. Before scaling out, add Postgres `LISTEN/NOTIFY` or a managed pub/sub behind `publish`/`subscribe`. The rate limiters have the same limitation (Phase 2).
- **Flaky earlier test:** the Phase 6 listing-edit test once failed in one run (strict-mode locator error while the page was changing) and then passed 3/3 when repeated. It wasn't changed, so it may still be flaky under load.
- **Some serverless hosts cap streaming responses.** A long-lived stream may be cut there. The browser reconnects and catches up, but a long-running Node server (as `next start`) is the intended deployment.
- **Timestamps have millisecond precision.** Two messages from the other person in the same millisecond share a read boundary, so marking one read marks both. This is unlikely and harmless.
- **Read receipts can't be turned off** yet (D123). There is no "new messages" jump button when you've scrolled up; the view stays where you are.
- **Report and Block** remain disabled ("Later phase"). Message editing and deleting, attachments, search, and email or push notifications are out of scope (D125).
- **Existing warning:** a `pg` deprecation warning ("client.query() when the client is already executing a query") is printed by the integration tests and the e2e server. It also appears in the Phase 8 matching tests, so Phase 10 didn't introduce it.
- **Confirmations needed:** D117 (unmatch → read-only), D119 (no contact-detail filter in chat), D123 (read receipts always on), D126 (retention). From Phase 9, D104 and D105 are still open.

## 16. Manual verification instructions

1. `npm run build && npm start` (or `npm run dev`), with the database migrated (`npx prisma migrate deploy`).
2. In two different browsers (or one normal and one private window), sign up as two people. Each creates a profile with the same city, housing preferences and lifestyle answers.
3. Person A likes B in **Discover → Roommates**, then B likes A: "It's a match".
4. A opens the match (**Matches → View**) and presses **Message B**. The chat opens with "You and B matched".
5. B opens **Messages**. A sends "Hi" (Enter). Shift+Enter makes a new line. B's list updates live, with a coral badge, and the nav badge shows 1.
6. B opens the conversation. A sees "Seen" under the message, and B's badges clear.
7. B starts typing without sending. A sees "B is typing…" in the header.
8. Reload either side: the history, the unread counts and "Seen" are still there.
9. With DevTools → Network → Offline in A's browser, send a message: "Not sent", and the text stays in the box. Go back online and press **Retry**: it's sent once (B sees one copy).
10. Scroll up after more than 30 messages: **Load earlier messages** keeps your place.
11. B unmatches A from the match page. A's open chat switches to "Conversation ended" without a reload, and the composer is replaced. Both can still read the history.
12. A third account opening A's conversation URL sees "Conversation not available".
13. At 375 px wide: the list and chat take turns, with a back arrow, and nothing scrolls sideways.

## 17. Confirmation that Phases 0–9 remain functional

- The full previous test suite still passes: all 605 earlier Vitest tests and all 60 earlier e2e tests are in the final runs (644 / 644 and 64 / 64).
- Only two earlier tests were edited, and only because Phase 10 changed what they assert:
  - the Phase 9 "no chat tables exist" check, now "no conversation is created";
  - the Phase 1 route lists in `auth.spec.ts`, where `/messages/cv-zoya` (a removed demo id) became an unknown conversation id.
- One earlier test was made more robust: the Phase 3 photo test now waits for hydration before choosing a file.
- The migration is additive. Matching only gained a call after a successful unmatch, and the unmatch response is unchanged. Inquiries are untouched.
- Demo data that remains (Home and landing room previews) works as before, and its notices are updated.

## 18. Readiness assessment for Phase 11

Ready, with these hand-offs for notifications:

- **Hook points:** `sendMessage` (after the commit, where `messaging.message_sent` is logged), `startConversation` (`created: true`) and `announceMatchEnded` are where notification events should be emitted, preferably via an outbox row written in the same transaction as the message.
- **Don't notify** for a message the recipient has already read live. Check `conversation_reads` (or the presence of a live stream) when the notification is delivered, not when it is queued.
- **Unread counts** already exist (`unreadTotal`, `GET /api/conversations/unread`) for badges and digests.
- Notification preferences should include **read receipts on/off** (D123) and per-conversation muting.
- **Before multi-instance deployment,** replace the in-process bus (D121). The same channel can carry notification fan-out.
- Phase 10 sends no push, email or SMS, and has no notification settings.
