# RoomSharing (working name)

> Find a room. Find your people. Feel at home.

A mobile-first platform for finding compatible roommates and shared accommodation.

**Current state: Phase 2 — authentication and user management.**

- Real accounts: sign up, sign in and sign out, with server-side sessions in PostgreSQL.
- Every app page and API endpoint is protected on the server.
- Inside the app, people, rooms, matches and messages are still fictional sample data from Phase 1, and those interactions are not saved.

## Documents

- Product: [`Roommate_Matching_PRD.pdf`](Roommate_Matching_PRD.pdf), [`Roommate_Matching_TRD.pdf`](Roommate_Matching_TRD.pdf), [`Roommate_Matching_Knowledge_Base.pdf`](Roommate_Matching_Knowledge_Base.pdf). These are the source of truth.
- Phase 2:
  - [implementation report](docs/phase-2/implementation-report.md) (includes test results and Phase 3 readiness)
  - [API](docs/phase-2/api.md)
  - [database](docs/phase-2/database.md)
  - [security](docs/phase-2/security.md)
- [Phase 1 report](docs/phase-1-report.md) and [design system](docs/design-system.md).
- [Decision log](docs/decision-log.md): proposed decisions awaiting confirmation (D1–D29).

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

| Variable       | Required                | Purpose                                                   |
| -------------- | ----------------------- | --------------------------------------------------------- |
| `DATABASE_URL` | always                  | PostgreSQL connection string                              |
| `APP_ORIGIN`   | production (https only) | Public origin; used for the CSRF check and Secure cookies |

Never commit `.env`. It is git-ignored.

### Scripts

| Script                            | What it does                                                                                                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                     | Development server (Turbopack)                                                                                                                                         |
| `npm run build` / `npm start`     | `prisma generate` + production build / server. The build downloads Google fonts, so it needs network access                                                            |
| `npm run typecheck`               | Generates Next route types, then `tsc --noEmit`                                                                                                                        |
| `npm run lint`                    | ESLint (`eslint-config-next`)                                                                                                                                          |
| `npm run format` / `format:check` | Prettier                                                                                                                                                               |
| `npm run db:dev`                  | Local PostgreSQL 18 via `embedded-postgres` (data in `./.data/postgres`, port 54329)                                                                                   |
| `npm run db:migrate`              | `prisma migrate deploy` (apply migrations)                                                                                                                             |
| `npm run db:migrate:dev`          | `prisma migrate dev` (create a migration while developing)                                                                                                             |
| `npm run test:unit`               | Vitest unit tests (no database)                                                                                                                                        |
| `npm run test:integration`        | Vitest API tests against a throwaway PostgreSQL with the real migrations                                                                                               |
| `npm test`                        | Both of the above                                                                                                                                                      |
| `npm run test:e2e`                | Playwright on the installed Microsoft Edge against the production build. Run `npm run build` first. Uses its own fresh database on port 54330 and the app on port 3100 |

## Project layout

```
prisma/           Schema + migrations (PostgreSQL)
scripts/          Local/test PostgreSQL, e2e server, Vitest launcher
src/
  app/            Routes: (marketing) landing + legal placeholders, (auth) login/signup,
                  (app) signed-in shell and pages, api/auth/* route handlers
  proxy.ts        Optimistic redirect for signed-out visitors (cookie check only)
  server/         Server-only code: env, db, logger, http helpers, auth (sessions, passwords,
                  rate limits, account service). Framework-agnostic where possible
  lib/auth/       Validation schemas, safe redirects, route list, shared types (client + server)
  features/auth/  Login/sign-up forms, session provider, server-side AuthGate
  components/     Phase 1 design-system primitives and layout
  features/       Page-level client compositions
  data/demo/      SYNTHETIC sample data only (other people, rooms, messages)
tests/            unit/, integration/ (real PostgreSQL), e2e/ (Playwright)
docs/             Phase reports, API/DB/security docs, design system, decision log
```

This project uses Next.js 16 with Cache Components. Before changing framework-level code, read [`AGENTS.md`](AGENTS.md) and the bundled docs in `node_modules/next/dist/docs/`.
