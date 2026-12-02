# RoomSharing (working name)

> Find a room. Find your people. Feel at home.

A mobile-first platform for finding compatible roommates and shared accommodation. **Current state: Phase 1 — UI/UX foundation.** Everything in the app runs on fictional sample data. There is no backend, no sign-in, and nothing is saved.

## Documents

- Product: [`Roommate_Matching_PRD.pdf`](Roommate_Matching_PRD.pdf), [`Roommate_Matching_TRD.pdf`](Roommate_Matching_TRD.pdf), [`Roommate_Matching_Knowledge_Base.pdf`](Roommate_Matching_Knowledge_Base.pdf) — the source of truth.
- [Phase 1 report](docs/phase-1-report.md) — what was built, the route/component map, test results, pending work, Phase 2 readiness.
- [Design system](docs/design-system.md) — tokens and component conventions.
- [Decision log](docs/decision-log.md) — proposed decisions awaiting confirmation.

## Getting started

Requires Node.js ≥ 20.9 (tested on 22.18) and npm.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Script                            | What it does                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run dev`                     | Development server (Turbopack)                                                             |
| `npm run build` / `npm start`     | Production build and server. The build downloads Google fonts, so it needs network access. |
| `npm run typecheck`               | Generates Next route types, then `tsc --noEmit`                                            |
| `npm run lint`                    | ESLint (`eslint-config-next`)                                                              |
| `npm run format` / `format:check` | Prettier                                                                                   |

No environment variables are needed in Phase 1.

## Project layout

```
src/
  app/            Routes: (marketing) landing, (app) signed-in shell and pages
  components/
    ui/           Generic primitives (Button, Modal, Tabs, DropdownMenu, form controls…)
    layout/       App navigation, page scaffolding
    product/      Roommate/listing cards, compatibility, verification, status badges
    feedback/     Empty/loading/error states, preview notices
  features/       Page-level client compositions
  data/demo/      SYNTHETIC sample data only — replace with API data later
  types/          Front-end domain types (mirror TRD §5)
  lib/            Formatting, labels, small hooks
  config/         Brand placeholder
docs/             Phase reports, design system, decision log
```

This project uses Next.js 16 with Cache Components. Before changing framework-level code, read [`AGENTS.md`](AGENTS.md) and the bundled docs in `node_modules/next/dist/docs/`.
