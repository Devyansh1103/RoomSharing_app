# Phase 11: notifications API

All endpoints are under `/api/notifications`, need a signed-in session (`401 UNAUTHENTICATED` otherwise) and act only on **the session's own account**. No endpoint takes a user id. Writes (`POST`, `PATCH`, `DELETE`) also need a same-site `Origin` (`403` otherwise), as everywhere else in the app.

Errors use the usual shape: `{ "error": { "code", "message", "fieldErrors"? } }`.

## Notification object

```jsonc
{
  "id": "uuid",
  "type": "MATCH_CREATED", // see "Types" below
  "category": "matches", // matches | messages | inquiries | listings
  "title": "You matched with Asha",
  "body": "You both said you're interested. Say hello when you're ready.",
  "href": "/matches/uuid", // the app page it opens, or null when there's nothing left to open
  "createdAt": "2026-12-04T10:00:00.000Z", // when the latest event it stands for happened
  "read": false,
  "count": 1, // NEW_MESSAGE: how many messages it stands for; otherwise 1
  "avatar": { "name": "Asha", "photoUrl": "/api/…" }, // or null
}
```

- **Title, body and avatar are worked out when the notification is read, not when it was created.** The database stores only the type and what it points at. So a person who has since hidden their profile, or been suspended, shows as "a member" with no name or photo, and a listing that is no longer public loses its title for the person who asked about it.
- **`href` is built on the server** from a fixed route per type and the notification's own target id: `/matches/:id`, `/messages/:id`, `/inquiries/:id` or `/listings/:id`. It never comes from a request or a stored URL. It is `null` when the target is gone or, for a match, when the match has ended. The browser and the service worker check it again (`isSafeAppPath`: one leading `/`, no scheme, no `//`, no `..`, no backslash or control characters).
- **Never included:** message text, inquiry introductions, rejection reasons, email addresses, account or user ids, dedupe keys, or anything about other people beyond a display name and approved profile photo that they currently show.

### Types

| Type                | Recipient                                    | Category  | When                                                                  |
| ------------------- | -------------------------------------------- | --------- | --------------------------------------------------------------------- |
| `MATCH_CREATED`     | both people (the one who completed it: read) | matches   | A mutual like creates or re-creates a match                           |
| `NEW_MESSAGE`       | the other person in the conversation         | messages  | A message arrives. One unread notification per conversation (`count`) |
| `INQUIRY_RECEIVED`  | the listing owner                            | inquiries | Someone sends an inquiry                                              |
| `INQUIRY_ACCEPTED`  | the sender                                   | inquiries | The owner accepts                                                     |
| `INQUIRY_DECLINED`  | the sender                                   | inquiries | The owner declines                                                    |
| `INQUIRY_CLOSED`    | the sender                                   | inquiries | The owner closes it                                                   |
| `INQUIRY_WITHDRAWN` | the owner                                    | inquiries | The sender withdraws                                                  |
| `LISTING_APPROVED`  | the owner                                    | listings  | Moderation approves the listing                                       |
| `LISTING_REJECTED`  | the owner                                    | listings  | Moderation rejects it (the reason is on the listing page, not here)   |

No notification for: a one-sided like or a pass, an unmatch, the owner opening an inquiry ("viewed"), or anything you did yourself (except the already-read match copy). Security, verification, safety and admin events don't exist yet, so there are no notifications for them.

## Endpoints

### `GET /api/notifications?cursor=&limit=`

The viewer's notifications, newest first.

- `limit`: 1–50, default 20. Anything else: `400 VALIDATION_ERROR`.
- `cursor`: the previous page's `nextCursor`. A malformed or tampered cursor: `400 VALIDATION_ERROR` ("This page of notifications has expired").

`200`:

```json
{ "notifications": [/* Notification */], "nextCursor": "opaque or null", "unread": 3 }
```

Keyset paging on `(event_at, id)`, so pages never overlap or skip when new notifications arrive.

### `GET /api/notifications/unread-count`

`200 { "unread": 3 }`. For the navigation bell.

### `POST /api/notifications/:id/read`

Marks one notification read. No body. Idempotent.

`200`:

```json
{ "notification": {/* Notification, read: true */}, "changed": true, "unread": 2 }
```

`changed` is `false` if it was already read. **`404 NOTIFICATION_NOT_FOUND`** for an id that belongs to someone else, doesn't exist or isn't a UUID. All three get the same response, so ids can't be probed, and the other person's notification stays unread.

This is what `/notifications/:id` (the landing page for toasts, push and email links) calls, and then navigates to `notification.href`.

### `POST /api/notifications/read-all`

Marks all of the viewer's notifications read. No body. `200 { "changed": 4, "unread": 0 }`.

### `GET /api/notifications/preferences`

```json
{
  "preferences": {
    "matches": true,
    "messages": true,
    "inquiries": true,
    "listings": true,
    "email": false
  },
  "email": { "available": false, "verified": false },
  "push": { "available": false, "publicKey": null, "devices": 0 }
}
```

- `email.available`: an email transport is configured on this server (`EMAIL_TRANSPORT` is not `none`).
- `email.verified` (added in Phase 12): the account's email address has been confirmed.
- `push.available`: VAPID keys are configured. `publicKey` is the **public** VAPID key browsers subscribe with (null when unavailable). The private key is never sent.
- `push.devices`: how many browsers have push on for this account. Endpoints and keys are never returned.

**Defaults** (no row yet): every topic on, email off. Browser push is per browser and off until turned on there.

### `PATCH /api/notifications/preferences`

Body: any of `matches`, `messages`, `inquiries`, `listings`, `email` (booleans), at least one. Unknown keys, an empty body or non-boolean values: `400 VALIDATION_ERROR`. Returns the full settings, as `GET` does.

- Turning a topic off stops **new** notifications about it on every channel, including in-app. Copies already queued for email or push are skipped when their turn comes.
- `email: true` when no email transport is configured: **`409 EMAIL_UNAVAILABLE`**. Turning it off always works.
- `email: true` while the account's address isn't confirmed: **`409 EMAIL_NOT_VERIFIED`** (added in Phase 12). Queued email copies are also skipped if the address isn't confirmed when their turn comes. Account notices (category `account`, Phase 12) are always on in-app.

### `POST /api/notifications/push-subscriptions`

Registers this browser for push. Body: the browser's `PushSubscription.toJSON()`:

```json
{
  "endpoint": "https://fcm.googleapis.com/fcm/send/…",
  "expirationTime": null,
  "keys": { "p256dh": "…", "auth": "…" }
}
```

- **Endpoint allowlist** (requests are later sent to it, so anything else is refused): `https` only, no port, no credentials, and the host must be `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com` or `*.notify.windows.com`. Otherwise `400 VALIDATION_ERROR`.
- `keys.p256dh`: 65-byte P-256 public key (87 base64url characters); `keys.auth`: 16 bytes (22 characters).
- Body limit 4 KB. Extra fields: `400`.
- `201 { "devices": n }` when new, `200` when the endpoint was already registered (it moves to this account and session if it belonged to another). At most 10 browsers per account; the oldest is dropped.
- **`409 PUSH_UNAVAILABLE`** when VAPID isn't configured.

The registration is tied to the current **session**: signing out (or the session expiring or being revoked) deletes it, so a shared computer stops getting the previous person's notifications.

### `DELETE /api/notifications/push-subscriptions`

Body `{ "endpoint": "…" }` (this browser) or `{ "all": true }` (every browser on this account). Only the viewer's own registrations are removed; someone else's endpoint removes nothing. `200 { "removed": 1, "devices": 0 }`.

### `POST /api/notifications/push-subscriptions/check`

Body `{ "endpoint": "…" }`. `200 { "registered": true }` if this browser gets push for the signed-in account. A `POST`, so the endpoint (which works like a password for sending to that browser) never appears in a URL or an access log. A browser registered by someone else reads as `false`.

## Rate limits (per user, in memory, per hour)

| Limiter                          | Limit | Covers                                              |
| -------------------------------- | ----- | --------------------------------------------------- |
| `notificationReadsPerUser`       | 1,200 | list, unread count, preferences `GET`, push `check` |
| `notificationWritesPerUser`      | 300   | mark read, mark all read, preferences `PATCH`       |
| `pushSubscriptionChangesPerUser` | 30    | push register and remove                            |

`429 RATE_LIMITED` with `Retry-After` when exceeded.

## Realtime events

Over the existing stream (`GET /api/realtime`, Phase 10), to the recipient's own open tabs only:

```jsonc
{ "type": "notification", "notification": {/* Notification */}, "unread": 3 }
{ "type": "notifications-read", "unread": 0 }
```

- `notification` is sent after the transaction that created (or, for messages, updated) it commits. A grouped message notification is re-sent with its new `count` and moves to the top.
- `notifications-read` is sent when notifications are marked read anywhere: in another tab, by "Mark all as read", or automatically when a conversation is read or replied to.
- Events are a convenience. After a reconnect the client re-reads the first page and the unread count, so nothing is lost if one is missed.

## Pages

| Path                      | What                                                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/notifications`          | The notification center: newest first, unread highlighted, relative times, "Mark all as read", "Load more", live updates, empty state                               |
| `/notifications/:id`      | Opens one notification: marks it read, then goes to its `href`. Explains when there's nothing left to open, or when it isn't yours (e.g. signed in as someone else) |
| `/settings#notifications` | Topics, email and browser push for this browser                                                                                                                     |

## Service worker: `/sw.js`

Registered only when the person presses "Turn on" for browser notifications. It shows the push's `title` and `body` with `tag` (so repeats replace each other), and on click opens `url` only if it is a safe same-site path, otherwise `/notifications`. It focuses an open tab of the app if there is one. It caches nothing. It is served with `Cache-Control: no-cache` so updates take effect.

## Email

When email is on and a transport is configured, eligible notifications are copied by email after the delay in the catalog (15 minutes for messages, so a reply in the app comes first; otherwise at once). The email is generic: a title such as "You received a new inquiry for your listing", one sentence, a link to `/notifications/:id` (which needs signing in) and a link to the settings. No names, listing titles, message text or account details.

Push payloads are just as generic: `{ "title", "body", "url": "/notifications/:id", "tag": "<id>" }`, encrypted for the browser (RFC 8291).
