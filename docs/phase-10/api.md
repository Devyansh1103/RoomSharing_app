# Phase 10: messaging API and realtime events

All endpoints:

- **require a signed-in session**: 401 `UNAUTHENTICATED` otherwise, never a redirect;
- answer JSON with the usual error envelope `{ error: { code, message, fieldErrors? } }`;
- on writes (`POST`), also need a **same-origin** request (403 `FORBIDDEN_ORIGIN`), and a JSON body where there is one (415 otherwise; bodies over 16 KB are refused).

The one exception to JSON is `GET /api/realtime`, which is a Server-Sent Events stream.

Database outages return 503 `SERVICE_UNAVAILABLE`, and the request can be retried.

Code lives here:

- route handlers: `src/app/api/conversations/**`, `src/app/api/matches/[matchId]/conversation/route.ts`, `src/app/api/realtime/route.ts`;
- service: `src/server/messaging/service.ts` (eligibility, reads, sending, read positions, typing) and `http.ts` (errors, rate limits);
- event bus: `src/server/realtime/bus.ts`;
- `src/lib/messaging/`: the policy (`policy.ts`), message rules (`validation.ts`) and response and event types (`types.ts`). Pure; shared by server and UI.

**Who is who.** A conversation belongs to exactly one roommate match. Its **participants** are the match's two people, read from `matches` in the same query as the conversation. The **sender** of a message is always the signed-in user. No endpoint accepts a user, sender, recipient or participant id. Write bodies are strict: any extra field is a 400.

**Membership.** Every read and write checks, inside the query, that the viewer is one of the match's two people. All of these get the same **404 `CONVERSATION_NOT_FOUND`** ("This conversation isn't available."), so ids can't be probed:

- a conversation you aren't in;
- one that doesn't exist;
- an id that isn't a UUID.

**Rate limits**, per user, in memory as in earlier phases:

| Limit                                                                   | Over the limit                        |
| ----------------------------------------------------------------------- | ------------------------------------- |
| **30 messages per minute** and **500 per hour**                         | 429 `RATE_LIMITED` with `Retry-After` |
| 60 conversation starts per hour                                         | 429                                   |
| 1,200 reads per hour (list, detail, history, unread count)              | 429                                   |
| 120 read receipts and typing signals per minute (shared)                | 429                                   |
| 60 realtime connections per 15 minutes; at most **5 open streams** each | 429 / the oldest stream is closed     |

## Conversation state

Every conversation has a `state`, worked out on each request (it isn't stored):

| `state`       | When                                                                                        | Read history | Send |
| ------------- | ------------------------------------------------------------------------------------------- | ------------ | ---- |
| `open`        | The match is active, and both people have an active account and a profile that isn't Hidden | Yes          | Yes  |
| `ended`       | The match was ended (unmatched) by either person                                            | Yes          | No   |
| `unavailable` | Either person hid their profile, or their account isn't active                              | Yes          | No   |

`unavailable` is a pause, not an end. It lifts when the profile is visible again or the account is reactivated. `ended` lasts until the two people match again, which reopens the **same** conversation with its history. What happens to ended conversations is set by `UNMATCHED_CONVERSATIONS` in `src/lib/messaging/policy.ts`:

- `"read-only"` (the default): both people can still read the history;
- `"hidden"`: the conversation disappears from both lists and returns 404. Nothing is deleted.

## Objects

**Counterpart** (the other person), trimmed to what a chat header needs. It is their match-level profile (D89):

```json
{
  "available": true,
  "displayName": "Riya",
  "photoUrl": "/api/profile-photos/…",
  "occupationTitle": "Designer"
}
```

When the other person is unavailable, every field is null: `{ "available": false, "displayName": null, "photoUrl": null, "occupationTitle": null }`. No email, phone number, account id, full name or address ever appears.

**Message**

```json
{
  "id": "uuid",
  "conversationId": "uuid",
  "body": "Free to talk on Sunday?",
  "createdAt": "2026-12-03T10:15:02.123Z",
  "mine": true,
  "clientId": "uuid"
}
```

`clientId` is the sender's idempotency key. It is returned only on the viewer's own messages; on the other person's messages it is `null`. The body is plain text and is shown as text, never as HTML.

## Endpoints

### `POST /api/matches/:matchId/conversation`

Opens the conversation for one of the viewer's **active** matches. It is created the first time (**201** `{ conversationId, created: true }`); after that, the existing one is returned (**200** `{ conversationId, created: false }`). Safe to call at the same time from both people: the unique `match_id` means there is only ever one conversation.

- 404 `MATCH_NOT_FOUND`: not your match, an ended match, or an unknown or malformed id.
- 409 `CONVERSATION_UNAVAILABLE`: either person is Hidden or inactive.

Likes, passes, saved listings and listing inquiries (including accepted ones) never create a conversation.

### `GET /api/conversations?cursor=&limit=`

The viewer's conversations, **most recent activity first**. `limit` is 1–50 (default 20). Returns `{ conversations: ConversationListItem[], nextCursor }`, where each item is:

```json
{
  "id": "uuid",
  "state": "open",
  "counterpart": {
    "available": true,
    "displayName": "Riya",
    "photoUrl": null,
    "occupationTitle": "Designer"
  },
  "lastMessage": { "body": "first 120 characters…", "mine": false, "createdAt": "…" },
  "lastActivityAt": "…",
  "unreadCount": 2
}
```

`lastMessage` is null before the first message. Each page costs three queries whatever its size. 400 for a bad cursor or limit.

### `GET /api/conversations/unread`

`{ unread }`: messages from other people newer than the viewer's read position, across all visible conversations. Used for the navigation badge.

### `GET /api/conversations/:id`

`{ conversation: ConversationDetail }`:

```json
{
  "id": "uuid",
  "matchId": "uuid or null",
  "state": "open",
  "counterpart": { … },
  "createdAt": "…",
  "otherLastReadAt": "… or null"
}
```

`matchId` is null once the match has ended, because the match page no longer exists. `otherLastReadAt` is the other person's read position, which drives "Seen".

### `GET /api/conversations/:id/messages?cursor=&limit=`

History, **newest page first**: the first call returns the latest messages. Within a page, messages are **oldest first** for display. `nextCursor` loads the page of older messages, or is null at the start of the conversation. `limit` is 1–50 (default 30). Keyset pagination on `(created_at, id)`, so a message sent while you scroll back is never skipped or repeated. Readable in every state.

### `POST /api/conversations/:id/messages` `{ clientId, body }`

Sends a text message.

- `clientId`: a UUID the browser generates once per message and reuses when it retries.
- `body`: 1–2,000 characters after normalising (line breaks become `\n`, the text is trimmed, three or more line breaks collapse to two). Control characters other than line breaks and tabs are refused.

Responses:

- **201** `{ message, created: true }`: saved.
- **200** `{ message, created: false }`: this `clientId` was already used by you in this conversation. The saved message is returned, and nothing new is stored or delivered.
- 400 `VALIDATION_ERROR`, with `fieldErrors.body` or `fieldErrors.clientId`.
- 409 `MESSAGING_NOT_ALLOWED`, with `state` (`"ended"` or `"unavailable"`) and a message to show.
- 429 `RATE_LIMITED`.

The send runs in one transaction. It locks the match row (`FOR SHARE`) and re-checks that the match is still active, so an unmatch can't race a message through. Inside the same transaction it saves the message, moves `last_activity_at` forward and moves the sender's own read position forward. Only after the commit is the message delivered to both participants' live streams. Message text is never logged.

### `POST /api/conversations/:id/read` `{ messageId }`

The viewer has seen the conversation up to and including this message. The read position **only moves forward**: an older message id changes nothing (`changed: false`). Returns `{ lastReadAt, changed }`. When it moves, the other person's streams receive a `read` event (for "Seen"), and so do the viewer's other tabs (to clear unread counts). Allowed in every state, so unread counts can always be cleared.

- 404 `MESSAGE_NOT_FOUND`: the message isn't in this conversation.

The browser calls this only while the conversation is open on screen **and** the page is visible (D123).

### `POST /api/conversations/:id/typing` `{ typing: boolean }`

Tells the other person's open streams that the viewer started or stopped typing. Nothing is stored. Returns `{ ok: true }`; 409 when the conversation isn't open. The browser sends `true` at most every 3 seconds while the person types, and `false` when the box is emptied or the chat is closed. The other side hides "typing…" 6 seconds after the last signal, or as soon as a message arrives.

## Realtime: `GET /api/realtime`

A Server-Sent Events stream (`text/event-stream`) for the signed-in user. The browser opens it once per tab with `new EventSource("/api/realtime")`. Writes don't use it: sending is the `POST` above.

### Authentication and authorization

1. The request carries the existing **HttpOnly session cookie** (same-origin `EventSource`). `requireApiUser` validates it exactly as for any API route, and the user id comes from the session only. No token goes in the URL, and no user id is accepted from the client.
2. There is **nothing to subscribe to**. The stream receives only events the server addresses to this user. The service decides the recipients for each event from the database at that moment (the conversation's two participants), after its own authorization check. So a client can't join another conversation's channel, because no such channel exists.
3. Every **30 seconds** the stream re-checks its session by id: it must still exist (not signed out), be within its idle and absolute expiry, and belong to an active account. The check never renews the session, so an open tab can't keep a session alive by itself. When the check fails, the stream sends `event: session` and closes. The browser then stops reconnecting, and its next request gets 401.
4. Opening a sixth stream closes the user's oldest with `event: replaced`.
5. A comment line (`: keep-alive`) is sent every 25 seconds. The client reconnects after 3 seconds (`retry: 3000`). When the client disconnects, the subscription is removed (`request.signal`).
6. Headers: `Cache-Control: no-cache, no-store, no-transform` (`no-transform` stops response compression from buffering the stream) and `X-Accel-Buffering: no` for proxies.

### Events

Each event is `event: <type>` followed by `data: <JSON>`, where the JSON repeats `type`.

| `event`        | Data                                                                                    | Sent to                                                                |
| -------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `ready`        | `{}`                                                                                    | This stream, once it is subscribed                                     |
| `message`      | `{ type, conversationId, message }` (`mine` and `clientId` as each recipient sees them) | Both participants, after the message is saved                          |
| `read`         | `{ type, conversationId, readAt, reader: "other" \| "me" }`                             | The other participant (`"other"`) and the reader's other tabs (`"me"`) |
| `typing`       | `{ type, conversationId, typing }`                                                      | The other participant only                                             |
| `conversation` | `{ type, conversationId, state: "ended" }`                                              | Both participants, after an unmatch                                    |
| `session`      | `{ reason: "ended" }`                                                                   | This stream, before it closes because the session is no longer valid   |
| `replaced`     | `{}`                                                                                    | The oldest stream, before it closes because the user opened too many   |

**Events are hints, not the record.** Every event describes something already saved. After each (re)connect (each `ready`), the browser re-reads the conversation list, the open conversation's newest page and its header over REST. So a dropped connection or a missed event never loses a message: it only delays the update.

## Error codes added in Phase 10

| Code                       | Status | Meaning                                                      |
| -------------------------- | ------ | ------------------------------------------------------------ |
| `CONVERSATION_NOT_FOUND`   | 404    | Not your conversation, not found, or a malformed id          |
| `CONVERSATION_UNAVAILABLE` | 409    | Can't start one while either person is Hidden or inactive    |
| `MESSAGING_NOT_ALLOWED`    | 409    | The conversation has ended or is paused; `state` says which  |
| `MESSAGE_NOT_FOUND`        | 404    | A read receipt for a message that isn't in this conversation |
