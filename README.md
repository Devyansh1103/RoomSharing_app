# RoomSharing (working name)

> Find a room. Find your people. Feel at home.

A mobile-first platform for finding compatible roommates and shared accommodation.

**Current state: Phase 11 — notifications.**

- Real accounts (Phase 2): sign up, sign in and sign out, with server-side sessions in PostgreSQL.
- Real profiles (Phase 3): create, edit and preview a profile with interests, a profile photo and a visibility setting.
- Lifestyle questionnaire (Phase 4): 38 questions in 9 sections, with per-answer visibility and importance.
- Housing preferences (Phase 5): locations, budget, accommodation and room requirements, amenities, move-in and lease, for people looking for a place or with a place to share. Separate from listings (Phase 6).
- Listings (Phase 6): create, edit, photograph and submit rooms or flats for review; pause, resume, archive and restore them. Listings are reviewed before members can see them; there is no moderation UI yet (a development script stands in).
- Discovery (Phase 7): browse real people one at a time (or as a grid) and mark them **Interested** or **Not for me**, with undo; browse active rooms and **save** them. Server-side filters, sorting and paging; filters on people only match details they chose to show. A like is stored privately.
- Matching (Phase 8): when two people are both interested, the server creates a **match**. Matches see each other's full profile and "Matches only" answers, with an explained, rule-based **compatibility estimate** (budget, location, lifestyle, interests, accommodation, move-in timing; rounded, never 100%, with coverage and "not enough info" where data is missing). Either person can unmatch.
- Listing inquiries (Phase 9): on an active room, **Ask about this room** sends the provider an inquiry with an optional short introduction (no contact details). Senders follow it under **Inquiries → Sent** and can withdraw it; providers see the sender's public profile under **Inquiries → Received** and can accept, decline or close it. Accepting is not a booking, reservation, lease, payment or roommate match, and it starts no conversation.
- Messaging (Phase 10): matched members chat in **Messages**. Open a match and press **Message** to start. New messages, read receipts ("Seen") and "typing…" arrive live over a Server-Sent Events stream. Unread counts show in the navigation. After an unmatch, the conversation becomes read-only for both people. Only a mutual match can message: likes, saved rooms and inquiries never open a conversation.
- Notifications (Phase 11): new matches, messages (grouped per conversation), room inquiries and their answers, and listing approval or rejection appear in **Notifications** (a bell with an unread count; live updates and a short pop-up). Choose topics in **Settings → Notifications**. **Browser push** works when VAPID keys are configured and you press "Turn on" in Settings. **Email** copies need an email provider, and none is integrated yet: without one the setting shows "not available" (a development mode writes emails to files instead). Email and push are generic and never include names or message text.
- Verification (Phase 12): **Settings → Verification** has four separate checks, each with its own status. **Email**: a confirmation link (needs an email provider; email notifications can only be turned on after it). **Phone**: a 6-digit code by text message (needs an SMS provider; none is integrated, so it shows "not available"). **Identity**: through an identity verification provider that keeps the documents; **no provider is configured or approved**, so it shows "not available yet" and nothing is collected. **Listing review**: an owner asks for a review of a live listing, and a team member with the reviewer role checks the listing's details. Members see only completed checks, named separately ("Email verified", "Phone verified", "Identity verified", "Listing reviewed"). No documents or Aadhaar data are collected.
- Every app page and API endpoint is protected on the server.
- The room previews on the landing and home pages are still fictional sample data from Phase 1.

## Documents

- Product: [`Roommate_Matching_PRD.pdf`](Roommate_Matching_PRD.pdf), [`Roommate_Matching_TRD.pdf`](Roommate_Matching_TRD.pdf), [`Roommate_Matching_Knowledge_Base.pdf`](Roommate_Matching_Knowledge_Base.pdf). These are the source of truth.
- Phase 2:
  - [implementation report](docs/phase-2/implementation-report.md) (includes test results and Phase 3 readiness)
  - [API](docs/phase-2/api.md)
  - [database](docs/phase-2/database.md)
  - [security](docs/phase-2/security.md)
- Phase 3:
  - [implementation report](docs/phase-3/implementation-report.md) (includes test results and Phase 4 readiness)
  - [API](docs/phase-3/api.md)
  - [database](docs/phase-3/database.md)
  - [privacy](docs/phase-3/privacy.md)
- Phase 4:
  - [implementation report](docs/phase-4/implementation-report.md) (includes test results and Phase 5 readiness)
  - [data dictionary](docs/phase-4/data-dictionary.md)
  - [API](docs/phase-4/api.md)
  - [database](docs/phase-4/database.md)
- Phase 5:
  - [completion report](docs/phase-5/completion-report.md) (includes test results, a manual test walkthrough and Phase 6 readiness)
  - [data dictionary](docs/phase-5/data-dictionary.md)
  - [API](docs/phase-5/api.md)
  - [database](docs/phase-5/database.md)
- Phase 6:
  - [completion report](docs/phase-6/completion-report.md) (includes test results, a manual test walkthrough and Phase 7 readiness)
  - [data dictionary](docs/phase-6/data-dictionary.md)
  - [API](docs/phase-6/api.md)
  - [database](docs/phase-6/database.md)
- Phase 7:
  - [completion report](docs/phase-7/completion-report.md) (includes test results, a manual test walkthrough and Phase 8 readiness)
  - [API](docs/phase-7/api.md)
  - [database](docs/phase-7/database.md) (with rollback)
- Phase 8:
  - [completion report](docs/phase-8/completion-report.md) (includes the scoring formula, test results, a manual test walkthrough and Phase 9 readiness)
  - [API](docs/phase-8/api.md)
  - [database](docs/phase-8/database.md) (with rollback)
- Phase 9:
  - [completion report](docs/phase-9/completion-report.md) (includes the lifecycle, test results, a manual test walkthrough and Phase 10 readiness)
  - [API](docs/phase-9/api.md)
  - [database](docs/phase-9/database.md) (with rollback)
- Phase 10:
  - [completion report](docs/phase-10/completion-report.md) (includes the architecture, test results, a manual test walkthrough and Phase 11 readiness)
  - [API and realtime events](docs/phase-10/api.md)
  - [database](docs/phase-10/database.md) (with retention notes and rollback)
- Phase 11:
  - [completion report](docs/phase-11/completion-report.md) (includes the architecture, provider setup, test results, a manual test walkthrough and Phase 12 readiness)
  - [API, realtime events and service worker](docs/phase-11/api.md)
  - [database](docs/phase-11/database.md) (with the outbox, retention notes and rollback)
- Phase 12:
  - [completion report](docs/phase-12/completion-report.md) (includes the architecture, status transitions, consent, provider and legal dependencies, test results, a manual test walkthrough and Phase 13 readiness)
  - [API and webhook](docs/phase-12/api.md)
  - [database](docs/phase-12/database.md) (with retention notes and rollback)
- [Phase 1 report](docs/phase-1-report.md) and [design system](docs/design-system.md).
- [Decision log](docs/decision-log.md): proposed decisions awaiting confirmation (D1–D155).

## Getting started

Requires Node.js ≥ 22.12 (tested on 22.18) and npm. No Docker or system PostgreSQL is needed for local development.

```bash
npm install                 # also generates the Prisma client
npm run db:dev              # terminal 1: local PostgreSQL (keeps running), prints DATABASE_URL
cp .env.example .env        # paste that DATABASE_URL into .env
npm run db:migrate          # apply migrations
npm run dev                 # terminal 2: http://localhost:3000 → "Sign up"
```

### Environment variables

See [`.env.example`](.env.example). They are validated at start-up, and a missing or invalid variable is reported by name.

| Variable                                                 | Required                | Purpose                                                                                                                      |
| -------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                           | always                  | PostgreSQL connection string                                                                                                 |
| `APP_ORIGIN`                                             | production (https only) | Public origin; used for the CSRF check, Secure cookies and links in notification emails                                      |
| `EMAIL_TRANSPORT`                                        | no (default `none`)     | `none`: no email notifications. `dev`: write emails as JSON files to `DEV_MAIL_DIR` (development only). No real provider yet |
| `EMAIL_FROM`, `DEV_MAIL_DIR`                             | no                      | Sender shown on emails; folder for `dev` emails (default `.data/dev-mail`)                                                   |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | all three or none       | Browser push. Generate with `node scripts/generate-vapid-keys.mjs mailto:you@example.com`. The private key is a secret       |
| `NOTIFICATION_WORKER`                                    | no (default `on`)       | `off` stops this instance sending queued email and push copies                                                               |
| `SMS_TRANSPORT`, `DEV_SMS_DIR`                           | no (default `none`)     | `none`: no phone verification. `dev`: write codes as JSON files to `DEV_SMS_DIR` (development only). No real provider yet    |
| `VERIFICATION_SECRET`                                    | production, if SMS set  | HMAC key for stored phone codes (≥ 32 characters). A secret. Random per process outside production if unset                  |

Never commit `.env`. It is git-ignored.

### Scripts

| Script                                                                  | What it does                                                                                                                                                           |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                                           | Development server (Turbopack)                                                                                                                                         |
| `npm run build` / `npm start`                                           | `prisma generate` + production build / server. The build downloads Google fonts, so it needs network access                                                            |
| `npm run typecheck`                                                     | Generates Next route types, then `tsc --noEmit`                                                                                                                        |
| `npm run lint`                                                          | ESLint (`eslint-config-next`)                                                                                                                                          |
| `npm run format` / `format:check`                                       | Prettier                                                                                                                                                               |
| `npm run db:dev`                                                        | Local PostgreSQL 18 via `embedded-postgres` (data in `./.data/postgres`, port 54329)                                                                                   |
| `npm run db:migrate`                                                    | `prisma migrate deploy` (apply migrations)                                                                                                                             |
| `npm run db:migrate:dev`                                                | `prisma migrate dev` (create a migration while developing)                                                                                                             |
| `npm run test:unit`                                                     | Vitest unit tests (no database)                                                                                                                                        |
| `npm run test:integration`                                              | Vitest API tests against a throwaway PostgreSQL with the real migrations                                                                                               |
| `npm test`                                                              | Both of the above                                                                                                                                                      |
| `node scripts/generate-lifestyle-sql.mts --prisma\|--sql\|--dict`       | Regenerate lifestyle columns, CHECK constraints or the data dictionary from the catalog                                                                                |
| `node scripts/generate-housing-sql.mts --sql\|--dict`                   | Regenerate housing CHECK constraints or the data dictionary from the catalog                                                                                           |
| `node scripts/generate-listing-sql.mts --sql\|--dict`                   | Regenerate listing CHECK constraints or the data dictionary from the catalog                                                                                           |
| `node scripts/dev-moderate-listing.mjs <id> approve\|reject ["reason"]` | **Development only:** approve or reject a pending listing (no moderation UI until the admin phase). Refuses production and non-local databases                         |
| `node scripts/generate-vapid-keys.mjs [mailto:…\|https://…]`            | Print a new VAPID key pair for browser push (stdout only; nothing is written)                                                                                          |
| `node scripts/dev-grant-role.mjs <email> grant\|revoke`                 | **Development only:** give or remove the `VERIFICATION_REVIEWER` role (no admin console yet). Refuses production and non-local databases                               |
| `npm run test:e2e`                                                      | Playwright on the installed Microsoft Edge against the production build. Run `npm run build` first. Uses its own fresh database on port 54330 and the app on port 3100 |

## Project layout

```
prisma/           Schema + migrations (PostgreSQL)
scripts/          Local/test PostgreSQL, e2e server, Vitest launcher
src/
  app/            Routes: (marketing) landing + legal placeholders, (auth) login/signup,
                  (app) signed-in shell and pages, api/auth/* route handlers
  proxy.ts        Optimistic redirect for signed-out visitors (cookie check only)
  server/         Server-only code: env, db, logger, http helpers, auth (sessions, passwords,
                  rate limits, account service), profile, media (photo processing/storage),
                  lifestyle, housing, listings, discovery, matching, inquiries, messaging, the
                  realtime event bus and notifications (service, outbox worker, email, Web Push). Framework-agnostic where possible
  lib/auth/       Validation schemas, safe redirects, route list, shared types (client + server)
  lib/profile/    Profile catalog, validation, completion, public-view rule (Phase 3)
  lib/lifestyle/  Lifestyle question catalog (single source of truth), validation, summary (Phase 4)
  lib/housing/    Housing preference catalog (fields, regions, amenities), validation, summary (Phase 5)
  lib/listings/   Listing catalog (types, rules, lifecycle), validation, public-view rule (Phase 6)
  lib/discovery/  Filter/sort catalog, query-string parser and chips, response types (Phase 7)
  lib/compatibility/  Rule-based compatibility engine: pure, versioned, explained (Phase 8)
  lib/matching/   Match response types (Phase 8)
  lib/inquiries/  Inquiry lifecycle (transitions, status copy), message validation, types (Phase 9)
  lib/messaging/  Messaging policy (states, limits, unmatch rule), message validation, types and events (Phase 10)
  lib/notifications/  Notification catalog (types, topics, generic copy, delays), in-app copy and safe links, validation, types (Phase 11)
  config/         Brand placeholder; market (country, currency, locale, time zone)
  features/auth/  Login/sign-up forms, session provider, server-side AuthGate
  features/profile/, features/lifestyle/, features/housing/, features/listings/  Profile wizard/editor, lifestyle and housing flows, listing dashboard/editor
  features/roommates/, features/rooms/, features/discovery/  Swipe deck, room grid, saved rooms, filter panel (Phase 7)
  features/matches/  Matches list, match page with compatibility breakdown, "It's a match" dialog (Phase 8)
  features/inquiries/  "Ask about this room", sent and received lists, inquiry page (Phase 9)
  features/messages/  Realtime provider (EventSource), conversation list, chat view (Phase 10)
  features/notifications/  Notification center, open-a-notification page, toasts, settings, browser push client (Phase 11)
  components/     Phase 1 design-system primitives and layout
  features/       Page-level client compositions
  data/demo/      SYNTHETIC sample data only (landing/home previews)
public/sw.js      Service worker for browser push (registered only when push is turned on)
tests/            unit/, integration/ (real PostgreSQL), e2e/ (Playwright)
docs/             Phase reports, API/DB/security docs, design system, decision log
```

This project uses Next.js 16 with Cache Components. Before changing framework-level code, read [`AGENTS.md`](AGENTS.md) and the bundled docs in `node_modules/next/dist/docs/`.
