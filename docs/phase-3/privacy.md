# Profile privacy (Phase 3)

This describes the rules as implemented and tested. It is not a legal assessment; a privacy and legal review is still required before launch (KB §15, TRD §9).

## Data classes (KB §6)

| Data                                                                   | Where it lives                       | Who can see it                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------ |
| Email, password hash, account status, sessions                         | `users`, `sessions` (Phase 2)        | **Only the account holder** (email in Settings). Never in any profile response |
| Account id (`users.id`)                                                | `users`                              | Never exposed by profile APIs. Profiles are addressed by `profiles.id`         |
| Display name, occupation category, interests                           | `profiles`, `profile_interests`      | Owner; members, if Discoverable or Limited                                     |
| Role/field, bio, about-me answers                                      | `profiles`, `profile_prompt_answers` | Owner; members, if **Discoverable** only                                       |
| Profile photo                                                          | `profile_photos` + storage           | Owner always; members only once **approved**, and if not Hidden                |
| Visibility setting, version, completion, timestamps, moderation status | `profiles`, `profile_photos`         | **Owner only**                                                                 |

**Not collected in this phase:**

- age (D10 is open);
- gender;
- employer or college name;
- phone;
- address or locality;
- lifestyle answers;
- any identity document.

Every profile field except the name and the broad occupation category is optional, and the completion indicator never makes optional data look mandatory (see below).

## Visibility settings (decision D32)

| Setting               | In discovery (later phase) | Public profile (`GET /api/profiles/:id`)                                                         | Photo to others |
| --------------------- | -------------------------- | ------------------------------------------------------------------------------------------------ | --------------- |
| **Discoverable**      | Eligible                   | Name, occupation category, role/field, bio, about-me answers, interests                          | If approved     |
| **Limited** (default) | Eligible, reduced card     | Name, occupation category, interests. Bio, role and answers withheld (`detailsRestricted: true`) | If approved     |
| **Hidden**            | Never                      | **404**, identical to a non-existent profile                                                     | Never           |

- **Default:** Limited (privacy by default, PRD §6). People choose their setting in the creation flow, and the exact rule is spelled out next to the options.
- **Signed-in members only:** there are no anonymous public profiles.
- **Suspended or deactivated accounts** behave like Hidden: 404.
- **Hidden means hidden for everyone,** including the owner on the public endpoint. The owner uses `/api/profile/me/preview` instead.
- **Match-only visibility** (KB §6) needs matches (a later phase). The model supports it: Limited withholds exactly the fields that would become match-only.
- **Block relationships** (KB §9) will be added to `getPublicProfile` in the safety phase; the viewer id is already passed in for this.

All three response paths use one function, [`buildPublicProfile`](../../src/lib/profile/public-view.ts):

- the public API;
- the owner's preview API;
- the in-form preview of unsaved edits.

So what people are shown as "how others see you" is exactly what others get.

## Separate response shapes

`OwnerProfile`, `PublicProfile` and `ProfilePreview` are distinct types, built field by field (no object spreads from database rows). The database queries select explicit columns and never join the `users` row into profile responses. Integration tests assert:

- the exact key set of `PublicProfile`;
- that no email, account id, status, visibility, version, timestamps or completion appear in it.

## Ownership enforcement

- Every write endpoint (`POST /api/profile`, `PATCH /api/profile/me`, `PUT/DELETE /api/profile/me/photo`) resolves the profile **from the session's user id on the server**. There is no write endpoint addressed by profile id.
- Client-supplied `id`, `userId` or `version` on create are ignored. A test shows that user B sending user A's ids edits only B's own profile.
- One profile per account is enforced by a **unique index** (`profiles.user_id`). Concurrent creates yield exactly one 201.
- Concurrent edits use optimistic versioning (`version` compare-and-swap). A stale tab gets 409, never a silent overwrite.

## Photos (decisions D33, D34)

- **Validation from content.** Magic bytes identify JPEG, PNG or WebP. The decoded format must match. Everything else is rejected (SVG, GIF, HTML, or a renamed file), whatever the declared type or filename.
- **Limits:**
  - 5 MB upload cap, enforced while streaming;
  - 40-megapixel decode limit;
  - minimum 200×200;
  - aspect ratio ≤ 3:1;
  - 20 uploads per user per hour.
- **Re-encoding.** Every photo is re-encoded to WebP, at most 1024 px, with **all metadata removed** (EXIF including GPS location, camera details, XMP). Only the re-encoded bytes are stored; the original file is discarded. A test uploads a JPEG carrying GPS EXIF and verifies that the served image has none.
- **Safe storage keys.** Keys are random (`profile-photos/<128-bit hex>.webp`), never derived from the filename or user input, so path traversal is impossible. The original filename is not stored anywhere.
- **No public URLs.** Photos are only served by `GET /api/profile-photos/:id`, which requires a session and applies the visibility rules above. Responses carry `private` caching, `nosniff`, a sandboxing CSP and `same-origin` resource policy. The app never stores or trusts external image URLs.
- **Moderation (D34, KB §16).** New photos are `PENDING`. Others see an illustrated placeholder until a photo is `APPROVED`; the owner always sees their own photo, labelled "Waiting for review". `REJECTED` photos are hidden from others and flagged to the owner.

  **There is no moderation tool yet (Admin phase).** In practice, members' photos are therefore visible only to themselves for now. This is a product decision for confirmation; it can be changed in one place.

- **Deletion.** Removing or replacing a photo deletes its bytes. Deleting an account cascades to the profile, the photo rows and (via trigger) the bytes; tested.

## Profile completion is not a trust score (D35)

`percent = completed items / 5`. The items are: name and occupation, a bio, 3+ interests, a photo, and one about-me answer.

- The UI labels it "Suggestions only. Nothing here is required, and it isn't a rating or trust score."
- It is not used for ranking or shown to other members.
- Leaving out optional details that aren't on the list never lowers it.

## Logging

Profile events log only event names and user ids (`profile.created`, `profile.updated`, `profile.photo_set`, `profile.photo_removed`). No profile text, filenames or image data appear in logs.

## Known limitations

1. There is no moderation workflow, so photos are owner-only in practice (see D34).
2. Free text (name, bio, answers) is not moderated or scanned for contact details. Reports and moderation are a later phase.
3. Photo bytes live in PostgreSQL for now (D33). The production object store, and whether to keep a CDN out of the path for private images, is still undecided.
4. Retention and deletion periods for profile data aren't defined yet (TRD §6). An account-deletion workflow is a later phase; the cascades are ready for it.
5. The browser caches photos privately for up to 5 minutes. After someone switches to Hidden, a member who had already loaded the photo may still see their own cached copy briefly. New requests are refused immediately.
